/** Weather, said the same way everywhere. */
import { css, html, nothing, type TemplateResult } from 'lit';
import type { DayForecast } from '../core/providers.ts';
import { warningsOf, type Warning } from '../core/weather-advice.ts';
import { t } from '../i18n/i18n.ts';
import type { IconName } from './icons.ts';
import { icon } from './icons.ts';

export const SKY_ICON: Record<DayForecast['sky'], IconName> = {
  clear: 'clear',
  partly: 'partly',
  cloudy: 'cloudy',
  fog: 'fog',
  rain: 'rain',
  snow: 'snow',
  storm: 'storm',
};

export const weatherStyles = css`
  .sky {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--color-muted);
    font-size: 0.85rem;
    white-space: nowrap;
  }
  .sky.careful {
    color: var(--color-warn);
    font-weight: 600;
  }
`;

/** "☀ 28°": enough for a list. */
export const skyBit = (day: DayForecast | undefined): TemplateResult | typeof nothing => {
  if (!day) return nothing;
  const careful = warningsOf(day).length > 0;
  return html`<span class="sky ${careful ? 'careful' : ''}"
    >${icon(day.gusts >= 70 && day.sky !== 'storm' ? 'wind' : SKY_ICON[day.sky], 15)}${Math.round(day.high)}°</span
  >`;
};

export const warningText = (warning: Warning, day: DayForecast, place: string): string => {
  const gusts = Math.round(day.gusts);
  return {
    storm: t({
      es: `Tormentas en ${place}: salí temprano y no cruces badenes con agua.`,
      en: `Storms in ${place}: leave early and don’t cross flooded dips.`,
    }),
    wind: t({
      es: `Viento fuerte en ${place}, con ráfagas de ${gusts} km/h: bajá la velocidad, sobre todo al cruzarte con camiones.`,
      en: `Strong wind in ${place}, gusting to ${gusts} km/h: slow down, above all when passing lorries.`,
    }),
    snow: t({
      es: `Nieve en ${place}: averiguá si la ruta está abierta y si piden cadenas.`,
      en: `Snow in ${place}: check whether the road is open and if chains are required.`,
    }),
    fog: t({
      es: `Niebla en ${place}: si podés, esperá a que levante.`,
      en: `Fog in ${place}: wait for it to lift if you can.`,
    }),
    heat: t({
      es: `Mucho calor en ${place}, ${Math.round(day.high)}°: llevá agua de más.`,
      en: `Very hot in ${place}, ${Math.round(day.high)}°: carry extra water.`,
    }),
  }[warning];
};
