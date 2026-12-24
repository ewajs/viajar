import { describe, expect, it } from 'vitest';
import {
  RELOAD_GAP_MS,
  reloadAllowed,
  UPDATE_IDLE_MS,
  updateNow,
  type UpdateMoment,
} from './updates.ts';

/** A waiting update, on screen, nothing under way, just touched. */
const touched: UpdateMoment = {
  pending: true,
  visible: true,
  busy: false,
  idleMs: 0,
  returned: false,
};

describe('updateNow', () => {
  it('applies when the page comes back on screen', () => {
    expect(updateNow({ ...touched, returned: true })).toBe(true);
  });

  it('applies after a minute without input, not before', () => {
    expect(updateNow(touched)).toBe(false);
    expect(updateNow({ ...touched, idleMs: UPDATE_IDLE_MS - 1 })).toBe(false);
    expect(updateNow({ ...touched, idleMs: UPDATE_IDLE_MS })).toBe(true);
  });

  it('waits for a new version first', () => {
    expect(updateNow({ ...touched, pending: false, returned: true })).toBe(false);
    expect(updateNow({ ...touched, pending: false, idleMs: UPDATE_IDLE_MS })).toBe(false);
  });

  it('never applies off screen', () => {
    expect(updateNow({ ...touched, visible: false, idleMs: UPDATE_IDLE_MS })).toBe(false);
  });

  it('never interrupts something under way, even on coming back', () => {
    expect(updateNow({ ...touched, busy: true, idleMs: UPDATE_IDLE_MS })).toBe(false);
    expect(updateNow({ ...touched, busy: true, returned: true })).toBe(false);
  });
});

describe('reloadAllowed', () => {
  const now = Date.UTC(2026, 10, 28, 12);

  it('allows the first reload', () => {
    expect(reloadAllowed(null, now)).toBe(true);
  });

  it('allows one reload per gap', () => {
    expect(reloadAllowed(now - RELOAD_GAP_MS + 1, now)).toBe(false);
    expect(reloadAllowed(now - RELOAD_GAP_MS, now)).toBe(true);
  });

  it('isn’t held off by a clock set back', () => {
    expect(reloadAllowed(now + 60_000, now)).toBe(true);
  });
});
