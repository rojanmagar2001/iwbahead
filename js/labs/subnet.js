import { challenges, hiddenNote, refs, uid } from './challenges.js';

export const toInt = (ip) => {
  const p = ip.trim().split('.');
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || +x > 255)) return null;
  return p.reduce((a, x) => a * 256 + +x, 0);
};
export const toIp = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
export function subnet(ip, prefix) {
  const size = 2 ** (32 - prefix);
  const network = Math.floor(ip / size) * size;
  const last = network + size - 1;
  const hosts = prefix === 32 ? 1 : prefix === 31 ? 2 : size - 2;
  return { network, last, size, hosts, mask: 2 ** 32 - size, first: prefix >= 31 ? network : network + 1, end: prefix >= 31 ? last : last - 1 };
}

const prefixField = [{ name: 'prefix', label: 'Prefix length', unit: '' }];
const address = (label) => [{ name: 'ip', label, text: true }];
const badPrefix = (p) => (Number.isInteger(p) && p <= 32 ? '' : 'A prefix is a whole number from 0 to 32.');
const badAddress = 'That is not an IPv4 address. Use four numbers from 0 to 255, such as 10.0.0.5.';

export const CHALLENGES = {
  'count-hosts': {
    hides: true,
    fields: [{ name: 'n', label: 'Number of hosts' }],
    hint: 'An address has 32 bits. Take away the network bits, and raise 2 to what is left. Then ask which addresses no host may use.',
    why: 'Five host bits give 32 addresses. The network and broadcast addresses are not for hosts, which leaves 30.',
    check({ n }) {
      if (n === 30) return '';
      if (n === 32) return 'That counts every address in the subnet. Not all of them can go to a host.';
      if (n === 31) return 'Close. More than one address is set aside.';
      if (n === 5 || n === 27) return 'That is a number of bits. How many different addresses can the host bits make?';
      return n < 30 ? 'There is room for more. How many host bits does a /27 leave?' : 'That is too many. How many host bits does a /27 leave?';
    },
  },
  'fit-50': {
    hides: true,
    fields: prefixField,
    hint: 'Double from 2 until you pass 50, and remember the two addresses no host may use. The number of doublings is the number of host bits.',
    why: 'Six host bits give 64 addresses, 62 of them for hosts. One bit less gives only 30.',
    check: ({ prefix: p }) => badPrefix(p) || (p === 26 ? '' : p > 26
      ? 'That subnet is too small for 50 hosts. A longer prefix leaves fewer host bits.'
      : '50 hosts fit, but a smaller subnet would also hold them.'),
  },
  broadcast: {
    hides: true,
    fields: address('Broadcast address'),
    hint: 'A /20 ends inside the third number. Subnets there start at multiples of 16. Find the one that holds 45, then find the last address before the next one.',
    why: 'The subnet runs from 172.16.32.0 to 172.16.47.255. The broadcast address is the last one, with every host bit set to 1.',
    check({ ip }) {
      const n = toInt(ip);
      if (n === null) return badAddress;
      const s = subnet(toInt('172.16.45.200'), 20);
      if (n === s.last) return '';
      if (n === s.network) return 'That is the network address, the first one. The broadcast address is at the other end.';
      if (n > s.network && n < s.last) return 'That address is in the subnet, but it is not the last one. Every host bit must be 1.';
      return 'That address is outside the subnet. How many bits of the third number belong to the network?';
    },
  },
  'same-subnet': {
    hides: true,
    fields: prefixField,
    hint: 'Write 70 and 97 in binary, eight digits each. Count how many digits match from the left, before the first difference. The first two numbers add 16.',
    why: '70 is 01000110 and 97 is 01100001. They share two bits, and the first two numbers share 16.',
    check: ({ prefix: p }) => badPrefix(p) || (p === 18 ? '' : p > 18
      ? 'With that prefix they are in different subnets, so traffic needs a router.'
      : 'They share a subnet, but a longer prefix would still keep them together.'),
  },
  split: {
    hides: true,
    fields: address('Network address of the fifth subnet'),
    hint: 'Each extra network bit doubles the number of subnets. Find how many bits you need for at least five, then how many addresses each subnet has. The first subnet starts at .0.',
    why: 'Three more bits make eight /27 subnets of 32 addresses. They start at .0, .32, .64, .96 and .128.',
    check({ ip }) {
      const n = toInt(ip.replace(/\/\d+$/, ''));
      if (n === null) return badAddress;
      const base = toInt('192.168.10.0');
      const from = n - base;
      if (/\/\d+$/.test(ip) && from === 128 && !ip.endsWith('/27')) return 'The address is right, but the prefix is not.';
      if (from === 128) return '';
      if (from < 0 || from > 255) return 'That is outside 192.168.10.0/24.';
      if (from % 32) return from % 16 ? 'No subnet starts there. Each one starts at a multiple of its size.' : 'Those subnets are smaller than they need to be.';
      if (from === 160) return 'That is one too far. The first subnet starts at .0.';
      return 'That is not where the fifth one starts. How many subnets do you get, and how large is each?';
    },
  },
};

