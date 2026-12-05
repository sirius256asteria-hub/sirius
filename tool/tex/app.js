'use strict';
/* TeXWeb フロントエンド */

const $ = s => document.querySelector(s);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('texweb:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('texweb:' + k, JSON.stringify(v)); } catch { /* 無視 */ } },
};

const S = {
  user: null, engines: [], pid: null, tree: [], docs: new Map(), cur: null, selected: null,
  main: null, engine: null, git: null, compiling: false, busy: false, marks: [], problems: [],
  expanded: new Set(), saving: Promise.resolve(), saveTimer: null, gitTimer: null, repos: [],
};
let cm = null;

// API の場所。サーバと同じ場所で配信するときは空（相対パス），
// 静的サイトに置くときはそのページで window.TEXWEB_API = 'https://…' を設定する
const API_BASE = String(window.TEXWEB_API || '').replace(/\/+$/, '');
const apiURL = u => (API_BASE ? `${API_BASE}/${u}` : u);
let SESSION = store.get('session', null);
function setSession(s) { SESSION = s; store.set('session', s); }

// ------------------------------------------------------------ 共通
/** 認証付きでファイルを取得し，blob: URL にする（PDF や画像の表示用） */
async function blobURL(url) {
  const r = await fetch(apiURL(url), { headers: SESSION ? { Authorization: 'Bearer ' + SESSION } : {} });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return URL.createObjectURL(await r.blob());
}
async function download(url, name) {
  try {
    const u = await blobURL(url);
    const a = el('a', { href: u, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch (e) { toast(e.message, true); }
}
async function api(method, url, body, { noRedirect = false } = {}) {
  const init = { method, headers: {} };
  if (SESSION) init.headers.Authorization = 'Bearer ' + SESSION;
  if (body instanceof Blob) { init.body = body; init.headers['Content-Type'] = 'application/octet-stream'; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  let r;
  try { r = await fetch(apiURL(url), init); }
  catch { throw new Error('コンパイルサーバに接続できません' + (API_BASE ? `（${API_BASE}）` : '')); }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) {
    if (r.status === 401 && !noRedirect) { S.user = null; setSession(null); show('login'); }
    const e = new Error((data && data.error) || `HTTP ${r.status}`);
    e.status = r.status; e.data = data;
    throw e;
  }
  return data;
}
const P = p => `api/p/${encodeURIComponent(S.pid)}${p}`;
const q = s => encodeURIComponent(s);

let toastTimer = null;
function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, err ? 9000 : 3500);
}
function show(view) {
  for (const v of ['login', 'projects', 'editor']) $('#view-' + v).hidden = v !== view;
  if (view === 'editor' && cm) setTimeout(() => cm.refresh(), 0);
}
function setBusy(b) {
  S.busy = b;
  for (const id of ['#btn-pull', '#btn-sync', '#btn-abort-merge']) $(id).disabled = b;
}

// ------------------------------------------------------------ 起動
(async function init() {
  try {
    if (window.TEXWEB_REQUIRE_API && !API_BASE) {
      show('login');
      $('#login-error').textContent = 'コンパイルサーバの URL（window.TEXWEB_API）が設定されていません。';
      $('#login-form button').disabled = true;
      return;
    }
    const cfg = await api('GET', 'api/config');
    S.engines = cfg.engines;
    $('#engine-select').replaceChildren(...S.engines.map(e => el('option', { value: e }, e)));
    const me = await api('GET', 'api/me');
    if (!me.user) return show('login');
    S.user = me.user;
    const m = /^#\/p\/([^/]+)$/.exec(location.hash);
    if (m) { try { await openProject(decodeURIComponent(m[1])); return; } catch (e) { toast(e.message, true); } }
    await gotoProjects();
  } catch (e) {
    toast('初期化に失敗しました: ' + e.message, true);
    show('login');
  }
})();

// ------------------------------------------------------------ ログイン
$('#login-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('#login-error').textContent = '';
  try {
    const r = await api('POST', 'api/login', { token: $('#login-token').value }, { noRedirect: true });
    S.user = r.user;
    setSession(r.session);
    $('#login-token').value = '';
    await gotoProjects();
  } catch (e) { $('#login-error').textContent = e.message; }
});
$('#btn-logout').addEventListener('click', async () => {
  await api('POST', 'api/logout').catch(() => {});
  setSession(null);
  S.user = null; show('login');
});

