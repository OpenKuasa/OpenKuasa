/**
 * Quotations. A quotation and its lines are saved by one database function.
 * Sending gives it its number and locks what the customer was given; nothing
 * is emailed. After that only the customer's answer is recorded: accepted or
 * declined. An accepted quotation becomes a draft invoice with the same
 * lines. org_id comes from the context.
 *
 * A quotation may be in another currency (stage 2 of multi-currency): its
 * lines are typed in that currency, and its rate (ringgit per one unit) gives
 * the ringgit figures beside them, worked out by the database. A quotation
 * posts nothing, so those figures are only indicative. A quotation in
 * another currency becomes an invoice in that currency, at the SST rule's
 * rate for the invoice's own date (stage 3a), not at the quotation's rate.
 */
import { z } from 'zod';
import { malaysiaDate } from '@/lib/people/dates';
import { DOC_DISCOUNT_LEAVES_NOTHING, docDiscountLeavesNothing } from './bill-math';
import { BASE_CURRENCY, isDocumentCurrency } from './currencies';
import { CURRENCY_MESSAGES, wholeUnitsError } from './document-currency';
import {
  DOCUMENT_LINES_MAX,
  DOC_DISCOUNT_KEYS,
  DOC_DISCOUNT_MESSAGES,
  type DocumentLineRow,
  LINE_MESSAGES,
  SALES_LINE_COLUMNS,
  docDiscountKeys,
  docDiscountNotBoth,
  isoDate,
  optionalText,
  salesDocumentLine,
  sharesInSen,
  toDocumentLine,
} from './document-lines';
import {
  type FinResult,
  type FinanceWriteContext,
  NOT_ALLOWED,
  PG_FORBIDDEN,
  PG_FOREIGN_KEY,
  PG_OUT_OF_RANGE,
  PG_UNIQUE,
  TOO_LARGE,
  pgCode,
  writeFailed,
} from './result';

export const QUOTATION_LINES_MAX = DOCUMENT_LINES_MAX;
/** Quotations loaded for a screen, a page at a time. */
export const QUOTATION_PAGE_SIZE = 1000;

export const QUOTATION_MESSAGES = {
  customer: 'Choose a customer.',
  date: LINE_MESSAGES.date,
  dates: 'The valid-until date cannot be before the quotation date.',
  lines: LINE_MESSAGES.lines,
  tooManyLines: `A quotation can have at most ${QUOTATION_LINES_MAX} lines.`,
  description: LINE_MESSAGES.description,
  quantity: LINE_MESSAGES.quantity,
  price: LINE_MESSAGES.price,
  sst: LINE_MESSAGES.sst,
  tooLong: LINE_MESSAGES.tooLong,
  product: LINE_MESSAGES.product,
  gone: 'That quotation no longer exists.',
  // FIN01. A menu offers only what a quotation's status allows, so this reaches a person only when the
  // quotation changed under them in another tab: a draft that was sent meanwhile being saved, sent or
  // deleted, or an answer being recorded that is already the answer. It says what may have happened, not
  // what did, so it is not false of a draft answered by a direct call either; the list behind the message
  // has been refreshed and shows the quotation as it is.
  locked:
    'That cannot be done to this quotation as it now stands. It may have been sent, accepted or declined since this page was loaded.',
  // FIN04
  notAccepted: 'Only an accepted quotation can be made into an invoice.',
  // FIN13
  hasInvoice: 'This quotation already has an invoice. Void that invoice, or delete it if it is a draft, first.',
  empty: 'A quotation needs at least one line with an amount.',
  numberTaken: 'That quotation number is already used.',
  missing: 'The customer or a product on this quotation no longer exists.',
  currency: 'Choose a currency.',
  rate: CURRENCY_MESSAGES.rate,
  // FIN38. The form says it first; the database says it for a direct call, or a draft saved without a rate in
  // another tab and then marked as sent from the list.
  rateBeforeSending: CURRENCY_MESSAGES.rateBeforeSending,
  // FIN39. The form marks a rate as Bank Negara's only when it is the rule's own answer for the date it asked
  // (the 5 pm selling rate), so this is met by a direct call, or by a draft from before PR 3q (it carries a
  // middle rate) whose currency or rate was changed while it kept the Bank Negara mark. It says what to do,
  // not what happened.
  notBnmRate: "That rate is not Bank Negara Malaysia's 5 pm selling rate for that day. Type it in again and save; it is kept as typed by hand.",
  // The assistant never edits a draft in another currency: its lines would be read as ringgit.
  foreignDraftByAssistant:
    'This quotation is not in ringgit. Edit it on the Quotations screen, where its currency and exchange rate are shown.',
  // FIN62. The form says it first; the database says it for a direct call, or lines changed in another tab.
  docDiscountLeavesNothing: DOC_DISCOUNT_LEAVES_NOTHING,
} as const;

