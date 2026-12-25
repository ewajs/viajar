/** What to say about fuel, the same wherever a drive is shown. */
import { css, html, nothing, type TemplateResult } from 'lit';
import type { DriveFuel, FuelGap } from '../core/planner/refuel.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, type Context } from './base.ts';
import { km, number, or } from './format.ts';
import { icon } from './icons.ts';

export const fuelStyles = css`
  .fuel-stop {
    min-height: 32px;
    border: 0;
    padding: 0;
    background: none;
    color: var(--color-accent-strong);
    font-weight: 600;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .badge.bad {
    background: var(--color-danger-soft);
    color: var(--color-danger);
  }
`;

/** At a glance: nothing to do, somewhere to fill up, or a stretch the car can't make. */
export function fuelBadge(
  { car }: Context,
  fuel: DriveFuel | undefined,
): TemplateResult | typeof nothing {
  if (!fuel) return nothing;
  // A car with GNC has petrol too: that's what gets it through.
  if (fuel.short.length && car.fuel === 'cng')
    return html`<span class="badge warn"
      >${icon('fuel', 13)}${t({ es: 'tramo a nafta', en: 'part on petrol' })}</span
    >`;
  if (fuel.short.length)
    return html`<span class="badge bad"
      >${icon('fuel', 13)}${t({ es: 'no alcanza', en: 'not enough' })}</span
    >`;
  return fuel.stops.length
    ? html`<span class="badge">${icon('fuel', 13)}${t({ es: 'cargar', en: 'fill up' })}</span>`
    : nothing;
}

/** Where to fill up on a drive, and what there is to know, as items of a list. */
export function fuelNotes(
  ctx: Context,
  fuel: DriveFuel | undefined,
): TemplateResult | typeof nothing {
  if (!fuel) return nothing;
  const name = (id: string) => t(placeIn(ctx, id).name);
  const from = ({ near, fromKm }: FuelGap) =>
    near
      ? t({ es: `Desde ${name(near)}`, en: `From ${name(near)}` })
      : t({ es: `Desde el kilómetro ${number(fromKm)}`, en: `From kilometre ${number(fromKm)}` });
  const { range } = ctx.car;
  return html`${fuel.stops.map(
    ({ km: at, near, station, other }) =>
      html`<li>
        ${icon(other ? 'warn' : 'fuel', 18)}<span
          >${
            other
              ? t({
                  es: `No llegás a otra ${or(ctx.car.brands)}: cargá en`,
                  en: `You won’t reach another ${or(ctx.car.brands)}: fill up at`,
                })
              : t({ es: 'Cargá en', en: 'Fill up at' })
          }
          <button class="fuel-stop" @click=${() => ctx.showStation(station)}>
            ${[
              station.brand || t({ es: 'la estación', en: 'the station' }),
              near ? t({ es: `de ${name(near)}`, en: `in ${name(near)}` }) : '',
            ]
              .filter(Boolean)
              .join(' ')}</button
          >,
          ${
            at < 8
              ? t({ es: 'antes de salir.', en: 'before setting off.' })
              : t({ es: `en el kilómetro ${number(at)}.`, en: `at kilometre ${number(at)}.` })
          }</span
        >
      </li>`,
  )}
  ${fuel.short.map(
    (gap) =>
      html`<li>
        ${icon('warn', 18)}<span
          >${from(gap)}
          ${
            ctx.car.fuel === 'cng'
              ? t({
                  es: `hay ${km(gap.km)} sin GNC que conozcamos: hacelos a nafta, y salí con el tanque lleno.`,
                  en: `there are ${km(gap.km)} without CNG that we know of: do them on petrol, and set off with a full tank.`,
                })
              : t({
                  es: `hay ${km(gap.km)} sin estaciones que conozcamos: con ${km(range)} de autonomía no llegás con reserva. Averiguá antes, o llevá combustible de más.`,
                  en: `there are ${km(gap.km)} without stations we know of: with a range of ${km(range)} you won’t make it with a reserve. Ask before you go, or carry extra fuel.`,
                })
          }</span
        >
      </li>`,
  )}
  ${fuel.gaps.map(
    (gap) =>
      html`<li>
        ${icon('info', 18)}<span
          >${from(gap)}
          ${t({
            es: `hay ${km(gap.km)} sin ${ctx.car.fuel === 'cng' ? 'GNC' : 'estaciones'}. ${fuel.stops.length ? 'Te alcanza, cargando donde te decimos.' : 'Te alcanza con lo que llevás en el tanque.'}`,
            en: `there are ${km(gap.km)} without ${ctx.car.fuel === 'cng' ? 'CNG' : 'stations'}. ${fuel.stops.length ? 'You’ll make it, filling up where we say.' : 'What’s in the tank is enough.'}`,
          })}</span
        >
      </li>`,
  )}
  ${
    fuel.stops.length || fuel.short.length || fuel.gaps.length
      ? html`<li>
          <span class="small muted"
            >${t({
              es: `Calculado para ${km(range)} ${ctx.car.fuel === 'cng' ? 'a GNC' : 'con el tanque lleno'}.`,
              en: `Worked out for ${km(range)} on a full tank.`,
            })}
            <button class="fuel-stop small" @click=${() => ctx.openCar()}>
              ${t({ es: 'Cambiar mi auto', en: 'Change my car' })}
            </button></span
          >
        </li>`
      : nothing
  }`;
}
