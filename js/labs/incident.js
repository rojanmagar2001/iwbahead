import { $, $$, esc } from '../dom.js';
const CASES = [
  { t: 'Uploads stopped working', s: '14:02. Users report that photo uploads fail with "Internal Server Error". Browsing the site still works.',
    c: [
      ['Check the error log', 2, '$ tail -3 /var/log/app/error.log\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/a81f\'\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/c22e\'\nOSError: [Errno 28] No space left on device: \'/srv/uploads/tmp/f09b\''],
      ['Check disk space', 1, '$ df -h /srv\nFilesystem  Size  Used Avail Use% Mounted on\n/dev/sdb1   200G   61G  129G  33% /srv'],
      ['Check inodes', 1, '$ df -i /srv\nFilesystem   Inodes    IUsed IFree IUse% Mounted on\n/dev/sdb1  13107200 13107200     0  100% /srv'],
      ['Check CPU and memory', 2, '$ uptime; free -h\n14:05:10 up 91 days, load average: 0.42, 0.40, 0.38\nMem: 15Gi total, 6.1Gi used, 8.2Gi available'],
      ['Restart the app', 5, '$ sudo systemctl restart app\nThe app comes back. Uploads still fail.'],
    ],
    a: ['The disk is full of large photos', 'The filesystem has run out of inodes', 'The app has a memory leak', 'The uploads directory has the wrong permissions'], r: 1,
    w: 'Every file needs an inode, and the number is usually fixed when the filesystem is created. Millions of tiny temp files used them all while 129 GB stayed free. "No space left on device" covers both cases, so run df -h and df -i together. Delete old temp files now, then schedule the cleanup.' },
  { t: 'The API is down for some people', s: '09:00. Mobile users say every API call fails. Your browser loads the website fine. Nobody deployed anything.',
    c: [
      ['Call the API with curl', 1, '$ curl -sv https://api.shop.example/health\n* SSL certificate problem: certificate has expired\ncurl: (60) SSL certificate problem: certificate has expired'],
      ['Look at the certificate', 1, '$ openssl s_client -connect api.shop.example:443 -servername api.shop.example </dev/null 2>/dev/null | openssl x509 -noout -subject -enddate\nsubject=CN = api.shop.example\nnotAfter=Mar  4 08:59:59 2026 GMT'],
      ['Check DNS', 1, '$ dig +short api.shop.example\n203.0.113.20'],
      ['Check the API process', 2, '$ systemctl is-active api && curl -s localhost:8080/health\nactive\n{"status":"ok"}'],
      ['Review recent deploys', 4, 'Last deploy: 6 days ago. No config changes since.'],
    ],
    a: ['DNS points to the wrong server', 'The API process crashed', 'The TLS certificate expired', 'A firewall blocks mobile networks'], r: 2,
    w: 'The process is healthy and DNS is right, but clients refuse the expired certificate. "Nobody changed anything" is a clue: time passed. Renew it now. Then find out why automatic renewal failed, and alert when any certificate has under 21 days left.' },
  { t: 'Everything is slow', s: '20:15. A sale just started. Pages that took 200 ms now take 12 seconds. No errors yet.',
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
export default function (el) {
  let k = 0; let spent; let used; let done;
  const start = (n) => {
    k = n; spent = 0; used = new Set(); done = null; const c = CASES[k];
    el.innerHTML = `<div class="chips" role="group" aria-label="Choose an incident">${CASES.map((x, i) => `<button type="button" class="chip" data-case="${i}" aria-pressed="${i === k}">${x.t}</button>`).join('')}</div>
      <p class="page">${c.s}</p><p class="num" id="clock"></p>
      <div class="checks">${c.c.map((x, i) => `<button type="button" class="check-btn" data-c="${i}"><span>${x[0]}</span><small>${x[1]} min</small></button>`).join('')}</div>
      <div id="ev" aria-live="polite"></div>
      <fieldset class="opts"><legend>What is the cause?</legend>${c.a.map((a, i) => `<button type="button" class="opt" data-a="${i}">${a}</button>`).join('')}</fieldset><div id="res" aria-live="polite"></div>`;
    clock();
  };
  const clock = () => { $('#clock', el).textContent = `Time spent: ${spent} minutes`; };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.case) { start(+b.dataset.case); $(`[data-case="${k}"]`, el).focus(); return; }
    const c = CASES[k];
    if (b.dataset.c && !used.has(b.dataset.c)) {
      used.add(b.dataset.c); const [t, m, out] = c.c[b.dataset.c]; if (done === null) spent += m; b.classList.add('used'); b.setAttribute('aria-disabled', 'true'); clock();
      $('#ev', el).insertAdjacentHTML('beforeend', `<pre class="packet" tabindex="0" aria-label="${esc(t)}">${esc(out)}</pre>`);
    } else if (b.dataset.a && done === null) {
      if (+b.dataset.a === c.r) {
        done = true; b.classList.add('right');
        const n = used.size;
        $('#res', el).innerHTML = `<p class="big">Found it in ${spent} minutes${n ? ` with ${n} check${n > 1 ? 's' : ''}` : ', without looking. Lucky guesses do not hold up at 3 am: go back and run the checks'}.</p><p>${c.w}</p>`;
      } else { spent += 5; b.classList.add('wrong'); b.disabled = true; clock(); $('#res', el).innerHTML = '<p>That does not fix it, and it cost 5 minutes. Which check would tell these causes apart?</p>'; }
    }
  });
  start(0);
}
