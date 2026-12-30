// Starts the service worker, sw.js, which keeps a copy of the site for use without a connection.
// The site works the same without it: over plain http, in private mode, or in an old browser.
export async function workOffline() {
  try {
    if (!navigator.serviceWorker || !navigator.locks) return;
    // Wait for the page first, so saving the whole site does not slow it down.
    if (document.readyState !== 'complete') {
      await new Promise((done) => { addEventListener('load', done, { once: true }); });
    }
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  } catch { /* the browser refused, so this visit needs a connection */ }
}