// ------------------------------------------------------------ プロジェクト一覧
async function gotoProjects() {
  if (location.hash) history.replaceState(null, '', location.pathname);
  S.pid = null;
  show('projects');
  const u = S.user;
  $('#me').replaceChildren(u.avatar ? el('img', { src: u.avatar, alt: '' }) : '', `${u.name} (@${u.login})`);
  loadLocalProjects();
  loadRepos();
}
async function loadLocalProjects() {
  const ul = $('#local-projects');
  try {
    const list = await api('GET', 'api/projects');
    if (!list.length) return ul.replaceChildren(el('li', { class: 'muted' }, 'まだありません。下のリストからリポジトリを開いてください。'));
    ul.replaceChildren(...list.map(p => el('li', {},
      el('span', { class: 'name', onclick: () => openProject(p.pid).catch(e => toast(e.message, true)) }, p.repo),
      el('span', { class: 'tag' }, p.branch),
      el('span', { class: 'spacer' }),
      el('button', {
        class: 'ghost small', title: 'サーバ上のコピーを削除（GitHub 上は消えません）',
        onclick: async () => {
          if (!confirm(`${p.repo} のサーバ上のコピーを削除します。\npush していない変更は失われます。よろしいですか？`)) return;
          await api('DELETE', `api/projects/${q(p.pid)}`).catch(e => toast(e.message, true));
          loadLocalProjects();
        },
      }, '削除'))));
  } catch (e) { ul.replaceChildren(el('li', { class: 'error' }, e.message)); }
}
async function loadRepos() {
  const ul = $('#gh-repos');
  ul.replaceChildren(el('li', { class: 'muted' }, '読み込み中…'));
  try { S.repos = await api('GET', 'api/github/repos'); renderRepos(); }
  catch (e) { ul.replaceChildren(el('li', { class: 'error' }, e.message)); }
}
function renderRepos() {
  const f = $('#repo-filter').value.trim().toLowerCase();
  const list = S.repos.filter(r => !f || r.full_name.toLowerCase().includes(f) || r.description.toLowerCase().includes(f));
  $('#gh-repos').replaceChildren(...(list.length ? list.map(r => el('li', {},
    el('span', { class: 'name', onclick: () => openRepo(r.full_name) }, r.full_name),
    r.private ? el('span', { class: 'tag' }, 'private') : '',
    r.can_push ? '' : el('span', { class: 'tag' }, '読み取りのみ'),
    el('span', { class: 'muted small' }, r.description))) : [el('li', { class: 'muted' }, '該当なし')]));
}
$('#repo-filter').addEventListener('input', renderRepos);
$('#btn-open-direct').addEventListener('click', () => {
  const v = $('#repo-direct').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  if (v) openRepo(v);
});
async function openRepo(full) {
  toast(`${full} を取得しています…`);
  try {
    const r = await api('POST', 'api/projects/open', { repo: full });
    await openProject(r.pid);
  } catch (e) { toast(e.message, true); }
}
$('#new-repo-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const btn = ev.submitter; if (btn) btn.disabled = true;
  toast('リポジトリを作成しています…');
  try {
    const r = await api('POST', 'api/github/repos', {
      name: $('#new-repo-name').value.trim(), private: $('#new-repo-private').checked, template: $('#new-repo-template').value,
    });
    if (r.sync && !r.sync.ok) toast(r.sync.message, true);
    await openProject(r.pid);
  } catch (e) { toast(e.message, true); }
  finally { if (btn) btn.disabled = false; }
});

