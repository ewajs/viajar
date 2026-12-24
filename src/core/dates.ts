/** Days as text (`YYYY-MM-DD`), worked out in UTC so no time zone can shift them. */
const DAY = 86_400_000;
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number): string =>
  new Date(ms(date) + days * DAY).toISOString().slice(0, 10);

/** Nights between two days; 0 when the second isn't later. */
export const nightsBetween = (start: string, end: string): number =>
  Math.max(0, Math.round((ms(end) - ms(start)) / DAY)) || 0;

/** 0 (January) to 11. */
export const monthOf = (date: string): number => Number(date.slice(5, 7)) - 1;

/** 0 (Sunday) to 6. */
export const weekdayOf = (date: string): number => new Date(ms(date)).getUTCDay();

/** Whether it's a real day written as `YYYY-MM-DD`. */
export const isDate = (text: unknown): text is string =>
  typeof text === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  !Number.isNaN(ms(text)) &&
  addDays(text, 0) === text;
