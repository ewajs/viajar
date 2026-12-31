import { describe, expect, it } from 'vitest';
import { correctClimate, type RawClimate, type Station } from './correct.ts';
import { readStation } from './normals.ts';

const twelve = (x: number) => Array.from({ length: 12 }, () => x);
const model = (pos: [number, number], height: number, wet: number[]): RawClimate => ({
  pos,
  height,
  high: twelve(20),
  low: twelve(8),
  wetDays: wet,
});
const station: Station = {
  name: 'TOWN AERO',
  pos: [-31, -64],
  height: 400,
  high: twelve(21),
  low: twelve(6),
  wetDays: twelve(6),
};

describe('correctClimate', () => {
  const summer = [20, 18, 12, 6, 2, 1, 1, 1, 4, 10, 14, 19];
  const fixed = correctClimate(
    {
      town: model([-31.05, -64], 420, twelve(12)),
      village: model([-31.3, -64.1], 450, twelve(10)),
      summit: model([-31.1, -64.2], 2600, summer),
      faraway: model([-40, -70], 400, twelve(9)),
    },
    [station],
  );
  it('takes the model to what the station next to it measures', () => {
    expect(fixed.town).toMatchObject({ high: twelve(21), low: twelve(6), wetDays: twelve(6) });
    // Half the days there, so half here; the degrees by the same difference.
    expect(fixed.village).toMatchObject({ high: twelve(21), low: twelve(6), wetDays: twelve(5) });
  });
  it('gives no number where no station resembles it, only the wettest and driest months', () => {
    expect(fixed.summit!.high).toEqual(twelve(20));
    expect(fixed.summit!.wetDays[0]).toBe('more');
    expect(fixed.summit!.wetDays[6]).toBe('less');
    expect(fixed.faraway!.wetDays).toEqual(twelve(0).map(() => null));
  });
});

it('reads a station’s sheet', () => {
  const months = (x: number) => twelve(x).join(',');
  const sheet = [
    'Station_Name,SALTA AERO,,',
    'WMO_Number,Latitude,Longitude,Station_Height',
    '87047,24|50|39|S,65|28|32|W,1221',
    `87047,1,Sum,4,${months(50)},600`,
    `87047,2,Count,5,${months(7)},84`,
    `87047,3,Mean,1,${months(25)},25`,
    `87047,4,Mean,1,${twelve(9)
      .map((x, i) => (i ? x : ''))
      .join(',')},9`,
  ].join('\n');
  // The lows lack a month, so they're left out.
  expect(readStation(sheet)).toEqual({
    name: 'SALTA AERO',
    pos: [-24.8442, -65.4756],
    height: 1221,
    wetDays: twelve(7),
    high: twelve(25),
  });
});
