import { $, $$, icon, esc } from '../dom.js';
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
export default function (el) {
  let i = 0;
  el.innerHTML = `<ol class="hops">${HOPS.map((h) => `<li>${h}</li>`).join('')}</ol><div class="wire" aria-hidden="true"><span></span></div>
   <div aria-live="polite"><p class="big" id="h"></p><p id="b"></p><pre class="packet" id="p" tabindex="0"></pre></div>
   <div class="row"><button type="button" class="btn quiet" id="prev">${icon('prev')}Back</button><button type="button" class="btn" id="next">Next step${icon('next')}</button><span id="c" class="num"></span></div>`;
  const draw = () => {
    const [a, b, h, t, p] = S[i];
    $$('.hops li', el).forEach((l, k) => l.classList.toggle('on', k === a || k === b));
    const x = (k) => (k + 0.5) / HOPS.length * 100;
    const w = $('.wire span', el); w.style.left = `${Math.min(x(a), x(b))}%`; w.style.width = `${Math.max(1, Math.abs(x(a) - x(b)))}%`; w.classList.toggle('back', b < a);
    $('#h', el).textContent = h; $('#b', el).textContent = t; $('#p', el).innerHTML = esc(p);
    $('#c', el).textContent = `Step ${i + 1} of ${S.length}`;
    $('#prev', el).disabled = i === 0; $('#next', el).disabled = i === S.length - 1;
  };
  $('#prev', el).addEventListener('click', () => { i--; draw(); });
  $('#next', el).addEventListener('click', () => { i++; draw(); });
  draw();
}
