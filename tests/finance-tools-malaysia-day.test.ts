import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * The Bendahara assistant says "this month" and works it out from the day it thinks it is. Malaysia is UTC+8, so for the
 * first eight hours of every Malaysian day the UTC day is still yesterday, and on the 1st of a month that is the month
 * that just closed: a sale posted this morning is left out of "what did we make this month".
 */
const income = { id: 'acc-income', code: '4000', name: 'Sales', type: 'income' as const };

vi.mock('@/lib/finance/ledger', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance/ledger')>()),
  listLedgerLines: async () => [
    {
      entry_key: 'e1',
      entry_date: '2027-01-01',
      source: 'invoice',
      source_id: 'i1',
      source_no: 'INV-0001',
      description: 'Sale',
      account_id: 'acc-income',
      debit: 0,
      credit: 1000,
    },
  ],
  listLedgerAccounts: async () => [income],
}));

vi.mock('@/lib/finance/settings', async (orig) => ({
  ...(await orig<typeof import('@/lib/finance/settings')>()),
  financeSettingsOrDefault: async () => ({ yearEndMonth: 12, lockDate: null, updatedAt: null }),
}));

const { createBendaharaTools } = await import('@/lib/ai/finance-tools');

type Exec<T> = { execute: (input: unknown, opts: unknown) => Promise<T> };
const tools = createBendaharaTools({ client: {} as never, orgId: 'org-1', canWrite: false }) as unknown as {
  trialBalance: Exec<{ rows: { account_id: string }[] }>;
};
const opts = { toolCallId: 't', messages: [] };

describe('the Bendahara report tools follow the Malaysian day', () => {
  afterEach(() => vi.useRealTimers());

  it('counts the sale posted this morning at 07:30 on the 1st, when UTC is still the month before', async () => {
    // 1 January 2027, 07:30 in Kuala Lumpur is 31 December 2026, 23:30 in UTC.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'));

    const out = await tools.trialBalance.execute({ period: 'this_month' }, opts);

    expect(out.rows.map((r) => r.account_id)).toEqual(['acc-income']);
  });
});
