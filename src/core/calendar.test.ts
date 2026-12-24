import { expect, it } from 'vitest';
import { calendarFile } from './calendar.ts';

it('writes all-day events, ending the day after', () => {
  const file = calendarFile(
    'abc',
    [{ start: '2026-01-05', end: '2026-01-08', title: 'Sierras, ríos' }],
    new Date('2026-01-01T10:20:30.456Z'),
  );
  expect(file).toContain('DTSTART;VALUE=DATE:20260105\r\nDTEND;VALUE=DATE:20260108');
  expect(file).toContain('SUMMARY:Sierras\\, ríos');
  expect(file).toContain('DTSTAMP:20260101T102030Z');
});
