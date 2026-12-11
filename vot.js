/* ============ Pagina de vot — Premiul de Popularitate ============ */
(async function () {
  const K = window.Concurs;
  const { sb, $, esc } = K;
  const grid = $('#grid');
  if (!sb) { grid.innerHTML = '<p>Pagina nu s-a putut încărca. Reîncearcă.</p>'; return; }

  let state = null, session = null, myVote = null, classes = [], status = 'unknown';
  let pendingClass = null, tsWidget = null, tsToken = null;

  /* ---------- Ordine aleatorie, stabilă pentru fiecare vizitator ---------- */
  function seed() {
    let s = null;
    try { s = localStorage.getItem('vot-ordine'); if (!s) { s = Math.random().toString(36).slice(2); localStorage.setItem('vot-ordine', s); } } catch (e) { s = Math.random().toString(36); }
    return s;
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const S = seed();
  const shuffle = list => list.map(c => [hash(S + c.id), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

  /* ---------- Starea votării ---------- */
  const el = { label: $('#st-label'), name: $('#st-name'), grid: $('#st-grid'), msg: $('#st-msg'), d: $('#st-d'), h: $('#st-h'), m: $('#st-m'), s: $('#st-s'), box: $('#status') };
  function renderStatus() {
    const prev = status;
    status = K.statusAt(state);
    if (state && state.winner) {
      el.box.hidden = true;
    } else if (status === 'before') {
      const t = K.splitTime(new Date(state.vote_start) - K.serverNow());
      el.label.textContent = 'Votarea începe în'; el.name.textContent = K.fmtDate(state.vote_start);
      el.grid.hidden = false; el.d.textContent = t.d; el.h.textContent = t.h; el.m.textContent = t.m; el.s.textContent = t.s;
      el.msg.innerHTML = 'Până atunci poți răsfoi galeriile claselor. Butoanele de vot se activează automat.';
    } else if (status === 'open') {
      const t = K.splitTime(new Date(state.vote_end) - K.serverNow());
      el.label.textContent = '🟢 Votarea este deschisă'; el.name.textContent = state.mode === 'open' ? 'Votează acum!' : 'Se încheie în';
      el.grid.hidden = state.mode === 'open';
      el.d.textContent = t.d; el.h.textContent = t.h; el.m.textContent = t.m; el.s.textContent = t.s;
      el.msg.innerHTML = `Ai timp până pe <b>${K.fmtDate(state.vote_end)}</b>.`;
    } else if (status === 'closed') {
      el.label.textContent = 'Votarea s-a încheiat'; el.name.textContent = 'Mulțumim pentru voturi! 🎄';
      el.grid.hidden = true;
      el.msg.innerHTML = 'Rezultatele urmează să fie <b>validate</b> de organizatori, apoi câștigătorul va fi anunțat aici și pe pagina concursului.';
    } else {
      el.label.textContent = 'Nu am putut verifica perioada de vot'; el.name.textContent = 'Reîncarcă pagina'; el.grid.hidden = true; el.msg.textContent = '';
    }
    if (prev !== status) renderButtons();
  }

  /* ---------- Autentificare ---------- */
  async function loadMyVote() {
    myVote = null;
    if (!session) return;
    const { data } = await sb.from('votes').select('class_id,created_at').eq('user_id', session.user.id).maybeSingle();
    if (data) myVote = data.class_id;
  }
  function renderAuth() {
    const who = $('#who'), act = $('#auth-actions');
    if (!session) {
      who.innerHTML = '<span>🎅 Conectează-te cu Google ca să poți vota.</span>';
      act.innerHTML = '<button class="btn gold" type="button" id="btn-login">Conectare cu Google</button>';
      $('#btn-login').onclick = login;
      return;
    }
    const u = session.user, meta = u.user_metadata || {};
    const voted = myVote && classes.find(c => c.id === myVote);
    who.innerHTML = `${meta.avatar_url ? `<img class="avatar" src="${esc(meta.avatar_url)}" alt="" referrerpolicy="no-referrer">` : '<span class="avatar" aria-hidden="true"></span>'}
      <span>${voted ? `<span class="voted-note">✓ Ai votat clasa ${esc(voted.name)}</span>` : `Salut, <b>${esc(meta.full_name || u.email)}</b>!`}</span>`;
    act.innerHTML = '<button class="btn ghost" type="button" id="btn-logout">Deconectare</button>';
    $('#btn-logout').onclick = async () => { await sb.auth.signOut(); };
  }
  async function login() {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    if (error) K.toast('Autentificarea cu Google nu este încă activă: ' + error.message, true);
  }

  /* ---------- Carduri ---------- */
  function renderGrid() {
    grid.innerHTML = '';
    classes.forEach((c, i) => {
      const card = document.createElement('article');
      card.className = 'class-card reveal'; card.dataset.id = c.id;
      card.innerHTML = `<div class="class-head"><h2 class="class-name"><small>Clasa</small>${esc(c.name)}</h2><span class="class-tag" aria-hidden="true">${['🎄', '⭐', '🎁', '❄️', '🔔'][i % 5]}</span></div>
        ${c.description ? `<p class="class-desc">${esc(c.description)}</p>` : ''}`;
      card.appendChild(K.buildGallery(c.photos, 'Clasa ' + c.name));
      const foot = document.createElement('div'); foot.className = 'class-foot';
      foot.innerHTML = `<span class="hint">${c.photos.length ? c.photos.length + ' fotografii' : ''}</span><button class="btn gold vote-btn" type="button">Votează această clasă</button>`;
      card.appendChild(foot);
      foot.querySelector('.vote-btn').onclick = () => startVote(c);
      grid.appendChild(card);
    });
    // apariție discretă la scroll
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
    grid.querySelectorAll('.reveal').forEach(x => io.observe(x));
    renderButtons();
  }
  function renderButtons() {
    grid.querySelectorAll('.class-card[data-id]').forEach(card => {
      const btn = card.querySelector('.vote-btn'); if (!btn) return;
      const id = card.dataset.id;
      card.classList.toggle('mine', myVote === id);
      btn.classList.remove('done'); btn.disabled = false;
      if (myVote === id) { btn.textContent = '✓ Votul tău'; btn.classList.add('done'); btn.disabled = true; }
      else if (myVote) { btn.textContent = 'Ai votat deja'; btn.disabled = true; }
      else if (state && state.winner) { btn.textContent = 'Votare încheiată'; btn.disabled = true; }
      else if (status === 'before') { btn.textContent = '⏳ Votul începe curând'; btn.disabled = true; }
      else if (status === 'closed') { btn.textContent = 'Votarea s-a încheiat'; btn.disabled = true; }
      else if (status === 'open') { btn.textContent = 'Votează această clasă'; }
      else btn.disabled = true;
    });
  }

  /* ---------- Fluxul de vot ---------- */
  const confirmM = $('#confirm'), loginM = $('#login-modal');
  const openM = m => { m.classList.add('open'); document.body.style.overflow = 'hidden'; };
  const closeM = m => { m.classList.remove('open'); document.body.style.overflow = ''; };
  [confirmM, loginM].forEach(m => m.addEventListener('click', e => { if (e.target === m) closeM(m); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeM(confirmM); closeM(loginM); } });
  $('#lg-cancel').onclick = () => { closeM(loginM); try { sessionStorage.removeItem('vot-pending'); } catch (e) {} };
  $('#lg-ok').onclick = login;
  $('#cf-cancel').onclick = () => closeM(confirmM);

  function startVote(c) {
    if (K.statusAt(state) !== 'open') { K.toast('Votarea nu este deschisă acum.', true); return; }
    if (myVote) { K.toast('Ai votat deja cu acest cont.', true); return; }
    pendingClass = c;
    if (!session) {
      try { sessionStorage.setItem('vot-pending', c.id); } catch (e) {}
      openM(loginM); return;
    }
    $('#cf-class').textContent = c.name;
    $('#cf-error').textContent = '';
    const ok = $('#cf-ok'); ok.disabled = true; ok.textContent = 'Da, votez!';
    openM(confirmM);
    renderTurnstile();
  }
  function renderTurnstile() {
    tsToken = null;
    const box = $('#ts-box'), ok = $('#cf-ok');
    const go = () => {
      if (!window.turnstile) { setTimeout(go, 300); return; }
      if (tsWidget !== null) { try { window.turnstile.remove(tsWidget); } catch (e) {} }
      box.innerHTML = '';
      tsWidget = window.turnstile.render(box, {
        sitekey: window.CONCURS.TURNSTILE_SITE_KEY, theme: 'dark', language: 'ro', action: 'vote',
        callback: t => { tsToken = t; ok.disabled = false; },
        'expired-callback': () => { tsToken = null; ok.disabled = true; },
        'error-callback': () => { $('#cf-error').textContent = 'Verificarea anti-robot nu s-a putut încărca. Reîncarcă pagina.'; }
      });
    };
    go();
  }
  $('#cf-ok').onclick = async () => {
    if (!pendingClass || !tsToken) return;
    const ok = $('#cf-ok'); ok.disabled = true; ok.textContent = 'Se înregistrează…';
    try {
      const { data, error } = await sb.functions.invoke('vote', { body: { class_id: pendingClass.id, turnstile_token: tsToken } });
      if (error) throw error;
      if (data && data.ok) {
        myVote = pendingClass.id; closeM(confirmM);
        renderButtons(); renderAuth();
        K.toast(`Mulțumim! Votul pentru clasa ${pendingClass.name} a fost înregistrat. 🎄`);
        K.confetti(2600);
      } else {
        if (data && data.code === 'already_voted') { await loadMyVote(); renderButtons(); renderAuth(); }
        if (data && data.code === 'closed') { state = await K.getState(); renderStatus(); renderButtons(); }
        $('#cf-error').textContent = (data && data.message) || 'Votul nu a putut fi înregistrat.';
        ok.textContent = 'Reîncearcă'; renderTurnstile();
      }
    } catch (e) {
      $('#cf-error').textContent = 'Eroare de conexiune. Verifică internetul și reîncearcă.';
      ok.textContent = 'Reîncearcă'; renderTurnstile();
    }
  };

  /* ---------- Pornire ---------- */
  try {
    const [st, list, sess] = await Promise.all([K.getState(), K.getClasses(), sb.auth.getSession()]);
    state = st; classes = shuffle(list); session = sess.data.session;
  } catch (e) {
    grid.innerHTML = '<p style="text-align:center">Nu am putut încărca clasele. Verifică conexiunea și reîncarcă pagina.</p>';
    console.error(e); return;
  }
  await loadMyVote();
  renderGrid(); renderAuth(); renderStatus();
  if (state && state.winner) K.renderWinner($('#castigator'), state);
  setInterval(renderStatus, 1000);
  setInterval(async () => { const st = await K.getState(); if (st) { const hadWinner = state && state.winner; state = st; if (st.winner && !hadWinner) location.reload(); renderStatus(); renderButtons(); } }, 60000);

  sb.auth.onAuthStateChange(async (ev, s) => {
    if (ev === 'INITIAL_SESSION') return;
    session = s; await loadMyVote(); renderAuth(); renderButtons();
    let pid = null; try { pid = sessionStorage.getItem('vot-pending'); sessionStorage.removeItem('vot-pending'); } catch (e) {}
    if (session && pid && !myVote) { const c = classes.find(x => x.id === pid); if (c) { closeM(loginM); startVote(c); const card = grid.querySelector(`[data-id="${pid}"]`); if (card) card.scrollIntoView({ block: 'center' }); } }
  });
  // întoarcere din Google cu o alegere în așteptare
  let pid = null; try { pid = sessionStorage.getItem('vot-pending'); } catch (e) {}
  if (session && pid && !myVote) { try { sessionStorage.removeItem('vot-pending'); } catch (e) {} const c = classes.find(x => x.id === pid); if (c) startVote(c); }
})();
