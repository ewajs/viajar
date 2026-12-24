import { describe, expect, it } from 'vitest';
import { addDays, isDate, monthOf, nightsBetween, weekdayOf } from './dates.ts';

describe('dates', () => {
  it('cross months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(nightsBetween('2026-02-27', '2026-03-02')).toBe(3);
    expect(nightsBetween('2026-03-02', '2026-02-27')).toBe(0);
  });
  it('know the month and the weekday', () => {
    expect(monthOf('2026-01-05')).toBe(0);
    expect(weekdayOf('2026-01-05')).toBe(1);
  });
  it('refuse days that don’t exist', () => {
    expect(isDate('2026-02-31')).toBe(false);
    expect(isDate('2026-2-3')).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
  });
});