// ------------------------------------------------------------ エディタ
function ensureEditor() {
  if (cm) return;
  cm = CodeMirror($('#editor-host'), {
    value: '', mode: 'stex', lineNumbers: true, lineWrapping: true, matchBrackets: true,
    indentUnit: 2, tabSize: 2, readOnly: 'nocursor',
    extraKeys: {
      'Ctrl-S': () => compile(), 'Cmd-S': () => compile(),
      'Ctrl-Enter': () => compile(), 'Cmd-Enter': () => compile(),
      'Ctrl-F': 'findPersistent', 'Cmd-F': 'findPersistent',
      'Ctrl-G': 'jumpToLine', 'Cmd-L': 'jumpToLine',
    },
  });
  cm.on('changes', () => {
    if (!S.cur) return;
    markDirtyUI();
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(() => saveAll().catch(e => toast('保存に失敗: ' + e.message, true)), 1200);
  });
}
function modeFor(p) {
  if (/\.(tex|sty|cls|bib|bst|ltx|dtx|ins|bbx|cbx|def|clo)$/i.test(p)) return 'stex';
  if (/\.(md|markdown)$/i.test(p)) return 'markdown';
  return 'text/plain';
}
const isDirty = e => e && e.doc && !e.doc.isClean(e.savedGen);
function markDirtyUI() {
  const e = S.docs.get(S.cur);
  $('#save-state').textContent = isDirty(e) ? '● 未保存' : '保存済み';
  renderTree();
}

async function openProject(pid) {
  ensureEditor();
  S.pid = pid; S.docs.clear(); S.cur = null; S.selected = null; S.problems = []; S.expanded.clear();
  history.replaceState(null, '', '#/p/' + encodeURIComponent(pid));
  $('#proj-name').textContent = pid.replace('__', '/');
  cm.swapDoc(CodeMirror.Doc('', 'text/plain'));
  cm.setOption('readOnly', 'nocursor');
  $('#cur-file').textContent = 'ファイルを選択してください';
  $('#save-state').textContent = '';
  $('#pdf-frame').removeAttribute('src');
  $('#pdf-empty').hidden = false;
  $('#compile-status').textContent = ''; $('#compile-status').className = 'status';
  renderProblems(); $('#tab-log').textContent = ''; $('#tab-git').textContent = '';
  show('editor');
  await refreshTree();
  chooseMain();
  S.engine = store.get('engine:' + pid, null);
  if (S.main) {
    await openFile(S.main);
    const det = detectEngine(S.docs.get(S.main)?.doc?.getValue() || '');
    if (det.magic || !S.engine) S.engine = det.engine;
  }
  if (!S.engines.includes(S.engine)) S.engine = S.engines[0];
  $('#engine-select').value = S.engine;
  refreshGit();
  if (S.main && await pdfExists()) reloadPdf();
}

function chooseMain() {
  const texs = S.tree.filter(n => n.type === 'file' && n.path.endsWith('.tex')).map(n => n.path);
  const saved = store.get('main:' + S.pid, null);
  S.main = texs.includes(saved) ? saved
    : texs.includes('main.tex') ? 'main.tex'
      : texs.find(p => !p.includes('/')) || texs[0] || null;
  $('#main-select').replaceChildren(...(texs.length ? texs.map(p => el('option', { value: p }, p)) : [el('option', { value: '' }, '(.tex なし)')]));
  if (S.main) $('#main-select').value = S.main;
}
$('#main-select').addEventListener('change', async e => {
  S.main = e.target.value || null;
  store.set('main:' + S.pid, S.main);
  if (!S.main) return;
  await openFile(S.main);
  const det = detectEngine(S.docs.get(S.main)?.doc?.getValue() || '');
  if (det.magic) setEngine(det.engine);
  if (await pdfExists()) reloadPdf(); else { $('#pdf-frame').removeAttribute('src'); $('#pdf-empty').hidden = false; }
});
$('#engine-select').addEventListener('change', e => setEngine(e.target.value));
function setEngine(e) {
  if (!S.engines.includes(e)) return;
  S.engine = e; $('#engine-select').value = e; store.set('engine:' + S.pid, e);
}

