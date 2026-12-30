// A toy shell. No DOM here, so tests can run it in Node.
const IPS = ['198.51.100.7', '203.0.113.45', '192.0.2.18', '198.51.100.23', '203.0.113.9'];
function accessLog() {
  const paths = ['/', '/cart', '/login', '/api/items', '/img/logo.png', '/checkout'];
  const out = []; let r = 7;
  for (let i = 0; i < 80; i++) {
    r = (r * 1103 + 12345) % 65536;
    const ip = r % 5 < 2 ? IPS[1] : IPS[r % IPS.length];
    const path = paths[(r >> 4) % paths.length];
    const st = path === '/checkout' && r % 3 ? 500 : r % 17 === 0 ? 404 : 200;
    // A few pages of 1500 bytes, so searching for 500 without spaces counts too many lines.
    const size = st === 200 && i % 20 === 11 ? 1500 : 200 + r % 4000;
    out.push(`${ip} - - [04/Mar/2026:14:${String(Math.floor(i / 2)).padStart(2, '0')}:${String(i * 7 % 60).padStart(2, '0')} +0000] "GET ${path} HTTP/1.1" ${st} ${size}`);
  }
  return out.join('\n') + '\n';
}
const f = (text, mode = 0o644, size) => ({ text, mode, size });
const d = (kids, mode = 0o755) => ({ kids, mode });
export const makeFs = () => d({
  home: d({ you: d({
    '.bashrc': f('export EDITOR=vim\nalias ll="ls -l"\n'),
    'notes.txt': f('Things to check on day one\n1. Who gets paged at night?\n2. Where are the backups, and who last restored one?\n3. Which server is everyone afraid to reboot?\n'),
    'deploy.sh': f('#!/bin/bash\nset -euo pipefail\necho "Deployed version 1.4.2"\n'),
    projects: d({ 'todo.md': f('- learn pipes\n- learn permissions\n') }),
  }) }),
  etc: d({
    hostname: f('web-01\n'), hosts: f('127.0.0.1 localhost\n10.0.2.15 db.internal\n'),
    passwd: f('root:x:0:0:root:/root:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nyou:x:1000:1000:You:/home/you:/bin/bash\n'),
    nginx: d({ 'nginx.conf': f('worker_processes auto;\nevents { worker_connections 1024; }\nhttp {\n  access_log /var/log/nginx/access.log;\n  include /etc/nginx/sites-enabled/*;\n}\n') }),
    ssh: d({ 'sshd_config': f('Port 22\nPermitRootLogin yes\nPasswordAuthentication yes\n') }),
  }),
  var: d({ log: d({
    nginx: d({ 'access.log': f(accessLog()), 'error.log': f('2026/03/04 14:12:09 [error] 812#812: upstream timed out while reading response from 10.0.2.15\n') }),
    syslog: f('Mar  4 14:00:01 web-01 CRON[2210]: (root) CMD (/usr/local/bin/backup.sh)\nMar  4 14:00:02 web-01 backup.sh[2211]: ERROR: destination not mounted\n'),
    'debug.log': f('DEBUG left switched on since January\n', 0o644, 4812000),
  }) }),
  tmp: d({}, 0o777),
});

const HELP = {
  pwd: 'pwd: print the directory you are in', ls: 'ls [-l] [-a] [-h] [-S] [-r] [path]: list files. -l details, -a hidden files, -h sizes such as 4.6M, -S biggest first', cd: 'cd [path]: change directory. "cd .." goes up, "cd -" goes back, "cd" goes home',
  cat: 'cat [-n] file: print a file', head: 'head [-n N] [file]: first lines', tail: 'tail [-n N] [file]: last lines', grep: 'grep [-i] [-v] [-w] [-c] [-n] [-l] [-r] pattern [file]: lines that match. -w whole words only',
  wc: 'wc [-l] [-w] [-c] [file]: count lines, words, characters', sort: 'sort [-n] [-h] [-r] [-u] [-k N] [file]: sort lines. -k2 sorts from column 2', uniq: 'uniq [-c]: collapse repeated neighbours', cut: "cut -d' ' -f1: take one column",
  awk: "awk '{print $1}': print a column", echo: 'echo text: print text', touch: 'touch file: create an empty file', mkdir: 'mkdir [-p] dir: make a directory', rm: 'rm [-r] path: delete',
  cp: 'cp from to: copy a file', mv: 'mv from to: move or rename', chmod: 'chmod [-R] MODE file: change permissions, such as 750, 2770 or +x', find: "find [path] [-name '*.log'] [-type f] [-size +1M]: search by name, type or size", du: 'du [-a] [-s] [-h] [path]: size in KB',
  whoami: 'whoami: your user name', hostname: 'hostname: this machine\'s name', date: 'date: the current time', clear: 'clear: empty the screen', history: 'history: commands you ran',
};

