import { describe, expect, it } from 'vitest';
import { isMapLink, mapLinksIn, piecesOf, readMapLink, shortLink } from './map-links.ts';

const LONG =
  'https://www.google.com/maps/place/Hoster%C3%ADa+Los+%C3%81lamos/@-31.9,-64.8,17z/data=!3m1!4b1!4m9!3m8!1s0x465f:0x1c16!5m2!4m1!1i2!8m2!3d-31.9101!4d-64.8202!16s%2Fg%2F11dy?entry=tts';

describe('map links', () => {
  it('finds them among other words', () => {
    expect(piecesOf('Los Álamos: https://maps.app.goo.gl/AbCd1234xyz?g_st=ic, preguntar')).toEqual([
      { text: 'Los Álamos: ' },
      { url: 'https://maps.app.goo.gl/AbCd1234xyz?g_st=ic', kind: 'map' },
      { text: ', preguntar' },
    ]);
    expect(piecesOf('https://booking.com/x')).toEqual([
      { url: 'https://booking.com/x', kind: 'web' },
    ]);
    expect(piecesOf('sin link')).toEqual([{ text: 'sin link' }]);
    expect(mapLinksIn(undefined)).toEqual([]);
  });
  it('knows Google’s and nobody else’s', () => {
    for (const url of [
      LONG,
      'https://maps.app.goo.gl/AbCd1234',
      'https://goo.gl/maps/AbCd1234',
      'https://www.google.com.ar/maps?q=-31.4,-64.2',
      'https://maps.google.com/?q=Los+Alamos',
    ])
      expect(isMapLink(url), url).toBe(true);
    for (const url of [
      'https://google.com/search?q=maps',
      'https://evil.test/https://maps.app.goo.gl/AbCd',
      'https://maps.google.com.evil.test/',
      'https://www.google.com/mapsx',
    ])
      expect(isMapLink(url), url).toBe(false);
  });
  it('reads the name and the point, not the camera’s', () => {
    expect(readMapLink(LONG)).toEqual({ name: 'Hostería Los Álamos', pos: [-31.9101, -64.8202] });
    expect(
      readMapLink('https://maps.google.com/?q=Los+Alamos,+Ruta+5,+C%C3%B3rdoba&ftid=0x1'),
    ).toEqual({ name: 'Los Alamos', pos: null });
    expect(readMapLink('https://www.google.com/maps?q=-31.42,-64.18')).toEqual({
      name: null,
      pos: [-31.42, -64.18],
    });
    expect(
      readMapLink(
        'https://www.google.com/maps/place/31%C2%B025\'12.0"S+64%C2%B011/data=!3d-31.42!4d-64.18',
      ),
    ).toEqual({ name: null, pos: [-31.42, -64.18] });
    expect(readMapLink('https://www.google.com/maps/place/%E0%A4%A')).toEqual({
      name: null,
      pos: null,
    });
  });
  it('drops from a short link what sharing adds', () => {
    expect(shortLink('https://maps.app.goo.gl/AbCd1234xyz?g_st=ic')).toBe(
      'https://maps.app.goo.gl/AbCd1234xyz',
    );
    expect(shortLink(LONG)).toBeNull();
  });
});
