import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import worker from './index.ts';
import { forgetOld, KEPT_DAYS, type Env } from './trips.ts';

/** Cloudflare's own database and limiter, running here: nothing goes out. */
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env & Record<string, unknown>>>>;
const here = (file: string) => join(import.meta.dirname, file);
let env: Env;

beforeAll(async () => {
  proxy = await getPlatformProxy({ configPath: here('wrangler.jsonc'), persist: false });
  for (const file of readdirSync(here('migrations')).toSorted())
    await proxy.env.DB.prepare(readFileSync(here(`migrations/${file}`), 'utf8')).run();
}, 60_000);
afterAll(() => proxy?.dispose());
beforeEach(async () => {
  const free = { limit: async () => ({ success: true }) } as unknown as RateLimit;
  env = { DB: proxy.env.DB, ORIGINS: proxy.env.ORIGINS, REQUESTS: free, NEW_TRIPS: free };
  await env.DB.prepare('DELETE FROM trips').run();
});

const ID = 'abcdefghijklmnopqrstu_';
const call = async (method: string, path = ID, body?: unknown, headers = {}) => {
  const text = JSON.stringify(body);
  const request = new Request(`https://x.test/v1/trips/${path}`, {
    method,
    headers: { ...(text && { 'content-length': `${text.length}` }), ...headers },
    ...(text && { body: text }),
  });
  const response = await worker.fetch(request as never, env);
  const answer = await response.text();
  return { status: response.status, body: answer && (JSON.parse(answer) as unknown), response };
};
const put = (base: number, data: string) => call('PUT', ID, { base, data });

describe('a trip planned together', () => {
  it('is kept, read back and changed', async () => {
    expect(await call('GET')).toMatchObject({ status: 404 });
    expect(await put(0, 'one')).toMatchObject({ status: 200, body: { version: 1 } });
    expect(await put(1, 'two')).toMatchObject({ status: 200, body: { version: 2 } });
    expect(await call('GET')).toMatchObject({ status: 200, body: { version: 2, data: 'two' } });
    expect(await call('GET', `${ID}?after=1`)).toMatchObject({ status: 200 });
    expect(await call('GET', `${ID}?after=2`)).toMatchObject({ status: 204, body: '' });
  });
  it('says so when somebody was first, and with what', async () => {
    await put(0, 'one');
    await put(1, 'hers');
    const late = { status: 409, body: { version: 2, data: 'hers' } };
    expect(await put(1, 'his')).toMatchObject(late);
    expect(await put(0, 'his')).toMatchObject(late);
  });
  it('lets only one of two at once through', async () => {
    await put(0, 'one');
    const both = await Promise.all([put(1, 'a'), put(1, 'b')]);
    expect(both.map((x) => x.status).toSorted()).toEqual([200, 409]);
  });
  it('doesn’t invent a trip that’s gone', async () => {
    expect(await put(3, 'x')).toMatchObject({ status: 404 });
  });
  it('is forgotten when nobody opens it for a long time', async () => {
    await put(0, 'one');
    const days = (n: number) => Date.now() + n * 86_400_000;
    await forgetOld(env.DB, days(KEPT_DAYS - 1));
    expect(await call('GET')).toMatchObject({ status: 200 });
    await forgetOld(env.DB, days(KEPT_DAYS + 1));
    expect(await call('GET')).toMatchObject({ status: 404 });
  });
});

describe('places we don’t have', () => {
  const miss = (place: string, method = 'POST') =>
    worker.fetch(new Request(`https://x.test/v1/misses/${place}`, { method }) as never, env);
  it('are counted by their id and nothing else', async () => {
    const place = 'ChIJjwP7ArU0LZQRC9RrZaJoNOQ';
    expect((await miss(place)).status).toBe(204);
    await miss(place);
    const { results } = await env.DB.prepare('SELECT * FROM misses').run();
    expect(results).toEqual([{ place, times: 2, last: Math.floor(Date.now() / 86_400_000) }]);
    expect((await miss(place, 'GET')).status).toBe(405);
    expect((await miss('short')).status).toBe(404);
  });
});

describe('the door', () => {
  it('refuses what isn’t a trip', async () => {
    expect(await call('GET', 'short')).toMatchObject({ status: 404 });
    expect(await call('DELETE')).toMatchObject({ status: 405 });
    expect(await call('PUT', ID, { base: 0 })).toMatchObject({ status: 400 });
    expect(await put(0, '<script>')).toMatchObject({ status: 400 });
    expect(await put(0, 'a'.repeat(200_000))).toMatchObject({ status: 413 });
  });
  it('slows down whoever asks too much', async () => {
    const never = { limit: async () => ({ success: false }) } as unknown as RateLimit;
    env = { ...env, NEW_TRIPS: never };
    expect(await put(0, 'one')).toMatchObject({ status: 429 });
    env = { ...env, REQUESTS: never };
    expect(await call('GET')).toMatchObject({ status: 429 });
  });
  it('only answers pages of ours', async () => {
    const from = async (origin: string) =>
      (await call('OPTIONS', ID, undefined, { origin })).response.headers.get(
        'access-control-allow-origin',
      );
    expect(await from('https://ezequielwajs.com')).toBe('https://ezequielwajs.com');
    expect(await from('https://example.com')).toBeNull();
  });
});
