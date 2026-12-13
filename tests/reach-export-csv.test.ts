import { describe, expect, it } from 'vitest';
import { leadsCsvFileName, leadsToCsv } from '@/lib/reach/csv';
import type { Lead } from '@/lib/reach/types';

const lead = (over: Partial<Lead>): Lead => ({
  id: 'l1',
  name: 'Test Lead',
  channel: 'whatsapp',
  stage: 'lead',
  source: 'test',
  created_at: '2026-10-01T00:00:00.000Z',
  promoted_contact_id: null,
  ...over,
});

describe('leadsToCsv', () => {
  it('emits the header row', () => {
    expect(leadsToCsv([])).toBe('id,name,channel,stage,source,created_at');
  });

  it('wraps and escapes cells with commas, quotes and newlines', () => {
    const csv = leadsToCsv([lead({ name: 'Ann, "the\nboss"' })]);
    expect(csv.split('\r\n')[1]).toBe(
      'l1,"Ann, ""the\nboss""",whatsapp,lead,test,2026-10-01T00:00:00.000Z',
    );
  });

  it('neutralises a leading formula character', () => {
    const csv = leadsToCsv([lead({ name: '=1+2' })]);
    expect(csv.split('\r\n')[1].split(',')[1]).toBe("'=1+2");
  });

  it('prefixes then quote-wraps a dangerous cell that also has a comma', () => {
    const csv = leadsToCsv([lead({ name: '@x,y' })]);
    expect(csv.split('\r\n')[1]).toContain(`,"'@x,y",`);
  });

  it('renders an empty source as an empty field', () => {
    const csv = leadsToCsv([lead({ source: null as unknown as string })]);
    expect(csv.split('\r\n')[1]).toBe('l1,Test Lead,whatsapp,lead,,2026-10-01T00:00:00.000Z');
  });
});

/*
 * The file a person downloads is named for the day they are on. Malaysia is UTC+8 all year, so the UTC date is
 * still yesterday until 08:00 there: an export made at 07:00 would carry the day before, and one made just after
 * midnight would carry the day it was not. The CRM's contacts export names its file by the Malaysian day.
 */
describe('leadsCsvFileName', () => {
  it('names the file for the day after midnight, when UTC is still yesterday', () => {
    // 13 December 2026, 01:00 in Kuala Lumpur is 12 December, 17:00 in UTC.
    expect(leadsCsvFileName('7d', new Date('2026-12-12T17:00:00Z'))).toBe('leads-7d-2026-12-13.csv');
  });

  it('names it for the day it still is just before midnight in Malaysia', () => {
    // 23:59 in Kuala Lumpur on the 12th is 15:59 in UTC.
    expect(leadsCsvFileName('30d', new Date('2026-12-12T15:59:00Z'))).toBe('leads-30d-2026-12-12.csv');
  });

  it('carries the range it was asked for', () => {
    expect(leadsCsvFileName('90d', new Date('2026-12-13T00:30:00Z'))).toBe('leads-90d-2026-12-13.csv');
  });
});