const M = QUOTATION_MESSAGES;

const saveQuotationBase = z.object({
    /** Present to change a draft; absent to create one. */
    id: z.string({ error: M.gone }).uuid(M.gone).optional(),
    customer_id: z.string({ error: M.customer }).uuid(M.customer),
    quote_date: isoDate,
    valid_until: isoDate,
    notes: optionalText.default(null),
    lines: z.array(salesDocumentLine, { error: M.lines }).min(1, M.lines).max(QUOTATION_LINES_MAX, M.tooManyLines),
    // The four below travel together and are all optional, with no default: a caller that sends no currency
    // (the finance assistant, which writes ringgit) leaves a draft's currency and rate as they are, and a new
    // quotation in ringgit. The database stores rate 1 for ringgit whatever is sent.
    currency: z.string({ error: M.currency }).refine(isDocumentCurrency, M.currency).optional(),
    /** Ringgit per one unit; null on a draft in another currency whose rate is not known yet. */
    // A number (a direct caller) or exact decimal text (the form: no digit lost to a float).
    fx_rate: z
      .union([
        z.number({ error: M.rate }).positive(M.rate).max(1_000_000_000, M.rate),
        z
          .string({ error: M.rate })
          .regex(/^\d{1,10}(\.\d{1,10})?$/, M.rate)
          .refine((t) => Number(t) > 0 && Number(t) <= 1_000_000_000, M.rate),
      ], { error: M.rate })
      .nullable()
      .optional(),
    fx_rate_source: z.enum(['bnm', 'manual'], { error: M.rate }).nullable().optional(),
    fx_rate_date: isoDate.nullable().optional(),
    // A discount on the whole quotation. Absent keeps a draft's stored discount; null clears it.
    ...docDiscountKeys,
  });
const validUntilNotBefore = (v: { quote_date: string; valid_until: string }) => v.valid_until >= v.quote_date;

export const saveQuotationInput = saveQuotationBase
  .refine(validUntilNotBefore, { message: M.dates, path: ['valid_until'] })
  .refine(docDiscountNotBoth, { message: DOC_DISCOUNT_MESSAGES.both, path: ['doc_discount_amount'] })
  .superRefine((v, ctx) => {
    // With no currency sent the draft keeps its own; saveQuotation checks that case against the stored one.
    const problem = wholeUnitsError(v.currency ?? BASE_CURRENCY, v.lines, v.doc_discount_amount);
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['lines'] });
  })
  // The lines array is in position order (the save numbers them so), which is how the split breaks ties.
  .refine((v) => !docDiscountLeavesNothing(v.lines, { pct: v.doc_discount_pct ?? null, amount: v.doc_discount_amount ?? null }), {
    message: M.docDiscountLeavesNothing,
    path: ['doc_discount_pct'],
  });

/**
 * What the finance assistant may send: the form's fields without a currency, a rate or a discount on the whole
 * quotation. It writes ringgit only, so those keys are not in the schema the model sees and a call that
 * carries them has them stripped. With no discount keys a draft keeps its stored discount.
 */
