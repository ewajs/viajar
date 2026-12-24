import { describe, expect, it } from 'vitest';
import { creditOf, plainText, type ExtMetadata } from './commons.ts';

const meta = (fields: Record<string, string>): ExtMetadata =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }]));

describe('plainText', () => {
  it('keeps what a reader sees', () => {
    expect(
      plainText('<a href="//commons.wikimedia.org/wiki/User:Ana" title="User:Ana">Ana Pérez</a>'),
    ).toBe('Ana Pérez');
    expect(
      plainText('<a href="#">Tom &amp; Jerry</a>\n from <b>R&#237;o&nbsp;Cuarto</b> &#x1F600;'),
    ).toBe('Tom & Jerry from Río Cuarto 😀');
    expect(plainText('<style>.a{color:red}</style><span>Foto</span> ( <i>CC</i> ) , hecha')).toBe(
      'Foto (CC), hecha',
    );
  });
});

describe('creditOf', () => {
  const by = {
    Artist: '<a href="x">Ana</a>',
    LicenseShortName: 'CC BY-SA 4.0',
    License: 'cc-by-sa-4.0',
  };

  it('credits the licences we can republish', () => {
    expect(
      creditOf(meta({ ...by, LicenseUrl: 'http://creativecommons.org/licenses/by-sa/4.0' })),
    ).toEqual({
      ok: true,
      author: 'Ana',
      licence: 'CC BY-SA 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    });
    for (const [name, code] of [
      ['CC BY 2.0', 'cc-by-2.0'],
      ['CC BY-SA 2.5 ar', 'cc-by-sa-2.5-ar'],
      ['CC BY 3.0 de', 'cc-by-3.0-de'],
      ['CC0', 'cc0'],
      ['Public domain', 'pd'],
    ])
      expect(
        creditOf(meta({ ...by, LicenseShortName: name ?? '', License: code ?? '' })).ok,
        name,
      ).toBe(true);
    // An old answer without the code: the name decides.
    expect(creditOf(meta({ Artist: 'Ana', LicenseShortName: 'CC BY 4.0' })).ok).toBe(true);
  });

  it('refuses the others', () => {
    for (const [name, code] of [
      ['CC BY-NC 2.0', 'cc-by-nc-2.0'],
      ['CC BY-NC-SA 4.0', 'cc-by-nc-sa-4.0'],
      ['CC BY-ND 2.0', 'cc-by-nd-2.0'],
      ['GFDL', 'gfdl'],
      ['FAL', 'fal'],
      ['Copyrighted free use', 'cc-by-sa-like'],
      ['', ''],
    ])
      expect(
        creditOf(meta({ ...by, LicenseShortName: name ?? '', License: code ?? '' })).ok,
        name,
      ).toBe(false);
  });

  it('needs an author, whole, unless the work is in the public domain', () => {
    expect(creditOf(meta({ ...by, Artist: '' }))).toMatchObject({ ok: false });
    expect(
      creditOf(meta({ ...by, Artist: '<a href="x">Pablo Nazareno Alvar…</a>' })),
    ).toMatchObject({
      ok: false,
    });
    expect(creditOf(meta({ LicenseShortName: 'CC0', License: 'cc0' }))).toEqual({
      ok: true,
      author: '',
      licence: 'CC0',
    });
  });
});
