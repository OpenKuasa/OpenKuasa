import { describe, expect, test } from 'vitest';
import { todayInMalaysia } from '@/lib/finance/view-helpers';
import { todayInMalaysia as theAppsDay } from '@/lib/people/dates';
import { invoicesView } from '@/lib/finance/sales-views';
import type { PaymentInRow } from '@/lib/finance/money';

/**
 * A screen works out "today" from the Malaysian clock, the day its figures are counted from. The database's own
 * status column is separate: it arrives on the row, so nothing here has to agree with the server's UTC date.
 */

const payment = (date: string, amount: number): PaymentInRow => ({
  allocation_id: 'a1',
  transaction_id: 't1',
  number: 'RCP-0001',
  txn_date: date,
  method: 'bank_transfer',
  amount,
  transaction_amount: amount,
  status: 'posted',
  reference: null,
  account_id: 'acc',
  account_name: 'Maybank',
  invoice_id: 'inv1',
  invoice_no: 'INV-0001',
  customer_name: 'Syarikat Satu',
});

const stat = (stats: { label: string; value: string }[], label: string) => stats.find((s) => s.label === label)?.value;

describe('the Malaysian day a screen counts from', () => {
  test('the screens take the day from the same definition as the rest of the app', () => {
    expect(todayInMalaysia).toBe(theAppsDay);
  });

  test('an evening in UTC is already the next day in Malaysia', () => {
    // 30 Nov 2026, 23:30 in Kuala Lumpur: the last hour of the month, in the month the screen should show.
    expect(todayInMalaysia(new Date('2026-11-30T15:30:00Z'))).toBe('2026-11-30');
    // 1 Dec 2026, 07:30 in Kuala Lumpur: the UTC day is still 30 Nov, the Malaysian day is the 1st.
    expect(todayInMalaysia(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
  });

  test('the month-to-date figure counts the payments of the Malaysian month', () => {
    // Money received on 1 Dec, read at 07:30 on 1 Dec in Malaysia.
    const now = new Date('2026-11-30T23:30:00Z');
    const view = invoicesView([], [payment('2026-12-01', 150)], todayInMalaysia(now));

    expect(stat(view.stats, 'Received (MTD)')).toBe('RM 150');
    // The trend's newest column is the month being read, not the one that just closed.
    expect(view.trend.at(-1)?.label).toBe('Dec');
  });
});