export const saveQuotationToolInput = saveQuotationBase
  .omit({ currency: true, fx_rate: true, fx_rate_source: true, fx_rate_date: true, ...DOC_DISCOUNT_KEYS })
  .refine(validUntilNotBefore, { message: M.dates, path: ['valid_until'] });

export const quotationIdInput = z.object({ id: z.string({ error: M.gone }).uuid(M.gone) });

/**
 * What "Make invoice" sends: the quotation, and the date the invoice is to
 * carry. That is the date on the person's own calendar: the database's date is
 * UTC, which until 08:00 in Malaysia is still the day before.
 */
export const convertQuotationInput = quotationIdInput.extend({ invoice_date: isoDate });

const REFUSALS: Record<string, string> = {
  FIN01: M.locked,
  FIN04: M.notAccepted,
  FIN10: M.empty,
  FIN11: M.gone,
  FIN13: M.hasInvoice,
  FIN38: M.rateBeforeSending,
  FIN39: M.notBnmRate,
  FIN62: M.docDiscountLeavesNothing,
  [PG_UNIQUE]: M.numberTaken,
  [PG_FOREIGN_KEY]: M.missing,
  [PG_FORBIDDEN]: NOT_ALLOWED,
  [PG_OUT_OF_RANGE]: TOO_LARGE,
};

/**
 * Converting. A unique violation here is not a number (a draft invoice has
 * none): it is the index that allows one invoice per quotation, met by two
 * conversions at the same moment.
 */
const CONVERT_REFUSALS: Record<string, string> = { ...REFUSALS, [PG_UNIQUE]: M.hasInvoice };

function quotationWriteFailed(
  fnName: string,
  error: unknown,
  refusals: Record<string, string> = REFUSALS,
): { ok: false; error: string } {
  const refusal = refusals[pgCode(error) ?? ''];
  return refusal ? { ok: false, error: refusal } : writeFailed(fnName, error);
}

/* ---- reads ------------------------------------------------------------ */

/** What a person sets. */
export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'declined';

/** `expired` is a sent quotation past its valid-until date; it is worked out, never stored. */
export type QuotationDisplayStatus = QuotationStatus | 'expired';

export type QuotationListRow = {
  id: string;
  /** null while the quotation is a draft. */
  quotation_no: string | null;
  customer_id: string;
  customer_name: string;
  quote_date: string;
  valid_until: string;
  total: number;
  display_status: QuotationDisplayStatus;
  /** The date in Kuala Lumpur an accepted quotation was accepted on; null for every other status. */
  accepted_on: string | null;
  /** The invoice made from this quotation, if one stands: a void invoice does not count. */
  invoice_id: string | null;
  /** null when there is no invoice, and while that invoice is still a draft. */
  invoice_no: string | null;
  /** ISO 4217 code. MYR for every quotation made before stage 2. */
  currency: string;
  /** Ringgit per one unit: 1 for ringgit; null on a draft in another currency with no rate yet. */
  fx_rate: number | null;
  /** null for ringgit and while there is no rate. */
  fx_rate_source: 'bnm' | 'manual' | null;
  /** The date of BNM's rate when it is BNM's; null otherwise. */
  fx_rate_date: string | null;
  /** The total in ringgit at the quotation's rate (indicative: a quotation posts nothing); null while there is no rate. */
  total_myr: number | null;
};

export type QuotationLine = DocumentLineRow;

export type QuotationDetail = QuotationListRow & {
  /** The lines after their own discounts, before the discount on the whole quotation. */
  subtotal: number;
  /**
   * The discount on the whole quotation as entered: a percentage or a fixed amount, at most one set. The reads
   * always give them; they are optional so that rows made by hand (samples, tests) need not.
   */
  doc_discount_pct?: number | null;
  doc_discount_amount?: number | null;
  /** That discount in the quotation's currency: the sum of the lines' shares. 0 when there is none. */
  doc_discount?: number;
  sst: number;
  notes: string | null;
  lines: QuotationLine[];
};

