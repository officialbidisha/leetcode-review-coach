import { emptyData, isSlug, parseMeta, parseVerdict, rate, recordMeta, recordOpen, recordVerdict, remove, stats } from './core.js';

const ALARM = 'badge';

const load = async () => ({ ...emptyData(), ...(await chrome.storage.local.get(Object.keys(emptyData()))) });

async function updateBadge(data) {
  const { due } = stats(data ?? (await load()), Date.now());
  await chrome.action.setBadgeBackgroundColor({ color: '#3b47b8' });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text: due ? (due > 99 ? '99+' : String(due)) : '' });
}

// All writes go through one queue so that concurrent messages cannot overwrite each other.
let queue = Promise.resolve();
function update(change) {
  const run = queue.then(async () => {
    const data = change(await load());
    await chrome.storage.local.set(data);
    await updateBadge(data);
  });
  queue = run.catch(() => {});
  return run;
}

function changeFor(message, sender) {
  if (sender.id !== chrome.runtime.id || !message) return null;
  const { type, payload } = message;
  const now = Date.now();
  // Popup messages change ratings and delete records, so content scripts may not send them.
  if (sender.url?.startsWith(chrome.runtime.getURL(''))) {
    if (type === 'rate' && isSlug(payload?.slug)) return (d) => rate(d, payload.slug, payload.rating, payload.reason, payload.ofSolve === true, now);
    if (type === 'delete' && isSlug(payload?.slug)) return (d) => remove(d, payload.slug);
    return null;
  }
  if (!sender.url?.startsWith('https://leetcode.com/')) return null;
  if (type === 'opened' && isSlug(payload?.slug)) return (d) => recordOpen(d, payload.slug, now);
  if (type === 'meta') {
    const meta = parseMeta(payload);
    return meta && ((d) => recordMeta(d, meta));
  }
  if (type === 'verdict') {
    const verdict = parseVerdict(payload);
    return verdict && ((d) => recordVerdict(d, verdict, now));
  }
  return null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const change = changeFor(message, sender);
  if (!change) return false;
  update(change).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
  return true;
});

async function ensureAlarm() {
  if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: 30 });
  await updateBadge();
}

chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(ensureAlarm);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) updateBadge();
});