/** マジックコメントや文書クラスからエンジンを推定 */
function detectEngine(text) {
  const head = text.slice(0, 20000);
  const m = /^%\s*!\s*TEX\s+(?:TS-)?program\s*=\s*([A-Za-z]+)/im.exec(head);
  if (m && S.engines.includes(m[1].toLowerCase())) return { engine: m[1].toLowerCase(), magic: true };
  const dc = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/.exec(head);
  const opts = dc ? dc[1] || '' : '';
  const cls = dc ? dc[2].trim() : '';
  if (/^ltj/.test(cls) || /\\usepackage(\[[^\]]*\])?\{[^}]*luatexja/.test(head)) return { engine: 'lualatex' };
  if (/\buplatex\b/.test(opts) || /^(u[jt](article|book|report)|jsarticle|jsbook|jsreport|jlreq|bxjsarticle)$/.test(cls)) {
    return { engine: /^jlreq$|^bxjs/.test(cls) && !/\buplatex\b/.test(opts) ? 'lualatex' : 'uplatex' };
  }
  if (/^[jt](article|book|report)$/.test(cls)) return { engine: 'platex' };
  if (/\\usepackage(\[[^\]]*\])?\{[^}]*(fontspec|unicode-math)/.test(head)) return { engine: 'lualatex' };
  if (/[^\x00-\x7F]/.test(head)) return { engine: 'uplatex' };
  return { engine: S.engines.includes('pdflatex') ? 'pdflatex' : S.engines[0] };
}

// ------------------------------------------------------------ ファイルツリー
const BUILD_RE = /\.(aux|log|dvi|xdv|fls|fdb_latexmk|synctex\.gz|synctex\(busy\)|out|toc|lof|lot|bbl|blg|bcf|run\.xml|nav|snm|vrb|idx|ind|ilg|nlo|nls)$/i;
function isBuildArtifact(p, texSet) {
  if (BUILD_RE.test(p)) return true;
  return p.endsWith('.pdf') && texSet.has(p.replace(/\.pdf$/, '.tex'));
}
async function refreshTree() {
  S.tree = await api('GET', P('/tree'));
  renderTree();
}
function renderTree() {
  if (!S.pid) return;
  const hide = $('#hide-build').checked;
  const texSet = new Set(S.tree.filter(n => n.path.endsWith('.tex')).map(n => n.path));
  const gitMap = new Map((S.git?.files || []).map(f => [f.path.replace(/^"|"$/g, '').split(' -> ').pop(), f.xy]));
  const conflicts = new Set(S.git?.conflicts || []);
  const root = { children: new Map() };
  for (const n of S.tree) {
    if (hide && n.type === 'file' && isBuildArtifact(n.path, texSet)) continue;
    const parts = n.path.split('/');
    let cur = root;
    parts.forEach((part, i) => {
      if (!cur.children.has(part)) cur.children.set(part, { name: part, path: parts.slice(0, i + 1).join('/'), type: i === parts.length - 1 ? n.type : 'dir', children: new Map() });
      cur = cur.children.get(part);
    });
  }
  const build = node => [...node.children.values()].map(c => {
    const cls = ['node'];
    if (S.selected === c.path) cls.push('selected');
    if (c.type === 'file') {
      if (isDirty(S.docs.get(c.path))) cls.push('dirty');
      if (conflicts.has(c.path)) cls.push('conflict');
      else if (gitMap.has(c.path)) cls.push('changed');
      return el('div', { class: 'file' }, el('div', {
        class: cls.join(' '), title: c.path + (gitMap.has(c.path) ? ` [git: ${gitMap.get(c.path).trim()}]` : ''),
        onclick: () => { S.selected = c.path; openFile(c.path); },
      }, c.name));
    }
    const closed = S.expanded.has('closed:' + c.path);
    return el('div', { class: 'dir' + (closed ? ' closed' : '') },
      el('div', {
        class: cls.join(' '), onclick: () => {
          S.selected = c.path;
          if (closed) S.expanded.delete('closed:' + c.path); else S.expanded.add('closed:' + c.path);
          renderTree();
        },
      }, c.name),
      el('div', { class: 'children' }, build(c)));
  });
  $('#tree').replaceChildren(...build(root));
}
$('#hide-build').addEventListener('change', renderTree);

