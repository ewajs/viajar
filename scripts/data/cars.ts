/** Reads data/cars.yaml, checked, as the app wants it. */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { rangeOf, type CarModel } from '../../src/core/car.ts';

const FUELS = ['gasoline', 'diesel', 'hybrid'];
const file = new URL('../../data/cars.yaml', import.meta.url);

/** Every car. Throws with the whole list of problems when there are any. */
export function readCars(text = readFileSync(file, 'utf8')): CarModel[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const cars = (parse(text) as Record<string, unknown>[]).map((raw): CarModel => {
    const { id, brand, model, version, tested, fuel, tank, consumption, source } = raw;
    const bad = (what: string) => problems.push(`${String(id)}: ${what}`);
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) bad('id must be a slug');
    if (seen.has(String(id))) bad('repeated');
    seen.add(String(id));
    for (const [name, value] of Object.entries({ brand, model, version }))
      if (typeof value !== 'string' || !value) bad(`${name} must be text`);
    if (!FUELS.includes(String(fuel))) bad(`fuel must be one of ${FUELS.join(', ')}`);
    if (!(Number(tested) >= 2005 && Number(tested) <= 2100)) bad('tested must be a year');
    if (!URL.canParse(String(source))) bad('source must be a link');
    // The fastest it was measured at: the slower figures flatter it.
    const [speed, litres] = Object.entries((consumption ?? {}) as Record<string, number>)
      .map(([at, l]) => [Number(at), l] as const)
      .filter(([at]) => at >= 110)
      .reduce((a, b) => (b[0] > a[0] ? b : a), [0, NaN]);
    if (!speed) bad('consumption needs a figure at 110 km/h or more');
    const car = {
      id,
      brand,
      model,
      version,
      fuel,
      tank,
      speed,
      consumption: litres,
      source,
    } as CarModel;
    const range = rangeOf(car);
    if (!(range >= 300 && range <= 1300)) bad(`${range} km on a tank can't be right`);
    return car;
  });
  if (problems.length)
    throw new Error(`data/cars.yaml has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return cars;
}
