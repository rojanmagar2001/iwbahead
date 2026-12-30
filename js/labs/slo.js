import { $ } from '../dom.js';
import { challenges, hiddenNote, refs } from './challenges.js';

const STEPS = [95, 98, 99, 99.5, 99.9, 99.95, 99.99, 99.999];
export const human = (s) => {
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)} s`;
  const m = Math.round(s / 60); if (m < 60) return `${(s / 60).toFixed(s < 600 ? 1 : 0)} min`;
  const h = Math.floor(m / 60); if (h < 48) return `${h} h ${m % 60} min`;
  return `${(h / 24).toFixed(1)} days`;
};

const near = (x, y, by) => Math.abs(x - y) <= by + 1e-9;
export const CHALLENGES = {
  minutes: {
    hides: true,
    fields: [{ name: 'n', label: 'Downtime allowed', unit: 'minutes' }],
    hint: 'Work out how many minutes 30 days have. Then take the part that may fail, which is 100% minus the target.',
    why: '30 days have 43,200 minutes, and 0.2% of that is 86.4.',
    check({ n }) {
      if (near(n, 86.4, 0.4)) return '';
      if (near(n, 2.88, 0.03)) return 'That is the budget for one day.';
      if (near(n, 1.44, 0.01)) return 'That is a number of hours. The answer is in minutes.';
      if (near(n, 43113.6, 1)) return 'That is how long the service must be up. How long may it be down?';
      if (near(n, 864, 4) || near(n, 8.64, 0.05)) return 'The decimal point is in the wrong place. 1% is 0.01.';
      return n < 86 ? 'It allows more than that. Check the minutes in 30 days and the part that may fail.' : 'It allows less than that. Check the minutes in 30 days and the part that may fail.';
    },
  },
  'requests-left': {
    hides: true,
    fields: [{ name: 'n', label: 'Failures left' }],
    hint: 'First find the whole budget: the part of 4 million that may fail. Then take away what is spent.',
    why: '0.05% of 4 million is 2,000 failures. 1,500 are spent, so three quarters of the budget is gone.',
    check({ n }) {
      if (n === 500) return '';
      if (n === 2000) return 'That is the whole budget. Some of it is already spent.';
      if (n === 18500 || n === 20000) return 'The decimal point is in the wrong place. 100% minus 99.95% is less than a tenth of a percent.';
      if (n === 2500) return 'That is the budget for 0.1%. This target is stricter.';
      return n < 500 ? 'More than that can fail. How many of 4 million is 0.05%?' : 'Fewer than that can fail. How many of 4 million is 0.05%?';
    },
  },
  burn: {
    hides: true,
    fields: [{ name: 'n', label: 'Time until the budget is gone', unit: 'hours' }],
    hint: 'Find the budget in hours of full outage. Failing one request in ten spends it ten times more slowly.',
    why: 'The budget is 0.72 hours of full outage. At a 10% error rate it lasts ten times as long. That is burning at 100 times the planned rate.',
    check({ n }) {
      if (near(n, 7.2, 0.05)) return '';
      if (near(n, 0.72, 0.01)) return 'That would be right if every request failed. Here most still work.';
      if (near(n, 432, 1) || near(n, 43.2, 0.3)) return 'That looks like minutes. The answer is in hours.';
      if (near(n, 0.072, 0.001)) return 'A partial outage spends the budget more slowly than a full one, not faster.';
      if (near(n, 72, 0.5)) return 'That is ten times too long. 100% minus 99.9% is 0.1%, not 1%.';
      return n < 7.2 ? 'It lasts longer than that. How long would it last if every request failed?' : 'It runs out sooner than that. How long would it last if every request failed?';
    },
  },
  'in-series': {
    hides: true,
    fields: [{ name: 'n', label: 'Best availability', unit: '%' }],
    hint: 'Both must work at the same time. For independent things, multiply the chances: 0.999 times 0.999.',
    why: '0.999 times 0.999 is 0.998. Every service you must wait for takes from your budget, so 99.9% is already out of reach.',
    check({ n }) {
      if (near(n, 99.8, 0.005)) return '';
      if (near(n, 99.9, 0.001)) return 'That would need both to fail at exactly the same moments. They fail independently.';
      if (n > 99.9 && n <= 100) return 'That is better than either one alone. It would be true if you needed only one of them.';
      if (n <= 1) return 'Give the answer as a percentage, such as 97.5.';
      return n < 99.8 ? 'It is better than that. How often is at least one of them down?' : 'It is not that good. How often is at least one of them down?';
    },
  },
};

export default function (el) {
  el.innerHTML = `<label>Target <output data-r="target" class="big" aria-live="off"></output><input type="range" data-r="slo" aria-label="Target" min="0" max="${STEPS.length - 1}" value="4"></label>
   <div data-result><dl class="facts" data-r="facts"></dl>
   <label>Downtime already used this month: <output data-r="spent" aria-live="off"></output><input type="range" data-r="used" aria-label="Downtime already used this month" min="0" max="180" value="12"></label>
   <div class="meter" role="img" data-r="meter"><span></span></div><p data-r="verdict" aria-live="polite"></p></div>${hiddenNote}`;
  const at = refs(el);
  const draw = () => {
    const slo = STEPS[at('slo').value];
    const used = +at('used').value;
    const bad = (100 - slo) / 100;
    at('target').textContent = `${slo}%`;
    at('slo').setAttribute('aria-valuetext', `${slo}%`);
    at('spent').textContent = `${used} min`;
    at('used').setAttribute('aria-valuetext', `${used} minutes`);
    at('facts').innerHTML = [['Per day', 86400], ['Per 30 days', 2592000], ['Per year', 31536000]].map(([k, s]) => `<div><dt>${k}</dt><dd>${human(s * bad)}</dd></div>`).join('')
      + `<div><dt>Failures allowed per million requests</dt><dd>${Math.round(1e6 * bad).toLocaleString('en')}</dd></div>`;
    const budget = 43200 * bad;
    const pct = used / budget * 100;
    $('span', at('meter')).style.width = `${Math.min(100, pct)}%`;
    at('meter').classList.toggle('over', pct > 100);
    at('meter').setAttribute('aria-label', `${Math.round(pct)} percent of the budget used`);
    at('verdict').textContent = pct > 100 ? `Budget overspent by ${human((used - budget) * 60)}. Stop risky releases and spend the time on reliability.`
      : pct > 75 ? `${Math.round(pct)}% used. Slow down: smaller releases, quick rollbacks.` : `${Math.round(pct)}% used, ${human((budget - used) * 60)} left. There is room to ship and to take planned risks.`;
  };
  ['slo', 'used'].forEach((name) => at(name).addEventListener('input', draw));
  draw();
  return challenges(el, { lab: 'slo', specs: CHALLENGES }).stop;
}
