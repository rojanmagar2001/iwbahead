export const LABS = [
  { id: 'terminal', title: 'Practice terminal', about: 'A small Linux shell with real-looking logs and seven missions. You cannot break anything.' },
  { id: 'incident', title: 'Incident room', about: 'Three outages. Pick which checks to run, spend minutes wisely, then name the cause.' },
  { id: 'subnet', title: 'Subnet calculator', about: 'Slide the prefix and watch network bits turn into host bits.' },
  { id: 'chmod', title: 'Permission builder', about: 'Toggle read, write and execute, and see the octal and symbolic forms agree.' },
  { id: 'journey', title: 'Follow a request', about: 'Step through everything that happens between pressing Enter and seeing a page.' },
  { id: 'balancer', title: 'Load balancer', about: 'Send traffic at four servers, slow one down, kill another, and compare algorithms.' },
  { id: 'kube', title: 'Reconcile loop', about: 'Kill pods and drain nodes while a tiny Kubernetes puts things back.' },
  { id: 'slo', title: 'Error budget', about: 'Turn a reliability target into minutes of allowed downtime.' },
  { id: 'cron', title: 'Cron reader', about: 'Type a schedule, read it in English, and see the next five runs.' },
  { id: 'raid', title: 'RAID planner', about: 'Pull disks out of an array and see which layouts survive.' },
];

export async function mount(el) {
  const id = el.dataset.widget;
  const lab = LABS.find((l) => l.id === id);
  if (!lab) throw new Error(`No lab called ${id}`);
  const head = el.dataset.bare === undefined ? `<h3 class="lab-h">${lab.title}</h3>` : '';
  el.innerHTML = `${head}<div class="lab-body"></div>`;
  const mod = await import(`./${id}.js`);
  // A lab may return a cleanup function, called when the reader leaves the page.
  return mod.default(el.querySelector('.lab-body'));
}
