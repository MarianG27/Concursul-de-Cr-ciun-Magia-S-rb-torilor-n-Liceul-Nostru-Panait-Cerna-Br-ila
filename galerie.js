/* ============ Galeria claselor (după încheierea concursului) ============
   Fără vot: doar fotografiile claselor și insignele premiilor câștigate. */
(async function () {
  const K = window.Concurs;
  const grid = document.getElementById('grid');
  if (!K || !K.sb) { grid.innerHTML = '<p style="text-align:center">Galeria nu s-a putut încărca. Reîncearcă.</p>'; return; }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Rezultatele finale: punctaj juriu, loc, insigne
  const AWARDS = {
    'XI A': { rank: 1, p: 249, tags: ['podium', 'vip'], badges: [['gold', '🥇 Locul I · Juriu'], ['vip', '🚪 Cea mai originală ușă']] },
    'X C': { rank: 2, p: 245, tags: ['podium', 'vip'], badges: [['silver', '🥈 Locul II · Juriu'], ['vip', '⭐ Premiul de popularitate']] },
    'IX D': { rank: 3, p: 241, tags: ['podium'], badges: [['bronze', '🥉 Locul III · Juriu']] },
    'X B': { rank: 4, p: 238, tags: ['mentiune', 'vip'], badges: [['ment', '🎖️ Mențiune'], ['vip', '🌿 Cea mai eco clasă']] },
    'XI D': { rank: 4, p: 238, tags: ['mentiune'], badges: [['ment', '🎖️ Mențiune']] },
    'IX B': { rank: 6, p: 232, tags: ['mentiune'], badges: [['ment', '🎖️ Mențiune']] },
    'XII D': { rank: 7, p: 225, tags: ['special'], badges: [['spec', '🏅 Premiu special']] },
    'IX A': { rank: 8, p: 211, tags: ['special'], badges: [['spec', '🏅 Premiu special']] },
    'XI B': { rank: 9, p: 208, tags: ['special'], badges: [['spec', '🏅 Premiu special']] },
    'XI C': { rank: 10, p: 148, tags: ['diploma'], badges: [['dipl', '📜 Diplomă de participare']] }
  };

  let classes;
  try { classes = await K.getClasses(); }
  catch (e) { grid.innerHTML = '<p style="text-align:center">Nu am putut încărca galeria. Verifică conexiunea și reîncarcă pagina.</p>'; return; }

  // ordinea din clasamentul juriului
  classes.sort((a, b) => ((AWARDS[a.name] || {}).rank || 99) - ((AWARDS[b.name] || {}).rank || 99));
  grid.innerHTML = '';
  classes.forEach(c => {
    const aw = AWARDS[c.name] || { badges: [], tags: [] };
    const card = K.buildClassCard(c);
    card.classList.add('reveal');
    card.dataset.tags = aw.tags.join(' ');
    // insigna principală pe fotografie
    const g = card.querySelector('.gallery');
    if (aw.badges.length && g) {
      const ins = document.createElement('div');
      ins.className = 'award-ribbon r-' + aw.badges[0][0];
      ins.textContent = aw.badges[0][1];
      g.appendChild(ins);
    }
    const foot = document.createElement('div'); foot.className = 'class-foot award-foot';
    foot.innerHTML = `<div class="award-badges">${aw.badges.map(([k, t]) => `<span class="aw aw-${k}">${esc(t)}</span>`).join('')}</div>` +
      (aw.p ? `<span class="aw-pts"><b>${aw.p}</b> p · locul ${aw.rank}${c.name === 'X B' || c.name === 'XI D' ? ' (egalitate)' : ''}</span>` : '');
    card.appendChild(foot);
    grid.appendChild(card);
  });

  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .06 }) : null;
  grid.querySelectorAll('.reveal').forEach(x => io ? io.observe(x) : x.classList.add('in'));

  // filtre
  document.querySelectorAll('.gal-filter button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.gal-filter button').forEach(x => x.classList.toggle('on', x === b));
    const f = b.dataset.f;
    grid.querySelectorAll('.class-card').forEach(card => { card.hidden = f !== 'all' && !(card.dataset.tags || '').split(' ').includes(f); });
  });
})();
