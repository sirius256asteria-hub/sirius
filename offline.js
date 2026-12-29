/*
  オフラインモード
  ・ボタン一つでサイト内の全ページ・スクリプト・画像・使っているライブラリを保存し,
    Service Worker (sw.js) を登録して通信なしでも開けるようにする.
  ・ボタンはヘッダーのメニューとフッターに出る.
  ・保存するページはトップから辿れるリンクを順に調べて集める (一覧の手入力は不要).
*/
(() => {
  'use strict';
  if (!('serviceWorker' in navigator) || !('caches' in window) || !window.isSecureContext) return;

  const CACHE = 'sirius-offline-v1';
  const META = 'sirius-offline-meta';
  const SITE_ORIGINS = new Set([location.origin, 'https://sirius.sirius256asteria.workers.dev']);
  const CDN = /^(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|unpkg\.com)$/;
  // ページから直接は見えないが使うファイル
  const EXTRA = ['/', '/blog/dev/', '/pdf-viewer/', '/style.css', '/menu.js', '/intro.js', '/offline.js', '/blog/posts.js', '/blog/blog.js',
    '/blog/giscus-theme.css', '/site.webmanifest', '/favicon.ico', '/icon-32.png', '/icon-192.png',
    '/icon-512.png', '/apple-touch-icon.png',
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'];
  // MathJax (CHTML) が表示時に読み込むフォント
  const MJ = 'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/';
  const MJ_FONTS = ['AMS-Regular', 'Calligraphic-Bold', 'Calligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular',
    'Main-Bold', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic', 'Math-Regular', 'SansSerif-Bold',
    'SansSerif-Italic', 'SansSerif-Regular', 'Script-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular',
    'Size4-Regular', 'Typewriter-Regular', 'Vector-Bold', 'Vector-Regular', 'Zero']
    .map(n => `${MJ}output/chtml/fonts/woff-v2/MathJax_${n}.woff`);
  const MAX_FILES = 400;

  /* ---------- URL ---------- */
  // サイト内なら「今のオリジン + 正規化したパス」, CDN ならそのまま, それ以外は null
  function resolve(href, base) {
    if (!href || /^(mailto|tel|javascript|data|blob):/i.test(href) || href.startsWith('#')) return null;
    let x;
    try { x = new URL(href, base); } catch { return null; }
    if (SITE_ORIGINS.has(x.origin)) {
      if (x.pathname.startsWith('/api/')) return null;
      let p = x.pathname.replace(/index\.html?$/i, '');
      const last = p.split('/').pop();
      if (last && !/\.[a-z0-9]+$/i.test(last)) p += '/';
      return location.origin + p;
    }
    if (CDN.test(x.hostname)) return x.href;
    return null;
  }
  const isPage = u => u.startsWith(location.origin) && (/\/$/.test(u) || /\.html?$/i.test(u));

  /* ---------- 収集と保存 ---------- */
  async function save(onProgress) {
    const cache = await caches.open(CACHE);
    const pages = new Map();   // url → html
    const files = new Set(EXTRA.map(u => resolve(u, location.origin)));
    const menuPages = (window.SITE_MENU || [])
      .map(item => resolve(typeof item === 'string' ? item : item && item.href, location.origin))
      .filter(u => u && isPage(u));
    const queue = [...new Set([resolve('/', location.origin), ...menuPages])];
    const seen = new Set();
    let usesMathJax = false;

    // 1. ページを辿る
    while (queue.length && seen.size < MAX_FILES) {
      const url = queue.shift();
      if (seen.has(url)) continue;
      seen.add(url);
      onProgress(`ページを調べています… ${pages.size}`);
      let res;
      try { res = await fetch(url, { cache: 'no-cache' }); } catch { continue; }
      if (!res.ok) continue;
      if (!(res.headers.get('content-type') || '').includes('text/html')) { files.add(url); continue; }
      const html = await res.text();
      pages.set(url, html);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const base = res.url;
      const add = (attr, el) => {
        const u = resolve(el.getAttribute(attr), base);
        if (!u) return;
        if (isPage(u)) { if (!seen.has(u)) queue.push(u); } else files.add(u);
      };
      doc.querySelectorAll('a[href]').forEach(el => add('href', el));
      doc.querySelectorAll('link[href]').forEach(el => {
        if (/preconnect|dns-prefetch|canonical|alternate/i.test(el.rel)) return;
        add('href', el);
      });
      doc.querySelectorAll('script[src], img[src], source[src], audio[src], video[src], iframe[src]').forEach(el => add('src', el));
      const refresh = doc.querySelector('meta[http-equiv="refresh" i]');
      if (refresh) {
        // <meta http-equiv="refresh" content="0; url=…"> の転送先も辿る
        const m = (refresh.getAttribute('content') || '').match(/url\s*=\s*['"]?([^'"]+)/i);
        const u = m && resolve(m[1].trim(), base);
        if (u) { if (isPage(u)) { if (!seen.has(u)) queue.push(u); } else files.add(u); }
      }
      if (/mathjax@3\.2\.2\/es5\/tex-mml-chtml/.test(html)) usesMathJax = true;
    }
    if (usesMathJax) MJ_FONTS.forEach(u => files.add(u));

    // 2. CSS の中の @import / url() も辿る (日本語フォント本体は表示時に保存)
    const cssList = [...files].filter(u => /\.css(\?|$)/i.test(u) || u.startsWith('https://fonts.googleapis.com/'));
    for (const css of cssList) {
      try {
        const text = await (await fetch(css, { mode: 'cors', credentials: 'omit' })).text();
        for (const m of text.matchAll(/(?:@import\s+(?:url\()?|url\()\s*['"]?([^'")\s]+)['"]?/g)) {
          const u = resolve(m[1], css);
          if (u) files.add(u);
          else if (/^https:\/\/fonts\.googleapis\.com\//.test(new URL(m[1], css).href)) files.add(new URL(m[1], css).href);
        }
      } catch {}
    }

    // 3. 保存
    pages.forEach((_, u) => files.delete(u));
    const todo = [...files].slice(0, MAX_FILES);
    const total = pages.size + todo.length;
    let done = 0, bytes = 0, failed = 0, missing = 0;
    const failedList = [];
    const tick = () => onProgress(`保存中… ${done} / ${total}`);

    for (const [u, html] of pages) {
      await cache.put(u, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
      bytes += new Blob([html]).size; done++; tick();
    }
    const worker = async () => {
      while (todo.length) {
        const u = todo.shift();
        try {
          const cross = !u.startsWith(location.origin);
          let res = await fetch(u, cross ? { mode: 'cors', credentials: 'omit' } : { cache: 'no-cache' }).catch(() => null);
          if (cross && (!res || !res.ok)) res = await fetch(u, { mode: 'no-cors' }).catch(() => null);
          if (res && (res.ok || res.type === 'opaque')) {
            if (res.redirected) res = new Response(await res.blob(), { status: 200, headers: res.headers });
            if (res.type !== 'opaque') bytes += (await res.clone().blob()).size;
            await cache.put(u, res);
          } else if (res && res.status === 404) {
            missing++; // まだ置いていないファイル (「Coming Soon」のリンクなど) は失敗に数えない
          } else { failed++; failedList.push(u); }
        } catch { failed++; failedList.push(u); }
        done++; tick();
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));

    const meta = { pages: pages.size, files: total - failed - missing, bytes, failed, missing, failedList: failedList.slice(0, 20), at: Date.now() };
    try { localStorage.setItem(META, JSON.stringify(meta)); } catch {}
    return meta;
  }

  async function enable(onProgress) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
    return save(onProgress);
  }

  async function disable() {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter(r => new URL(r.scope).origin === location.origin).map(r => r.unregister()));
    await caches.delete(CACHE);
    try { localStorage.removeItem(META); } catch {}
  }

  async function isOn() {
    const [reg, has] = await Promise.all([navigator.serviceWorker.getRegistration('/'), caches.has(CACHE)]);
    return !!reg && has;
  }

  /* ---------- 表示 ---------- */
  const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 12.8h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const boxes = [];
  function makeBox(where, compact) {
    const box = document.createElement('div');
    box.className = 'offline-box' + (compact ? ' is-compact' : '');
    box.innerHTML =
      `<button type="button" class="offline-btn" aria-pressed="false">${ICON}<span class="offline-label">オフラインモード</span></button>` +
      '<button type="button" class="offline-sub" data-act="update" hidden>最新に更新</button>' +
      '<p class="offline-status" aria-live="polite"></p>';
    where.appendChild(box);
    boxes.push(box);
    box.querySelector('.offline-btn').addEventListener('click', toggle);
    box.querySelector('[data-act="update"]').addEventListener('click', () => run(true));
  }

  let state = 'off', progress = '', error = '';
  function fmtBytes(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function render() {
    let meta = null;
    try { meta = JSON.parse(localStorage.getItem(META) || 'null'); } catch {}
    boxes.forEach(box => {
      const btn = box.querySelector('.offline-btn');
      const label = box.querySelector('.offline-label');
      const upd = box.querySelector('[data-act="update"]');
      const st = box.querySelector('.offline-status');
      btn.disabled = state === 'busy';
      btn.setAttribute('aria-pressed', String(state === 'on'));
      box.classList.toggle('is-on', state === 'on');
      upd.hidden = state !== 'on';
      label.textContent = state === 'busy' ? progress || '準備中…' : state === 'on' ? 'オフラインモード：オン' : 'オフラインモード';
      if (error) st.textContent = error;
      else if (state === 'on' && meta) {
        const d = new Date(meta.at);
        st.textContent = `${meta.pages} ページを含む ${meta.files} 件（${fmtBytes(meta.bytes)}）を保存済み・${d.getMonth() + 1}/${d.getDate()} 更新` +
          (navigator.onLine ? '' : '・いまはオフラインで表示中');
      } else if (state === 'on') st.textContent = '保存済み';
      else if (state === 'off') st.textContent = box.classList.contains('is-compact') ? '' : 'ボタン一つでサイト全体を保存し，通信なしでも読めるようにします．';
      else st.textContent = '';
    });
  }

  async function run(isUpdate) {
    if (state === 'busy') return;
    error = ''; state = 'busy'; progress = ''; render();
    try {
      const meta = await enable(p => { progress = p; render(); });
      state = 'on';
      if (meta.failed) error = `${meta.failed} 件は保存できませんでした（他は保存済み）．通信を確かめて「最新に更新」を押してください．`;
    } catch (e) {
      state = isUpdate ? 'on' : 'off';
      if (!isUpdate) { try { await disable(); } catch {} }
      error = '保存できませんでした．通信を確かめてもう一度押してください．';
    }
    render();
  }

  async function toggle() {
    if (state === 'busy') return;
    if (state === 'on') {
      state = 'busy'; progress = '解除中…'; error = ''; render();
      try { await disable(); } catch {}
      state = 'off'; render();
    } else {
      run(false);
    }
  }

  function mount() {
    const nav = document.querySelector('.site-menu nav');
    if (nav) makeBox(nav, true);
    const footer = document.querySelector('body > footer') || [...document.querySelectorAll('footer')].pop();
    if (footer) makeBox(footer, false);
    if (!boxes.length) return;
    isOn().then(on => { state = on ? 'on' : 'off'; render(); });
    addEventListener('online', render);
    addEventListener('offline', render);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
