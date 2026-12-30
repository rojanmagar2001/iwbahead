// The service worker: makes the site work offline and lets it be installed.
//
// It keeps whole copies of the site, called releases. A page takes every file from the one release
// it was opened with, so an old module can never meet a new one, even in a tab left open for days.
//
// How updates arrive, with no build step and no version number to raise: each time the site is
// opened, every file is checked with the server. The browser's own cache makes that cheap, since
// an unchanged file costs an empty reply. A release is named after a hash of its contents, so any
// change makes a new one. The page waits up to PATIENCE for that check. If it takes longer, or
// there is no connection, the page opens from the release it has, and the next visit gets the new
// one. Network-first for each file would be simpler, but one failed request would mix versions.
//
// What is saved: the files in offline.json, and everything that courses/index.json leads to.

const PATIENCE = 1500; // milliseconds a page waits for the update check
const GIVE_UP = 120000; // milliseconds before a check that hangs is dropped

const SCOPE = self.registration.scope;
// Other sites can share this origin, as all of one person's GitHub Pages do. Touch only our own.
const PREFIX = `iwbahead:${new URL(SCOPE).pathname}:`;
const META = `${PREFIX}meta`; // which release is current, and which one each open page uses

const at = (path) => new URL(path, SCOPE).href;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/* ---------- Small saved values ---------- */

async function recall(key) {
  const found = await (await caches.open(META)).match(at(key));
  return found?.text();
}
const remember = async (key, value) => (await caches.open(META)).put(at(key), new Response(value));

/* ---------- Downloading a release ---------- */

// Returns { path, type, bytes }, or undefined when the server has no such file. One missing lesson
// must not hold back every later update. Any other failure stops the whole check.
async function download(path, signal) {
  const response = await fetch(at(path), { cache: 'no-cache', signal });
  if (response.status === 404 && path !== './') return undefined;
  if (!response.ok || response.redirected) throw new Error(`${path} returned ${response.status}`);
  return { path, type: response.headers.get('content-type') ?? '', bytes: await response.arrayBuffer() };
}

async function downloadAll() {
  const signal = AbortSignal.timeout(GIVE_UP);
  const get = (path) => download(path, signal);
  const parse = (file) => JSON.parse(new TextDecoder().decode(file.bytes));

  const course = async ({ id }) => {
    const dir = `courses/${id}`;
    const [info, glossary] = await Promise.all([get(`${dir}/course.json`), get(`${dir}/glossary.json`)]);
    const { tracks, guides } = parse(info);
    return [info, glossary, ...await Promise.all([
      ...tracks.flatMap((t) => t.lessons).map((l) => get(`${dir}/lessons/${l.id}.md`)),
      ...guides.map((g) => get(`${dir}/guides/${g.id}.md`)),
    ])];
  };
  const parts = await Promise.all([
    get('offline.json').then((list) => Promise.all(parse(list).map(get))),
    get('courses/index.json').then(async (list) => [list, ...(await Promise.all(parse(list).map(course))).flat()]),
  ]);
  const files = parts.flat().filter(Boolean);
  return { files, name: PREFIX + await hash(files) };
}

async function hash(files) {
  const digest = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const lines = await Promise.all(files.map(async (f) => `${f.path} ${f.type} ${hex(await digest(f.bytes))}`));
  return hex(await digest(new TextEncoder().encode(lines.sort().join('\n'))));
}

async function update() {
  let next = await downloadAll();
  const current = await recall('current');
  if (next.name === current) return;
  // A deployment can land between two requests. Accept only what was the same twice in a row.
  for (let tries = 0; ; tries++) {
    const again = await downloadAll();
    if (again.name === next.name) break;
    if (tries === 3) throw new Error('the site is still changing');
    next = again;
  }
  const cache = await caches.open(next.name);
  await Promise.all(next.files.map((f) => cache.put(
    at(f.path),
    new Response(f.bytes, { headers: { 'content-type': f.type } }),
  )));
  if (current) await remember('previous', current);
  await remember('current', next.name); // last, so a half-saved release is never used
}

// Deletes releases that no open page uses. A page that is opening right now may not be in the list
// of pages yet. It has the current release, or the one before if an update lands at that moment.
async function tidy() {
  const meta = await caches.open(META);
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((c) => c.id));
  const keep = new Set([META, await recall('current'), await recall('previous')]);
  for (const { url } of await meta.keys()) {
    const id = url.split('page/')[1];
    if (!id) continue;
    if (open.has(id)) keep.add(await recall(`page/${id}`));
    else if (!releases.has(id)) await meta.delete(url);
  }
  const ours = (await caches.keys()).filter((name) => name.startsWith(PREFIX));
  await Promise.all(ours.filter((name) => !keep.has(name)).map((name) => caches.delete(name)));
}

// One check at a time, even while a new version of this worker installs beside the old one.
let checking;
function check() {
  checking ??= navigator.locks.request(PREFIX, async () => {
    try { await update(); } finally { await tidy(); }
  }).finally(() => { checking = undefined; });
  return checking;
}

/* ---------- Answering requests ---------- */

const releases = new Map(); // page id -> release, for pages seen since this worker woke up

async function assign(id, release) {
  if (!id) return;
  releases.set(id, release);
  await remember(`page/${id}`, release);
}

// The release a page was opened with, or the current one if this worker has not met the page before.
async function releaseOf(id) {
  if (releases.has(id)) return releases.get(id);
  const saved = id && await recall(`page/${id}`);
  if (saved) {
    releases.set(id, saved);
    return saved;
  }
  const current = await recall('current');
  if (current) await assign(id, current);
  return current;
}

// caches.open would create a release that is gone, so look before opening.
const find = async (release, url) => (release && await caches.has(release)
  ? (await caches.open(release)).match(url) : undefined);

async function openSite(event, checked) {
  await Promise.race([checked, wait(PATIENCE)]);
  const release = await recall('current');
  const page = await find(release, SCOPE);
  if (page) await assign(event.resultingClientId, release);
  return page;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(check());
});

// Pages that opened before this worker existed join it now, so the first visit is enough.
async function takeOver() {
  const open = await self.clients.matchAll({ includeUncontrolled: true });
  await Promise.all(open.filter((c) => c.url.startsWith(SCOPE)).map((c) => releaseOf(c.id)));
  await self.clients.claim();
}
self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(SCOPE)) return;

  let answer;
  if (request.mode === 'navigate') {
    if (![at('./'), at('index.html')].includes(url.origin + url.pathname)) return;
    const checked = check().catch(() => {}); // offline, or the server is in trouble
    event.waitUntil(checked);
    answer = openSite(event, checked);
  } else {
    answer = releaseOf(event.clientId).then((release) => find(release, url.href));
  }
  // Without a saved copy, or if the browser's storage fails, do what a site without a worker does.
  event.respondWith(answer.catch(() => {}).then((found) => found ?? fetch(request)));
});
