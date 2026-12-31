import { afterEach, expect, it, vi } from 'vitest';
import { openLink } from './links.ts';

const asked: string[] = [];
const going = (routes: Record<string, string>) =>
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const to = routes[url];
    return new Response(null, { status: to ? 302 : 404, headers: to ? { location: to } : {} });
  });
afterEach(() => {
  vi.unstubAllGlobals();
  asked.length = 0;
});

const [A, B] = ['https://maps.app.goo.gl/AAAA', 'https://goo.gl/maps/BBBB'];
const PLACE = 'https://www.google.com/maps/place/Los+Alamos/data=!3d-31!4d-64';

it('says where a short link goes, through another if need be', async () => {
  going({ [B]: A, [A]: PLACE });
  expect(await openLink(`${B}?g_st=ic`)).toEqual({ status: 200, body: { url: PLACE } });
});
it('goes nowhere else', async () => {
  going({ [A]: 'https://example.com/' });
  expect(await openLink(A)).toEqual({ status: 404 });
  expect(await openLink('https://example.com/')).toEqual({ status: 404 });
  expect(await openLink(PLACE)).toEqual({ status: 404 });
  expect(asked).toEqual([A]);
});
it('gives up on a circle', async () => {
  going({ [A]: B, [B]: A });
  expect(await openLink(A)).toEqual({ status: 404 });
});
