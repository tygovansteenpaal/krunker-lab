/* language: JavaScript — krunker/extension/background.js
 *
 * Registers the bundle with Page.addScriptToEvaluateOnNewDocument (the only
 * injection point that lands before Krunker's inline scripts).
 *
 * Reload policy — this is what broke joining:
 *   the MV3 worker is killed after ~30s idle, and an in-memory "already
 *   reloaded" flag dies with it. On the next navigation the worker woke up,
 *   saw a fresh tab and reloaded again, which killed the navigation that
 *   clicking PLAY had just started. So the tab bounced back to the menu every
 *   time.
 *
 *   Now: the flag lives in chrome.storage.session, and before reloading we ask
 *   the page whether it already has the bundle. A tab is reloaded at most once
 *   per browser session, no matter how the worker restarts.
 */

const FILES = ['scene.js', 'cheat.js', 'menu.js', 'bridge.js'];

async function bundle() {
  const parts = [];
  const v = '?v=' + Date.now();
  for (const f of FILES) {
    const res = await fetch(chrome.runtime.getURL(f) + v);
    parts.push(await res.text());
  }
  return parts.join('\n;\n');
}

function isKrunker(url) {
  return typeof url === 'string' && /^https:\/\/(www\.)?krunker\.io\//.test(url);
}

async function evaluate(tabId, expression) {
  const r = await chrome.debugger.sendCommand({ tabId }, 'Runtime.evaluate',
    { expression, returnByValue: true });
  return r && r.result ? r.result.value : undefined;
}

const busy = new Set();

function badge(text, title) {
  try {
    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color: text ? '#c0392b' : '#00000000' });
    chrome.action.setTitle({ title: title || 'Krunker Lab' });
  } catch (e) {}
}

async function ensure(tabId) {
  if (busy.has(tabId)) return;
  busy.add(tabId);
  try {
    try { await chrome.debugger.attach({ tabId }, '1.3'); } catch (e) { /* already attached */ }
    await chrome.debugger.sendCommand({ tabId }, 'Page.enable');

    const source = await bundle();
    await chrome.debugger.sendCommand({ tabId }, 'Page.addScriptToEvaluateOnNewDocument', { source });

    // already live in this document?
    let present = false;
    try { present = await evaluate(tabId, '!!(window.__krScene && window.__krScene.scene)'); } catch (e) {}
    if (present) return;

    const key = 'reloaded:' + tabId;
    const got = await chrome.storage.session.get(key);
    if (got[key]) return;                       // never reload a tab twice

    await chrome.storage.session.set({ [key]: Date.now() });
    await chrome.debugger.sendCommand({ tabId }, 'Page.reload', { ignoreCache: false });
    badge('', 'Krunker Lab — injected');
  } catch (err) {
    // the usual cause: DevTools is open on this tab, and a tab can only have
    // one debugger session
    badge('!', 'Krunker Lab — ' + (err && err.message ? err.message : 'attach failed'));
    throw err;
  } finally {
    setTimeout(() => busy.delete(tabId), 1500);
  }
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!isKrunker(tab.url)) return;
  if (info.status !== 'loading') return;
  ensure(tabId).catch((e) => console.warn('[krlab]', e && e.message));
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove('reloaded:' + tabId).catch(() => {});
});

// when the worker restarts, the debugger is gone; re-register without reloading
chrome.runtime.onStartup.addListener(rearm);
chrome.runtime.onInstalled.addListener(rearm);

async function rearm() {
  const list = await chrome.tabs.query({ url: ['https://krunker.io/*', 'https://*.krunker.io/*'] });
  for (const t of list) {
    if (t.id == null) continue;
    try { await ensure(t.id); } catch (e) {}
  }
}

// diagnostic hooks used by the test harness (no effect on normal use)
self.__probe = async (tabId, expression) => {
  try { return await evaluate(tabId, expression); } catch (e) { return 'ERR ' + (e && e.message); }
};
self.__tabs = async () => (await chrome.tabs.query({ url: ['https://krunker.io/*', 'https://*.krunker.io/*'] }))
  .map((t) => ({ id: t.id, url: t.url, status: t.status }));
