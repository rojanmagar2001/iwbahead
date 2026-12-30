import { $, jack } from '../dom.js';
import { page, state } from '../context.js';
import { resourceList } from '../parts.js';

export function library() {
  const { resources, tracks } = state.course;
  const kinds = [...new Set(resources.map((r) => r.kind))].sort();
  page(
    'Resources',
    `${resources.length} books, courses and tools, chosen because each does one thing well.
      All are free unless marked.`,
    `<div class="filters">
      <label>Search <input type="search" class="in" id="rq"></label>
      <label>Kind <select class="in" id="rk"><option value="">All kinds</option>
        ${kinds.map((k) => `<option>${k}</option>`).join('')}</select></label>
      <output id="rn" class="num"></output>
    </div><div id="rl"></div>`,
  );

  const group = (track, list) => `<section class="res-group" style="--c:var(--${track.color})">
    <h2>${jack('plugged')}${track.title}</h2>${resourceList(list)}</section>`;
  const draw = () => {
    const words = $('#rq').value.trim().toLowerCase();
    const kind = $('#rk').value;
    const hits = resources.filter((r) => (!kind || r.kind === kind)
      && `${r.title} ${r.why}`.toLowerCase().includes(words));
    $('#rn').textContent = `${hits.length} shown`;
    $('#rl').innerHTML = tracks
      .map((t) => [t, hits.filter((r) => r.track === t.id)])
      .filter(([, list]) => list.length)
      .map(([t, list]) => group(t, list)).join('')
      || '<p>Nothing matches. Try a shorter word, or choose "All kinds".</p>';
  };
  $('.filters').addEventListener('input', draw);
  draw();
}
