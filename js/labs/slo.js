import { $ } from '../dom.js';
const STEPS = [95, 98, 99, 99.5, 99.9, 99.95, 99.99, 99.999];
export const human = (s) => {
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  const m = Math.round(s / 60); if (m < 60) return `${(s / 60).toFixed(s < 600 ? 1 : 0)} min`;
  const h = Math.floor(m / 60); if (h < 48) return `${h} h ${m % 60} min`;
  return `${(h / 24).toFixed(1)} days`;
};
export default function (el) {
  el.innerHTML = `<label>Target <output id="t" class="big"></output><input type="range" id="s" min="0" max="${STEPS.length - 1}" value="4"></label>
   <dl class="facts" id="f"></dl>
   <label>Downtime already used this month: <output id="uo"></output><input type="range" id="u" min="0" max="180" value="12"></label>
   <div class="meter" role="img" id="m"><span></span></div><p id="v" aria-live="polite"></p>`;
  const draw = () => {
    const slo = STEPS[$('#s', el).value]; const used = +$('#u', el).value; const bad = (100 - slo) / 100;
    $('#t', el).textContent = `${slo}%`; $('#uo', el).textContent = `${used} min`;
    $('#f', el).innerHTML = [['Per day', 86400], ['Per 30 days', 2592000], ['Per year', 31536000]].map(([k, s]) => `<div><dt>${k}</dt><dd>${human(s * bad)}</dd></div>`).join('') + `<div><dt>Failures allowed per million requests</dt><dd>${Math.round(1e6 * bad).toLocaleString('en')}</dd></div>`;
    const budget = 43200 * bad; const pct = used / budget * 100;
    $('#m span', el).style.width = `${Math.min(100, pct)}%`; $('#m', el).classList.toggle('over', pct > 100);
    $('#m', el).setAttribute('aria-label', `${Math.round(pct)} percent of the budget used`);
    $('#v', el).textContent = pct > 100 ? `Budget overspent by ${human((used - budget) * 60)}. Stop risky releases and spend the time on reliability.`
      : pct > 75 ? `${Math.round(pct)}% used. Slow down: smaller releases, quick rollbacks.` : `${Math.round(pct)}% used, ${human((budget - used) * 60)} left. There is room to ship and to take planned risks.`;
  };
  el.addEventListener('input', draw); draw();
}
