/*
  ブログ: タグ・検索
  - /blog/ (id="blog-app" がある): 一覧・タグ絞り込み・全文検索
  - 記事ページ: posts.js に登録された記事なら, 見出しの下にタグを表示
  posts.js の後に読み込むこと.
*/
(() => {
  'use strict';

  const POSTS = (window.BLOG_POSTS || []).slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const BLOG_ROOT = '/blog/';

  /* ---------- 共通 ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 全角/半角・大文字/小文字・カタカナ/ひらがなの違いを吸収
  const norm = s => String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ');

  const normPath = p => {
    p = p.replace(/index\.html?$/, '');
    return p.endsWith('/') ? p : p + '/';
  };

  const fmtDate = d => d.replace(/-/g, '/');
  const tagHref = t => BLOG_ROOT + '?tag=' + encodeURIComponent(t);
  const yearHref = y => BLOG_ROOT + '?year=' + encodeURIComponent(y);

  const tagListHTML = (tags, active = []) =>
    '<ul class="tag-list">' + tags.map(t =>
      `<li><a class="tag${active.includes(t) ? ' is-active' : ''}" href="${tagHref(t)}">${esc(t)}</a></li>`
    ).join('') + '</ul>';

  /* ---------- 記事ページ ---------- */
  function initArticle() {
    const here = normPath(location.pathname);
    const meta = n => (document.querySelector(`meta[name="${n}"]`) || {}).content || '';
    // posts.js に登録済みならそれを, 未登録ならページ内の <meta> を使う
    const post = POSTS.find(p => normPath(p.url) === here) || {
      date: meta('blog-date'),
      tags: meta('blog-tags').split(',').map(t => t.trim()).filter(Boolean)
    };
    const h1 = document.querySelector('header h1');
    if (h1 && !document.querySelector('header .post-meta') && (post.date || (post.tags || []).length)) {
      h1.insertAdjacentHTML('afterend',
        '<div class="post-meta">' +
        (post.date ? `<time datetime="${esc(post.date)}">${fmtDate(post.date)}</time>` : '') +
        ((post.tags || []).length ? tagListHTML(post.tags) : '') +
        '</div>');
    }
    const main = document.querySelector('.section');
    if (/^\/blog\/\d+\/$/.test(here)) mountLike(main, here);
    mountComments(main, { mapping: 'pathname' });
  }

  /* ---------- いいね (/api/likes: Cloudflare Worker + D1) ---------- */
  const LIKE_API = ((window.BLOG_CONFIG || {}).likes || {}).endpoint ?? '/api/likes';
  const STAR_SVG = '<svg class="like-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 14.6 9.4 22.5 12 14.6 14.6 12 22.5 9.4 14.6 1.5 12 9.4 9.4Z"/></svg>';

  let memVoter = null;
  function voterId() {
    const make = () => (crypto.randomUUID ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
        return (c === 'x' ? r : (r & 3) | 8).toString(16);
      }));
    try {
      let v = localStorage.getItem('sirius-voter');
      if (!v) { v = make(); localStorage.setItem('sirius-voter', v); }
      return v;
    } catch {
      return memVoter || (memVoter = make());
    }
  }

  async function likeRequest(method, params) {
    const opt = { method, headers: { 'Content-Type': 'application/json' } };
    let url = LIKE_API;
    if (method === 'GET') url += '?' + new URLSearchParams(params);
    else opt.body = JSON.stringify(params);
    const r = await fetch(url, opt);
    const type = r.headers.get('Content-Type') || '';
    if (!type.includes('application/json')) throw new Error('no_api');
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error || 'error'), { status: r.status });
    return data;
  }

  async function mountLike(host, path) {
    if (!LIKE_API || !host || host.querySelector('.like-box')) return;
    const voter = voterId();
    let state;
    try { state = await likeRequest('GET', { path, voter }); }
    catch { return; } // API 未設置のときは何も出さない

    const box = document.createElement('div');
    box.className = 'like-box';
    box.innerHTML =
      `<button type="button" class="like-btn" aria-pressed="false">${STAR_SVG}<span class="like-label">いいね</span><span class="like-count" aria-label="いいねの数">0</span></button>` +
      '<p class="like-msg" aria-live="polite"></p>';
    host.appendChild(box);
    const btn = box.querySelector('.like-btn');
    const countEl = box.querySelector('.like-count');
    const msg = box.querySelector('.like-msg');

    const show = s => {
      state = s;
      btn.setAttribute('aria-pressed', String(s.liked));
      btn.classList.toggle('is-liked', s.liked);
      countEl.textContent = s.count;
      btn.querySelector('.like-label').textContent = s.liked ? 'いいね済み' : 'いいね';
    };
    show(state);

    let busy = false;
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      msg.textContent = '';
      const prev = state;
      const next = { liked: !prev.liked, count: Math.max(0, prev.count + (prev.liked ? -1 : 1)) };
      show(next);
      if (next.liked) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
      try {
        show(await likeRequest('POST', { path, voter, liked: next.liked }));
      } catch (e) {
        show(prev);
        msg.textContent = e.status === 429
          ? '操作が多すぎます．しばらくしてからもう一度押してください．'
          : 'いいねを送れませんでした．通信を確認してもう一度押してください．';
      } finally {
        busy = false;
      }
    });
  }

  // 一覧の各記事に件数を出す
  let likeCounts = null;
  async function loadLikeCounts() {
    if (!LIKE_API || !POSTS.length) return null;
    try {
      const d = await likeRequest('GET', { paths: POSTS.map(p => normPath(p.url)).join(',') });
      return d.counts || null;
    } catch { return null; }
  }

  /* ---------- いいね・コメント (giscus) ---------- */
  function mountComments(host, opts) {
    const g = (window.BLOG_CONFIG || {}).giscus || {};
    if (!host || !g.repo || !g.repoId || !g.category || !g.categoryId) return;
    if (host.querySelector('.comments')) return;

    const sec = document.createElement('section');
    sec.className = 'comments';
    sec.setAttribute('aria-labelledby', 'comments-title');
    sec.innerHTML =
      '<h2 id="comments-title">いいね・コメント</h2>' +
      '<p class="comments-note">GitHub アカウントでログインすると，リアクション（👍 など）とコメントができます．</p>' +
      '<div class="giscus"></div>';
    host.appendChild(sec);

    // 独自テーマは https で公開されているときだけ使う (giscus の iframe から読み込むため)
    const theme = g.theme ||
      (location.protocol === 'https:' ? location.origin + '/blog/giscus-theme.css' : 'transparent_dark');

    const s = document.createElement('script');
    s.src = 'https://giscus.app/client.js';
    const attrs = {
      'data-repo': g.repo,
      'data-repo-id': g.repoId,
      'data-category': g.category,
      'data-category-id': g.categoryId,
      'data-mapping': opts.mapping,
      'data-strict': '1',
      'data-reactions-enabled': '1',
      'data-emit-metadata': '0',
      'data-input-position': 'top',
      'data-theme': theme,
      'data-lang': 'ja',
      'data-loading': 'lazy'
    };
    if (opts.term) attrs['data-term'] = opts.term;
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.crossOrigin = 'anonymous';
    s.async = true;
    sec.querySelector('.giscus').appendChild(s);
  }

  /* ---------- 一覧ページ ---------- */
  function initIndex(app) {
    const form = app.querySelector('.blog-search');
    const input = app.querySelector('#blog-q');
    const tagBox = app.querySelector('.tag-filter');
    const status = app.querySelector('.blog-status');
    const list = app.querySelector('.blog-results');
    const clearBtn = app.querySelector('.blog-clear');
    const yearList = document.querySelector('.side .year-list') || document.querySelector('.side ul');

    // タグ一覧 (件数の多い順 → 名前順)
    const counts = new Map();
    POSTS.forEach(p => (p.tags || []).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    const allTags = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, 'ja'));

    // 年別一覧 (新しい年順)
    const yearCounts = new Map();
    POSTS.forEach(p => {
      const y = (p.date || '').slice(0, 4);
      if (y) yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
    });
    const allYears = [...yearCounts.keys()].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

    // URL から状態を復元
    const params = new URLSearchParams(location.search);
    const paramYear = params.get('year') || '';
    const state = {
      q: params.get('q') || '',
      tags: params.getAll('tag').filter(t => counts.has(t)),
      year: yearCounts.has(paramYear) ? paramYear : ''
    };
    input.value = state.q;

    // 本文テキスト (全文検索用. 初回検索時に各記事を取得)
    const bodies = new Map();
    let bodiesLoading = null;
    function loadBodies() {
      if (bodiesLoading) return bodiesLoading;
      bodiesLoading = Promise.all(POSTS.map(p =>
        fetch(p.url).then(r => (r.ok ? r.text() : ''))
          .then(html => {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const main = doc.querySelector('.section');
            bodies.set(p.url, main ? main.textContent.replace(/\s+/g, ' ').trim() : '');
          })
          .catch(() => bodies.set(p.url, ''))
      ));
      return bodiesLoading;
    }

    function renderTags() {
      tagBox.innerHTML = allTags.map(t => {
        const on = state.tags.includes(t);
        return `<button type="button" class="tag tag-toggle${on ? ' is-active' : ''}" aria-pressed="${on}" data-tag="${esc(t)}">${esc(t)}<span class="tag-count">${counts.get(t)}</span></button>`;
      }).join('');
    }

    function renderYears() {
      if (!yearList) return;
      yearList.innerHTML = allYears.map(y => {
        const on = state.year === y;
        return `<li><a href="${yearHref(y)}" data-year="${esc(y)}"${on ? ' class="is-active" aria-current="true"' : ''}>${esc(y)}年(${yearCounts.get(y)})</a></li>`;
      }).join('');
    }

    // 1 文字ずつ正規化し, 正規化後の位置 → 元の位置 の対応を作る
    function normMap(s) {
      let n = '';
      const map = [];
      for (let i = 0; i < s.length; i++) {
        const c = norm(s[i]);
        for (let k = 0; k < c.length; k++) { n += c[k]; map.push(i); }
      }
      return { n, map };
    }

    function findMarks(s, terms) {
      const { n, map } = normMap(s);
      const marks = new Array(s.length).fill(false);
      terms.forEach(t => {
        if (!t) return;
        let i = n.indexOf(t);
        while (i >= 0) {
          for (let k = i; k < i + t.length; k++) marks[map[k]] = true;
          i = n.indexOf(t, i + t.length);
        }
      });
      return marks;
    }

    function snippet(text, terms) {
      const marks = findMarks(text, terms);
      const at = marks.indexOf(true);
      if (at < 0) return '';
      const start = Math.max(0, at - 40);
      const end = Math.min(text.length, at + 80);
      return (start > 0 ? '…' : '') + highlight(text.slice(start, end), terms) + (end < text.length ? '…' : '');
    }

    function highlight(s, terms) {
      if (!terms.length) return esc(s);
      const marks = findMarks(s, terms);
      let out = '', open = false;
      for (let i = 0; i < s.length; i++) {
        if (marks[i] && !open) { out += '<mark>'; open = true; }
        if (!marks[i] && open) { out += '</mark>'; open = false; }
        out += esc(s[i]);
      }
      return out + (open ? '</mark>' : '');
    }

    function render() {
      const terms = norm(state.q).split(' ').filter(Boolean);
      const hits = POSTS.filter(p => {
        if (state.year && (p.date || '').slice(0, 4) !== state.year) return false;
        if (state.tags.some(t => !(p.tags || []).includes(t))) return false;
        if (!terms.length) return true;
        const hay = norm([p.title, (p.tags || []).join(' '), p.summary, bodies.get(p.url)].join(' '));
        return terms.every(t => hay.includes(t));
      });

      // 年ごとにまとめる
      const byYear = new Map();
      hits.forEach(p => {
        const y = p.date.slice(0, 4);
        if (!byYear.has(y)) byYear.set(y, []);
        byYear.get(y).push(p);
      });

      if (!hits.length) {
        list.innerHTML = '<p class="blog-empty">条件に合う記事はありません. キーワードを減らすか, 絞り込み条件を外してください.</p>';
      } else {
        list.innerHTML = [...byYear].map(([y, ps]) =>
          `<h2>${y}年</h2><ul class="post-list">` + ps.map(p => {
            const body = bodies.get(p.url);
            const snip = terms.length && body ? snippet(body, terms) : '';
            return `<li class="post-item">
              <a class="post-title" href="${esc(p.url)}">${highlight(p.title, terms)}</a>
              <span class="post-side"><time class="post-date" datetime="${esc(p.date)}">${fmtDate(p.date)}</time>${likeCounts && likeCounts[normPath(p.url)] ? `<span class="post-likes" title="いいね">${STAR_SVG}${likeCounts[normPath(p.url)]}</span>` : ''}</span>
              ${p.summary ? `<p class="post-summary">${highlight(p.summary, terms)}</p>` : ''}
              ${snip ? `<p class="post-snippet">${snip}</p>` : ''}
              ${(p.tags || []).length ? tagListHTML(p.tags, state.tags) : ''}
            </li>`;
          }).join('') + '</ul>'
        ).join('');
      }

      const filtered = terms.length || state.tags.length || Boolean(state.year);
      status.textContent = filtered
        ? `${POSTS.length}件中 ${hits.length}件`
        : `全${POSTS.length}件`;
      clearBtn.hidden = !filtered;
    }

    function syncURL() {
      const p = new URLSearchParams();
      if (state.q) p.set('q', state.q);
      if (state.year) p.set('year', state.year);
      state.tags.forEach(t => p.append('tag', t));
      const qs = p.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    }

    function update() {
      syncURL();
      render();
      if (state.q.trim() && !bodiesLoading) loadBodies().then(render);
    }

    // イベント
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = input.value; update(); }, 120);
    });
    form.addEventListener('submit', e => { e.preventDefault(); state.q = input.value; update(); });

    tagBox.addEventListener('click', e => {
      const b = e.target.closest('[data-tag]');
      if (!b) return;
      const t = b.dataset.tag;
      state.tags = state.tags.includes(t) ? state.tags.filter(x => x !== t) : [...state.tags, t];
      renderTags();
      tagBox.querySelector(`[data-tag="${CSS.escape(t)}"]`)?.focus();
      update();
    });

    // 一覧内のタグをクリック → ページ遷移せずに絞り込み
    list.addEventListener('click', e => {
      const a = e.target.closest('a.tag');
      if (!a) return;
      const t = new URL(a.href).searchParams.get('tag');
      if (!t) return;
      e.preventDefault();
      if (!state.tags.includes(t)) state.tags = [...state.tags, t];
      renderTags();
      update();
      app.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    if (yearList) {
      yearList.addEventListener('click', e => {
        const a = e.target.closest('a[data-year]');
        if (!a) return;
        e.preventDefault();
        const y = a.dataset.year;
        state.year = state.year === y ? '' : y;
        renderYears();
        update();
      });
    }

    clearBtn.addEventListener('click', () => {
      state.q = ''; state.tags = []; state.year = ''; input.value = '';
      renderTags(); renderYears(); update(); input.focus();
    });

    // "/" キーで検索欄へ
    document.addEventListener('keydown', e => {
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
        e.preventDefault(); input.focus();
      }
    });

    app.classList.add('is-ready');
    renderTags();
    renderYears();
    update();
    mountComments(app, { mapping: 'specific', term: 'ブログ' });
    loadLikeCounts().then(c => { if (c) { likeCounts = c; render(); } });
  }

  const run = () => {
    const app = document.getElementById('blog-app');
    if (app) initIndex(app); else initArticle();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
