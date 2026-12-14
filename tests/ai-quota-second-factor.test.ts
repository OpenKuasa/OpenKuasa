// The per-user daily Ask-Jebat counter must not count a turn for a session that
// still owes an authenticator code. 20261010130000 added that gate to
// consume_ai_quota; 20261030113000 restated the function from the first
// version, which has no gate, and the later file wins. This test reads the
// last definition in the migrations directory, so a restatement that drops the
// gate again fails here rather than in production.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const DIR = join(process.cwd(), 'supabase/migrations');
const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const definition = (file: string): string | null => {
  const sql = readFileSync(join(DIR, file), 'utf8');
  const start = sql.indexOf('create or replace function public.consume_ai_quota(daily_limit integer)');
  if (start < 0) return null;
  return sql.slice(start, sql.indexOf('$$;', start) + 3);
};

const latest = files.filter((f) => definition(f)).at(-1);

describe('the Ask-Jebat daily quota keeps the second-factor gate', () => {
  test('the last definition refuses a session that owes a code before it counts the turn', () => {
    expect(latest).toBeDefined();
    const body = definition(latest!);
    expect(body).not.toBeNull();
    expect(body).toContain('if uid is null or not private.mfa_ok() then');
    expect(body!.indexOf('private.mfa_ok()')).toBeLessThan(body!.indexOf('insert into public.ai_usage'));
    expect(body).toContain('return -1;');
  });

  test('it stays a definer function on a fixed search path that only signed-in users may call', () => {
    const body = definition(latest!);
    expect(body).toContain('security definer');
    expect(body).toContain("set search_path = ''");
  });

  test('the refusal is the same answer as having no session at all', () => {
    const body = definition(latest!);
    const gate = body!.slice(body!.indexOf('if uid is null or not private.mfa_ok() then'), body!.indexOf('end if;'));
    expect(gate).toContain('return -1;');
  });
});
