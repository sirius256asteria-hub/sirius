/*
  サイト共通メニュー (details.site-menu)
  - タブを増やすときは下の SITE_MENU に { label: '表示名', href: '/パス' } を1行追加するだけ.
  - 外部URLをタブにする場合は external: true を付けると新しいタブで開く.
  - 画面上部に固定 (CSS). スクロールしてヘッダーを過ぎたら見た目を濃くする.
  - 外側のクリック・Esc・項目の選択で閉じる.
  - Webアプリ (スタンドアロンPWA) で開いているときは, PDFリンクを /pdf-viewer/ で開いて戻れるようにする.
*/
(() => {
  'use strict';

  const SITE_MENU = [
    { label: 'ホーム', href: '/' },
    { label: '科学オリンピック', href: '/sci-oly' },
    { label: 'ブログ', href: '/blog' },
    { label: 'ツール', href: '/tool' },
    { label: 'ゲーム', href: '/game' },
  ];
  window.SITE_MENU = SITE_MENU;

  const SITE_ORIGINS = new Set([location.origin, 'https://sirius.sirius256asteria.workers.dev']);

  function isStandaloneWebApp() {
    return (
      (window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches
      )) ||
      window.navigator.standalone === true
    );
  }

  /* Webアプリ起動時のPDFリンクをビューア経由にして「戻る」を使えるようにする */
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download') || a.hasAttribute('data-no-pdf-viewer')) return;

    const forceViewer = a.hasAttribute('data-pdf-viewer');
    if (!forceViewer && !isStandaloneWebApp()) return;

    let url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch { return; }
    if (!/\.pdf$/i.test(url.pathname)) return;

    if (SITE_ORIGINS.has(url.origin)) {
      e.preventDefault();
      const params = new URLSearchParams();
      params.set('src', url.pathname + url.search);
      const label = (a.textContent || '').trim();
      if (label) params.set('title', label);
      params.set('from', location.pathname + location.search + location.hash);
      location.href = '/pdf-viewer/?' + params.toString();
    } else if (!a.target) {
      /* 外部PDFはアプリ内ブラウザシート等で開いて「完了」から戻れるようにする */
      a.target = '_blank';
      a.rel = a.rel ? a.rel + ' noopener' : 'noopener';
    }
  });

  const normPath = p => {
    const clean = (p || '/').replace(/index\.html?$/i, '');
    if (!clean || clean === '/') return '/';
    return clean.endsWith('/') ? clean : clean + '/';
  };

  const currentPath = normPath(location.pathname);

  function resolveCurrent(href) {
    let url;
    try { url = new URL(href, location.origin); } catch { return null; }
    if (url.origin !== location.origin) return null;
    const target = normPath(url.pathname);
    if (target === currentPath) return 'page';
    if (target !== '/' && currentPath.startsWith(target)) return 'true';
    return null;
  }

  function buildList() {
    const ul = document.createElement('ul');
    for (const item of SITE_MENU) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.textContent = item.label;
      a.href = item.href;
      if (item.external) {
        a.target = '_blank';
        a.rel = 'noopener';
      } else {
        const cur = resolveCurrent(item.href);
        if (cur) a.setAttribute('aria-current', cur);
      }
      li.appendChild(a);
      ul.appendChild(li);
    }
    return ul;
  }

  function ensureMenu() {
    let menu = document.querySelector('.site-menu');
    const header = document.querySelector('header');
    if (!menu) {
      if (!header) return null;
      const homeLinkP = header.querySelector(':scope > p');
      if (homeLinkP && homeLinkP.querySelector('a') && !homeLinkP.classList.length) {
        homeLinkP.remove();
      }
      menu = document.createElement('details');
      menu.className = 'site-menu';
      header.prepend(menu);
    }

    let summary = menu.querySelector(':scope > summary');
    if (!summary) {
      summary = document.createElement('summary');
      summary.innerHTML = '<span class="site-menu-icon" aria-hidden="true"></span>メニュー';
      menu.prepend(summary);
    }

    let nav = menu.querySelector(':scope > nav');
    if (!nav) {
      nav = document.createElement('nav');
      nav.setAttribute('aria-label', 'サイト内のページ');
      menu.appendChild(nav);
    }

    const newUl = buildList();
    const oldUl = nav.querySelector(':scope > ul');
    if (oldUl) oldUl.replaceWith(newUl);
    else nav.prepend(newUl);

    return menu;
  }

  const menu = ensureMenu();
  if (!menu) return;
  const summary = menu.querySelector('summary');
  const header = document.querySelector('header');

  document.addEventListener('click', e => {
    if (menu.open && !menu.contains(e.target)) menu.open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); }
  });
  menu.addEventListener('click', e => {
    if (e.target.closest('nav a')) menu.open = false;
  });

  const update = () => {
    const past = header ? header.getBoundingClientRect().bottom < 64 : window.scrollY > 120;
    menu.classList.toggle('is-floating', past);
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
})();
