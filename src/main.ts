import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/overpass/wght.css';
import { pickLanguage, setLanguage, t } from './i18n/i18n.ts';
import './ui/styles.css';

setLanguage(pickLanguage(null, navigator.languages));
const soon = document.createElement('p');
soon.textContent = t({ es: 'Viajar está en camino.', en: 'Viajar is on its way.' });
soon.style.cssText = 'display:grid;place-content:center;min-height:90dvh;margin:0';
document.body.append(soon);
