import { $ } from '../dom.js';
import { loadGlossary, page, state, stillHere, url } from '../context.js';

export async function glossary() {
  const here = stillHere();
  const terms = await loadGlossary();
  if (!here()) return;
  page('Glossary', `${terms.length} terms in plain words.`, `<div class="filters">
      <label>Find a term <input type="search" class="in" id="gq"></label>
      <label class="check"><input type="checkbox" id="gh"> Hide meanings, so I can test myself</label>
      <output id="gn" class="num"></output>
    </div><dl class="gloss" id="gl"></dl>`);

  const row = (x, hide) => {
    const meaning = hide ? `<details><summary>Show meaning</summary>${x.d}</details>` : x.d;
    const lesson = `<a href="${url('lesson', x.l)}">${state.course.byId[x.l].title}</a>`;
    return `<div><dt>${x.t}</dt><dd>${meaning} ${lesson}</dd></div>`;
  };
  const draw = () => {
    const q = $('#gq').value.trim().toLowerCase();
    const starts = (x) => x.t.toLowerCase().startsWith(q);
    const hits = terms
      .filter((x) => `${x.t} ${x.d}`.toLowerCase().includes(q))
      .sort((a, b) => starts(b) - starts(a));
    const hide = $('#gh').checked;
    $('#gn').textContent = `${hits.length} shown`;
    $('#gl').innerHTML = hits.map((x) => row(x, hide)).join('')
      || '<div><dt>No match</dt><dd>Try a shorter word.</dd></div>';
  };
  $('.filters').addEventListener('input', draw);
  draw();
}
