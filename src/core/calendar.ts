/** Days as an iCalendar file (RFC 5545), which every calendar opens. */
export interface CalendarEntry {
  /** First day, and the day after the last, `YYYY-MM-DD`. */
  readonly start: string;
  readonly end: string;
  readonly title: string;
}

/** Commas, semicolons and backslashes mean something in the format. */
const escape = (text: string) => text.replaceAll(/[\\,;]/g, '\\$&').replaceAll('\n', '\\n');
const compact = (date: string) => date.replaceAll('-', '');

/**
 * @param id Names the entries, so importing the same trip again updates instead of repeating.
 * @param now When the file is made.
 */
export function calendarFile(id: string, entries: readonly CalendarEntry[], now: Date): string {
  const stamp = now.toISOString().replaceAll(/[-:]|\.\d+/g, '');
  const events = entries.flatMap((entry, i) => [
    'BEGIN:VEVENT',
    `UID:${id}-${i}@viajar`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(entry.start)}`,
    `DTEND;VALUE=DATE:${compact(entry.end)}`,
    `SUMMARY:${escape(entry.title)}`,
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ]);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Viajar//ES',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
