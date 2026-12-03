/*
  ヘッダーのメニュー (details.site-menu)
  - 画面上部に固定 (CSS). スクロールしてヘッダーを過ぎたら見た目を濃くする
  - 外側のクリック・Esc・項目の選択で閉じる
*/
(() => {
  'use strict';
  const menu = document.querySelector('.site-menu');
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