export default function (el) {
  const id = uid();
  el.innerHTML = `<div class="row"><label>Address <input class="in" data-r="ip" value="10.20.37.140" spellcheck="false" autocomplete="off" aria-describedby="${id}"></label>
    <label class="grow">Prefix <output data-r="prefix" aria-live="off"></output><input type="range" data-r="slide" aria-label="Prefix" min="8" max="32" value="22"></label></div>
    <p class="err" id="${id}" aria-live="polite"></p><div class="bits" data-r="bits" aria-hidden="true"></div><p class="key"><span class="k net"></span>network bits <span class="k host"></span>host bits</p>
    <div data-result><dl class="facts" data-r="facts"></dl>
    <div class="row"><label>Is this address in the same subnet? <input class="in" data-r="other" value="10.20.38.9" spellcheck="false" autocomplete="off"></label><output data-r="same" class="verdict"></output></div></div>${hiddenNote}`;
  const at = refs(el);
  const draw = () => {
    const ip = toInt(at('ip').value);
    const p = +at('slide').value;
    at('prefix').textContent = `/${p}`;
    at('slide').setAttribute('aria-valuetext', `/${p}`);
    document.getElementById(id).textContent = ip === null ? badAddress : '';
    at('ip').setAttribute('aria-invalid', ip === null);
    if (ip === null) return;
    const s = subnet(ip, p);
    const bin = ip.toString(2).padStart(32, '0');
    at('bits').innerHTML = [0, 1, 2, 3].map((o) => `<span class="oct">${[...bin.slice(o * 8, o * 8 + 8)].map((b, i) => `<i class="${o * 8 + i < p ? 'net' : 'host'}">${b}</i>`).join('')}</span>`).join('');
    const rows = [
      ['Network', `${toIp(s.network)}/${p}`],
      ['Mask', toIp(s.mask)],
      [p >= 31 ? 'Addresses' : 'Usable hosts', p === 32 ? toIp(s.first) : `${toIp(s.first)} ${p === 31 ? 'and' : 'to'} ${toIp(s.end)}`],
      ['Broadcast', p >= 31 ? 'none' : toIp(s.last)],
      ['Host count', s.hosts.toLocaleString('en')],
    ];
    at('facts').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const other = toInt(at('other').value);
    at('same').textContent = other === null ? 'Enter a full address.'
      : subnet(other, p).network === s.network ? 'Yes. They talk directly.' : 'No. Traffic goes through a router.';
  };
  ['ip', 'slide', 'other'].forEach((name) => at(name).addEventListener('input', draw));
  draw();
  return challenges(el, { lab: 'subnet', specs: CHALLENGES }).stop;
}
