import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contentOf } from '../core/together.ts';
import { NEW_BUDGET } from '../core/notebook.ts';
import { QUERY, WORLD } from '../core/planner/testing.ts';
import type { SharedTrip } from '../core/share.ts';
import { currentTrip, INITIAL, readState, reduce, type Action, type State } from '../core/state.ts';
import type { Push, Stored } from '../core/wire.ts';
import { lock, newSecret, Server, sync, unlock, type Shelf } from './together.ts';

const trip: SharedTrip = contentOf({
  name: 'Sierras',
  query: QUERY,
  plan: { stops: [{ id: 'hills', nights: 3, trips: [['pond']], via: [] }], homeVia: [] },
  loved: ['pond'],
  notes: {},
  budget: NEW_BUDGET,
});

/** What server/trips.ts does, in memory. */
let kept: Map<string, Stored>;
let online: boolean;
/** Runs once, just before the next change gets there. */
let before: (() => Promise<unknown>) | null;
const respond = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

beforeEach(() => {
  [kept, online, before] = [new Map(), true, null];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!online) throw new TypeError('offline');
    const { pathname, searchParams } = new URL(url);
    if (init.method !== 'PUT') {
      const now = kept.get(pathname);
      if (!now) return respond(404);
      return now.version === Number(searchParams.get('after')) ? respond(204) : respond(200, now);
    }
    const meanwhile = before;
    before = null;
    await meanwhile?.();
    const now = kept.get(pathname);
    const { base, data } = JSON.parse(init.body as string) as Push;
    if (base && !now) return respond(404);
    if (base !== (now?.version ?? 0)) return respond(409, now);
    kept.set(pathname, { version: base + 1, data });
    return respond(200, { version: base + 1 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const server = new Server('https://x.test');
const secret = newSecret();

/** Someone with the app open on the trip. */
function person(start: SharedTrip, version = 0) {
  let state: State = INITIAL;
  const act = (action: Action) => void (state = reduce(state, action));
  const together = { secret, version, base: start };
  act({ type: 'add-trip', id: 'a', now: 1, trip: { ...start, together } });
  const shelf: Shelf = {
    trip: (id) => state.trips.find((x) => x.id === id),
    world: () => WORLD,
    received: (id, received) => act({ type: 'receive', id, now: 2, ...received }),
    sent: (id, v, base) =>
      act({ type: 'set-together', id, together: { secret, version: v, base } }),
  };
  return {
    act,
    sync: () => sync(server, shelf, 'a'),
    /** Closing the app and opening it again. */
    reopen: () => void (state = readState(JSON.parse(JSON.stringify(state)))),
    get trip() {
      return currentTrip(state)!;
    },
    rename: (name: string) => act({ type: 'rename-trip', id: 'a', name }),
    love: (place: string) => act({ type: 'toggle-loved', place }),
  };
}

/** One starts and the other comes in through the link. */
async function two() {
  const ana = person(trip);
  expect(await ana.sync()).toBe('synced');
  const stored = (await server.get(secret)) as Stored;
  const beto = person((await unlock(secret, stored.data))!, stored.version);
  return { ana, beto };
}

describe('the lock', () => {
  it('opens with the secret and with nothing else', async () => {
    const data = await lock(secret, trip);
    expect(await unlock(secret, data)).toEqual(trip);
    expect(await unlock(newSecret(), data)).toBeNull();
    expect(await unlock(secret, `${data.slice(0, -4)}AAAA`)).toBeNull();
  });
  it('gives nothing away to the server', async () => {
    await two();
    const seen = JSON.stringify([...kept]);
    expect(seen).not.toContain(secret);
    expect(seen).not.toContain('Sierras');
  });
});

describe('planning together', () => {
  it('takes each one’s changes to the other', async () => {
    const { ana, beto } = await two();
    ana.rename('Nuestro viaje');
    beto.love('dome');
    await ana.sync();
    await beto.sync();
    await ana.sync();
    expect(beto.trip).toMatchObject({ name: 'Nuestro viaje', loved: ['pond', 'dome'] });
    expect(contentOf(ana.trip)).toEqual(contentOf(beto.trip));
  });
  it('waits without signal, even if the app is closed meanwhile', async () => {
    const { ana, beto } = await two();
    online = false;
    beto.love('dome');
    expect(await beto.sync()).toBe('waiting');
    beto.reopen();
    online = true;
    ana.rename('Nuestro viaje');
    await ana.sync();
    expect(await beto.sync()).toBe('synced');
    await ana.sync();
    expect(ana.trip).toMatchObject({ name: 'Nuestro viaje', loved: ['pond', 'dome'] });
  });
  it('merges when somebody else gets there first', async () => {
    const { ana, beto } = await two();
    ana.rename('De Ana');
    beto.love('dome');
    before = ana.sync;
    expect(await beto.sync()).toBe('synced');
    expect(beto.trip).toMatchObject({ name: 'De Ana', loved: ['pond', 'dome'] });
  });
  it('keeps what’s changed while it’s being sent', async () => {
    const { ana, beto } = await two();
    ana.love('dome');
    before = async () => ana.rename('A último momento');
    expect(await ana.sync()).toBe('synced');
    await beto.sync();
    expect(beto.trip).toMatchObject({ name: 'A último momento', loved: ['pond', 'dome'] });
  });
  it('starts it again if the server forgot it', async () => {
    const { ana, beto } = await two();
    kept.clear();
    expect(await ana.sync()).toBe('synced');
    beto.love('dome');
    expect(await beto.sync()).toBe('synced');
    await ana.sync();
    expect(ana.trip.loved).toEqual(['pond', 'dome']);
  });
  it('doesn’t touch a trip with places it doesn’t know', async () => {
    const { ana, beto } = await two();
    const newer = { ...trip, loved: ['pond', 'somewhere-new'] };
    const [path] = kept.keys();
    kept.set(path!, { version: 2, data: await lock(secret, newer) });
    ana.rename('Vieja');
    expect(await ana.sync()).toBe('old');
    expect(await unlock(secret, kept.get(path!)!.data)).toEqual(newer);
    expect(beto.trip.name).toBe('Sierras');
  });
  it('stops when asked, and keeps the trip', async () => {
    const { ana, beto } = await two();
    ana.act({ type: 'set-together', id: 'a', together: null });
    ana.rename('Solo mío');
    await ana.sync();
    await beto.sync();
    expect(ana.trip).toMatchObject({ name: 'Solo mío' });
    expect(ana.trip).not.toHaveProperty('together');
    expect(beto.trip.name).toBe('Sierras');
  });
});
