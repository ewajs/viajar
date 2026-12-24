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

/** Calls back when another tab saves. */
export function onOtherTab(listener: (state: State) => void): void {
  addEventListener('storage', (event) => {
    if (event.key === KEY) listener(loadState());
  });
}
