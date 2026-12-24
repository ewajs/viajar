/** Lower case and without accents, so "valle fertil" finds Valle Fértil. */
export const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Whether every word looked for starts a word of some of the texts. */
export function matches(search: string, ...texts: readonly string[]): boolean {
  const words = plain(texts.join(' ')).split(/[^a-z0-9]+/);
  return plain(search)
    .split(/[^a-z0-9]+/)
    .every((wanted) => words.some((word) => word.startsWith(wanted)));
}
