import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A finance document becomes overdue on the Malaysian day, not the database's UTC day. `current_date` on a UTC
 * connection flips at 08:00 in Kuala Lumpur, so for the first eight hours of every Malaysian day a bill or invoice
 * due yesterday still reads pending or sent: the list badge, the dashboard's Overdue tile, the greeting counts and
 * the Bendahara assistant all agree on the stale status together.
 */
const DIR = join(process.cwd(), 'supabase/migrations');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const MALAYSIA_OLD = 'due_date < current_date';
const MALAYSIA_NEW = "due_date < (now() at time zone 'Asia/Kuala_Lumpur')::date";

function blockIn(text: string, name: string): string | null {
  const match = new RegExp(`create (?:or replace )?view public\\.${name}\\b`, 'i').exec(text);
  if (!match) return null;
  const end = text.indexOf(';\n', match.index);
  return text.slice(match.index, end + 1);
}

function latest(name: string): { file: string; body: string } {
  let out: { file: string; body: string } | null = null;
  for (const file of FILES) {
    const body = blockIn(readFileSync(join(DIR, file), 'utf8'), name);
    if (body) out = { file, body };
  }
  if (!out) throw new Error(`no view named ${name}`);
  return out;
}

const flat = (body: string) => body.replace(/\s+/g, ' ').trim();

describe('a finance document is overdue on the Malaysian day', () => {
  const supplier = latest('supplier_bill_totals');
  const invoices = latest('finance_invoice_totals');

  it('supplier_bill_totals compares due_date with the Malaysian day', () => {
    expect(supplier.body).toContain(MALAYSIA_NEW);
    expect(supplier.body).not.toContain(MALAYSIA_OLD);
    expect(supplier.body).toContain('with (security_invoker = true)');
  });

  it('finance_invoice_totals compares due_date with the Malaysian day', () => {
    expect(invoices.body).toContain(MALAYSIA_NEW);
    expect(invoices.body).not.toContain(MALAYSIA_OLD);
    expect(invoices.body).toContain('with (security_invoker = true)');
  });

  it('the two views keep every column, join and sum they had', () => {
    const before: [string, string][] = [
      ['supplier_bill_totals', '20261123110000_bendahara_supplier_credit_notes.sql'],
      ['finance_invoice_totals', '20261120120000_bendahara_fx_credit_notes_refunds.sql'],
    ];
    for (const [name, file] of before) {
      const old = blockIn(readFileSync(join(DIR, file), 'utf8'), name);
      expect(old, file).not.toBeNull();
      const current = latest(name).body.replace(MALAYSIA_NEW, MALAYSIA_OLD);
      expect(flat(current)).toBe(flat(old!));
    }
  });
});
