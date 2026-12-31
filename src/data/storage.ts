import { INITIAL, readState, type State } from '../core/state.ts';

/** Shared origin: the name has to be ours alone. Never change it, or saved trips are lost. */
const KEY = 'viajar-v1';

/** What was saved on this device; the initial state when there's nothing or it can't be read. */
export function loadState(): State {
  try {
    const text = localStorage.getItem(KEY);
    return text ? readState(JSON.parse(text)) : INITIAL;
  } catch {
    return INITIAL;
  }
}

/** Saves; returns whether it could (private windows and full disks can't). */
export function saveState(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

const LINKS_KEY = 'viajar-links';
/** The oldest go first. */
const MAX_LINKS = 300;

/** Where Google's short links go, as it was found out before: they never change. */
export function loadLinks(): Map<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LINKS_KEY) ?? '[]');
    const pairs = (Array.isArray(saved) ? (saved as unknown[]) : []).filter(
      (x): x is [string, string] =>
        Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string'),
    );
    return new Map(pairs);
  } catch {
    return new Map();
  }
}
export function saveLinks(links: ReadonlyMap<string, string>): void {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify([...links].slice(-MAX_LINKS)));
  } catch {
    // They'll be asked for again.
  }
}

/** Calls back when another tab saves. */
export function onOtherTab(listener: (state: State) => void): void {
  addEventListener('storage', (event) => {
    if (event.key === KEY) listener(loadState());
  });
}
