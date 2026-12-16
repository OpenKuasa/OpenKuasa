import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * An order made from a quoted RFQ is dated on the Malaysian day. `private.finance_make_rfq_order` dated the
 * purchase order it inserts with `current_date`, which on a UTC connection flips at 08:00 in Kuala Lumpur, so an
 * RFQ converted at 07:30 on 1 January produced an order dated 31 December. Its exchange-rate lookup used the same
 * day, so the order's own date and the rate it carried could both be a day behind.
 */
const DIR = join(process.cwd(), 'supabase/migrations');
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
const KL_TODAY = "(now() at time zone 'Asia/Kuala_Lumpur')::date";
const DECL = `today date := ${KL_TODAY};`;

function blockIn(text: string, name: string): string | null {
  const match = new RegExp(`create (?:or replace )?function private\\.${name}\\b`, 'i').exec(text);
  if (!match) return null;
  const end = text.indexOf('$$;', match.index);
  if (end === -1) return null;
  return text.slice(match.index, end + 3);
}

function latest(name: string): { file: string; body: string } {
  let out: { file: string; body: string } | null = null;
  for (const file of FILES) {
    const body = blockIn(readFileSync(join(DIR, file), 'utf8'), name);
    if (body) out = { file, body };
  }
  if (!out) throw new Error(`no function named ${name}`);
  return out;
}

/** The body with the Malaysian day put back to `current_date`, so it can be compared with the one it replaces. */
function asBefore(body: string): string {
  return body
    .replace(/^create or replace function/i, 'create function')
    .replace(DECL, '')
    .replace(/\btoday\b/g, 'current_date')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('an order made from a quoted RFQ is dated on the Malaysian day', () => {
  const order = latest('finance_make_rfq_order');

  it('dates the order and looks up its rate on the Malaysian day, not the database day', () => {
    expect(order.body).toContain(KL_TODAY);
    expect(order.body).toContain(DECL);
    expect(order.body).not.toContain('current_date');
  });

  it('keeps every other line of the definition it replaces', () => {
    const before = blockIn(
      readFileSync(join(DIR, '20261202090000_bendahara_rfq_split.sql'), 'utf8'),
      'finance_make_rfq_order',
    );
    expect(before).not.toBeNull();
    expect(asBefore(order.body)).toBe(before!.replace(/\s+/g, ' ').trim());
  });

  it('keeps the execute grant to signed-in users and off the public roles', () => {
    const file = readFileSync(join(DIR, order.file), 'utf8');
    expect(file).toMatch(
      /revoke all on function private\.finance_make_rfq_order\(uuid, uuid, uuid\[\], text\) from public, anon, service_role;/,
    );
    expect(file).toMatch(
      /grant execute on function private\.finance_make_rfq_order\(uuid, uuid, uuid\[\], text\) to authenticated;/,
    );
  });
});
