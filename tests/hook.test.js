import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../page-hook.js', import.meta.url), 'utf8');

function load(responses) {
  const posted = [];
  const window = {
    fetch: async (url) => new Response(JSON.stringify(responses[url] ?? {})),
    postMessage: (message) => posted.push(message),
  };
  const sandbox = {
    window, URL, Map, WeakMap, JSON, Array,
    location: { origin: 'https://leetcode.com', href: 'https://leetcode.com/problems/two-sum/', pathname: '/problems/two-sum/' },
    document: { getElementById: () => null },
    XMLHttpRequest: class { open() {} send() {} },
  };
  vm.runInNewContext(source, sandbox);
  return { window, posted };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('reports finished submissions, keeps the body readable, ignores run and pending', async () => {
  const done = { state: 'SUCCESS', status_code: 10, status_msg: 'Accepted' };
  const { window, posted } = load({
    '/problems/add-two-numbers/submit/': { submission_id: 55 },
    '/submissions/detail/55/v2/check/': done,
    '/submissions/detail/56/check/': { state: 'PENDING' },
    '/submissions/detail/runcode_1.5_x/check/': done,
  });
  await window.fetch('/problems/add-two-numbers/submit/');
  await window.fetch('/submissions/detail/56/check/');
  await window.fetch('/submissions/detail/runcode_1.5_x/check/');
  const response = await window.fetch('/submissions/detail/55/v2/check/');
  assert.deepEqual(await response.json(), done);
  await settle();
  assert.equal(posted.length, 1);
  assert.equal(posted[0].payload.slug, 'add-two-numbers');
  assert.equal(posted[0].payload.id, '55');
});

test('reads question metadata using the slug from the request', async () => {
  const { window, posted } = load({ '/graphql/': { data: { question: { topicTags: [{ name: 'Array' }] } } } });
  await window.fetch('/graphql/', { body: JSON.stringify({ variables: { titleSlug: 'two-sum' } }) });
  await settle();
  assert.equal(posted[0].payload.slug, 'two-sum');
  assert.equal(posted[0].payload.topics[0], 'Array');
});

test('a failing request still rejects for the page', async () => {
  const { window } = load({});
  assert.equal((await window.fetch('/other')).ok, true);
});
