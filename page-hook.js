// Runs in the page (MAIN world). Observes responses only: requests and responses are
// passed through untouched, and every observation is wrapped so it cannot break the page.
(() => {
  'use strict';
  const CHECK = /^\/submissions\/detail\/(\d+)\/(?:v2\/)?check\/?$/;
  const SUBMIT = /\/problems\/([a-z0-9-]+)\/submit\/?$/;
  const GRAPHQL = /^\/graphql\/?$/;
  const slugs = new Map(); // submission id -> problem slug

  const pageSlug = () => /\/problems\/([a-z0-9-]+)/.exec(location.pathname)?.[1];
  const post = (type, payload) => window.postMessage({ source: 'lrc-page', type, payload }, location.origin);

  function pathOf(url) {
    const u = new URL(url, location.href);
    return u.origin === location.origin ? u.pathname : '';
  }

  const wanted = (path) => CHECK.test(path) || SUBMIT.test(path) || GRAPHQL.test(path);

  function meta(question, slug) {
    if (!question || !slug) return;
    const { title, difficulty, topicTags } = question;
    if (!title && !difficulty && !Array.isArray(topicTags)) return;
    post('meta', {
      slug,
      title,
      difficulty,
      topics: Array.isArray(topicTags) ? topicTags.slice(0, 12).map((t) => t?.name) : undefined,
    });
  }

  // Server rendered pages may carry the question in __NEXT_DATA__ instead of fetching it.
  function embeddedMeta(slug) {
    const node = document.getElementById('__NEXT_DATA__');
    if (!node) return;
    const queries = JSON.parse(node.textContent).props?.pageProps?.dehydratedState?.queries ?? [];
    for (const q of queries) {
      const question = q.state?.data?.question;
      if (question && (question.titleSlug === slug || JSON.stringify(q.queryKey).includes(`"${slug}"`))) meta(question, slug);
    }
  }

  function handle(path, requestBody, json) {
    const submit = SUBMIT.exec(path);
    const check = CHECK.exec(path);
    if (submit && json?.submission_id != null) {
      slugs.set(String(json.submission_id), submit[1]);
      if (slugs.size > 50) slugs.delete(slugs.keys().next().value);
    } else if (check && json?.state === 'SUCCESS') {
      const id = check[1];
      const slug = slugs.get(id) ?? pageSlug();
      if (!slug) return;
      try { embeddedMeta(slug); } catch {}
      post('verdict', { id, slug, state: json.state, statusCode: json.status_code, statusMsg: json.status_msg });
    } else if (GRAPHQL.test(path)) {
      const question = json?.data?.question;
      if (!question) return;
      let asked;
      try { asked = JSON.parse(requestBody).variables?.titleSlug; } catch {}
      meta(question, question.titleSlug ?? asked);
    }
  }

  const originalFetch = window.fetch;
  window.fetch = function fetch(...args) {
    const result = originalFetch.apply(this, args);
    try {
      const [input, init] = args;
      const path = pathOf(typeof input === 'string' || input instanceof URL ? input : input.url);
      if (wanted(path)) {
        result
          .then((response) => response.clone().json())
          .then((json) => handle(path, init?.body, json))
          .catch(() => {});
      }
    } catch {}
    return result;
  };

  // LeetCode asks for its XHR responses as blobs.
  async function readJson(xhr) {
    const body = xhr.response;
    if (xhr.responseType === 'json') return body;
    if (xhr.responseType === 'blob') return JSON.parse(await body.text());
    if (xhr.responseType === 'arraybuffer') return JSON.parse(new TextDecoder().decode(body));
    return JSON.parse(body);
  }

  const requests = new WeakMap();
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function (...args) {
    try { requests.set(this, pathOf(args[1])); } catch {}
    return open.apply(this, args);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const path = requests.get(this);
    if (path && wanted(path)) {
      this.addEventListener('load', () => {
        readJson(this).then((json) => handle(path, args[0], json)).catch(() => {});
      }, { once: true });
    }
    return send.apply(this, args);
  };
})();
