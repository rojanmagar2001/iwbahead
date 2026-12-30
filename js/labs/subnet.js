import { $ } from '../dom.js';
export const toInt = (ip) => { const p = ip.trim().split('.'); if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || +x > 255)) return null; return p.reduce((a, x) => a * 256 + +x, 0); };
export const toIp = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
export function subnet(ip, prefix) {
  const size = 2 ** (32 - prefix);
  const network = Math.floor(ip / size) * size;
  const last = network + size - 1;
  const hosts = prefix === 32 ? 1 : prefix === 31 ? 2 : size - 2;
  return { network, last, size, hosts, mask: 2 ** 32 - size, first: prefix >= 31 ? network : network + 1, end: prefix >= 31 ? last : last - 1 };
}
export default function (el) {
  el.innerHTML = `<div class="row"><label>Address <input class="in" id="ip" value="10.20.37.140" spellcheck="false" autocomplete="off" aria-describedby="err"></label>
    <label class="grow">Prefix <output id="pf"></output><input type="range" id="px" min="8" max="32" value="22"></label></div>
    <p class="err" id="err" role="alert"></p><div class="bits" id="bits" aria-hidden="true"></div><p class="key"><span class="k net"></span>network bits <span class="k host"></span>host bits</p><dl class="facts" id="out"></dl>
    <div class="row"><label>Is this address in the same subnet? <input class="in" id="ip2" value="10.20.38.9" spellcheck="false" autocomplete="off"></label><output id="same" class="verdict"></output></div>`;
  const draw = () => {
    const ip = toInt($('#ip', el).value); const p = +$('#px', el).value;
    $('#pf', el).textContent = `/${p}`;
    $('#err', el).textContent = ip === null ? 'That is not an IPv4 address. Use four numbers from 0 to 255, such as 10.0.0.5.' : '';
    if (ip === null) return;
    const s = subnet(ip, p);
    const bin = ip.toString(2).padStart(32, '0');
    $('#bits', el).innerHTML = [0, 1, 2, 3].map((o) => `<span class="oct">${[...bin.slice(o * 8, o * 8 + 8)].map((b, i) => `<i class="${o * 8 + i < p ? 'net' : 'host'}">${b}</i>`).join('')}</span>`).join('');
    const rows = [['Network', `${toIp(s.network)}/${p}`], ['Mask', toIp(s.mask)], [p >= 31 ? 'Addresses' : 'Usable hosts', p >= 31 ? `${toIp(s.first)}${p === 31 ? ` and ${toIp(s.end)}` : ''}` : `${toIp(s.first)} to ${toIp(s.end)}`], ['Broadcast', p >= 31 ? 'none' : toIp(s.last)], ['Host count', s.hosts.toLocaleString('en')]];
    $('#out', el).innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const b = toInt($('#ip2', el).value);
    $('#same', el).textContent = b === null ? 'Enter a full address.' : subnet(b, p).network === s.network ? 'Yes. They talk directly.' : 'No. Traffic goes through a router.';
  };
  el.addEventListener('input', draw); draw();
}