// The flags each command knows. A colon means the flag takes a value. Anything else is refused,
// because a flag that is quietly ignored gives a wrong answer. echo and find read their own.
const OPTIONS = {
  help: '', man: '', pwd: '', whoami: '', hostname: '', date: '', clear: '', history: '', cd: '',
  ls: 'laAhrSt1', cat: 'n', head: 'n:', tail: 'n:f', grep: 'EFivwcnlrR', wc: 'lwc', sort: 'nhrubk:t:', uniq: 'c', cut: 'd:f:', awk: '',
  touch: '', mkdir: 'p', rm: 'rRf', cp: 'rRaf', mv: 'f', chmod: 'R', du: 'ashkx',
};
const LONG = {
  ls: { all: 'a', 'human-readable': 'h', reverse: 'r' }, head: { lines: 'n' }, tail: { lines: 'n', follow: 'f' },
  grep: { 'ignore-case': 'i', 'invert-match': 'v', 'word-regexp': 'w', count: 'c', 'line-number': 'n', recursive: 'r' },
  wc: { lines: 'l', words: 'w', bytes: 'c' }, uniq: { count: 'c' }, cut: { delimiter: 'd', fields: 'f' },
  sort: { 'numeric-sort': 'n', 'human-numeric-sort': 'h', reverse: 'r', unique: 'u', key: 'k', 'field-separator': 't' },
  mkdir: { parents: 'p' }, rm: { recursive: 'r', force: 'f' }, cp: { recursive: 'r' }, chmod: { recursive: 'R' },
  du: { all: 'a', summarize: 's', 'human-readable': 'h' },
};
// Returns { opts: [[letter, value]], rest }.
function options(name, args) {
  const spec = OPTIONS[name]; const opts = []; const rest = [];
  if (spec === undefined) return { opts, rest: args };
  const refuse = (flag) => new Error(`${name}: ${flag} is not supported here. ${HELP[name] ?? ''}`.trim());
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    if (a === '-' || !a.startsWith('-') || (name === 'chmod' && /^-[rwx]+$/.test(a))) { rest.push(a); continue; }
    let letters = a.slice(1);
    if (spec.startsWith('n:') && /^\d+$/.test(letters)) letters = `n${letters}`; // head -5
    if (a.startsWith('--')) {
      const [, word, value] = /^--([^=]*)(?:=(.*))?$/s.exec(a);
      const known = Object.hasOwn(LONG, name) && Object.hasOwn(LONG[name], word) ? LONG[name][word] : undefined;
      if (!known || (value !== undefined && !spec.includes(`${known}:`))) throw refuse(a);
      letters = known + (value ?? '');
    }
    for (let j = 0; j < letters.length; j++) {
      const x = letters[j]; const at = x === ':' ? -1 : spec.indexOf(x);
      if (at < 0) throw refuse(`-${x}`);
      if (spec[at + 1] !== ':') { opts.push([x, true]); continue; }
      const value = letters.slice(j + 1) || args[++i];
      if (value === undefined) throw new Error(`${name}: -${x} needs a value. ${HELP[name]}`);
      opts.push([x, value]); break;
    }
  }
  return { opts, rest };
}

const inOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// sort: compares by each -k in turn, then by the whole line.
function sortLines(list, opts) {
  const all = opts.map(([x]) => x).filter((x) => 'nhrb'.includes(x)).join('');
  const sep = opts.findLast(([x]) => x === 't')?.[1];
  const keys = opts.filter(([x]) => x === 'k').map(([, k]) => {
    const m = /^([1-9]\d*)([nhrb]*)(?:,([1-9]\d*)([nhrb]*))?$/.exec(k);
    if (!m) throw new Error(`sort: -k ${k} is not supported here. Use a column, such as -k2 or -k1,1nr`);
    return { from: +m[1], to: m[3] ? +m[3] : Infinity, how: m[2] + (m[4] ?? '') || all };
  });
  if (!keys.length) keys.push({ from: 1, to: Infinity, how: all });
  const value = (line, { from, to, how }) => {
    const part = from === 1 && to === Infinity ? line
      : (sep ? line.split(sep) : line.match(/\s*\S+/g) ?? []).slice(from - 1, to).join(sep ?? '');
    if (!/[nh]/.test(how)) return how.includes('b') ? part.trimStart() : part;
    const [, n, unit] = /^\s*(-?(?:\d+\.?\d*|\.\d+))([KMGT]?)/i.exec(part) ?? [0, 0, ''];
    return n * (how.includes('h') && unit ? 1024 ** ('KMGT'.indexOf(unit.toUpperCase()) + 1) : 1);
  };
  const byKeys = (a, b) => {
    for (const k of keys) { const c = inOrder(value(a, k), value(b, k)); if (c) return k.how.includes('r') ? -c : c; }
    return 0;
  };
  const unique = opts.some(([x]) => x === 'u');
  const sorted = [...list].sort((a, b) => byKeys(a, b) || (unique ? 0 : inOrder(a, b) * (all.includes('r') ? -1 : 1)));
  return unique ? sorted.filter((l, i) => !i || byKeys(sorted[i - 1], l)) : sorted;
}

