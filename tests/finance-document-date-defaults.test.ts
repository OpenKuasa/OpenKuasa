import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveRfqInput } from '@/lib/finance/rfqs';
import { savePurchaseOrderInput, billFromPurchaseOrderInput } from '@/lib/finance/purchase-orders';
import { saveJournalInput, reverseJournalInput } from '@/lib/finance/ledger';

// A valid v4 UUID (what a read tool hands the model).
const ID = '3b241101-e2bb-4255-8caf-4136c566a962';

/**
 * A document drafted without a date is dated today in Malaysia, not the UTC day. Malaysia is UTC+8, so for the first
 * eight hours of every Malaysian day the UTC date is still yesterday; a journal drafted at 07:30 on 1 January would be
 * dated 31 December and post into the previous year. The Bendahara AI tools omit the date to mean "today", so these
 * defaults are what an assistant draft gets.
 */
describe('a finance document drafted without a date is dated today in Kuala Lumpur', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** 07:30 on 5 December 2026 in Kuala Lumpur, which is still 4 December in UTC. */
  const morningInMalaysia = () => vi.setSystemTime(new Date('2026-12-04T23:30:00Z'));

  it('an RFQ drafted at 07:30 on 5 December is dated 2026-12-05', () => {
    morningInMalaysia();
    const r = saveRfqInput.parse({ supplier_id: ID, lines: [{ description: '15mm copper pipe', quantity: 10 }] });
    expect(r.rfq_date).toBe('2026-12-05');
  });

  it('a purchase order is dated 2026-12-05', () => {
    morningInMalaysia();
    const r = savePurchaseOrderInput.parse({
      supplier_id: ID,
      lines: [{ description: '15mm copper pipe', quantity: 10, unit_price: 5 }],
    });
    expect(r.po_date).toBe('2026-12-05');
  });

  it('a bill made from a purchase order is dated 2026-12-05', () => {
    morningInMalaysia();
    expect(billFromPurchaseOrderInput.parse({ id: ID }).bill_date).toBe('2026-12-05');
  });

  it('a journal is dated 2026-12-05, and one drafted at 07:30 on 1 January falls in the new year', () => {
    morningInMalaysia();
    const journal = saveJournalInput.parse({
      description: 'Accrue rent',
      lines: [{ account_id: ID, debit: 100, credit: 0 }],
    });
    expect(journal.journal_date).toBe('2026-12-05');

    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'));
    const newYear = saveJournalInput.parse({
      description: 'Accrue rent',
      lines: [{ account_id: ID, debit: 100, credit: 0 }],
    });
    expect(newYear.journal_date).toBe('2027-01-01');
  });

  it('a reversal is dated 2026-12-05', () => {
    morningInMalaysia();
    expect(reverseJournalInput.parse({ id: ID }).reversal_date).toBe('2026-12-05');
  });
});