async function openFile(p) {
  S.selected = p;
  let entry = S.docs.get(p);
  if (!entry) {
    let data;
    try { data = await api('GET', P('/file?path=' + q(p))); } catch (e) { toast(e.message, true); return; }
    if (data.binary) entry = { binary: true, size: data.size, note: data.note };
    else { const doc = CodeMirror.Doc(data.content, modeFor(p)); entry = { doc, savedGen: doc.changeGeneration() }; }
    S.docs.set(p, entry);
  }
  S.cur = p;
  $('#cur-file').textContent = p;
  if (entry.binary) {
    $('#editor-host').hidden = true;
    const bv = $('#binary-view');
    bv.hidden = false;
    const url = P('/raw?path=' + q(p));
    const name = p.split('/').pop();
    if (/\.(png|jpe?g|gif|webp)$/i.test(p)) {
      const img = el('img', { alt: p });
      bv.replaceChildren(img, el('p', {}, el('button', { onclick: () => download(url, name) }, 'ダウンロード')));
      blobURL(url).then(u => { if (img.src) URL.revokeObjectURL(img.src); img.src = u; }).catch(e => toast(e.message, true));
    } else {
      bv.replaceChildren(el('div', {}, el('p', {}, entry.note || 'このファイルはエディタで開けません'), el('p', {}, `${(entry.size / 1024).toFixed(1)} KB`),
        el('button', { onclick: () => download(url, name) }, 'ダウンロード')));
    }
    $('#save-state').textContent = '';
  } else {
    $('#binary-view').hidden = true;
    $('#editor-host').hidden = false;
    cm.setOption('readOnly', false);
    cm.swapDoc(entry.doc);
    cm.refresh();
    markDirtyUI();
  }
  renderTree();
}

function saveAll() {
  S.saving = S.saving.catch(() => {}).then(async () => {
    for (const [p, e] of S.docs) {
      if (!isDirty(e)) continue;
      const gen = e.doc.changeGeneration();
      await api('PUT', P('/file'), { path: p, content: e.doc.getValue() });
      e.savedGen = gen;
    }
    if (S.cur) markDirtyUI();
    clearTimeout(S.gitTimer);
    S.gitTimer = setTimeout(refreshGit, 800);
  });
  return S.saving;
}
window.addEventListener('beforeunload', e => {
  if ([...S.docs.values()].some(isDirty)) { saveAll(); e.preventDefault(); e.returnValue = ''; }
});

/** pull 後などに，開いているファイルをディスクの内容で読み直す */
async function reloadOpenDocs() {
  const paths = new Set(S.tree.filter(n => n.type === 'file').map(n => n.path));
  for (const [p, e] of [...S.docs]) {
    if (!paths.has(p)) { S.docs.delete(p); continue; }
    if (e.binary || isDirty(e)) { if (e.binary) S.docs.delete(p); continue; }
    try {
      const d = await api('GET', P('/file?path=' + q(p)));
      if (d.binary) { S.docs.delete(p); continue; }
      if (d.content !== e.doc.getValue()) {
        const cursor = e.doc.getCursor();
        e.doc.setValue(d.content);
        e.doc.setCursor(cursor);
      }
      e.savedGen = e.doc.changeGeneration();
    } catch { S.docs.delete(p); }
  }
  if (S.cur && !S.docs.has(S.cur)) {
    if (paths.has(S.cur)) await openFile(S.cur);
    else { S.cur = null; cm.swapDoc(CodeMirror.Doc('', 'text/plain')); cm.setOption('readOnly', 'nocursor'); $('#cur-file').textContent = ''; }
  } else if (S.cur) markDirtyUI();
  chooseMain();
}

