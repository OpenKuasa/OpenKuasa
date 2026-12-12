/**
 * What the purchase and sales screens' figures share: dates, sums that do not
 * drift, the month window of a trend chart, and how payment methods are
 * grouped and coloured. Pure, with no server imports. `today` and every date
 * here is a YYYY-MM-DD string.
 */
import type { PaymentMethod } from './money';

export type Stat = {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: 'up' | 'down' | 'flat';
};

/** Rows a table shows before "View all" is pressed. */
export const LATEST_ROWS = 10;

/** Months a trend chart covers, the current one included. */
export const TREND_MONTHS = 8;

/** Money that moved without a note or a cheque changing hands. */
export const ELECTRONIC: ReadonlySet<PaymentMethod> = new Set(['bank_transfer', 'fpx', 'duitnow', 'card', 'ewallet']);

/** Seven methods, five chart colours: Cash and Cheque get a fixed green and a fixed brown. */
export const METHOD_COLORS: Record<PaymentMethod, string> = {
  bank_transfer: 'var(--chart-1)',
  fpx: 'var(--chart-2)',
  duitnow: 'var(--chart-5)',
  card: 'var(--chart-3)',
  ewallet: 'var(--chart-4)',
  cash: 'oklch(0.7 0.13 130)',
  cheque: 'oklch(0.6 0.09 55)',
};

// Fixed names: Intl's short months vary by ICU version ('Sep' vs 'Sept').
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 2026-10-08 → 08 Oct 2026 */
export function displayDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

/**
 * Today's date in Malaysia, the day a screen's figures are counted from: Malaysia is UTC+8 all year, so the UTC
 * day is still yesterday until 08:00 there and a figure read at 07:00 on the 1st would count the month that just
 * closed. Re-exported from `@/lib/people/dates`, which the finance code already takes its days from, so the rule
 * keeps one definition. A row's own status (Sent, Overdue) is not worked out here: the database sends it on the
 * row, so only the calendar figures and the periods a person picks are anchored to this day.
 */
export { todayInMalaysia } from '@/lib/people/dates';

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 1 bill, 2 bills */
export function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** A total in ringgit, rounded to the sen so 0.1 + 0.2 is 0.3. */
export function sum<T>(rows: T[], pick: (row: T) => number): number {
  return round2(rows.reduce((total, row) => total + pick(row), 0));
}

/** An amount in RM thousands with one decimal, for a trend chart's axis. */
export function thousands(amount: number): number {
  return Math.round(amount / 100) / 10;
}

/** The YYYY-MM a date falls in. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** The last `months` months up to and including today's, oldest first: its YYYY-MM key and its short name. */
export function lastMonths(today: string, months: number = TREND_MONTHS): { key: string; label: string }[] {
  const [y, m] = monthOf(today).split('-').map(Number);
  return Array.from({ length: months }, (_, i) => {
    const start = new Date(Date.UTC(y, m - months + i, 1));
    return { key: start.toISOString().slice(0, 7), label: MONTHS[start.getUTCMonth()] };
  });
}

/**
 * "This payment also covers BILL-0007 and BILL-0008." for a payment split
 * across documents, given the numbers of the other ones; empty when there are
 * none. Voiding from any row of a split payment acts on the whole payment, so
 * the question names the others.
 */
export function alsoCoversSentence(others: string[]): string {
  if (others.length === 0) return '';
  const list = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`;
  return `This payment also covers ${list}.`;
}

/** How many payments the rows belong to: a payment split across documents is one payment. */
export function paymentCount(rows: { transaction_id: string }[]): number {
  return new Set(rows.map((row) => row.transaction_id)).size;
}
