import { esc } from '../dom.js';
import { challenges, refs } from './challenges.js';

// t title, s symptoms, c checks [name, minutes, output], a causes, r the right cause, w why.
// key: checks that prove the cause; one of them is enough. limit: minutes for a good result.
export const CASES = [
  { id: 'uploads', limit: 6, key: [2], t: 'Uploads stopped working', s: '14:02. Users report that photo uploads fail with "Internal Server Error". Browsing the site still works.',
    c: [
      ['Check the error log', 2, '$ tail -3 /var/log/app/error.log\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/a81f\'\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/c22e\'\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/f09b\''],
      ['Check disk space', 1, '$ df -h /srv\nFilesystem  Size  Used Avail Use% Mounted on\n/dev/sdb1   200G   61G  129G  33% /srv'],
      ['Check inodes', 1, '$ df -i /srv\nFilesystem   Inodes    IUsed IFree IUse% Mounted on\n/dev/sdb1  13107200 13107200     0  100% /srv'],
      ['Check CPU and memory', 2, '$ uptime; free -h\n14:05:10 up 91 days, load average: 0.42, 0.40, 0.38\nMem: 15Gi total, 6.1Gi used, 8.2Gi available'],
      ['Restart the app', 5, '$ sudo systemctl restart app\nThe app comes back. Uploads still fail.'],
    ],
    a: ['The disk is full of large photos', 'The filesystem has run out of inodes', 'The app has a memory leak', 'The uploads directory has the wrong permissions'], r: 1,
    w: 'Every file needs an inode, and the number is usually fixed when the filesystem is created. Millions of tiny temp files used them all while 129 GB stayed free. "No space left on device" covers both cases, so run df -h and df -i together. Delete old temp files now, then schedule the cleanup.' },
  { id: 'api-down', limit: 4, key: [0, 1], t: 'The API is down for some people', s: '09:00. Mobile users say every API call fails. Your browser loads the website fine. Nobody deployed anything.',
    c: [
      ['Call the API with curl', 1, '$ curl -sv https://api.shop.example/health\n* SSL certificate problem: certificate has expired\ncurl: (60) SSL certificate problem: certificate has expired'],
      ['Look at the certificate', 1, '$ openssl s_client -connect api.shop.example:443 -servername api.shop.example </dev/null 2>/dev/null | openssl x509 -noout -subject -enddate\nsubject=CN = api.shop.example\nnotAfter=Mar  4 08:59:59 2026 GMT'],
      ['Check DNS', 1, '$ dig +short api.shop.example\n203.0.113.20'],
      ['Check the API process', 2, '$ systemctl is-active api && curl -s localhost:8080/health\nactive\n{"status":"ok"}'],
      ['Review recent deploys', 4, 'Last deploy: 6 days ago. No config changes since.'],
    ],
    a: ['DNS points to the wrong server', 'The API process crashed', 'The TLS certificate expired', 'A firewall blocks mobile networks'], r: 2,
    w: 'The process is healthy and DNS is right, but clients refuse the expired certificate. "Nobody changed anything" is a clue: time passed. Renew it now. Then find out why automatic renewal failed, and alert when any certificate has under 21 days left.' },
  { id: 'slow-site', limit: 8, key: [2, 3], t: 'Everything is slow', s: '20:15. A sale just started. Pages that took 200 ms now take 12 seconds. No errors yet.',
    c: [
      ['Check web server CPU', 1, '$ uptime\n20:16:02 up 40 days, load average: 0.81, 0.77, 0.60   (8 cores)'],
      ['Check database CPU and disk', 2, 'Database CPU 22%. Disk busy 9%. No slow queries over 100 ms.'],
      ['Check the app log', 2, '$ tail -3 app.log\nWARN pool: waited 11204 ms for a connection (size=10 in_use=10 waiting=212)\nWARN pool: waited 11391 ms for a connection (size=10 in_use=10 waiting=219)\nWARN pool: waited 11418 ms for a connection (size=10 in_use=10 waiting=223)'],
      ['See what holds connections', 3, 'SELECT state, count(*) FROM pg_stat_activity GROUP BY state;\n idle in transaction | 10\n\nAll ten are in the checkout handler, which calls the payment provider while a transaction is open.'],
      ['Add two more web servers', 10, 'New servers join. Pages are still slow. The database now has more idle connections.'],
    ],
    a: ['The web servers need more CPU', 'The database needs a bigger disk', 'Requests are queueing for a database connection', 'The network link is saturated'], r: 2,
    w: 'Low CPU with high latency means requests are waiting, so look for a queue. Each checkout held a connection while it waited on the payment provider, and ten checkouts emptied the pool. Raising the pool size buys time. The lasting fix is to call the provider outside the transaction and to set a timeout.' },
];

