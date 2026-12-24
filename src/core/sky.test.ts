import { describe, expect, it } from 'vitest';
import { isDarkNight, moonOn, sunOn } from './sky.ts';

describe('moonOn', () => {
  it('knows full and new moons', () => {
    // Full on 3 March 2026 (a total lunar eclipse); new on 12 August 2026 (a solar one).
    expect(moonOn('2026-03-02').lit).toBeGreaterThan(0.97);
    expect(moonOn('2026-08-12').lit).toBeLessThan(0.03);
    expect(isDarkNight('2026-08-12')).toBe(true);
  });
});

describe('sunOn', () => {
  it('agrees with almanacs to a few minutes', () => {
    // Buenos Aires, 21 December: 5:37 and 20:06. 21 June: 8:00 and 17:50.
    const summer = sunOn('2026-12-21', [-34.6, -58.4])!;
    expect(summer.rise).toBeCloseTo(5.62, 0.8);
    expect(summer.set).toBeCloseTo(20.1, 0.8);
    const winter = sunOn('2026-06-21', [-34.6, -58.4])!;
    expect(winter.rise).toBeCloseTo(8, 0.8);
    expect(winter.set).toBeCloseTo(17.83, 0.8);
  });
});