// 4812000 is 4.6M, as ls -h and du -h show it.
function human(n) {
  let u = 0;
  while (n >= 1024 && u < 4) { n /= 1024; u++; }
  return u ? (n < 10 ? (Math.ceil(n * 10) / 10).toFixed(1) : Math.ceil(n)) + ' KMGT'[u] : String(n);
}

// find: returns a test(path, node) for everything after the paths.
function findTest(args) {
  const tests = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-print') continue;
    if (!['-name', '-iname', '-type', '-size'].includes(a)) throw new Error(`find: ${a} is not supported here. ${HELP.find}`);
    const v = args[++i];
    if (v === undefined) throw new Error(`find: ${a} needs a value. ${HELP.find}`);
    if (a === '-type') {
      if (v !== 'f' && v !== 'd') throw new Error(`find: -type ${v} is not supported here. Use f for files or d for directories`);
      tests.push((p, n) => (v === 'd') === Boolean(n.kids));
    } else if (a === '-size') {
      const m = /^([+-]?)(\d+)([bckMG]?)$/.exec(v);
      if (!m) throw new Error(`find: -size ${v} is not supported here. Use a size such as +1M or -10k`);
      const unit = { c: 1, k: 1024, M: 1024 ** 2, G: 1024 ** 3 }[m[3]] ?? 512;
      tests.push((p, n) => { // find rounds sizes up to whole units
        const size = Math.ceil((n.kids ? 4096 : n.size ?? n.text.length) / unit);
        return m[1] === '+' ? size > m[2] : m[1] === '-' ? size < m[2] : size === +m[2];
      });
    } else {
      const re = globRe(a === '-iname' ? v.toLowerCase() : v);
      tests.push((p) => { const x = p.split('/').pop(); return re.test(a === '-iname' ? x.toLowerCase() : x); });
    }
  }
  return (p, n) => tests.every((t) => t(p, n));
}

export class Shell {
  constructor() { this.root = makeFs(); this.cwd = '/home/you'; this.hist = []; }

