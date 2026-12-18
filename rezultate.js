/* ============ Rezultatele finale: juriu + vot public ============ */
(function () {
  const K = window.Concurs || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString('ro-RO');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Punctajele juriului (comunicate de organizatori) ---------- */
  const CATS = {
    podium: { label: 'Podium', ic: '🏆' },
    mentiune: { label: 'Mențiune', ic: '🎖️' },
    special: { label: 'Premiu special', ic: '🏅' },
    diploma: { label: 'Diplomă de participare', ic: '📜' }
  };
  const JURY = [
    { name: 'XI A', p: 249, cat: 'podium', prize: 'Bilete la film' },
    { name: 'X C', p: 245, cat: 'podium', prize: 'Reducere 75%' },
    { name: 'IX D', p: 241, cat: 'podium', prize: 'Reducere 50%' },
    { name: 'X B', p: 238, cat: 'mentiune' },
    { name: 'XI D', p: 238, cat: 'mentiune' },
    { name: 'IX B', p: 232, cat: 'mentiune' },
    { name: 'XII D', p: 225, cat: 'special' },
    { name: 'IX A', p: 211, cat: 'special' },
    { name: 'XI B', p: 208, cat: 'special' },
    { name: 'XI C', p: 148, cat: 'diploma' }
  ];
  /* ---------- Votul publicului: totalurile finale (verificate în baza de date la încheiere).
     Pagina le reîncarcă din baza de date; acestea rămân ca rezervă dacă serverul nu răspunde. ---------- */
  const POPULAR_FALLBACK = { total: 1075, classes: [
    { name: 'X C', votes: 193 }, { name: 'IX D', votes: 180 }, { name: 'X B', votes: 178 }, { name: 'XI D', votes: 161 },
    { name: 'XII D', votes: 129 }, { name: 'IX A', votes: 120 }, { name: 'IX B', votes: 38 }, { name: 'XI B', votes: 28 },
    { name: 'XI A', votes: 24 }, { name: 'XI C', votes: 24 }
  ] };
  const MEDALS = ['🥇', '🥈', '🥉'];

  // loc în clasament cu egalități (1, 2, 3, 4, 4, 6 ...)
  function ranks(list, key) {
    const sorted = [...list].sort((a, b) => b[key] - a[key]);
    sorted.forEach((x, i) => { x.rank = i && sorted[i - 1][key] === x[key] ? sorted[i - 1].rank : i + 1; });
    sorted.forEach(x => { x.tie = sorted.filter(y => y[key] === x[key]).length > 1; });
    return sorted;
  }

  /* ---------- Podium + clasamentul juriului ---------- */
  function renderJury() {
    const list = ranks(JURY.map(x => ({ ...x })), 'p');
    const max = list[0].p;
    const top = list.slice(0, 3);
    const order = [top[1], top[0], top[2]]; // argint – aur – bronz
    $('#podium').innerHTML = order.map(x => `
      <div class="pod pod-${x.rank}">
        <div class="pod-medal" aria-hidden="true">${MEDALS[x.rank - 1]}</div>
        <div class="pod-class">${esc(x.name)}</div>
        <div class="pod-pts"><b data-count="${x.p}">0</b> p</div>
        <div class="pod-prize">${esc(x.prize)}</div>
        <div class="pod-step"><span>${x.rank}</span></div>
      </div>`).join('');
    const tieGroup = list.filter(x => x.tie);
    $('#board-jury').innerHTML = list.map(x => `
      <li class="row cat-${x.cat}${x.rank <= 3 ? ' top' + x.rank : ''}${x.tie ? ' tie' : ''}">
        <span class="r-rank">${x.rank <= 3 ? MEDALS[x.rank - 1] : x.rank}</span>
        <span class="r-name">${esc(x.name)}${x.tie ? ' <em class="tie-badge" title="Egalitate de punctaj">⚖️ Egalitate</em>' : ''}</span>
        <span class="r-bar"><i style="--w:${(x.p / max * 100).toFixed(2)}%"></i></span>
        <span class="r-val"><b>${x.p}</b> p</span>
        <span class="r-cat">${CATS[x.cat].ic} ${x.prize ? esc(x.prize) : CATS[x.cat].label}</span>
      </li>`).join('');
    if (tieGroup.length) {
      const names = tieGroup.map(x => x.name).join(' și ');
      $('#cats').innerHTML = `<p class="tie-note">⚖️ <b>${esc(names)}</b> sunt la egalitate, cu câte <b>${tieGroup[0].p} p</b>, și împart locul ${tieGroup[0].rank}.</p>`;
    }
    $('#cats').innerHTML += '<div class="cat-chips">' + Object.values(CATS).map(c => `<span>${c.ic} ${c.label}</span>`).join('') + '</div>';
  }

  /* ---------- Votul publicului ---------- */
  function renderPublic(data, live) {
    const list = ranks(data.classes.map(x => ({ ...x })), 'votes');
    const total = data.total || list.reduce((s, x) => s + x.votes, 0);
    const max = list[0].votes || 1;
    const win = list[0];
    const pct = v => (total ? v / total * 100 : 0);
    const fmtPct = v => pct(v).toLocaleString('ro-RO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    $('#pop-top').innerHTML = `
      <div class="pop-total"><span>Total voturi</span><b data-count="${total}">0</b></div>
      <div class="pop-win"><span class="crown" aria-hidden="true">👑</span><span>Câștigătoare</span><b>Clasa ${esc(win.name)}</b><small>${num(win.votes)} voturi · ${fmtPct(win.votes)}</small></div>`;
    $('#board-public').innerHTML = list.map(x => `
      <li class="row${x.rank === 1 ? ' winner-row' : ''}">
        <span class="r-rank">${x.rank === 1 ? '⭐' : x.rank}</span>
        <span class="r-name">${esc(x.name)}${x.tie ? ' <em class="tie-badge">⚖️ Egalitate</em>' : ''}</span>
        <span class="r-bar"><i style="--w:${(x.votes / max * 100).toFixed(2)}%"></i></span>
        <span class="r-val"><b>${num(x.votes)}</b> voturi</span>
        <span class="r-cat">${fmtPct(x.votes)}</span>
      </li>`).join('');
    $('#pop-note').textContent = 'Procentele sunt calculate din totalul voturilor valabile pentru cele 10 clase din concurs. Votul de popularitate s-a încheiat pe 17 decembrie 2026, la ora 20:00.';
  }

  /* ---------- Animații: bare, numărătoare, confetti ---------- */
  function countUp(el) {
    const to = +el.dataset.count; if (reduce) { el.textContent = num(to); return; }
    const t0 = performance.now(), d = 1100;
    (function f(t) { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = num(Math.round(to * e)); if (k < 1) requestAnimationFrame(f); })(t0);
  }
  function animateOnView(section, onFirst) {
    let done = false;
    const run = () => {
      if (done) return; done = true;
      section.classList.add('go');
      section.querySelectorAll('[data-count]').forEach(countUp);
      onFirst && onFirst();
    };
    if (!('IntersectionObserver' in window)) return run();
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { run(); io.disconnect(); } }, { threshold: .25 });
    io.observe(section);
  }

  /* ---------- Navigarea între secțiuni ---------- */
  function navSync() {
    const links = [...document.querySelectorAll('.res-switch a')];
    const secs = links.map(a => document.querySelector(a.getAttribute('href')));
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach((a, i) => a.classList.toggle('on', secs[i] === e.target));
    }), { rootMargin: '-45% 0px -50% 0px' });
    secs.forEach(s => s && io.observe(s));
  }

  renderJury();
  renderPublic(POPULAR_FALLBACK, false);
  animateOnView($('#juriu'), () => { if (K.confetti) setTimeout(() => K.confetti(3800), 350); });
  animateOnView($('#public'));
  navSync();

  // Rezultatele reale din baza de date (doar totaluri, fără date despre votanți)
  if (K.sb) {
    K.sb.rpc('public_popularity').then(({ data, error }) => {
      if (error || !data || !data.classes || !data.classes.length) return;
      const sec = $('#public'), started = sec.classList.contains('go');
      renderPublic(data, true);
      if (started) sec.querySelectorAll('[data-count]').forEach(el => { el.textContent = num(el.dataset.count); });
    }).catch(() => {});
  }
})();
