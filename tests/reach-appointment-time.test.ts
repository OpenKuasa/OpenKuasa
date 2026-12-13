import { describe, expect, it } from 'vitest';
import { fromMalaysiaWallClock, toMalaysiaWallClock } from '@/lib/reach/appointment-time';

/**
 * The appointment screens print their times on the Kuala Lumpur clock, and the
 * form that books one reads a `<input type="datetime-local">`, which hands back
 * wall-clock text with no zone. These expectations fix that text to the
 * Malaysian clock whatever zone the browser or the test process runs in.
 */
describe('fromMalaysiaWallClock', () => {
  it('reads the hour typed as the hour in Malaysia', () => {
    expect(fromMalaysiaWallClock('2026-10-14T09:00')).toBe('2026-10-14T01:00:00.000Z');
  });

  it('keeps the Malaysian day on a late pick', () => {
    expect(fromMalaysiaWallClock('2026-10-14T23:30')).toBe('2026-10-14T15:30:00.000Z');
  });

  it('puts a pick just after midnight on the Malaysian day it belongs to', () => {
    expect(fromMalaysiaWallClock('2026-10-15T00:30')).toBe('2026-10-14T16:30:00.000Z');
  });

  it('keeps the seconds when the input carries them', () => {
    expect(fromMalaysiaWallClock('2026-10-14T09:05:30')).toBe('2026-10-14T01:05:30.000Z');
  });

  it.each(['', '   ', 'tomorrow', '2026-10-14', '14/10/2026 09:00', '2026-10-14T24:00'])(
    'answers null for %j, which is not a time on a clock',
    (value) => {
      expect(fromMalaysiaWallClock(value)).toBeNull();
    },
  );

  it('answers null for a day that does not exist, rather than rolling it over', () => {
    expect(fromMalaysiaWallClock('2026-02-31T09:00')).toBeNull();
  });
});

describe('toMalaysiaWallClock', () => {
  it('shows the Malaysian hour in the edit box, not the UTC one', () => {
    expect(toMalaysiaWallClock('2026-10-14T01:00:00.000Z')).toBe('2026-10-14T09:00');
  });

  it('keeps the Malaysian day on a late instant', () => {
    expect(toMalaysiaWallClock('2026-10-14T15:30:00.000Z')).toBe('2026-10-14T23:30');
  });

  it('moves to the next Malaysian day at 16:00 UTC', () => {
    expect(toMalaysiaWallClock('2026-10-14T16:30:00.000Z')).toBe('2026-10-15T00:30');
  });

  it('returns the instant unchanged through the two, so an edit saves the time it showed', () => {
    const instants = [
      '2026-10-14T01:00:00.000Z',
      '2026-10-14T15:30:00.000Z',
      '2026-12-31T16:00:00.000Z',
      '2027-01-01T00:00:00.000Z',
    ];
    for (const instant of instants) {
      expect(fromMalaysiaWallClock(toMalaysiaWallClock(instant))).toBe(instant);
    }
  });

  it('answers empty text for a value that is not an instant', () => {
    expect(toMalaysiaWallClock('not a date')).toBe('');
  });
});
