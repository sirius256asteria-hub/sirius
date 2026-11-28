/*
  トップページのオープニング
  オリオン座・おおいぬ座・こいぬ座 → シリウスへ寄る → ヘッダーと同じシリウス
  → 「α Canis Majoris」 → シリウスがヘッダーの定位置へ収まる.

  再生する条件: 外部から来たとき・再読み込みしたとき.
  サイト内の移動や「戻る」, 視差効果を減らす設定のときは再生しない.
  クリック・キー操作・スクロールでスキップできる.
*/
(() => {
  'use strict';
  const root = document.documentElement;
  if (!root.classList.contains('intro-pending')) return;
  window.__introStarted = true;

  /* ---------- 星のデータ (赤経[度], 赤緯[度], 等級, 色) ---------- */
  const W = '#ffffff', BW = '#d6e6ff', OR = '#ffb784', YW = '#fff3df';
  // [赤経, 赤緯, 等級, 色, ラベル, ラベルの位置 (省略時は右, 'l' で左)]
  const STARS = {
    // オリオン座 (Ori)
    betelgeuse: [88.79, 7.41, 0.5, OR, 'α (Betelgeuse)'], rigel: [78.63, -8.20, 0.13, BW, 'β (Rigel)'],
    bellatrix: [81.28, 6.35, 1.64, BW, 'γ (Bellatrix)'], mintaka: [83.00, -0.30, 2.23, BW, 'δ (Mintaka)'],
    alnilam: [84.05, -1.20, 1.69, BW, 'ε (Alnilam)'], alnitak: [85.19, -1.94, 1.77, BW, 'ζ (Alnitak)', 'l'],
    saiph: [86.94, -9.67, 2.06, BW, 'κ (Saiph)', 'l'], meissa: [83.78, 9.93, 3.39, BW, 'λ (Meissa)'],
    iota_ori: [83.86, -5.91, 2.77, BW, 'ι (Hatysa)'], theta1_ori: [83.82, -5.39, 4.0, W, 'θ¹', 'l'],
    mu_ori: [90.60, 9.65, 4.12, W, 'μ', 'l'], nu_ori: [91.89, 14.77, 4.42, W, 'ν'],
    xi_ori: [92.99, 14.21, 4.45, W, 'ξ', 'l'], chi1_ori: [88.60, 20.28, 4.39, YW, 'χ¹'],
    chi2_ori: [89.88, 20.14, 4.63, W, 'χ²', 'l'],
    pi1_ori: [72.53, 10.15, 4.65, W, 'π¹'], pi2_ori: [72.65, 8.90, 4.35, W, 'π²'],
    pi3_ori: [72.46, 6.96, 3.19, W, 'π³ (Tabit)'], pi4_ori: [72.80, 5.61, 3.69, BW, 'π⁴'],
    pi5_ori: [73.56, 2.44, 3.72, BW, 'π⁵'], pi6_ori: [74.64, 1.71, 4.47, OR, 'π⁶', 'l'],
    // おおいぬ座 (CMa)
    sirius: [101.29, -16.72, -1.46, '#eef6ff', 'α (Sirius)'], mirzam: [95.67, -17.96, 1.98, BW, 'β (Mirzam)'],
    adhara: [104.66, -28.97, 1.5, BW, 'ε (Adhara)'], wezen: [107.10, -26.39, 1.84, YW, 'δ (Wezen)', 'l'],
    aludra: [111.02, -29.30, 2.45, BW, 'η (Aludra)', 'l'], furud: [95.08, -30.06, 3.02, BW, 'ζ (Furud)'],
    muliphein: [105.94, -15.63, 4.1, BW, 'γ (Muliphein)', 'l'], iota_cma: [104.03, -17.05, 4.37, BW, 'ι', 'l'],
    theta_cma: [103.55, -12.04, 4.07, OR, 'θ'], omicron2_cma: [105.76, -23.83, 3.02, BW, 'ο²', 'l'],
    sigma_cma: [105.43, -27.93, 3.47, OR, 'σ', 'l'], nu2_cma: [99.17, -19.26, 3.95, YW, 'ν²'],
    kappa_cma: [102.46, -32.51, 3.96, BW, 'κ'],
    // こいぬ座 (CMi)
    procyon: [114.83, 5.22, 0.34, YW, 'α (Procyon)', 'l'], gomeisa: [111.79, 8.29, 2.89, BW, 'β (Gomeisa)']
  };
  const LINES = [
    // オリオン座
    ['meissa', 'betelgeuse'], ['meissa', 'bellatrix'], ['betelgeuse', 'alnitak'],
    ['bellatrix', 'mintaka'], ['mintaka', 'alnilam'], ['alnilam', 'alnitak'],
    ['alnitak', 'saiph'], ['mintaka', 'rigel'],
    ['betelgeuse', 'mu_ori'], ['mu_ori', 'nu_ori'], ['nu_ori', 'chi1_ori'], ['mu_ori', 'xi_ori'], ['xi_ori', 'chi2_ori'],
    ['bellatrix', 'pi3_ori'], ['pi1_ori', 'pi2_ori'], ['pi2_ori', 'pi3_ori'], ['pi3_ori', 'pi4_ori'],
    ['pi4_ori', 'pi5_ori'], ['pi5_ori', 'pi6_ori'],
    // おおいぬ座
    ['sirius', 'mirzam'], ['sirius', 'iota_cma'], ['iota_cma', 'muliphein'], ['muliphein', 'theta_cma'],
    ['theta_cma', 'sirius'], ['sirius', 'omicron2_cma'], ['omicron2_cma', 'wezen'],
    ['wezen', 'aludra'], ['wezen', 'adhara'], ['adhara', 'sigma_cma'], ['adhara', 'furud'], ['sirius', 'nu2_cma'],
    // こいぬ座
    ['procyon', 'gomeisa']
  ];
  // 星座名 (バイエル符号で使う略符)
  const LABELS = [
    ['Ori', 77.0, 16.0],
    ['CMa', 101.5, -36.5],
    ['CMi', 114.0, 12.0]
  ];

  /* ---------- 準備 ---------- */
  const vw = innerWidth, vh = innerHeight;
  const RA0 = 94, DEC0 = -8, cosD = Math.cos(DEC0 * Math.PI / 180);
  const proj = (ra, dec) => [-(ra - RA0) * cosD, -(dec - DEC0)];

  const pts = Object.values(STARS).map(s => proj(s[0], s[1]));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = Math.min(vw, vh) * 0.12;
  const padX = vw < 560 ? 28 : pad; // 縦長の小さい画面では横の余白を詰めて星座を大きく
  const k = Math.min((vw - padX * 2) / (maxX - minX), (vh - pad * 2) / (maxY - minY));
  const ox = (vw - (maxX - minX) * k) / 2 - minX * k;
  const oy = (vh - (maxY - minY) * k) / 2 - minY * k;
  const toScreen = (ra, dec) => { const [x, y] = proj(ra, dec); return [ox + x * k, oy + y * k]; };

  const pos = {};
  Object.entries(STARS).forEach(([id, s]) => { pos[id] = toScreen(s[0], s[1]); });
  const unit = Math.max(0.75, Math.min(1.25, Math.min(vw, vh) / 800)); // 画面の大きさに応じた星の大きさ

  /* ---------- DOM ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([a, v]) => e.setAttribute(a, v));
    if (parent) parent.appendChild(e);
    return e;
  };

  const wrap = document.createElement('div');
  wrap.className = 'intro';
  wrap.innerHTML = '<div class="intro-back" aria-hidden="true"></div>';
  const back = wrap.firstChild;

  const svg = el('svg', { class: 'intro-sky', 'aria-hidden': 'true', width: vw, height: vh, viewBox: `0 0 ${vw} ${vh}` });
  const defs = el('defs', {}, svg);
  const grad = el('radialGradient', { id: 'intro-glow' }, defs);
  el('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '0.55' }, grad);
  el('stop', { offset: '0.35', 'stop-color': '#9fd6ff', 'stop-opacity': '0.18' }, grad);
  el('stop', { offset: '1', 'stop-color': '#9fd6ff', 'stop-opacity': '0' }, grad);

  // 背景の淡い星
  const dust = el('g', { class: 'intro-dust' }, svg);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const nDust = Math.round(vw * vh / 9000);
  for (let i = 0; i < nDust; i++) {
    el('circle', { cx: (rnd() * vw).toFixed(1), cy: (rnd() * vh).toFixed(1), r: (0.3 + rnd() * 0.7).toFixed(2), fill: '#cfe0ff', opacity: (0.15 + rnd() * 0.4).toFixed(2) }, dust);
  }

  const lineG = el('g', { class: 'intro-lines' }, svg);
  const lineEls = LINES.map(([a, b]) => {
    const [x1, y1] = pos[a], [x2, y2] = pos[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const l = el('line', { x1, y1, x2, y2, 'stroke-dasharray': len, 'stroke-dashoffset': len }, lineG);
    l._len = len;
    return l;
  });

  const labelG = el('g', { class: 'intro-labels' }, svg);
  const labelEls = LABELS.map(([t, ra, dec]) => {
    const [x, y] = toScreen(ra, dec);
    const e = el('text', { x, y, 'text-anchor': 'middle' }, labelG);
    e.textContent = t;
    return e;
  });

  const starG = el('g', { class: 'intro-stars' }, svg);
  const starEls = Object.entries(STARS).map(([id, s]) => {
    const [x, y] = pos[id], mag = s[2];
    const g = el('g', { opacity: 0 }, starG);
    if (mag < 1.7) el('circle', { cx: x, cy: y, r: (14 - mag * 4) * unit, fill: 'url(#intro-glow)' }, g);
    el('circle', { cx: x, cy: y, r: Math.max(0.7, 2.7 - mag * 0.5) * unit, fill: s[3] }, g);
    g._id = id; g._mag = mag;
    return g;
  });
  const siriusDot = starEls.find(g => g._id === 'sirius');

  // 星の名前: ギリシャ文字 (固有名). 小さい画面では暗い星の名前を省く
  const small = Math.min(vw, vh) < 560;
  const nameG = el('g', { class: 'intro-starnames' }, svg);
  Object.entries(STARS).forEach(([id, s]) => {
    if (!s[4] || (small && s[2] > 1.0)) return; // 小さい画面では 1 等より明るい星だけ
    const [x, y] = pos[id];
    const r = Math.max(0.7, 2.7 - s[2] * 0.5) * unit;
    const left = s[5] === 'l';
    const t = el('text', {
      x: x + (left ? -(r + 5) : r + 5), y: y + 3.5,
      'text-anchor': left ? 'end' : 'start',
      class: s[2] < 1.7 ? 'bright' : ''
    }, nameG);
    t.textContent = s[4];
    t._x = x; t._r = r; t._left = left;
  });

  wrap.appendChild(svg);

  const mark = document.createElement('div');
  mark.className = 'sirius-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = '<span class="sm-spikes"></span><span class="sm-orbit"></span><span class="sm-core"></span>';
  wrap.appendChild(mark);

  const name = document.createElement('div');
  name.className = 'intro-name';
  name.setAttribute('aria-hidden', 'true');
  name.innerHTML = '<span>α Canis Majoris</span>';
  const nameText = name.firstChild;
  wrap.appendChild(name);

  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'intro-skip';
  skip.textContent = 'スキップ';
  wrap.appendChild(skip);

  document.body.appendChild(wrap);

  // 画面からはみ出す名前は星の反対側に回す
  [...nameG.children].forEach(t => {
    const b = t.getBBox();
    if (b.x < 6 || b.x + b.width > vw - 6) {
      t._left = !t._left;
      t.setAttribute('x', t._x + (t._left ? -(t._r + 5) : t._r + 5));
      t.setAttribute('text-anchor', t._left ? 'end' : 'start');
    }
  });
  root.classList.add('intro-playing');
  root.classList.remove('intro-pending');

  /* ---------- 動き ---------- */
  const cx = vw / 2, cy = vh * 0.44;
  const bigScale = Math.min(1.7, Math.max(1.05, Math.min(vw, vh) / 430));
  const [sx, sy] = pos.sirius;
  const anims = [];
  const A = (node, frames, opts) => { const a = node.animate(frames, { fill: 'both', ...opts }); anims.push(a); return a; };
  const ease = 'cubic-bezier(.6,0,.2,1)';

  mark.style.transform = `translate(${cx}px, ${cy}px) scale(${bigScale})`;
  name.style.top = (cy + 120 * bigScale) + 'px';

  // 1. 星が明るい順に現れる
  starEls.forEach(g => {
    A(g, [{ opacity: 0 }, { opacity: 1 }], { delay: 150 + (g._mag + 1.5) * 170, duration: 650, easing: 'ease-out' });
  });
  A(dust, [{ opacity: 0 }, { opacity: 1 }], { duration: 1200, easing: 'ease-out' });

  // 2. 星座線が引かれ, 名前が出る
  lineEls.forEach((l, i) => {
    A(l, [{ strokeDashoffset: l._len }, { strokeDashoffset: 0 }], { delay: 950 + i * 28, duration: 750, easing: 'ease-in-out' });
  });
  labelEls.forEach((t, i) => A(t, [{ opacity: 0 }, { opacity: 1 }], { delay: 1500 + i * 120, duration: 600 }));
  A(nameG, [{ opacity: 0 }, { opacity: 1 }], { delay: 1350, duration: 700 });

  // 3. シリウスへ寄る
  const ZOOM_AT = 2500, ZOOM_DUR = 1300, Z = 4.2;
  svg.style.transformOrigin = `${sx}px ${sy}px`;
  A(svg, [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${cx - sx}px, ${cy - sy}px) scale(${Z})` }],
    { delay: ZOOM_AT, duration: ZOOM_DUR, easing: ease });
  [lineG, labelG, nameG].forEach(g => anims.push(g.animate([{ opacity: 1 }, { opacity: 0 }], { delay: ZOOM_AT, duration: 500, easing: 'ease-in', fill: 'forwards' })));
  starEls.filter(g => g !== siriusDot).forEach(g =>
    anims.push(g.animate([{ opacity: 1 }, { opacity: 0 }], { delay: ZOOM_AT + 150, duration: 800, easing: 'ease-in', fill: 'forwards' })));
  A(dust, [{ opacity: 1 }, { opacity: 0.35 }], { delay: ZOOM_AT, duration: ZOOM_DUR });
  anims.push(siriusDot.animate([{ opacity: 1 }, { opacity: 0 }], { delay: ZOOM_AT + ZOOM_DUR - 350, duration: 450, fill: 'forwards' }));

  // 4. ヘッダーと同じシリウスが現れ, 名前が出る
  A(mark, [
    { opacity: 0, transform: `translate(${cx}px, ${cy}px) scale(${bigScale * 0.35})` },
    { opacity: 1, transform: `translate(${cx}px, ${cy}px) scale(${bigScale})` }
  ], { delay: ZOOM_AT + ZOOM_DUR - 450, duration: 900, easing: 'cubic-bezier(.2,.7,.2,1)' });
  // 字間を詰めながら現れる. 末尾の字間と同じだけ左に余白を足し, 常に画面の中央に揃える
  A(name, [
    { opacity: 0, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'translateY(0)' }
  ], { delay: ZOOM_AT + ZOOM_DUR + 350, duration: 1100, easing: 'cubic-bezier(.2,.7,.2,1)' });
  A(nameText, [
    { letterSpacing: '0.55em', paddingLeft: '0.55em' },
    { letterSpacing: '0.32em', paddingLeft: '0.32em' }
  ], { delay: ZOOM_AT + ZOOM_DUR + 350, duration: 1100, easing: 'cubic-bezier(.2,.7,.2,1)' });

  // 5. ヘッダーの定位置へ
  const HANDOFF_AT = ZOOM_AT + ZOOM_DUR + 2000;
  let done = false;
  let timer = setTimeout(() => handoff(1000), HANDOFF_AT);

  function headerTarget() {
    const h = document.querySelector('header');
    if (!h) return null;
    const r = h.getBoundingClientRect();
    const st = getComputedStyle(h, '::before');
    const sp = getComputedStyle(h, '::after');
    const x = r.right - parseFloat(st.right);
    const y = r.top + parseFloat(st.top);
    const s = (parseFloat(sp.width) || 300) / 300;
    if (!isFinite(x) || !isFinite(y)) return null;
    return { x, y, s };
  }

  function handoff(dur) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    removeSkipListeners();
    const t = headerTarget();
    const cur = getComputedStyle(mark).transform;
    anims.forEach(a => { try { a.commitStyles(); } catch {} a.cancel(); });

    const fadeOut = (node, d) => node.animate([{ opacity: getComputedStyle(node).opacity }, { opacity: 0 }], { duration: d, fill: 'forwards' });
    fadeOut(name, dur * 0.4);
    fadeOut(skip, 200);
    fadeOut(svg, dur * 0.5);
    const last = fadeOut(back, dur * 0.9);
    if (t && getComputedStyle(mark).opacity > 0.05) {
      mark.animate([
        { transform: cur === 'none' ? `translate(${cx}px, ${cy}px) scale(${bigScale})` : cur },
        { transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }
      ], { duration: dur, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'forwards' });
      setTimeout(() => root.classList.remove('intro-playing'), dur * 0.85);
    } else {
      fadeOut(mark, dur * 0.5);
      root.classList.remove('intro-playing');
    }
    setTimeout(() => { root.classList.remove('intro-playing'); wrap.remove(); }, dur + 80);
    last.finished.catch(() => {});
  }

  // スキップ
  const skipNow = () => handoff(450);
  const onKey = e => { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) skipNow(); };
  function removeSkipListeners() {
    wrap.removeEventListener('pointerdown', skipNow);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('wheel', skipNow);
    window.removeEventListener('touchmove', skipNow);
  }
  wrap.addEventListener('pointerdown', skipNow);
  window.addEventListener('keydown', onKey);
  window.addEventListener('wheel', skipNow, { passive: true });
  window.addEventListener('touchmove', skipNow, { passive: true });
})();
