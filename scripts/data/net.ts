/**
 * What the pipelines share: polite requests (one at a time, identified, backing off when
 * told to), and the files they read and write. See docs/guides/pipelines.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

/** Generic on purpose: this repository is public and the scripts run on anyone's machine. */
export const USER_AGENT = 'viajar-data/0.1 (open source trip planner build script)';
/** Wikimedia asks scripts for a contact, and gives those that have one twenty times the requests (ADR 0044). */
const WITH_CONTACT = USER_AGENT.replace('(', '(https://github.com/ewajs/viajar; ');
const agentFor = (url: string) =>
  /\.(wikimedia|wikipedia|wikidata)\.org$/.test(new URL(url).host) ? WITH_CONTACT : USER_AGENT;

export const root = new URL('../../', import.meta.url);
/** Raw answers and downloads, git-ignored: deleting it only costs fetching again. */
export const cache = new URL('.cache/', root);
/** What the scripts produce and the repository keeps. */
export const generated = new URL('data/generated/', root);

/** A server's refusal, with how long it asked us to wait when it said so. */
export class HttpError extends Error {
  readonly status: number;
  /** Seconds, from `Retry-After`. */
  readonly retryAfter: number | null;
  constructor(url: string, status: number, retryAfter: number | null, body: string) {
    super(`${status} from ${new URL(url).host}: ${body.trim().slice(0, 200) || 'no body'}`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** The longest we wait for one retry; a server asking for more is telling us to stop. */
const MAX_WAIT_S = 120;

/**
 * GET with our User-Agent. Retries on 429, 5xx and network errors, waiting what the server
 * asks or 2, 4, 8… seconds; gives up at once when it asks for more than two minutes (a spent
 * hourly or daily quota), so the caller can decide.
 * @throws HttpError for a status that isn't 2xx; whatever `fetch` threw after the last try.
 */
export async function get(url: string, tries = 6): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let failure: unknown;
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': agentFor(url) },
        signal: AbortSignal.timeout(60_000),
      });
      if (response.ok) return response;
      const seconds = Number(response.headers.get('retry-after'));
      const retryAfter = Number.isFinite(seconds) && seconds > 0 ? seconds : null;
      failure = new HttpError(url, response.status, retryAfter, await response.text());
      const temporary = response.status === 429 || response.status >= 500;
      if (!temporary || (retryAfter ?? 0) > MAX_WAIT_S) throw failure;
    } catch (error) {
      if (error instanceof HttpError && error === failure) throw error;
      failure = error;
    }
    if (attempt >= tries) throw failure;
    const retryAfter = failure instanceof HttpError ? failure.retryAfter : null;
    const wait = retryAfter ?? Math.min(2 ** attempt, MAX_WAIT_S);
    console.log(`  … ${describe(failure)}; trying again in ${wait} s`);
    await sleep(wait * 1000);
  }
}

export const describe = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A URL with its query, values encoded. */
export function withQuery(base: string, query: Record<string, string | number>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
  return url.href;
}

/** A JSON file's content, or `null` when it isn't there. */
export function readJson(file: URL): unknown {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

export function writeFile(file: URL, content: string | Uint8Array): void {
  mkdirSync(new URL('.', file), { recursive: true });
  writeFileSync(file, content);
}

/**
 * JSON for data/generated: a header, then one line per place, sorted by id. A place added or
 * changed is one line in a diff, and two branches adding different places merge.
 */
export function placesJson(header: Record<string, unknown>, places: Record<string, unknown>) {
  const lines = Object.keys(places)
    .sort()
    .map((id) => `    ${JSON.stringify(id)}: ${JSON.stringify(places[id])}`);
  const head = Object.entries(header).map(
    ([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`,
  );
  return [`{`, ...head, `  "places": {`, lines.join(',\n'), `  }`, `}`, ''].join('\n');
}

export { sleep };
