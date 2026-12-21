/*
  サイト共通メニュー (details.site-menu)
  - タブを増やすときは下の SITE_MENU に { label: '表示名', href: '/パス' } を1行追加するだけ.
  - 外部URLをタブにする場合は external: true を付けると新しいタブで開く.
  - 画面上部に固定 (CSS). スクロールしてヘッダーを過ぎたら見た目を濃くする.
  - 外側のクリック・Esc・項目の選択で閉じる.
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
