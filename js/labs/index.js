// The list of labs, and what other pages need to know about them.
import { get, solvedLabs, solveLab } from '../store.js';

// Challenge ids are saved in the browser, so never rename one. How each is checked is in the
// lab's own file, in CHALLENGES.
export const LABS = [
  {
    id: 'terminal',
    title: 'Practice terminal',
    about: 'A small Linux shell with real-looking logs and seven challenges. You cannot break anything.',
    challenges: [
      { id: 'where-am-i', text: 'Find out which directory you are in.' },
      { id: 'hidden-files', text: 'List everything in your home directory, including the hidden file.' },
      { id: 'read-notes', text: 'Read notes.txt.' },
      { id: 'count-errors', text: 'Checkout is failing. Count the 500 errors in /var/log/nginx/access.log.' },
      { id: 'top-address', text: 'Which IP address sends the most requests? Put it on the first line of your output, with its count.' },
      { id: 'run-deploy', text: 'Run deploy.sh. It will refuse at first, so find out why and fix it.' },
      { id: 'huge-file', text: 'Something in /var/log is huge. Find it and delete it.' },
    ],
  },
  {
    id: 'incident',
    title: 'Incident room',
    about: 'Three outages. Pick which checks to run, spend minutes wisely, then name the cause.',
    challenges: [
      { id: 'uploads', text: 'Uploads stopped working. Find the cause in 6 minutes or less, with evidence and no wrong guess.' },
      { id: 'api-down', text: 'The API is down for some people. Find the cause in 4 minutes or less, with evidence and no wrong guess.' },
      { id: 'slow-site', text: 'Everything is slow. Find the cause in 8 minutes or less, with evidence and no wrong guess.' },
    ],
  },
  {
    id: 'subnet',
    title: 'Subnet calculator',
    about: 'Slide the prefix and watch network bits turn into host bits.',
    challenges: [
      { id: 'count-hosts', text: 'How many hosts can have an address in a /27 subnet?' },
      { id: 'fit-50', text: 'You need a subnet for 50 hosts. Which prefix gives the smallest one that fits?' },
      { id: 'broadcast', text: 'A server has the address 172.16.45.200/20. What is the broadcast address of its subnet?' },
      { id: 'same-subnet', text: '10.4.70.12 and 10.4.97.3 must reach each other without a router. What is the longest prefix that puts both in one subnet?' },
      { id: 'split', text: 'Split 192.168.10.0/24 into equal subnets, as large as possible, so that five teams get one each. What is the network address of the fifth subnet?' },
    ],
  },
  {
    id: 'chmod',
    title: 'Permission builder',
    about: 'Toggle read, write and execute, and see the octal and symbolic forms agree.',
    challenges: [
      { id: 'private-key', text: 'Set the mode for a private SSH key. Its owner reads and edits it. Nobody else has any access.' },
      { id: 'app-config', text: 'A config file holds a password. Its owner edits it. The app reads it through the group. Nobody else can see it.' },
      { id: 'fix-777', text: 'Someone set a script to 777. Everyone must still be able to read and run it, but only the owner may change it.' },
      { id: 'team-directory', text: 'This is a directory. The owner and the group list, add and delete files in it. Everyone else is locked out.' },
      { id: 'drop-box', text: 'This is a drop box directory. The owner has full access. The group and everyone else can add files, but cannot list what is there.' },
    ],
  },
  {
    id: 'journey',
    title: 'Follow a request',
    about: 'Step through everything that happens between pressing Enter and seeing a page.',
    challenges: [
      { id: 'refused', text: 'curl says "Connection refused". Go to the step that failed, then check.' },
      { id: 'expired', text: 'The browser says the certificate has expired. Go to the step that failed, then check.' },
      { id: 'same-visitor', text: 'The app log shows the address 10.0.1.5 for every visitor. That is the load balancer. Go to the step that should have passed on the real address, then check.' },
      { id: 'pool-wait', text: 'Pages take 12 seconds, but every CPU is nearly idle. The app log says "waited 11204 ms for a connection". Go to the step where the time is lost, then check.' },
      { id: 'round-trips', text: 'A round trip to the site takes 100 ms. The address is already cached and there is no open connection. The site uses TCP and TLS 1.3. Ignore the time the server needs. How long until the first byte of the page arrives?' },
    ],
  },
  {
    id: 'balancer',
    title: 'Load balancer',
    about: 'Send traffic at four servers, slow one down, kill another, and compare algorithms.',
    challenges: [
      { id: 'capacity', text: 'All four servers are healthy. Set Traffic to the most they can take without queues that keep growing.' },
      { id: 'slow-round-robin', text: 'Server B is slow. Keep round robin. Set Traffic to the most the pool can take without a queue that keeps growing.' },
      { id: 'slow-best', text: 'Server B is still slow. Choose an algorithm and set Traffic so that the pool carries as much as possible without a queue that keeps growing.' },
      { id: 'dead-share', text: 'Server C is dead and health checks are off. With round robin, what percentage of requests fail?' },
      { id: 'black-hole', text: 'Server C is dead and health checks are off. One algorithm makes far more than a quarter of requests fail. Choose it, then say why it happens.' },
    ],
  },
  {
    id: 'kube',
    title: 'Reconcile loop',
    about: 'Kill pods and drain nodes while a tiny Kubernetes puts things back.',
    challenges: [
      { id: 'stay-at-two', text: 'Get down to two running pods, and make it stay that way.' },
      { id: 'one-pending', text: 'Keep all three nodes open. Make exactly one pod wait because no node has room.' },
      { id: 'node-loss', text: 'Set the largest number of replicas that can all keep running with one node gone. Drain a node to prove it.' },
      { id: 'rebalance', text: 'Node 1 is back after a repair, but it is empty. Get at least two pods running on it. Keep 6 replicas and all three nodes open.' },
    ],
  },
  {
    id: 'slo',
    title: 'Error budget',
    about: 'Turn a reliability target into minutes of allowed downtime.',
    challenges: [
      { id: 'minutes', text: 'The target is 99.8% over 30 days. How many minutes of full downtime does that allow?' },
      { id: 'requests-left', text: 'The target is 99.95% of requests. The service expects 4 million requests this month, and 1,500 have failed. How many more can fail?' },
      { id: 'burn', text: 'The target is 99.9% over 30 days, and traffic is steady. A bad release makes 10% of requests fail. How many hours until the whole budget is gone?' },
      { id: 'in-series', text: 'Your service needs two others to answer each request. Each is up 99.9% of the time, and they fail independently. What is the best availability you can expect, before counting your own failures?' },
    ],
  },
  {
    id: 'cron',
    title: 'Cron reader',
    about: 'Type a schedule, read it in English, and see the next five runs.',
    challenges: [
      { id: 'nightly', text: 'Write a schedule for 03:15 every day.' },
      { id: 'weekdays', text: 'Write a schedule for 08:30 from Monday to Friday.' },
      { id: 'office-hours', text: 'Write a schedule for every 10 minutes, every day. The first run is at 09:00 and the last is at 16:50.' },
      { id: 'quarterly', text: 'Write a schedule for midnight at the start of January, April, July and October. It runs once in each of those months.' },
      { id: 'either-day', text: 'A colleague wrote 0 6 1-7 * 1 and expects one run a month, on the first Monday. How many times does it run in a 30-day month that starts on a Monday?' },
    ],
  },
  {
    id: 'raid',
    title: 'RAID planner',
    about: 'Pull disks out of an array and see which layouts survive.',
    challenges: [
      { id: 'fewest-disks', text: 'You need at least 20 TB usable, and any one disk may fail. Choose the layout and disk count that use the fewest disks.' },
      { id: 'any-two', text: 'You have six disks. Keep at least 16 TB usable and survive any two failures. Fail two disks to prove it.' },
      { id: 'lucky-ten', text: 'Build RAID 10 with eight disks. Fail as many as you can without losing the data.' },
      { id: 'compare', text: 'You have twelve disks of 8 TB each. How many more usable TB does RAID 6 give than RAID 10?' },
    ],
  },
  {
    id: 'cache-walk',
    title: 'Walk through a cache',
    about: 'Read a table in different orders, and see which visits have to go to memory.',
    challenges: [
      { id: 'by-row', text: 'The whole table is read by row. How many misses are there?' },
      { id: 'column-fits', text: 'Read the table by column. Choose the smallest cache with which this causes no more misses than reading by row.' },
      { id: 'strips', text: 'The cache has only 4 lines, and you may not read by row. Find a way with just 32 misses.' },
      { id: 'total', text: 'A hit takes 1 ns and a miss takes 100 ns. How long does it take to read the whole table by row?' },
    ],
  },
  {
    id: 'interleave',
    title: 'Two threads, step by step',
    about: 'You are the scheduler. Find the order in which correct-looking code goes wrong.',
    challenges: [
      { id: 'lose-one', text: 'Two threads each add 1 to count. Make the result 1.' },
      { id: 'orders', text: 'Each of the two threads runs its three steps in order. In how many ways can the six steps be mixed?' },
      { id: 'both-zero', text: 'Each thread stores 1 in its own variable, then reads the other one. Make both read 0.' },
      { id: 'with-seqcst', text: 'Now the same program uses SeqCst everywhere. Which result has become impossible?' },
    ],
  },
  {
    id: 'crash',
    title: 'Pull the plug',
    about: 'Put the steps of a commit in order, and see what survives a crash at every point.',
    challenges: [
      { id: 'kill', text: 'Without any sync, find an order that survives kill -9 at every point. The client must get its answer, and the page must change.' },
      { id: 'power', text: 'Use all six steps, and survive a power failure at every point.' },
      { id: 'fast', text: 'Survive a power failure at every point with all six steps, and answer the client as early as possible.' },
      { id: 'no-log', text: 'Someone wants to do without a log: change the page, sync it, then answer. Why is that not safe?' },
    ],
  },
  {
    id: 'lsm',
    title: 'Grow an LSM tree',
    about: 'Put, delete, flush and compact, and count how many files a read has to open.',
    challenges: [
      { id: 'three-reads', text: 'Without Bloom filters, find a key with a get that has to read three files.' },
      { id: 'hidden', text: 'Read a key that was deleted while an older file still holds its value.' },
      { id: 'gone', text: 'Delete a key so thoroughly that neither its value nor its tombstone is left anywhere. Keep at least one other key in a file.' },
      { id: 'amplify', text: 'You put 8 different keys, and then compact. How many entries were written to files in total?' },
    ],
  },
  {
    id: 'raft',
    title: 'Five servers and a broken cable',
    about: 'Hold elections, split the network, and try to make Raft lose a write.',
    challenges: [
      { id: 'two-leaders', text: 'Get two servers to believe that they are the leader, at the same time.' },
      { id: 'uncommitted', text: 'Make a leader accept a write that it cannot commit.' },
      { id: 'refused', text: 'Make a server lose an election because its log is out of date, although it can reach a majority.' },
      { id: 'overwritten', text: 'Get an entry onto at least three servers, and then make it vanish from all five. Raft allows this, because it was never committed.' },
    ],
  },
];

export const findLab = (id) => LABS.find((l) => l.id === id);
// The labs of one course, in the order its course.json lists them.
export const courseLabs = (course) => course.labs.map(findLab);

// The terminal used to save only how many missions were done, in order.
export function carryMissions() {
  const done = findLab('terminal').challenges.slice(0, get('mission'));
  done.forEach((c) => solveLab('terminal', c.id));
}

// { solved, total } for one lab. Use this, not solvedLabs(), so old missions count.
export function labCount(id) {
  carryMissions();
  const { challenges } = findLab(id);
  const saved = solvedLabs(id);
  return { solved: challenges.filter((c) => saved.includes(c.id)).length, total: challenges.length };
}

export async function mount(el) {
  const id = el.dataset.widget;
  const lab = findLab(id);
  if (!lab) throw new Error(`No lab called ${id}`);
  const head = el.dataset.bare === undefined ? `<h3 class="lab-h">${lab.title}</h3>` : '';
  el.innerHTML = `${head}<div class="lab-body"></div>`;
  carryMissions();
  const mod = await import(`./${id}.js`);
  // Every lab returns a function that stops it, called when the reader leaves the page.
  return mod.default(el.querySelector('.lab-body'));
}