// ---- ファイル操作
function baseDirForNew() {
  const s = S.selected;
  if (!s) return '';
  const node = S.tree.find(n => n.path === s);
  if (node && node.type === 'dir') return s + '/';
  return s.includes('/') ? s.slice(0, s.lastIndexOf('/') + 1) : '';
}
$('#btn-new-file').addEventListener('click', async () => {
  const p = prompt('新しいファイルのパス（例: chapters/intro.tex）', baseDirForNew());
  if (!p || p.endsWith('/')) return;
  if (S.tree.some(n => n.path === p)) return toast('同名のファイルがあります', true);
  try { await api('PUT', P('/file'), { path: p, content: '' }); await refreshTree(); chooseMain(); await openFile(p); refreshGit(); }
  catch (e) { toast(e.message, true); }
});
$('#btn-new-dir').addEventListener('click', async () => {
  const p = prompt('新しいフォルダのパス（例: figures）', baseDirForNew());
  if (!p) return;
  try { await api('POST', P('/mkdir'), { path: p }); await refreshTree(); } catch (e) { toast(e.message, true); }
});
$('#btn-upload').addEventListener('click', () => $('#upload-input').click());
$('#upload-input').addEventListener('change', async e => {
  const dir = baseDirForNew();
  for (const f of e.target.files) {
    try { await api('PUT', P('/raw?path=' + q(dir + f.name)), f); } catch (err) { toast(`${f.name}: ${err.message}`, true); }
  }
  e.target.value = '';
  await refreshTree(); chooseMain(); refreshGit();
  toast('アップロードしました');
});
$('#btn-rename').addEventListener('click', async () => {
  const from = S.selected;
  if (!from) return toast('名前を変えるファイルを選択してください', true);
  const to = prompt('新しいパス', from);
  if (!to || to === from) return;
  try {
    await saveAll();
    await api('POST', P('/rename'), { from, to });
    for (const [p, e] of [...S.docs]) {
      if (p === from || p.startsWith(from + '/')) { S.docs.delete(p); S.docs.set(to + p.slice(from.length), e); }
    }
    if (S.cur && (S.cur === from || S.cur.startsWith(from + '/'))) S.cur = to + S.cur.slice(from.length);
    if (S.main && (S.main === from || S.main.startsWith(from + '/'))) { S.main = to + S.main.slice(from.length); store.set('main:' + S.pid, S.main); }
    S.selected = to;
    await refreshTree(); chooseMain(); refreshGit();
    if (S.cur) $('#cur-file').textContent = S.cur;
  } catch (e) { toast(e.message, true); }
});
$('#btn-delete').addEventListener('click', async () => {
  const p = S.selected;
  if (!p) return toast('削除するファイルを選択してください', true);
  if (!confirm(`${p} を削除しますか？（同期すると GitHub 上からも削除されます）`)) return;
  try {
    await api('DELETE', P('/file?path=' + q(p)));
    for (const k of [...S.docs.keys()]) if (k === p || k.startsWith(p + '/')) S.docs.delete(k);
    if (S.cur && (S.cur === p || S.cur.startsWith(p + '/'))) {
      S.cur = null; cm.swapDoc(CodeMirror.Doc('', 'text/plain')); cm.setOption('readOnly', 'nocursor');
      $('#cur-file').textContent = ''; $('#save-state').textContent = '';
    }
    S.selected = null;
    await refreshTree(); chooseMain(); refreshGit();
  } catch (e) { toast(e.message, true); }
});

// ------------------------------------------------------------ コンパイル
async function pdfExists() {
  if (!S.main) return false;
  const pdf = S.main.replace(/\.tex$/, '.pdf');
  return S.tree.some(n => n.path === pdf);
}
let pdfURL = null;
async function reloadPdf() {
  try {
    const u = await blobURL(P('/pdf?main=' + q(S.main)));
    $('#pdf-frame').src = u;
    if (pdfURL) setTimeout(URL.revokeObjectURL.bind(URL, pdfURL), 5000);
    pdfURL = u;
    $('#pdf-empty').hidden = true;
  } catch (e) { toast('PDF を読み込めません: ' + e.message, true); }
}
async function compile() {
  if (S.compiling) return;
  if (!S.main) return toast('メインの .tex ファイルがありません', true);
  S.compiling = true;
  const btn = $('#btn-compile'); btn.disabled = true;
  const st = $('#compile-status');
  st.className = 'status'; st.textContent = `⏳ ${S.engine} でコンパイル中…`;
  try {
    await saveAll();
    const r = await api('POST', P('/compile'), { main: S.main, engine: S.engine });
    S.problems = r.problems;
    const nErr = r.problems.filter(p => p.type === 'error').length;
    if (r.ok) { st.className = 'status ok'; st.textContent = `✓ 完了（${r.seconds.toFixed(1)} 秒）`; }
    else if (r.timedOut) { st.className = 'status ng'; st.textContent = '✗ タイムアウトしました'; }
    else { st.className = 'status ng'; st.textContent = `✗ エラー ${nErr || ''}`; }
    $('#tab-log').textContent = (r.output || '') + '\n\n======== LaTeX ログ ========\n' + (r.log || '(ログなし)');
    renderProblems();
    if (!r.ok) { switchTab(nErr ? 'problems' : 'log'); $('#bottom').classList.remove('collapsed'); }
    if (r.pdf) reloadPdf();
    refreshTree().then(() => {});
  } catch (e) {
    st.className = 'status ng'; st.textContent = '✗ ' + e.message;
  } finally {
    S.compiling = false; btn.disabled = false;
  }
}
$('#btn-compile').addEventListener('click', compile);
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter') && !$('#view-editor').hidden) {
    e.preventDefault(); compile();
  }
});