/**
 * The answer to "Save and mark as sent". When the draft was saved but sending
 * it was refused, `draftId` is that draft, so the form goes on editing it
 * instead of saving a second copy.
 */
export type SaveAndSendQuotationResult = FinResult<{ id: string; quotation_no: string }> & { draftId?: string };

const LIST_COLUMNS =
  'id,quotation_no,customer_id,customer_name,quote_date,valid_until,total,display_status,accepted_at,invoice_id,invoice_no,' +
  'currency,fx_rate,fx_rate_source,fx_rate_date,total_myr';

/** A numeric column as a number, keeping null. */
const numberOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function toListRow(row: Record<string, unknown>): QuotationListRow {
  const { accepted_at, ...rest } = row;
  return {
    ...(rest as unknown as QuotationListRow),
    total: Number(row.total),
    // A timestamp such as 2026-10-08T23:30:00+00:00: the day it fell on in Kuala Lumpur, which is already 9 October there.
    accepted_on: typeof accepted_at === 'string' ? malaysiaDate(accepted_at) || null : null,
    invoice_id: (row.invoice_id as string | null) ?? null,
    invoice_no: (row.invoice_no as string | null) ?? null,
    currency: (row.currency as string | undefined) ?? BASE_CURRENCY,
    fx_rate: numberOrNull(row.fx_rate),
    fx_rate_source: (row.fx_rate_source as 'bnm' | 'manual' | null | undefined) ?? null,
    fx_rate_date: (row.fx_rate_date as string | null | undefined) ?? null,
    total_myr: numberOrNull(row.total_myr),
  };
}

/** Every quotation in the workspace, newest first, read a page at a time. Drafts are included. */
export async function listQuotations(ctx: FinanceWriteContext): Promise<QuotationListRow[]> {
  const rows: QuotationListRow[] = [];
  for (let from = 0; ; from += QUOTATION_PAGE_SIZE) {
    const { data, error } = await ctx.client
      .from('finance_quotation_totals')
      .select(LIST_COLUMNS)
      .eq('org_id', ctx.orgId)
      .order('quote_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + QUOTATION_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page.map(toListRow));
    if (page.length < QUOTATION_PAGE_SIZE) return rows;
  }
}

/** One quotation with its lines in the order they were entered; null when it is not in this workspace or the id is not an id. */
export async function getQuotation(ctx: FinanceWriteContext, id: string): Promise<QuotationDetail | null> {
  // The database would throw on casting it; there is simply no such quotation.
  if (!quotationIdInput.safeParse({ id }).success) return null;
  const { data: quotation, error } = await ctx.client
    .from('finance_quotation_totals')
    .select(`${LIST_COLUMNS},subtotal,sst,notes`)
    .eq('org_id', ctx.orgId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!quotation) return null;
  const { data: lines, error: linesError } = await ctx.client
    .from('finance_quotation_lines')
    .select(SALES_LINE_COLUMNS)
    .eq('org_id', ctx.orgId)
    .eq('quotation_id', id)
    .order('position', { ascending: true })
    .order('id', { ascending: true });
  if (linesError) throw linesError;
  // The totals view predates the discount on the whole quotation, so its header columns come from the table.
  const { data: discount, error: discountError } = await ctx.client
    .from('finance_quotations')
    .select('doc_discount_pct,doc_discount_amount')
    .eq('org_id', ctx.orgId)
    .eq('id', id)
    .maybeSingle();
  if (discountError) throw discountError;
  const { subtotal, sst, notes, ...header } = quotation as unknown as Record<string, unknown>;
  const rows = ((lines ?? []) as unknown as Record<string, unknown>[]).map(toDocumentLine);
  const shares = sharesInSen(rows);
  const d = (discount ?? {}) as { doc_discount_pct?: unknown; doc_discount_amount?: unknown };
  return {
    ...toListRow(header),
    // The view's subtotal is after the shares; the quotation shows it before, then "Less: discount".
    subtotal: (Math.round(Number(subtotal) * 100) + shares) / 100,
    doc_discount_pct: numberOrNull(d.doc_discount_pct),
    doc_discount_amount: numberOrNull(d.doc_discount_amount),
    doc_discount: shares / 100,
    sst: Number(sst),
    notes: (notes as string | null) ?? null,
    lines: rows,
  };
}

/* ---- writes ----------------------------------------------------------- */

/** Creates a draft quotation, or replaces a draft's header and lines. */
export async function saveQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof saveQuotationInput>,
): Promise<FinResult<{ id: string }>> {
  const { lines, ...quotation } = saveQuotationInput.parse(input);
  // No currency sent for an existing draft: it keeps its own, so the whole-units rule is its own too.
  if (quotation.id && quotation.currency === undefined) {
    const stored = await storedCurrency(ctx, quotation.id);
    if (!stored.ok) return stored;
    const problem = stored.data ? wholeUnitsError(stored.data, lines, quotation.doc_discount_amount) : null;
    if (problem) return { ok: false, error: problem };
  }
  const { data, error } = await ctx.client.rpc('finance_save_quotation', {
    target_org: ctx.orgId,
    quotation,
    lines,
  });
  if (error || !data) return quotationWriteFailed('saveQuotation', error);
  return { ok: true, data: { id: data as string } };
}

