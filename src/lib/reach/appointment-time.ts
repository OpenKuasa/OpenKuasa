/**
 * The hour an appointment form shows and the hour it reads back.
 *
 * The appointment table, the calendar and the dashboard print their times on the
 * Kuala Lumpur clock, but a `<input type="datetime-local">` hands back wall-clock
 * text with no zone, and `new Date(text)` reads that text on the browser's clock.
 * On a browser set to another zone the two disagree: 09:00 typed in London is
 * saved as 09:00Z and the table, printing Kuala Lumpur time, then reads 5:00 pm.
 * These two functions read and write the text on the Malaysian clock, so the hour
 * typed is the hour shown, whatever the browser is set to.
 */

/** Malaysia keeps one offset all year: UTC+8, no daylight saving. */
const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

const WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** `2026-10-14T09:00` on the Malaysian clock, as the instant it names; null when it is not a time on a clock. */
export function fromMalaysiaWallClock(value: string): string | null {
  const match = WALL_CLOCK.exec(value.trim());
  if (!match) return null;
  const [, day, hour, minute, second = '00'] = match;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  const at = new Date(`${day}T${hour}:${minute}:${second}+08:00`);
  if (Number.isNaN(at.getTime())) return null;
  // A day that does not exist rolls over instead of failing (31 February becomes 3 March), so the text has to come
  // back as it went in.
  if (toMalaysiaWallClock(at.toISOString()) !== `${day}T${hour}:${minute}`) return null;
  return at.toISOString();
}

/** An instant as the `YYYY-MM-DDTHH:mm` a datetime-local input shows, on the Malaysian clock. */
export function toMalaysiaWallClock(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Date(at.getTime() + MALAYSIA_OFFSET_MS).toISOString().slice(0, 16);
}
