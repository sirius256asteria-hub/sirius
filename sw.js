/*
  α Canis Majoris — オフライン用 Service Worker
  「オフラインモード」をオンにしたときだけ登録される (offline.js).

  ・サイト内のファイル: 通信できればネットから取り (保存も更新), できなければ保存分を返す
  ・CDN のライブラリやフォント: 保存分があればそれを使い, なければ取って保存する
  ・/api/ (いいね) は扱わない
*/
const CACHE = 'sirius-offline-v1';
const CDN = /^(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com)$/;
const NAV_TIMEOUT = 4000; // 通信が遅いときに保存分へ切り替えるまでの時間 (ms)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// /blog/2, /blog/2/index.html, /blog/2/?tag=x を同じ鍵にそろえる
function key(u) {
  const x = new URL(u);
  if (x.origin !== self.location.origin) return x.href;
  let p = x.pathname.replace(/index\.html?$/i, '');
  const last = p.split('/').pop();
  if (last && !/\.[a-z0-9]+$/i.test(last)) p += '/';
  return x.origin + p;
}

// リダイレクトを経た応答はそのままではページの表示に使えないので作り直す
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return;
    e.respondWith(fromSite(req));
  } else if (CDN.test(url.hostname)) {
    e.respondWith(fromCDN(req));
  }
});

async function fromSite(req) {
  const cache = await caches.open(CACHE);
  const k = key(req.url);
  const net = fetch(req).then(async res => {
    if (res.ok && res.type === 'basic') {
      const c = await clean(res.clone());
      cache.put(k, c).catch(() => {});
    }
    return res;
  });
  try {
    if (req.mode === 'navigate') {
      // ページは通信を優先. ただし遅すぎるときは保存分を出す
      const saved = await cache.match(k);
      if (!saved) return await net;
      return await Promise.race([
        net,
        new Promise(resolve => setTimeout(() => resolve(saved), NAV_TIMEOUT))
      ]);
    }
    return await net;
  } catch (err) {
    const saved = await cache.match(k);
    if (saved) return saved;
    if (req.mode === 'navigate') return offlinePage();
    throw err;
  }
}

async function fromCDN(req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req.url);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req.url, res.clone()).catch(() => {});
  return res;
}

function offlinePage() {
  const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>オフライン - α Canis Majoris</title>
<link rel="stylesheet" href="/style.css"></head><body>
<header><h1>オフラインです</h1></header>
<div class="container"><div class="section">
<p>このページはまだ保存されていません．通信できる場所で開くと，次からはオフラインでも読めます．</p>
<p><a href="/">ホームへ</a></p>
</div></div></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