/** The currency a quotation is stored in; null when it is not there (the save then says so). */
async function storedCurrency(ctx: FinanceWriteContext, id: string): Promise<FinResult<string | null>> {
  const { data, error } = await ctx.client
    .from('finance_quotations')
    .select('currency')
    .eq('org_id', ctx.orgId)
    .eq('id', id)
    .maybeSingle();
  if (error) return quotationWriteFailed('saveQuotation', error);
  return { ok: true, data: (data as { currency?: string } | null)?.currency ?? null };
}

/**
 * The finance assistant's save: ringgit only. A new quotation is in ringgit; a draft that is in another
 * currency is refused, because the lines the assistant writes are in ringgit.
 */
export async function saveQuotationInRinggit(ctx: FinanceWriteContext, input: unknown): Promise<FinResult<{ id: string }>> {
  const parsed = saveQuotationToolInput.parse(input);
  if (parsed.id) {
    const stored = await storedCurrency(ctx, parsed.id);
    if (!stored.ok) return stored;
    if (stored.data !== null && stored.data !== BASE_CURRENCY) return { ok: false, error: M.foreignDraftByAssistant };
  }
  return saveQuotation(ctx, parsed);
}

/** Marks a draft as sent: it gets its number and can no longer be edited. Nothing is emailed. */
export async function sendQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof quotationIdInput>,
): Promise<FinResult<{ id: string; quotation_no: string }>> {
  const { id } = quotationIdInput.parse(input);
  const { data, error } = await ctx.client.rpc('finance_send_quotation', {
    target_org: ctx.orgId,
    target_quotation: id,
  });
  if (error || !data) return quotationWriteFailed('sendQuotation', error);
  return { ok: true, data: { id, quotation_no: data as string } };
}

/** Records the customer's answer. The database lets it be changed from one answer to the other until an invoice is made. */
async function answerQuotation(
  ctx: FinanceWriteContext,
  fnName: string,
  input: z.input<typeof quotationIdInput>,
  status: 'accepted' | 'declined',
): Promise<FinResult<{ id: string }>> {
  const { id } = quotationIdInput.parse(input);
  const now = new Date().toISOString();
  const { data, error } = await ctx.client
    .from('finance_quotations')
    .update({ status, accepted_at: status === 'accepted' ? now : null, updated_at: now })
    .eq('id', id)
    .eq('org_id', ctx.orgId)
    .select('id')
    .maybeSingle();
  if (error) return quotationWriteFailed(fnName, error);
  if (!data) return { ok: false, error: M.gone };
  return { ok: true, data: { id: data.id } };
}