  abs(p) {
    let s = p === '~' || p.startsWith('~/') ? '/home/you' + p.slice(1) : p.startsWith('/') ? p : `${this.cwd}/${p}`;
    const out = [];
    for (const x of s.split('/')) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x); }
    return '/' + out.join('/');
  }
  node(p) { let n = this.root; for (const x of this.abs(p).split('/').filter(Boolean)) { if (!n.kids || !Object.hasOwn(n.kids, x)) return null; n = n.kids[x]; } return n; }
  parent(p) { const a = this.abs(p); const i = a.lastIndexOf('/'); return [this.node(a.slice(0, i) || '/'), a.slice(i + 1)]; }
  size(n) { return n.kids ? 4096 + Object.values(n.kids).reduce((a, k) => a + this.size(k), 0) : n.size ?? n.text.length; }
  write(p, text, append) {
    if (this.abs(p) === '/dev/null') return;
    const [dir, name] = this.parent(p); if (!dir?.kids) throw new Error(`${p}: No such file or directory`);
    const old = Object.hasOwn(dir.kids, name) ? dir.kids[name] : null; if (old?.kids) throw new Error(`${p}: Is a directory`);
    if (old) { old.text = append ? old.text + text : text; if (append && old.size) old.size += text.length; else delete old.size; } else dir.kids[name] = f(text);
  }

  tokens(line) {
    const out = []; let cur = null; let q = null; let glob = false;
    const push = () => { if (cur !== null) out.push({ v: cur, glob }); cur = null; glob = false; };
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === q) q = null; else cur += c; continue; }
      if (c === '"' || c === "'") { q = c; cur ??= ''; continue; }
      if (c === '\\' && i + 1 < line.length) { cur = (cur ?? '') + line[++i]; continue; }
      if (/\s/.test(c)) { push(); continue; }
      if (c === '>') { // 1> is >, and 2> sends errors
        const fd = /(?:^|[\s|;&])([12])$/.exec(line.slice(0, i))?.[1];
        if (fd) cur = null;
        push();
        const op = line[i + 1] === '>' ? '>>' : '>'; i += op.length - 1;
        if (line[i + 1] === '&') throw new Error('joining streams with >& is not supported here. Use > for output and 2> for errors');
        out.push({ op: fd === '2' ? `2${op}` : op }); continue;
      }
      const two = line.slice(i, i + 2);
      if (['&&', '||'].includes(two)) { push(); out.push({ op: two }); i++; continue; }
      if (c === '&') throw new Error('running in the background with & is not supported here');
      if ('|;<'.includes(c)) { push(); out.push({ op: c }); continue; }
      if (c === '*') glob = true;
      cur = (cur ?? '') + c;
    }
    if (q) throw new Error('unclosed quote');
    push(); return out;
  }
  expand(t) {
    if (!t.glob) return [t.v];
    const i = t.v.lastIndexOf('/'); const base = i < 0 ? '' : t.v.slice(0, i + 1);
    const dir = this.node(base || '.'); if (!dir?.kids) return [t.v];
    const re = globRe(t.v.slice(i + 1));
    const hit = Object.keys(dir.kids).filter((k) => re.test(k) && (!k.startsWith('.') || t.v.slice(i + 1).startsWith('.'))).sort();
    return hit.length ? hit.map((h) => base + h) : [t.v];
  }

  // Returns { out, clear, ok }
  run(line) {
    if (!line.trim()) return { out: '', ok: true };
    this.hist.push(line);
    let out = ''; let ok = true; let clear = false;
    try {
      const toks = this.tokens(line); const groups = [{ op: ';', t: [] }];
      for (const t of toks) { if (['&&', '||', ';'].includes(t.op)) groups.push({ op: t.op, t: [] }); else groups.at(-1).t.push(t); }
      for (const g of groups) {
        if (!g.t.length) continue;
        if ((g.op === '&&' && !ok) || (g.op === '||' && ok)) continue;
        const r = this.pipeline(g.t); out += r.out; ok = r.ok; clear ||= r.clear;
      }
    } catch (e) { out += `bash: ${e.message}\n`; ok = false; }
    return { out, ok, clear };
  }
  pipeline(toks) {
    const cmds = [{ args: [] }];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.op === '|') cmds.push({ args: [] });
      else if (t.op) { const n = toks[++i]; if (!n || n.op) throw new Error('syntax error near redirect'); cmds.at(-1)[t.op] = n.v; }
      else cmds.at(-1).args.push(...this.expand(t));
    }
    let data = null; let err = ''; let ok = true; let clear = false;
    for (const c of cmds) {
      if (!c.args.length) throw new Error("syntax error near '|'");
      if (c['<']) data = this.read(c['<'], 'bash');
      const [name, ...args] = c.args;
      let bad = '';
      try {
        ok = true; const res = this.exec(name, args, data);
        data = res ?? ''; if (name === 'clear') clear = true;
        if (this.failed) { ok = false; this.failed = false; }
      } catch (e) { bad = e.message + '\n'; data = ''; ok = false; }
      const badTo = c['2>'] ?? c['2>>'];
      if (badTo !== undefined) this.write(badTo, bad, c['2>>'] !== undefined); else err += bad;
      const to = c['>'] ?? c['>>'];
      if (to !== undefined) { this.write(to, data, c['>>'] !== undefined); data = ''; }
    }
    return { out: err + data, ok, clear };
  }
  read(p, cmd) { const n = this.node(p); if (!n) throw new Error(`${cmd}: ${p}: No such file or directory`); if (n.kids) throw new Error(`${cmd}: ${p}: Is a directory`); return n.text; }

  exec(name, args, stdin) {
    const { opts, rest } = options(name, args); const has = (x) => opts.some(([o]) => o === x); const val = (x) => opts.findLast(([o]) => o === x)?.[1];
    const input = (files) => { if (files.length) return files.map((p) => this.read(p, name)).join(''); if (stdin === null) throw new Error(`${name}: give it a file, or pipe something into it`); return stdin; };
    const lines = (t) => t.replace(/\n$/, '').split('\n').filter((l, i, a) => a.length > 1 || l !== '');
    const join = (a) => (a.length ? a.join('\n') + '\n' : '');
    const need = (n, use) => { if (rest.length < n) throw new Error(`${name}: missing operand. ${HELP[use ?? name]}`); };
    switch (name) {
      case 'help': case 'man': {
        if (rest[0]) { if (!HELP[rest[0]]) throw new Error(`No manual entry for ${rest[0]}`); return HELP[rest[0]] + '\n'; }
        return `Commands here: ${Object.keys(HELP).join(', ')}.\nType "man ls" for one of them. Join commands with |, &&, > and >>.\nTab completes names. Up arrow recalls commands.\n`;
      }
      case 'pwd': return this.cwd + '\n';
      case 'whoami': return 'you\n';
      case 'hostname': return this.read('/etc/hostname', name);
      case 'date': if (rest.length) throw new Error('date: formats are not supported here. Type date alone'); return new Date().toUTCString() + '\n';
      case 'clear': return '';
      case 'history': return join(this.hist.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`));
      case 'echo': if (/^-[neE]*[eE][neE]*$/.test(args[0])) throw new Error(`echo: ${args[0]} is not supported here. ${HELP.echo}`); return (args[0] === '-n' ? args.slice(1).join(' ') : args.join(' ').replace(/\$HOME\b/g, '/home/you').replace(/\$USER\b/g, 'you') + '\n');
      case 'cd': { const back = rest[0] === '-'; const p = back ? this.old ?? this.cwd : this.abs(rest[0] ?? '~'); const n = this.node(p); if (!n) throw new Error(`bash: cd: ${rest[0]}: No such file or directory`); if (!n.kids) throw new Error(`bash: cd: ${rest[0]}: Not a directory`); this.old = this.cwd; this.cwd = p; return back ? p + '\n' : ''; }
      case 'll': return this.exec('ls', ['-l', ...args], stdin);
      case 'ls': {
        const list = (n) => { let k = Object.entries(n.kids).filter(([x]) => has('a') || has('A') || !x.startsWith('.')).sort(([a], [b]) => a.localeCompare(b)); if (has('S')) k.sort((a, b) => this.size(b[1]) - this.size(a[1])); if (has('r')) k.reverse(); return k; };
        const show = (k) => join(k.map(([x, n]) => (has('l') ? `${perm(n)} 1 you you ${(has('h') ? human : String)(n.kids ? 4096 : this.size(n)).padStart(8)} Mar  4 14:00 ${x}` : x + (n.kids ? '/' : ''))));
        const paths = rest.length ? rest : ['.']; const files = []; const dirs = [];
        for (const p of paths) { const n = this.node(p); if (!n) throw new Error(`ls: cannot access '${p}': No such file or directory`); (n.kids ? dirs : files).push([p, n]); }
        return show(files) + dirs.map(([p, n]) => (paths.length > 1 ? `${p}:\n` : '') + show(list(n))).join('\n');
      }
      case 'cat': return has('n') ? join(lines(input(rest)).map((l, i) => `${String(i + 1).padStart(6)}\t${l}`)) : input(rest);
      case 'head': case 'tail': {
        if (has('f')) throw new Error('tail: -f follows a live file. Nothing is writing to files here, so use plain tail.');
        const n = Number(val('n') ?? 10);
        if (!/^\d+$/.test(val('n') ?? '10')) throw new Error(`${name}: -n needs a plain number here, such as -n 5`);
        const l = lines(input(rest)); return join(name === 'head' ? l.slice(0, n) : n ? l.slice(-n) : []);
      }
      case 'grep': {
        need(1); const [pat, ...files] = rest; let re;
        try { const p = has('F') ? pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : jsPattern(pat); re = new RegExp(has('w') ? `(?<!\\w)(?:${p})(?!\\w)` : p, has('i') ? 'i' : ''); } catch { throw new Error(`grep: invalid pattern: ${pat}`); }
        let src; const deep = has('r') || has('R');
        if (deep) { src = []; for (const p of files.length ? files : ['.']) { if (!this.node(p)) throw new Error(`grep: ${p}: No such file or directory`); this.walk(p, (q, n) => { if (!n.kids) src.push([q, n.text]); }); } } else src = files.length ? files.map((p) => [p, this.read(p, name)]) : [['', input([])]];
        const many = src.length > 1 || deep; let hits = 0; const out = [];
        for (const [p, t] of src) {
          const m = lines(t).map((l, i) => [l, i + 1]).filter(([l]) => re.test(l) !== has('v')); hits += m.length; const pre = many ? `${p}:` : '';
          if (has('c')) out.push(pre + m.length); else if (has('l')) { if (m.length) out.push(p); } else out.push(...m.map(([l, i]) => pre + (has('n') ? `${i}:` : '') + l));
        }
        if (!hits) this.failed = true; return join(out);
      }
      case 'wc': { const t = input(rest); const n = (t.match(/\n/g) ?? []).length; const tail = rest.length === 1 ? ' ' + rest[0] : ''; const some = has('l') || has('w') || has('c'); return `${[['l', n], ['w', t.split(/\s+/).filter(Boolean).length], ['c', t.length]].filter(([x]) => !some || has(x)).map(([, x]) => x).join(' ')}${tail}\n`; }
      case 'sort': return join(sortLines(lines(input(rest)), opts));
      case 'uniq': { const out = []; for (const l of lines(input(rest))) { if (out.length && out.at(-1)[1] === l) out.at(-1)[0]++; else out.push([1, l]); } return join(out.map(([c, l]) => (has('c') ? `${String(c).padStart(7)} ${l}` : l))); }
      case 'cut': {
        const del = val('d') ?? '\t'; const field = val('f');
        if (!/^\d+(,\d+)*$/.test(field ?? '')) throw new Error("cut: say which field, for example cut -d' ' -f1");
        return join(lines(input(rest)).map((l) => { const p = l.split(del); return p.length === 1 ? l : field.split(',').map((n) => p[n - 1] ?? '').join(del); }));
      }
      case 'awk': {
        need(1); const [prog, ...files] = rest; const m = /^\s*(?:\$(\d+)\s*(==|>=|<=|>|<|!=)\s*"?([^"{\s]+)"?\s*)?\{\s*print\s*([^}]*)\}\s*$/.exec(prog);
        if (!m) throw new Error("awk: this practice shell only knows '{print $1}' and '$9 == 500 {print $7}'");
        const cols = m[4].split(',').map((s) => s.trim()).filter(Boolean); if (cols.some((c) => !/^\$\d+$/.test(c))) throw new Error('awk: print takes columns such as $1, $7');
        return join(lines(input(files)).flatMap((l) => {
          const p = l.trim().split(/\s+/); const g = (n) => (+n === 0 ? l : p[n - 1] ?? '');
          if (m[1]) { const a = g(m[1]); const b = m[3]; const n = a !== '' && !isNaN(a) && !isNaN(b); const x = n ? +a : a; const y = n ? +b : b; if (!{ '==': x === y, '!=': x !== y, '>': x > y, '<': x < y, '>=': x >= y, '<=': x <= y }[m[2]]) return []; }
          return [cols.length ? cols.map((c) => g(c.slice(1))).join(' ') : l];
        }));
      }
      case 'touch': need(1); rest.forEach((p) => { if (!this.node(p)) this.write(p, ''); }); return '';
      case 'mkdir': need(1); rest.forEach((p) => {
        if (has('p')) { let at = ''; for (const x of this.abs(p).split('/').filter(Boolean)) { const n = this.node(at || '/'); if (!n.kids) throw new Error(`mkdir: ${p}: Not a directory`); at += '/' + x; if (!Object.hasOwn(n.kids, x)) n.kids[x] = d({}); } return; }
        const [n, x] = this.parent(p); if (!n?.kids) throw new Error(`mkdir: cannot create '${p}': No such file or directory`); if (!x || Object.hasOwn(n.kids, x)) throw new Error(`mkdir: cannot create '${p}': File exists`); n.kids[x] = d({});
      }); return '';
      case 'rm': need(1); rest.forEach((p) => { const n = this.node(p); if (!n) { if (has('f')) return; throw new Error(`rm: cannot remove '${p}': No such file or directory`); } if (n.kids && !has('r') && !has('R')) throw new Error(`rm: cannot remove '${p}': Is a directory`); const a = this.abs(p); if (a === '/') throw new Error("rm: it is dangerous to operate recursively on '/'"); if ((this.cwd + '/').startsWith(a + '/')) throw new Error('rm: refusing to remove the directory you are standing in'); const [q, x] = this.parent(p); delete q.kids[x]; }); return '';
      case 'cp': case 'mv': {
        need(2); const [from, to] = rest; const n = this.node(from); if (!n) throw new Error(`${name}: cannot stat '${from}': No such file or directory`); if (name === 'cp' && n.kids && !has('r') && !has('R') && !has('a')) throw new Error(`cp: -r not specified; omitting directory '${from}'`);
        const a = this.abs(from); let dest = this.abs(to); if (this.node(dest)?.kids) dest = this.abs(dest + '/' + a.split('/').pop());
        if (dest === a) throw new Error(`${name}: '${from}' and '${to}' are the same file`); if (dest.startsWith(a + '/')) throw new Error(`${name}: cannot put '${from}' inside itself`);
        const [q, x] = this.parent(dest); if (!q?.kids) throw new Error(`${name}: cannot create '${to}': No such file or directory`); q.kids[x] = structuredClone(n); if (name === 'mv') { const [r, y] = this.parent(a); delete r.kids[y]; if ((this.cwd + '/').startsWith(a + '/')) this.cwd = dest + this.cwd.slice(a.length); } return '';
      }
      case 'chmod': {
        const [m, ...files] = rest; if (!m || !files.length) throw new Error(`chmod: missing operand. ${HELP.chmod}`);
        const parts = m.split(',').map((x) => /^([ugoa]*)([+=-])([rwx]*)$/.exec(x));
        if (/^[ugoa]*[+=-][rwxXst]+$/.test(m) && !parts[0]) throw new Error(`chmod: ${m} is not supported here. Use a number, such as 2770, for the special bits`);
        if (!/^[0-7]{1,4}$/.test(m) && !parts.every(Boolean)) throw new Error(`chmod: invalid mode: '${m}'`);
        const change = (n) => {
          if (/^[0-7]/.test(m)) { n.mode = parseInt(m, 8) | (n.kids ? n.mode & 0o6000 : 0); return; } // a directory keeps setuid and setgid
          for (const [, who, op, letters] of parts) {
            const bits = [...letters].reduce((a, c) => a | { r: 4, w: 2, x: 1 }[c], 0);
            for (const w of (!who || who.includes('a') ? 'ugo' : who)) { const sh = { u: 6, g: 3, o: 0 }[w]; if (op === '+') n.mode |= bits << sh; else if (op === '-') n.mode &= ~(bits << sh); else n.mode = (n.mode & ~(7 << sh)) | bits << sh; }
          }
        };
        files.forEach((p) => { const n = this.node(p); if (!n) throw new Error(`chmod: cannot access '${p}': No such file or directory`); if (has('R')) this.walk(p, (q, k) => change(k)); else change(n); }); return '';
      }
      case 'find': {
        const from = args.findIndex((a) => /^[-(!]/.test(a)); const paths = from < 0 ? args : args.slice(0, from);
        const test = findTest(from < 0 ? [] : args.slice(from)); const out = [];
        for (const p of paths.length ? paths : ['.']) { if (!this.node(p)) throw new Error(`find: '${p}': No such file or directory`); this.walk(p, (q, n) => { if (test(q, n)) out.push(q); }); }
        return join(out);
      }
      case 'du': return join((rest.length ? rest : ['.']).flatMap((p) => {
        if (!this.node(p)) throw new Error(`du: cannot access '${p}': No such file or directory`); const out = [];
        this.walk(p, (q, m) => { const kb = Math.ceil(this.size(m) / 1024); if (m.kids || has('a') || q === p) out.unshift(`${has('h') ? human(kb * 1024) : kb}\t${q}`); });
        return has('s') ? out.slice(-1) : out;
      }));
      case 'sudo': throw new Error('you is not in the sudoers file. This incident will be reported.');
      case 'vim': case 'vi': case 'nano': throw new Error(`${name}: no editor here. Use echo "text" > file instead.`);
      default: {
        if (name.includes('/')) { const n = this.node(name); if (!n) throw new Error(`bash: ${name}: No such file or directory`); if (n.kids) throw new Error(`bash: ${name}: Is a directory`); if (!(n.mode & 0o100)) throw new Error(`bash: ${name}: Permission denied`); return n.text.split('\n').filter((l) => l.startsWith('echo ')).map((l) => this.exec('echo', this.tokens(l.slice(5)).map((t) => t.v), null)).join(''); }
        if (this.node(name) && !this.node(name).kids) throw new Error(`bash: ${name}: command not found. To run a file here, type ./${name}`);
        throw new Error(`bash: ${name}: command not found. Type "help" for the list.`);
      }
    }
  }
  walk(p, fn) { const n = this.node(p); fn(p, n); if (n.kids) for (const k of Object.keys(n.kids).sort()) this.walk(`${p.replace(/\/$/, '')}/${k}`, fn); }
  complete(line) {
    const word = /[^\s|><;&]*$/.exec(line)[0]; const first = /(^|[|;&]\s*)$/.test(line.slice(0, line.length - word.length));
    let opts;
    if (first && !word.includes('/')) opts = Object.keys(HELP).filter((k) => k.startsWith(word)).map((k) => k + ' ');
    else { const i = word.lastIndexOf('/'); const base = word.slice(0, i + 1); const n = this.node(base || '.'); opts = n?.kids ? Object.entries(n.kids).filter(([k]) => k.startsWith(word.slice(i + 1)) && (word.slice(i + 1).startsWith('.') || !k.startsWith('.'))).map(([k, v]) => base + k + (v.kids ? '/' : ' ')) : []; }
    if (!opts.length) return { line, opts };
    let pre = opts[0]; for (const o of opts) while (!o.startsWith(pre)) pre = pre.slice(0, -1);
    return { line: line.slice(0, line.length - word.length) + (pre.length > word.length ? pre : word), opts };
  }
}
const perm = (n) => (n.kids ? 'd' : '-') + [[6, 0o4000, 's'], [3, 0o2000, 's'], [0, 0o1000, 't']].map(([s, bit, c]) => {
  const m = n.mode >> s; const x = n.mode & bit ? (m & 1 ? c : c.toUpperCase()) : m & 1 ? 'x' : '-';
  return (m & 4 ? 'r' : '-') + (m & 2 ? 'w' : '-') + x;
}).join('');
// grep writes word edges as \< \> and has names for sets, such as [[:space:]].
const jsPattern = (p) => p.replace(/\\[<>]/g, '\\b').replace(/\[:(space|digit|alpha|alnum):\]/g, (_, s) => ({ space: '\\s', digit: '\\d', alpha: 'a-zA-Z', alnum: 'a-zA-Z0-9' })[s]);
const globRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');

// Puts a file back as it was, so a challenge can be done again after it was changed or deleted.
export function restore(sh, path) {
  let now = sh.root; let fresh = makeFs();
  const parts = path.split('/').filter(Boolean);
  for (const [i, name] of parts.entries()) {
    fresh = fresh.kids[name];
    if (i === parts.length - 1 || !Object.hasOwn(now.kids, name) || !now.kids[name].kids) { now.kids[name] = fresh; return; }
    now = now.kids[name];
  }
}

const log = accessLog().trim().split('\n');
// Where the huge file is, whatever it is called now. It must be deleted, not moved.
const hugeAt = (sh) => { let at; sh.walk('/', (p, n) => { if (n.size > 1e6) at = p; }); return at; };
const errors = log.filter((l) => / 500 /.test(l)).length;
const loose = log.filter((l) => /500/.test(l)).length;
const top = Object.entries(log.reduce((a, l) => { const ip = l.split(' ')[0]; a[ip] = (a[ip] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1])[0];
const topRow = new RegExp(`^\\s*${top[1]}\\s+${top[0].replace(/\./g, '\\.')}\\s*$`);
const only = (out, n) => out.trim() === String(n);
const echoes = (line) => /\becho\b/.test(line); // printing the answer by hand is not finding it

// needs: a file to restore first. ok(out, sh, line): solved by this command.
// near(out, sh, line): feedback for a common miss, or ''.
export const CHALLENGES = {
  'where-am-i': {
    hint: 'It stands for "print working directory".', answer: 'pwd', why: 'The prompt shows it too, with ~ for your home directory.',
    ok: (o, sh, line) => o.trim() === sh.cwd && !echoes(line),
    near: (o) => (/notes\.txt/.test(o) ? 'That shows what is in the directory, not which one it is.' : ''),
  },
  'hidden-files': {
    needs: '/home/you/.bashrc', hint: 'ls hides names that start with a dot. The -a flag shows them.', answer: 'ls -a ~', why: 'Names that start with a dot are left out unless you ask.',
    ok: (o, sh, line) => o.includes('.bashrc') && o.includes('notes.txt') && !echoes(line),
    near: (o) => (o.includes('notes.txt') ? 'One name is still missing. ls leaves out names that start with a dot.' : ''),
  },
  'read-notes': {
    needs: '/home/you/notes.txt', hint: 'cat prints a file.', answer: 'cat ~/notes.txt', why: 'Those are good questions for any first day.',
    ok: (o, sh, line) => o.includes('afraid to reboot') && !echoes(line),
    near: (o) => (/notes\.txt: No such file/.test(o) ? 'notes.txt is in your home directory. Are you there?' : ''),
  },
  'count-errors': {
    needs: '/var/log/nginx/access.log', hint: 'grep finds the lines and wc -l counts them. Put spaces around 500, or you will also match file sizes.', answer: 'grep " 500 " /var/log/nginx/access.log | wc -l', why: 'The spaces around 500 keep file sizes out of the count.',
    ok: (o, sh, line) => only(o, errors) && !echoes(line),
    near(o, sh, line) {
      if (loose !== errors && only(o, loose) && !echoes(line)) return 'That number is too high. Some lines match because 500 is part of a file size.';
      return / 500 /.test(o) ? 'You are looking at the right lines. Now count them.' : '';
    },
  },
  'top-address': {
    needs: '/var/log/nginx/access.log', hint: 'Take column 1, sort it so repeats sit together, count them with uniq -c, then sort the counts from highest to lowest.', answer: "awk '{print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -rn | head -1", why: 'sort, uniq -c, sort -rn is worth learning by heart. It ranks anything.',
    ok: (o, sh, line) => topRow.test(o.split('\n')[0]) && !echoes(line),
    near(o) {
      const rows = o.trim().split('\n');
      if (rows.slice(1).some((r) => topRow.test(r))) return 'The right row is there, but not on the first line. Change the order.';
      if (rows.length > 5 && rows.every((r) => /^\s*\d+ \d+\.\d+\.\d+\.\d+$/.test(r))) return 'The same address appears more than once. uniq only joins repeats that are next to each other.';
      return '';
    },
  },
  'run-deploy': {
    needs: '/home/you/deploy.sh', hint: 'ls -l shows no x in its permissions. chmod can add one.', answer: 'chmod u+x ~/deploy.sh && ~/deploy.sh', why: 'A file needs execute permission before you can run it by name.',
    ok: (o, sh, line) => /^Deployed version/m.test(o) && !echoes(line),
    near: (o) => (/deploy\.sh: Permission denied/.test(o) ? 'It refused. Look at its permissions with ls -l.' : /echo "Deployed/.test(o) ? 'That prints the script. Now run it.' : ''),
  },
  'huge-file': {
    needs: '/var/log/debug.log', hint: 'ls -lS /var/log puts the biggest first.', answer: 'rm /var/log/debug.log', why: 'On a real server, first find out what writes the file. A program that has it open keeps the space until it closes it.',
    ok: (o, sh) => !sh.node('/var/log/debug.log') && !hugeAt(sh) && Boolean(sh.node('/var/log/syslog')) && Boolean(sh.node('/var/log/nginx/access.log')),
    near(o, sh) {
      const at = hugeAt(sh);
      if (at && at !== '/var/log/debug.log') return `The huge file is still on the disk, at ${at}. Moving it frees no space.`;
      return !at && !sh.node('/var/log/debug.log') ? 'The huge file is gone, but so are logs you needed. Reset the server and delete only the huge one.' : '';
    },
  },
};