const caseOf = (id) => CASES.find((c) => c.id === id);

// Why a right answer does not count as a good result, or '' when it does.
export function shortfall(c, { spent, used, wrong }) {
  if (!used.some((i) => c.key.includes(i))) return 'You named the cause without evidence that proves it. Which check would convince a colleague?';
  if (wrong) return 'You found it, but after a wrong guess. Run a check that tells the causes apart before you answer.';
  if (spent > c.limit) return `You found it, but it took ${spent} minutes and the limit is ${c.limit}. Some checks could not tell these causes apart.`;
  return '';
}

export const CHALLENGES = Object.fromEntries(CASES.map((c) => [c.id, {
  why: '',
  hint: {
    uploads: 'Read the error first. Then ask what else can run out on a disk besides space.',
    'api-down': 'The website works and the API does not. Start by doing what a phone does: call the API.',
    'slow-site': 'If a server is slow but not busy, it is waiting. Look for what it waits on.',
  }[c.id],
  check: (_, state) => shortfall(c, state),
}]));

export default function (el) {
  el.innerHTML = '<div data-r="case"></div>';
  const at = refs(el);
  let c; let spent; let used; let wrong; let done;

  const clock = () => { at('clock').textContent = `Time spent: ${spent} ${spent === 1 ? 'minute' : 'minutes'}`; };
  function start(id) {
    c = caseOf(id);
    spent = 0; used = []; wrong = 0; done = false;
    at('case').innerHTML = `<p class="page">${c.s}</p><p class="num" data-r="clock"></p>
      <div class="checks" role="group" aria-label="Checks you can run">${c.c.map((x, i) => `<button type="button" class="check-btn" data-c="${i}"><span>${x[0]}</span><small>${x[1]} min</small></button>`).join('')}</div>
      <div data-r="evidence" aria-live="polite"></div>
      <fieldset class="opts"><legend>What is the cause?</legend>${c.a.map((a, i) => `<button type="button" class="opt" data-a="${i}">${a}</button>`).join('')}</fieldset>
      <div data-r="result" aria-live="polite"></div>
      <p><button type="button" class="btn quiet" data-again hidden>Start this case again</button></p>`;
    clock();
  }
  const panel = challenges(el, { lab: 'incident', specs: CHALLENGES, live: true, always: true, onOpen: start });

  function check(b) {
    const i = Number(b.dataset.c);
    if (used.includes(i)) return;
    const [name, minutes, output] = c.c[i];
    // Checks after the answer are for the curious. They do not count.
    if (!done) { used.push(i); spent += minutes; }
    else if (b.classList.contains('used')) return;
    b.classList.add('used');
    b.setAttribute('aria-disabled', 'true');
    clock();
    at('evidence').insertAdjacentHTML('beforeend', `<pre class="packet" tabindex="0" aria-label="${esc(name)}">${esc(output)}</pre>`);
  }
  function answer(b) {
    if (done || b.getAttribute('aria-disabled')) return;
    b.setAttribute('aria-disabled', 'true');
    if (Number(b.dataset.a) !== c.r) {
      wrong++; spent += 5;
      b.classList.add('wrong');
      clock();
      at('result').innerHTML = '<p>That does not fix it, and it cost 5 minutes. Which check would tell these causes apart?</p>';
      return;
    }
    done = true;
    b.classList.add('right');
    const n = used.length;
    // The panel is above the case and may be off the screen, so the reason is shown here.
    const missed = shortfall(c, { spent, used, wrong });
    at('result').innerHTML = `<p class="big">Found it in ${spent} minutes with ${n || 'no'} check${n === 1 ? '' : 's'}.</p><p><strong>${missed ? `Not saved yet. ${missed}` : 'Saved as solved. The other cases are above.'}</strong></p><p>${c.w}</p>`;
    at('case').querySelector('[data-again]').hidden = false;
    if (missed) panel.fail('Not saved yet.');
    else panel.solve('You had the evidence before you answered.');
  }
  at('case').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.c) check(b);
    else if (b.dataset.a) answer(b);
    else {
      panel.fail('');
      start(c.id);
      at('case').querySelector('[data-c]').focus();
    }
  });
  return panel.stop;
}
