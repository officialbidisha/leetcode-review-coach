// Isolated world. Forwards page observations to the service worker and notes which
// problem is open. The service worker validates everything again.
(() => {
  'use strict';
  let lastSlug;
  let timer;

  function send(type, payload) {
    try {
      chrome.runtime.sendMessage({ type, payload }).catch(() => {});
    } catch {
      clearInterval(timer); // the extension was reloaded or removed
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== 'lrc-page' || !['verdict', 'meta'].includes(data.type)) return;
    if (JSON.stringify(data.payload ?? null).length > 2000) return;
    send(data.type, data.payload);
  });

  // LeetCode is a single page app; watching the path covers in-app navigation.
  function watch() {
    const slug = /^\/problems\/([a-z0-9-]+)/.exec(location.pathname)?.[1];
    if (slug && slug !== lastSlug) send('opened', { slug });
    lastSlug = slug;
  }
  timer = setInterval(watch, 1000);
  watch();
})();
