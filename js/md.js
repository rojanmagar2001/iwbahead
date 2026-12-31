// A small Markdown reader with the extra blocks lessons use. See README.md for the format.
import { esc, icon, slug } from './dom.js';
import { parseQuiz } from './questions.js';

let link = (href) => href;
export const setLinker = (fn) => { link = fn; };

export function inline(src) {
  const codes = [];
  let s = src.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const ext = /^https?:/.test(href);
      return `<a href="${ext ? href : link(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// The first word after ``` is the language. Later words are for tests/code.mjs.
function code(info, lines) {
  const [lang] = info.split(' ');
  const shell = ['sh', 'bash', 'console'].includes(lang);
  // In C and Rust a # starts a directive or an attribute.
  const comment = ['rust', 'c'].includes(lang) ? /^\s*\/\// : /^\s*(#|\/\/)(?!!)/;
  const body = lines.map((l) => {
    if (lang === 'console') return l.startsWith('$ ') || l.startsWith('# ')
      ? (l[0] === '$' ? `<b class="cmd"><i>$ </i>${esc(l.slice(2))}</b>` : `<span class="com">${esc(l)}</span>`)
      : `<span class="outp">${esc(l)}</span>`;
    return comment.test(l) ? `<span class="com">${esc(l)}</span>` : esc(l);
  }).join('\n');
  const copy = lang === 'console' ? lines.filter((l) => l.startsWith('$ ')).map((l) => l.slice(2)).join('\n') : lines.join('\n');
  const label = { console: 'Terminal', sh: 'Shell', bash: 'Bash', py: 'Python', yaml: 'YAML', hcl: 'Terraform', rust: 'Rust', c: 'C', text: '', '': '' }[lang] ?? lang;
  const btn = lang === 'text' ? '' : `<button class="copy" type="button" data-copy="${esc(copy)}">${icon('copy')}<span>Copy${shell && lang === 'console' ? ' commands' : ''}</span></button>`;
  return `<figure class="code">${label || btn ? `<figcaption>${label}${btn}</figcaption>` : ''}<pre tabindex="0"><code>${body}</code></pre></figure>`;
}

function blocks(lines, ctx) {
  let out = '';
  let i = 0;
  const isStart = (l) => /^(#{2,3} |```|:::|- |> |\d+\. |\|)/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) {
      const buf = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) buf.push(lines[i]);
      i++;
      out += code(l.slice(3).trim(), buf);
    } else if (l.startsWith(':::')) {
      const [, name, arg] = /^:::(\w+)\s*(.*)$/.exec(l);
      const buf = [];
      if (name !== 'widget') {
        for (i++; i < lines.length && lines[i].trim() !== ':::'; i++) buf.push(lines[i]);
      }
      i++;
      out += custom(name, arg, buf, ctx);
    } else if (/^#{2,3} /.test(l)) {
      const n = l.startsWith('### ') ? 3 : 2;
      const text = l.slice(n + 1);
      if (n === 2) ctx.toc.push({ id: slug(text), text });
      out += `<h${n} id="${slug(text)}" tabindex="-1">${inline(text)}</h${n}>`;
      i++;
    } else if (/^(- |\d+\. )/.test(l)) {
      const ordered = /^\d/.test(l);
      const items = [];
      for (; i < lines.length && lines[i].trim(); i++) {
        if (/^(- |\d+\. )/.test(lines[i])) items.push(lines[i].replace(/^(- |\d+\. )/, ''));
        else if (/^\s+\S/.test(lines[i])) items[items.length - 1] += ' ' + lines[i].trim();
        else break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out += `<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`;
    } else if (/^> /.test(l)) {
      const buf = [];
      for (; i < lines.length && lines[i].startsWith('> '); i++) buf.push(lines[i].slice(2));
      out += `<blockquote>${blocks(buf, ctx)}</blockquote>`;
    } else if (l.startsWith('|')) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith('|'); i++) rows.push(lines[i].split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|')));
      const [head, , ...body] = rows;
      out += `<div class="table" tabindex="0"><table><thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    } else {
      const buf = [l];
      for (i++; i < lines.length && lines[i].trim() && !isStart(lines[i]); i++) buf.push(lines[i]);
      out += `<p>${inline(buf.join(' '))}</p>`;
    }
  }
  return out;
}

const split = (buf) => {
  const at = buf.indexOf('---');
  if (at < 0) throw new Error('block needs a --- divider');
  return [buf.slice(0, at), buf.slice(at + 1)];
};

function custom(name, arg, buf, ctx) {
  if (name === 'widget') return `<div class="lab" data-widget="${esc(arg)}"></div>`;
  if (name === 'quiz') { ctx.quiz.push(...parseQuiz(buf, ctx.report)); return '<div data-quiz></div>'; }
  if (name === 'predict') {
    const [q, a] = split(buf);
    const id = `p${ctx.predicts++}`;
    return `<section class="predict" aria-label="Predict first"><h3 class="box-h">Predict first</h3>${blocks(q, ctx)}
      <label for="${id}">Your guess</label><textarea id="${id}" rows="2" placeholder="A rough answer is enough."></textarea>
      <button type="button" class="btn" data-reveal="${id}-a" aria-expanded="false">Compare with the answer</button>
      <div class="answer" id="${id}-a" tabindex="-1" hidden>${blocks(a, ctx)}</div></section>`;
  }
  if (name === 'myth') {
    const [m, t] = split(buf);
    return `<section class="myth" aria-label="Common mistake"><div><h3 class="box-h">People think</h3>${blocks(m, ctx)}</div><div><h3 class="box-h">What happens</h3>${blocks(t, ctx)}</div></section>`;
  }
  if (name === 'debate') return `<section class="debate"><h3 class="box-h">Engineers disagree: ${inline(arg)}</h3>${blocks(buf, ctx)}</section>`;
  if (name === 'try') {
    // Ticked steps are saved under this id, so it must not depend on other blocks.
    const id = `t${ctx.tries++}`;
    const steps = [];
    // Each numbered step may be followed by indented-free blocks such as code.
    for (const l of buf) { if (/^\d+\. /.test(l)) steps.push([l.replace(/^\d+\. /, '')]); else if (steps.length) steps.at(-1).push(l); }
    return `<section class="try"><h3 class="box-h">Try it: ${inline(arg)}</h3><ol>${steps.map((s, k) => `<li><input type="checkbox" id="${id}-${k}" data-step="${id}-${k}" aria-label="Step ${k + 1} done"><div>${blocks(s, ctx)}</div></li>`).join('')}</ol></section>`;
  }
  throw new Error(`Unknown block :::${name}`);
}

// Returns { html, toc, quiz }. Mistakes in quiz blocks go to report(message).
export function render(src, report) {
  const ctx = { toc: [], quiz: [], predicts: 0, tries: 0, report };
  const html = blocks(src.replace(/\r/g, '').split('\n'), ctx);
  return { html, toc: ctx.toc, quiz: ctx.quiz };
}
