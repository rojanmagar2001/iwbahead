// Compiles every Rust and C block in the lessons and projects, and runs the ones with a main().
// Needs cargo and gcc:  npm run code [part of a file name]
// The words after the language say what to expect:
//   ```rust         must compile. With a main() it must also run and exit with 0.
//   ```rust build   must compile, but is not run, because it waits for input or needs a file.
//   ```rust fails   must not compile. The lesson is about the error.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../courses/', import.meta.url));
const only = process.argv[2] ?? '';
const work = await mkdtemp(path.join(tmpdir(), 'iwb-code-'));

const run = (cmd, args, cwd, timeout = 120000) => new Promise((done) => {
  execFile(cmd, args, { cwd, timeout, maxBuffer: 1e7 }, (error, out, err) => done({ ok: !error, text: `${out}${err}`, error }));
});

async function blocks() {
  const found = [];
  const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.md') && f.includes(only));
  for (const file of files.sort()) {
    const lines = (await readFile(path.join(root, file), 'utf8')).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = /^```(rust|c)( \w+)?$/.exec(lines[i]);
      if (!m) continue;
      const start = i + 1;
      while (lines[++i] !== '```');
      found.push({ where: `${file}:${start}`, lang: m[1], mode: m[2]?.trim(), code: lines.slice(start, i).join('\n') });
    }
  }
  return found;
}

// The only crate the lessons use is libc, so build it once and give it to rustc.
async function buildLibc() {
  const dir = path.join(work, 'libc');
  await mkdir(path.join(dir, 'src'), { recursive: true });
  await writeFile(path.join(dir, 'src/lib.rs'), '');
  await writeFile(path.join(dir, 'Cargo.toml'), '[package]\nname = "deps"\nversion = "0.0.0"\nedition = "2021"\n[dependencies]\nlibc = "0.2"\n');
  // Cargo says where it put the library, which differs between versions and settings.
  const built = await run('cargo', ['build', '--quiet', '--message-format=json'], dir);
  if (!built.ok) throw new Error(`cannot build libc\n${built.text}`);
  return built.text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l))
    .find((m) => m.target?.name === 'libc').filenames.find((f) => f.endsWith('.rlib'));
}

async function check({ lang, mode, code }, n, libc) {
  const dir = path.join(work, String(n));
  await mkdir(dir);
  const main = lang === 'rust' ? /fn main\(/.test(code) : /int main\(/.test(code);
  const source = lang === 'rust' ? 'main.rs' : 'main.c';
  await writeFile(path.join(dir, source), code);
  const built = lang === 'rust'
    ? await run('rustc', ['--edition', '2024', '-O', '-A', 'warnings', '--crate-type', main ? 'bin' : 'lib', 
      '--extern', `libc=${libc}`, '-o', 'out', source], dir)
    : await run('gcc', ['-Werror=implicit-function-declaration', '-std=gnu11', '-Wall', '-Wno-unused', ...(main ? [] : ['-c']), '-pthread', '-o', 'out', source], dir);
  if (mode === 'fails') return built.ok ? 'compiles, but should not' : '';
  if (!built.ok) return built.text;
  if (!main || mode === 'build') return '';
  const ran = await run(path.join(dir, 'out'), [], dir, 30000);
  if (process.env.SHOW) console.log(ran.text);
  return ran.ok ? '' : `failed when run: ${ran.error.message}\n${ran.text}`;
}

const list = await blocks();
const libc = await buildLibc();
let failed = 0;
const queue = [...list.entries()];
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [n, block] = next;
    const problem = await check(block, n, libc);
    if (problem) { failed++; console.error(`${block.where}: ${problem}`); }
  }
}));
await rm(work, { recursive: true, force: true });
console.log(`${list.length} code blocks, ${failed} with problems.`);
process.exitCode = failed ? 1 : 0;