/** The customer said yes. Allowed on a sent quotation, expired or not, and on a declined one. */
export async function acceptQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof quotationIdInput>,
): Promise<FinResult<{ id: string }>> {
  return answerQuotation(ctx, 'acceptQuotation', input, 'accepted');
}

/** The customer said no, or the quotation was withdrawn. Refused once the quotation has an invoice. */
export async function declineQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof quotationIdInput>,
): Promise<FinResult<{ id: string }>> {
  return answerQuotation(ctx, 'declineQuotation', input, 'declined');
}

/** Deletes a draft quotation and its lines. */
export async function deleteQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof quotationIdInput>,
): Promise<FinResult<{ id: string }>> {
  const { id } = quotationIdInput.parse(input);
  const { data, error } = await ctx.client
    .from('finance_quotations')
    .delete()
    .eq('id', id)
    .eq('org_id', ctx.orgId)
    .select('id')
    .maybeSingle();
  if (error) return quotationWriteFailed('deleteQuotation', error);
  if (!data) return { ok: false, error: M.gone };
  return { ok: true, data: { id: data.id } };
}

/** The new invoice's currency and rate, as the database set them; null when it could not be read back. */
export type ConvertedInvoice = { currency: string; has_rate: boolean; rate_date: string | null } | null;

/**
 * Makes a draft invoice from an accepted quotation, with the same lines, dated
 * `invoice_date` and due after the customer's payment terms counted from it.
 * A quotation in another currency gives an invoice in that currency at the
 * SST rule's rate for that date, when Bank Negara has one. Answers with the
 * invoice's id and, read back from the invoice, its currency and rate, so
 * what the screen says of it is what was made.
 */
export async function convertQuotation(
  ctx: FinanceWriteContext,
  input: z.input<typeof convertQuotationInput>,
): Promise<FinResult<{ id: string; invoice_id: string; invoice: ConvertedInvoice }>> {
  const { id, invoice_date } = convertQuotationInput.parse(input);
  const { data, error } = await ctx.client.rpc('finance_convert_quotation', {
    target_org: ctx.orgId,
    target_quotation: id,
    invoice_date,
  });
  if (error || !data) return quotationWriteFailed('convertQuotation', error, CONVERT_REFUSALS);
  const invoiceId = data as string;
  // The invoice is made; a failed read-back only leaves the note without its currency.
  const { data: made, error: readError } = await ctx.client
    .from('finance_invoices')
    .select('currency,fx_rate,fx_rate_date')
    .eq('org_id', ctx.orgId)
    .eq('id', invoiceId)
    .maybeSingle();
  const row = readError ? null : (made as { currency?: string; fx_rate?: unknown; fx_rate_date?: string | null } | null);
  const invoice: ConvertedInvoice = row?.currency
    ? { currency: row.currency, has_rate: row.fx_rate !== null && row.fx_rate !== undefined, rate_date: row.fx_rate_date ?? null }
    : null;
  return { ok: true, data: { id, invoice_id: invoiceId, invoice } };
}

/**
 * What the screen says of the invoice a quotation became, beyond where to find it: for one in another
 * currency, the currency and the rate it was given, or that it needs one. Each is true only of the case that
 * reaches it; a ringgit invoice, or one that could not be read back, gets nothing.
 */
export function convertedInvoiceNote(invoice: ConvertedInvoice, longDate: (iso: string) => string): string | null {
  if (!invoice || invoice.currency === BASE_CURRENCY) return null;
  if (invoice.has_rate && invoice.rate_date) {
    return `Invoice drafted in ${invoice.currency} at Bank Negara Malaysia's selling rate of ${longDate(invoice.rate_date)}.`;
  }
  return `Invoice drafted in ${invoice.currency}. Enter its exchange rate before posting.`;
}