function renderProblems() {
  for (const m of S.marks) m.doc.removeLineClass(m.line, 'background', m.cls);
  S.marks = [];
  const order = { error: 0, warning: 1, box: 2 };
  const list = [...S.problems].sort((a, b) => order[a.type] - order[b.type]);
  const nErr = list.filter(p => p.type === 'error').length;
  const nWarn = list.filter(p => p.type === 'warning').length;
  $('#problem-count').textContent = list.length ? `(${nErr} エラー / ${nWarn} 警告)` : '';
  const label = { error: 'エラー', warning: '警告', box: 'ボックス' };
  $('#tab-problems').replaceChildren(...(list.length ? list.map(p => {
    const file = p.file || S.main;
    return el('li', { class: p.type, onclick: () => jumpTo(file, p.line) },
      el('span', { class: 'kind' }, label[p.type]),
      el('span', { class: 'loc' }, `${file || ''}${p.line ? ':' + p.line : ''}`),
      el('span', {}, p.message));
  }) : [el('li', { class: 'muted' }, '問題はありません')]));
  for (const p of list) {
    if (!p.line || p.type === 'box') continue;
    const e = S.docs.get(p.file || S.main);
    if (!e || !e.doc || p.line > e.doc.lineCount()) continue;
    const cls = p.type === 'error' ? 'cm-err-line' : 'cm-warn-line';
    S.marks.push({ doc: e.doc, line: e.doc.addLineClass(p.line - 1, 'background', cls), cls });
  }
}
async function jumpTo(file, line) {
  if (!file || file.startsWith('/')) return;
  await openFile(file);
  if (line && S.cur === file) {
    cm.setCursor({ line: line - 1, ch: 0 });
    cm.scrollIntoView({ line: line - 1, ch: 0 }, 120);
    cm.focus();
  }
}

