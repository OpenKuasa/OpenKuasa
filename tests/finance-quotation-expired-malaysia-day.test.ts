import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A sent quotation becomes expired on the Malaysian day, not the database's UTC day. `current_date` on a UTC
 * connection flips at 08:00 in Kuala Lumpur, so for the first eight hours of every Malaysian day a quotation whose
 * valid-until date was yesterday still reads sent: the quotation list, the sales screens and the assistant all agree
 * on the stale status together.
 */
const DIR = join(process.cwd(), 'supabase/migrations');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const MALAYSIA_OLD = 'valid_until < current_date';
const MALAYSIA_NEW = "valid_until < (now() at time zone 'Asia/Kuala_Lumpur')::date";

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

describe('a sent quotation is expired on the Malaysian day', () => {
  const quotations = latest('finance_quotation_totals');

  it('finance_quotation_totals compares valid_until with the Malaysian day', () => {
    expect(quotations.body).toContain(MALAYSIA_NEW);
    expect(quotations.body).not.toContain(MALAYSIA_OLD);
    expect(quotations.body).toContain('with (security_invoker = true)');
  });

  it('the view keeps every column, join and sum it had', () => {
    const before = '20261119160000_bendahara_quotation_currency.sql';
    const old = blockIn(readFileSync(join(DIR, before), 'utf8'), 'finance_quotation_totals');
    expect(old, before).not.toBeNull();
    const current = quotations.body.replace(MALAYSIA_NEW, MALAYSIA_OLD);
    expect(flat(current)).toBe(flat(old!));
  });
});
