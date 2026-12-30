import { $, $$ } from '../dom.js';
export default function (el) {
  const fresh = () => ['A', 'B', 'C', 'D'].map((n) => ({ n, q: 0, rate: 4, up: true, inPool: true }));
  let sv = fresh(); let rr = 0; let ok = 0; let bad = 0; let hist = []; let tick = 0;
  el.innerHTML = `<div class="row"><label>Algorithm <select class="in" id="alg"><option value="rr">Round robin</option><option value="lc">Least connections</option><option value="rand">Random</option></select></label>
    <label class="grow">Traffic <output id="to"></output><input type="range" id="load" min="2" max="24" value="11"></label>
    <label class="check"><input type="checkbox" id="hc" checked> Health checks</label></div>
    <div class="servers" id="s">${sv.map((s, i) => `<div class="server" data-i="${i}"><strong>Server ${s.n}</strong><span class="st"></span><div class="queue"><span></span></div><span class="num q"></span><div class="row"><button type="button" class="chip" data-slow="${i}"></button><button type="button" class="chip" data-kill="${i}"></button></div></div>`).join('')}</div>
    <p id="r" class="big num"></p><div class="row"><button type="button" class="btn quiet" id="pause">Pause</button><button type="button" class="btn quiet" id="reset">Reset</button></div>
    <p class="hint">Try this: slow down server B under round robin, then switch to least connections. Next, kill a server with health checks off.</p>`;
  const pick = () => {
    const pool = sv.filter((s) => s.inPool); if (!pool.length) return null;
    const alg = $('#alg', el).value;
    if (alg === 'rr') return pool[rr++ % pool.length];
    if (alg === 'rand') return pool[Math.floor(Math.random() * pool.length)];
    const min = Math.min(...pool.map((s) => s.q)); const c = pool.filter((s) => s.q === min); return c[rr++ % c.length];
  };
  const step = () => {
    tick++; let o = 0; let b = 0;
    // A health check notices a change after a few ticks, as real ones do.
    if (tick % 5 === 0) sv.forEach((s) => { s.inPool = $('#hc', el).checked ? s.up : true; });
    for (let k = 0; k < +$('#load', el).value; k++) { const s = pick(); if (!s || !s.up || s.q >= 60) b++; else { s.q++; } }
    sv.forEach((s) => { if (s.up) { const d = Math.min(s.q, s.rate); s.q -= d; o += d; } });
    ok += o; bad += b; hist = [...hist, [o, b]].slice(-20); draw();
  };
  const draw = () => {
    $('#to', el).textContent = `${$('#load', el).value} requests per tick`;
    sv.forEach((s, i) => {
      const d = $(`[data-i="${i}"]`, el);
      d.classList.toggle('down', !s.up);
      $('.st', d).textContent = !s.up ? (s.inPool ? 'down, still receiving traffic' : 'down, removed from pool') : !s.inPool ? 'recovering' : s.rate < 4 ? 'slow' : 'healthy';
      $('.queue span', d).style.width = `${s.q / 60 * 100}%`; $('.q', d).textContent = `${s.q} waiting`;
      $('[data-slow]', d).textContent = s.rate < 4 ? 'Speed up' : 'Slow down'; $('[data-kill]', d).textContent = s.up ? 'Kill' : 'Restart';
    });
    const [o, b] = hist.reduce((a, h) => [a[0] + h[0], a[1] + h[1]], [0, 0]);
    $('#r', el).textContent = `${ok} served, ${bad} failed. Recent error rate: ${o + b ? Math.round(b / (o + b) * 100) : 0}%`;
  };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.slow) { const s = sv[t.dataset.slow]; s.rate = s.rate < 4 ? 4 : 1; }
    else if (t.dataset.kill) { const s = sv[t.dataset.kill]; s.up = !s.up; s.q = 0; }
    else if (t.id === 'reset') { sv = fresh(); ok = bad = 0; hist = []; }
    else if (t.id === 'pause') { if (timer) { clearInterval(timer); timer = 0; t.textContent = 'Resume'; } else { timer = setInterval(step, 400); t.textContent = 'Pause'; } }
    draw();
  });
  let timer = setInterval(step, 400); draw();
  return () => clearInterval(timer);
}
