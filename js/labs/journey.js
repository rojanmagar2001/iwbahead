import { $, $$, icon } from '../dom.js';
import { challenges, refs } from './challenges.js';

const HOPS = ['Browser', 'Resolver', 'Load balancer', 'App server', 'Database'];
const S = [
  [0, 0, 'Read the URL', 'The browser splits https://shop.example/cart into scheme, host and path. HTTPS means port 443. It checks its own cache first.', 'scheme=https  host=shop.example  port=443  path=/cart'],
  [0, 1, 'Ask for the address', 'No cached answer, so the system asks its DNS resolver. The resolver asks a root server, then the .example servers, then the domain\'s own name server.', 'shop.example.  IN  A  ?'],
  [1, 0, 'Get an answer', 'The reply carries an IP address and a TTL: how many seconds everyone may cache it.', 'shop.example.  300  IN  A  203.0.113.20'],
  [0, 2, 'Open a TCP connection', 'Three packets agree on sequence numbers before any data moves. This costs one round trip.', 'SYN  →\nSYN-ACK  ←\nACK  →'],
  [2, 0, 'Agree on encryption', 'TLS 1.3 takes one more round trip. The server proves its name with a certificate, and both sides derive the same session keys.', 'ClientHello  SNI=shop.example\nServerHello, Certificate, Finished\nFinished'],
  [0, 2, 'Send the request', 'Now the browser sends HTTP, encrypted. The load balancer decrypts it and picks a healthy server.', 'GET /cart HTTP/1.1\nHost: shop.example\nCookie: session=8f1c'],
  [2, 3, 'Forward it', 'The balancer passes the request on and adds a header with the visitor\'s real address. Otherwise the app would only see the balancer.', 'GET /cart HTTP/1.1\nX-Forwarded-For: 198.51.100.7'],
  [3, 4, 'Query the data', 'The app borrows an open connection from its pool. If the pool is empty, the request waits here. Many outages start at this step.', 'SELECT sku, qty FROM cart_items\nWHERE session_id = $1;'],
  [4, 3, 'Return rows', 'With an index on session_id, the database reads a few pages. Without one, it reads the whole table.', '3 rows  (0.4 ms)'],
  [3, 0, 'Send the page back', 'The app builds HTML and it travels back through the balancer. The browser finds links to CSS, scripts and images, and repeats much of this for each host.', 'HTTP/1.1 200 OK\nContent-Type: text/html\nCache-Control: private, no-store'],
];

// Solved by standing on the right step. early and late say what the clue rules out.
const step = (title, { early, late, hint, why }) => {
  const right = S.findIndex((x) => x[2] === title);
  return { hint, why, check: (_, { i }) => (i === right ? '' : i < right ? early : late) };
};
export const CHALLENGES = {
  refused: step('Open a TCP connection', {
    early: 'This step worked. To be refused, curl needed an address to call.',
    late: 'It never got this far. Nothing was accepting connections.',
    hint: 'Something answered, and the answer was no. Which step is the first to contact the site itself?',
    why: 'The name turned into an address, but nothing was listening on that port. The machine answered the first packet with a reset.',
  }),
  expired: step('Agree on encryption', {
    early: 'This step worked. The browser had to connect before it could see a certificate.',
    late: 'It never got this far. The browser sends nothing private to a server it does not trust.',
    hint: 'Look for the step where the server proves its name.',
    why: 'The browser checks the certificate during the TLS handshake, before it sends any HTTP.',
  }),
  'same-visitor': step('Forward it', {
    early: 'At this step the real address is not lost yet. The visitor is still talking to the load balancer.',
    late: 'By this step the app has already written the wrong address to its log.',
    hint: 'The app sees whoever connects to it. Which step makes that connection?',
    why: 'The balancer opens its own connection to the app. Only a header such as X-Forwarded-For can carry the visitor\'s address.',
  }),
  'pool-wait': step('Query the data', {
    early: 'Look further along. The app has the request already, because it is the one writing this log.',
    late: 'Look earlier. The wait ends before any rows come back.',
    hint: 'The app says it waited for a connection. Which connections does an app keep in a pool?',
    why: 'Every connection in the pool was in use, so requests queued for one. Waiting uses no CPU.',
  }),
  'round-trips': {
    fields: [{ name: 'ms', label: 'Time to the first byte', unit: 'ms' }],
    hint: 'Count what must go there and back, one after the other: opening the connection, agreeing on encryption, then asking for the page.',
    why: 'One round trip for TCP, one for TLS 1.3 and one for the request itself. This is why keeping connections open helps so much.',
    check({ ms }) {
      if (ms === 300) return '';
      if (ms === 100) return 'That is one round trip. The browser cannot ask for the page until the connection is ready.';
      if (ms === 200) return 'At that moment the connection is ready and the request can leave. The page has not come back yet.';
      if (ms === 250) return 'By then the request has only arrived. The answer has to travel back.';
      if (ms === 400) return 'That is one round trip too many. The address is cached, and TLS 1.3 needs fewer trips than TLS 1.2.';
      return ms < 300 ? 'That is too short. List what must finish before the page can come back.' : 'That is too long. Count only full round trips.';
    },
  },
};

export default function (el) {
  let i = 0;
  el.innerHTML = `<ol class="hops">${HOPS.map((h) => `<li>${h}</li>`).join('')}</ol><div class="wire" aria-hidden="true"><span></span></div>
   <div aria-live="polite"><p class="big" data-r="title"></p><p data-r="text"></p><pre class="packet" data-r="packet" tabindex="0" aria-label="What is sent"></pre></div>
   <div class="row"><button type="button" class="btn quiet" data-r="prev">${icon('prev')}Back</button><button type="button" class="btn" data-r="next">Next step${icon('next')}</button><span data-r="count" class="num"></span></div>`;
  const at = refs(el);
  const draw = () => {
    const [a, b, title, text, packet] = S[i];
    $$('.hops li', el).forEach((l, k) => {
      const on = k === a || k === b;
      l.classList.toggle('on', on);
      if (on) l.setAttribute('aria-current', 'step'); else l.removeAttribute('aria-current');
    });
    const x = (k) => (k + 0.5) / HOPS.length * 100;
    const w = $('.wire span', el);
    w.style.left = `${Math.min(x(a), x(b))}%`;
    w.style.width = `${Math.max(1, Math.abs(x(a) - x(b)))}%`;
    w.classList.toggle('back', b < a);
    at('title').textContent = title;
    at('text').textContent = text;
    at('packet').textContent = packet;
    at('count').textContent = `Step ${i + 1} of ${S.length}`;
    at('prev').disabled = i === 0;
    at('next').disabled = i === S.length - 1;
  };
  const go = (by, other) => (e) => {
    i += by;
    draw();
    if (e.currentTarget.disabled) at(other).focus(); // a disabled button would drop the focus
  };
  at('prev').addEventListener('click', go(-1, 'next'));
  at('next').addEventListener('click', go(1, 'prev'));
  draw();
  return challenges(el, {
    lab: 'journey',
    specs: CHALLENGES,
    state: () => ({ i }),
    onOpen: () => { i = 0; draw(); },
  }).stop;
}
