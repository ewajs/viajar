import { describe, expect, it } from 'vitest';
import { consumptionOf, NEW_CAR, rangeOf } from '../../src/core/car.ts';
import { readCars } from './cars.ts';

describe('the car library', () => {
  it('has the car the app starts with, at its standard range', () => {
    const car = readCars().find((c) => c.id === NEW_CAR.model)!;
    expect(rangeOf(car)).toBe(NEW_CAR.range);
  });

  it('goes by the fastest speed, and says what’s wrong with an entry', () => {
    const entry = (consumption: string) =>
      `- { id: a, brand: B, model: C, version: D, tested: 2020, fuel: diesel, tank: 50, consumption: ${consumption}, source: 'https://example.com/' }`;
    expect(readCars(entry('{ 100: 5, 130: 8, town: 9 }'))[0]).toMatchObject({
      speed: 130,
      consumption: 8,
    });
    expect(() => readCars(entry('{ 100: 5, town: 9 }'))).toThrow('110 km/h or more');
  });

  it('takes the consumption from the range one says one gets', () => {
    const car = readCars().find((c) => c.id === NEW_CAR.model)!;
    expect(consumptionOf(NEW_CAR, car)).toBe(car.consumption);
    expect(consumptionOf({ ...NEW_CAR, range: 500 }, car)).toBe(8.6);
    expect(consumptionOf({ ...NEW_CAR, model: null }, undefined)).toBeNull();
  });
});