// ------------------------------------------------------------ Git
async function refreshGit() {
  if (!S.pid) return;
  try {
    const g = await api('GET', P('/git/status'));
    S.git = g;
    $('#branch').textContent = '⎇ ' + g.branch;
    const n = g.files.length;
    const badge = $('#git-badge');
    badge.textContent = `変更 ${n}` + (g.upstream ? `  ↑${g.ahead} ↓${g.behind}` : '  (未 push)');
    badge.classList.toggle('dirty', n > 0 || g.ahead > 0);
    badge.title = n ? g.files.map(f => `${f.xy} ${f.path}`).join('\n') : '変更なし';
    const banner = $('#merge-banner');
    if (g.merging || g.conflicts.length) {
      banner.hidden = false;
      $('#merge-text').textContent = g.conflicts.length
        ? `⚠ 競合しています: ${g.conflicts.join(', ')} — <<<<<<< と >>>>>>> の間を直してから「同期」を押してください`
        : '⚠ マージ途中です。「同期」を押すとマージを完了して push します';
    } else banner.hidden = true;
    renderTree();
  } catch (e) { $('#git-badge').textContent = 'Git: ' + e.message; }
}
function showGitOutput(text) {
  $('#tab-git').textContent = text;
  switchTab('git');
  $('#bottom').classList.remove('collapsed');
}
async function afterGitChange() {
  await refreshTree();
  await reloadOpenDocs();
  await refreshGit();
  renderProblems();
}
$('#btn-pull').addEventListener('click', async () => {
  if (S.busy) return;
  setBusy(true);
  try {
    await saveAll();
    const r = await api('POST', P('/git/pull'));
    showGitOutput('$ git pull\n' + r.output);
    if (r.conflicts.length) toast('競合が発生しました: ' + r.conflicts.join(', '), true);
    else if (!r.ok) toast('pull に失敗しました。未同期の変更がある場合は「同期」を使ってください', true);
    else toast('最新の状態を取得しました');
    await afterGitChange();
  } catch (e) { toast(e.message, true); }
  finally { setBusy(false); }
});
$('#btn-sync').addEventListener('click', async () => {
  if (S.busy) return;
  await saveAll().catch(() => {});
  await refreshGit();
  const files = (S.git?.files || []).map(f => f.path.split('/').pop());
  const def = files.length ? `Update ${files.slice(0, 3).join(', ')}${files.length > 3 ? ' ほか' : ''}` : 'Update';
  const msg = S.git && (S.git.files.length || S.git.merging) ? prompt('コミットメッセージ', def) : def;
  if (msg === null) return;
  setBusy(true);
  try {
    const r = await api('POST', P('/git/sync'), { message: msg });
    showGitOutput(r.log.join('\n\n'));
    toast(r.message + (r.conflicts && r.conflicts.length ? '\n' + r.conflicts.join(', ') : ''), !r.ok);
    await afterGitChange();
  } catch (e) { toast(e.message, true); }
  finally { setBusy(false); }
});
$('#btn-abort-merge').addEventListener('click', async () => {
  if (!confirm('マージを中止して pull 前の状態に戻しますか？')) return;
  setBusy(true);
  try {
    const r = await api('POST', P('/git/abort-merge'));
    showGitOutput('$ git merge --abort\n' + r.output);
    await afterGitChange();
  } catch (e) { toast(e.message, true); }
  finally { setBusy(false); }
});
$('#btn-history').addEventListener('click', async () => {
  try {
    const log = await api('GET', P('/git/log'));
    $('#history-table').replaceChildren(...(log.length ? log.map(c => el('tr', {},
      el('td', {}, el('code', {}, c.hash)), el('td', {}, c.subject), el('td', { class: 'muted' }, c.author), el('td', { class: 'muted' }, c.when)))
      : [el('tr', {}, el('td', {}, 'コミットはまだありません'))]));
    $('#history-dialog').showModal();
  } catch (e) { toast(e.message, true); }
});
$('#btn-back').addEventListener('click', async () => { await saveAll().catch(() => {}); gotoProjects(); });

// ------------------------------------------------------------ レイアウト
function switchTab(name) {
  for (const b of document.querySelectorAll('.bottom-tabs .tab')) b.classList.toggle('active', b.dataset.tab === name);
  for (const t of ['problems', 'log', 'git']) $('#tab-' + t).hidden = t !== name;
}
for (const b of document.querySelectorAll('.bottom-tabs .tab')) b.addEventListener('click', () => switchTab(b.dataset.tab));
$('#btn-toggle-bottom').addEventListener('click', () => {
  const c = $('#bottom').classList.toggle('collapsed');
  $('#btn-toggle-bottom').textContent = c ? '▴' : '▾';
  store.set('bottomCollapsed', c);
  if (cm) cm.refresh();
});
if (store.get('bottomCollapsed', false)) { $('#bottom').classList.add('collapsed'); $('#btn-toggle-bottom').textContent = '▴'; }

(function splitter() {
  const center = document.querySelector('.center-pane');
  const w = store.get('editorWidth', null);
  if (w) center.style.flex = `0 0 ${w}px`;
  let drag = false;
  $('#splitter').addEventListener('mousedown', e => { drag = true; document.body.classList.add('dragging'); e.preventDefault(); });
  window.addEventListener('mousemove', e => {
    if (!drag) return;
    const left = center.getBoundingClientRect().left;
    const x = Math.max(240, Math.min(e.clientX - left, window.innerWidth - left - 240));
    center.style.flex = `0 0 ${x}px`;
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = false; document.body.classList.remove('dragging');
    store.set('editorWidth', center.getBoundingClientRect().width);
    if (cm) cm.refresh();
  });
})();
