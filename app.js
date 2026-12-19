// Philosofights (deck-building edition): the board, card motion, pile viewers, computer players,
// pass-and-play and online rooms.
{
const E = window.Engine;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const app = $('#app'), layer = $('#layer'), modalEl = $('#modal'), statusEl = $('#status');
const MENU_HTML = app.innerHTML;
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = key => `cards/${key}.webp`;
const kImg = k => img(E.CARDS[k].key);
const pImg = i => img(E.PHILS[i].key);
const BACK = img('back');
const TYPE = { L: 'Logic', F: 'Fallacy', I: 'Insight', D: 'Doubt' };
const COLORS = ['#e0191b', '#2f6fe0', '#e8a91b', '#2fa35a', '#a35bd6'];
const VENUE_KEYS = Object.keys(FX.VENUES);
const KD = () => (S() && S().kingdom) || E.KINGDOM;
const ROWK = () => (S() && S().agora && S().agora.row) || [];
const PR = k => S() ? E.priceOf(S(), k) : E.CARDS[k].cost;
// Price tag: shows the live price, marked when it has drifted from the printed cost.
const priceTag = k => { const p = PR(k), b = E.CARDS[k].cost; return `<span class="cost ${p < b ? 'cheap' : p > b ? 'dear' : ''}" title="Printed cost ${b}">${p}${p < b ? '▾' : p > b ? '▴' : ''}</span>`; };
const kwHtml = c => E.kwOf(c).map(w => `<br><b>${w}:</b> ${esc(E.KEYWORDS[w])}`).join('');
const store = {
  get(k, d) { try { const v = localStorage.getItem('pf.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pf.' + k, JSON.stringify(v)); } catch {} },
};

// Your character's look (see looks.js); computer players get a look from their name.
let myLook = LOOKS.clean(store.get('look', null) || LOOKS.random(Math.floor(Math.random() * 1e9)));
store.set('look', myLook);
const lookFor = n => LOOKS.random(LOOKS.seedOf(n));
const looksOf = () => (G.seats || []).map(x => x && x.look ? LOOKS.clean(x.look) : null);

// mode: 'menu' | 'setup' | 'local' | 'lobby' | 'host' | 'guest'
// seats: [{n, k: 'h' (human here) | 'a' (computer) | 'r' (remote person), peer}]
let G = { mode: 'menu' };
let ui = {};
let viewer = 0;        // seat whose hand this screen shows
let revealed = true;   // pass and play: has this person uncovered their hand?
let aiTimer = null;
let modal = null;      // what the pop-up shows; it survives re-renders so moves by others don't close it
let menuVenue = VENUE_KEYS[Math.floor(Math.random() * VENUE_KEYS.length)];
// 3D table (default on larger screens) or the flat 2D board.
let viewPref = store.get('view', null);
const worldEl = $('#world');
const want3d = () => window.World && World.ok && viewPref !== '2d';
let in3d = false;
// The 3D view fills only the space between the header and the bottom panel, so nothing covers the table.
function fitWorld() {
  if (!in3d) { worldEl.style.top = worldEl.style.bottom = ''; return; }
  const bar = $('.mine3'), hdr = $('.bar');
  const top = hdr ? hdr.offsetHeight : 0, bottom = bar ? bar.offsetHeight : 0;
  if (worldEl.style.top !== top + 'px' || worldEl.style.bottom !== bottom + 'px') {
    worldEl.style.top = top + 'px'; worldEl.style.bottom = bottom + 'px';
    World.resize();
  }
}
addEventListener('resize', () => { if (in3d) { fitWorld(); World.layout(); } });
// Card effects toggle: a 3D look on cards and small bursts when they are played.
let fxPref = store.get('cardfx', !matchMedia('(prefers-reduced-motion: reduce)').matches);
function setCardFx(on) {
  fxPref = on; store.set('cardfx', on);
  FX.setFancy(on);
  document.body.classList.toggle('fx3d', on);
  const b = $('#fxBtn');
  if (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? 'Effects: on' : 'Effects: off'; }
}
// Tilt a card toward the pointer and move its sheen.
function tiltAt(e) {
  if (!document.body.classList.contains('fx3d')) return;
  const c = e.target.closest && e.target.closest('.card, .zoom .inner>img');
  if (c !== tiltAt.last && tiltAt.last) { tiltAt.last.style.removeProperty('--rx'); tiltAt.last.style.removeProperty('--ry'); }
  tiltAt.last = c;
  if (!c) return;
  const r = c.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
  c.style.setProperty('--ry', ((u - .5) * 22).toFixed(1) + 'deg');
  c.style.setProperty('--rx', ((.5 - v) * 18).toFixed(1) + 'deg');
  c.style.setProperty('--mx', (u * 100).toFixed(0) + '%');
  c.style.setProperty('--my', (v * 100).toFixed(0) + '%');
}
document.addEventListener('pointermove', tiltAt, { passive: true });
document.addEventListener('pointerleave', () => tiltAt({ target: document.body }), { passive: true });

function setThree(on) {
  if (on && !World.init(worldEl)) on = false;
  in3d = on;
  if (!on) fitWorld();
  document.body.classList.toggle('three', on);
  if (window.World && World.ok) World.setActive(on);
  const b = $('#viewBtn');
  if (b) { b.textContent = on ? '2D board' : '3D table'; b.hidden = !(window.World && World.ok); }
  const d = $('#detailBtn');
  if (d) d.hidden = !on;
}

const S = () => G.s;
const resetUi = () => { ui = { i: null, target: null, sel: [], copy: null, dbl: false, who: null, type: 'I' }; };
resetUi();
const humansHere = () => G.seats.map((x, i) => x.k === 'h' ? i : -1).filter(i => i >= 0);
const me = () => G.mode === 'guest' ? G.mySeat : viewer;
const nameOf = i => { const s = S(); return i === me() && s.players[i] && G.mode !== 'local' ? 'You' : (s.players[i] ? s.players[i].name : ''); };
// True when this screen belongs to one person and i is them (so "Your turn" reads right).
const soloMe = i => i === me() && !(G.mode === 'local' && humansHere().length > 1);

function canAct() {
  const s = S();
  if (!s || s.phase === 'over') return false;
  const d = E.decider(s);
  if (G.mode === 'guest') return d === G.mySeat && G.waiting == null;
  return G.seats[d] && G.seats[d].k === 'h' && d === viewer && revealed;
}

// ---------- actions ----------
function doAction(a) {
  const s = S();
  if (G.mode === 'guest') {
    const err = E.check(s, G.mySeat, a);
    if (err) return flash(err);
    G.k = (G.k || 0) + 1;
    G.waiting = s.seq;
    G.room.presence({ pf: 'g', n: G.name, act: { k: G.k, a }, look: myLook }).catch(() => {});
    setTimeout(() => { if (G.waiting != null) { G.waiting = null; render(); } }, 5000);
    resetUi(); render();
    return;
  }
  const err = E.act(s, E.decider(s), a);
  if (err) return flash(err);
  resetUi();
  afterChange();
}

function afterChange() {
  if (G.mode === 'host') hostSync();
  const s = S();
  if (G.mode === 'local' && s.phase !== 'over') {
    const d = E.decider(s);
    if (G.seats[d].k === 'h' && d !== viewer) { viewer = d; revealed = humansHere().length < 2; }
  }
  render();
  scheduleAi();
  snapshot();
}

function scheduleAi() {
  clearTimeout(aiTimer);
  const s = S();
  if (!s || s.phase === 'over' || (G.mode !== 'local' && G.mode !== 'host')) return;
  const d = E.decider(s);
  if (G.seats[d].k !== 'a') return;
  const go = () => {
    aiTimer = setTimeout(() => {
      if (S() !== s || E.decider(s) !== d) return;
      if (busy()) return whenIdle(go);
      const a = E.aiAction(s, d);
      if (a && !E.act(s, d, a)) afterChange();
    }, FX.reduced() ? 400 : 380);
  };
  whenIdle(go);
}

function flash(msg) {
  const e = $('#err');
  if (e) e.textContent = msg;
}

// ---------- motion: play the engine's events as card movement ----------
const Q = [];
let running = false;
const idleWaiters = [];
const busy = () => running || Q.length > 0;
function whenIdle(fn) { if (!busy()) fn(); else idleWaiters.push(fn); }
let arr = { hand: 0, forum: 0, stage: {} };   // cards still in the air, hidden at their destination

const zEl = z => document.querySelector(`[data-z="${z}"]`);
const zRect = z => { const e = zEl(z); return e ? e.getBoundingClientRect() : null; };
const cRect = (z, w) => FX.cardRect(zRect(z), w);
const rectOfEl = e => e ? e.getBoundingClientRect() : null;
const plainRect = r => r && { left: r.left, top: r.top, width: r.width, height: r.height };

// Where things were just before this render, for cards that leave the screen in it.
function snapBoard() {
  if (!$('.tbl')) return null;
  const hand = $$('.hand .card').map(e => ({ r: plainRect(e.getBoundingClientRect()), src: e.querySelector('img').getAttribute('src') }));
  const forum = $$('.fcard').map(e => ({ r: plainRect(e.getBoundingClientRect()), src: e.dataset.src }));
  const phils = {};
  $$('[data-philbuy]').forEach(e => { phils[e.dataset.philbuy] = plainRect(e.getBoundingClientRect()); });
  return { hand, forum, phils, forumBox: plainRect(zRect('forum')), viewer: me() };
}

function ghost(g) {
  if (!g || !g.r || FX.reduced()) return null;
  const el = document.createElement('div');
  el.className = 'gst';
  Object.assign(el.style, { left: g.r.left + 'px', top: g.r.top + 'px', width: g.r.width + 'px' });
  el.innerHTML = `<img src="${g.src}" alt="">`;
  $('#fly').appendChild(el);
  return el;
}

function queueEvents(before) {
  const s = S();
  if (!s || !s.fx) return;
  if (G.fxSeen == null || s.fxn < G.fxSeen) G.fxSeen = s.fxn;
  const ev = s.fx.filter(e => e.id > G.fxSeen).map(e => Object.assign({}, e));
  G.fxSeen = s.fxn;
  if (!ev.length) return;
  const v = me(), seeHand = !(G.mode === 'local' && !revealed);
  // Follow the viewer's hand and the forum through the batch, so leaving cards start where they were.
  let cur = before && before.viewer === v ? before.hand.slice() : [];
  let fcur = before ? before.forum.slice() : [];
  let lastClean = -1;
  ev.forEach((e, n) => {
    const mine = e.p === v && seeHand;
    if (e.t === 'draw' && mine) for (let j = 0; j < e.n; j++) cur.push(null);
    if ((e.t === 'take' || e.t === 'give') && mine) cur.push(null);
    if (e.t === 'give' && e.from === v) cur.pop();
    if (e.t === 'play') { if (mine) e.g = cur.splice(e.i, 1)[0] || null; fcur.push(null); }
    if (e.t === 'coins') {
      if (mine) { const gs = []; [...e.idx].sort((a, b) => b - a).forEach(i => gs.unshift(cur.splice(i, 1)[0] || null)); e.gs = gs; }
      e.idx.forEach(() => fcur.push(null));
    }
    if ((e.t === 'trash' || (e.t === 'disc' && !e.hit)) && mine) cur.splice(Math.max(0, cur.length - e.n), e.n);
    if (e.t === 'disc' && e.hit && e.p === v) cur.splice(Math.max(0, cur.length - e.n), e.n);
    if (e.t === 'clean') { e.fs = fcur; e.gs = mine ? cur : []; cur = []; fcur = []; lastClean = n; }
  });
  // Place still copies of leaving cards right away, so nothing blinks out before it moves.
  for (const e of ev) {
    if (e.g) e.gh = ghost(e.g);
    if (e.gs) e.ghs = e.gs.map(ghost);
    if (e.fs) e.fhs = e.fs.map(g => ghost(g));
  }
  // Cards headed for the hand and the forum stay hidden until they land.
  const after = ev.slice(lastClean + 1);
  const p = s.players[v];
  if (p && seeHand) arr.hand = Math.min(p.hand.length, arr.hand + after.filter(e => e.p === v && (e.t === 'draw' || e.t === 'take' || e.t === 'give')).reduce((a, e) => a + (e.n || 1), 0));
  arr.forum = Math.min(s.act ? s.act.played.length : 0, arr.forum + after.filter(e => e.t === 'play' || e.t === 'coins').reduce((a, e) => a + (e.t === 'coins' ? e.idx.length : 1), 0));
  for (const e of ev) if (e.t === 'phil') arr.stage[e.p] = true;
  Q.push({ ev, before });
  applyArrivals();
  if (!running) runQueue();
}

function applyArrivals() {
  const cards = $$('.hand .card');
  cards.forEach((c, i) => c.classList.toggle('arriving', i >= cards.length - arr.hand));
  const f = $$('.fcard');
  f.forEach((c, i) => c.classList.toggle('arriving', i >= f.length - arr.forum));
  $$('[data-stage]').forEach(e => e.classList.toggle('arriving', !!arr.stage[e.dataset.stage]));
  if (in3d) World.setHidden({ forum: arr.forum, stage: arr.stage });
}
function landHand() { arr.hand = Math.max(0, arr.hand - 1); applyArrivals(); }
function landForum() { arr.forum = Math.max(0, arr.forum - 1); applyArrivals(); }

async function runQueue() {
  running = true;
  while (Q.length) {
    FX.setSpeed(document.hidden ? .02 : Q.length > 2 ? .3 : Q.length > 1 ? .6 : 1);
    const b = Q.shift();
    for (const e of b.ev) {
      try { await playEvent(e, b); } catch (err) { console.warn(err); }
    }
  }
  running = false;
  arr = { hand: 0, forum: 0, stage: {} };
  applyArrivals();
  $$('#fly .gst').forEach(g => g.remove());
  while (idleWaiters.length && !busy()) idleWaiters.shift()();
}

const handSlot = j => { const c = $$('.hand .card'); return c[j] ? FX.cardRect(rectOfEl(c[j])) : cRect(`hand-${me()}`, 90); };
const forumSlot = j => { const c = $$('.fcard'); return c[j] ? FX.cardRect(rectOfEl(c[j])) : cRect('forum', 60); };
const seatAt = p => { const r = zRect(`seat-${p}`); return r ? FX.center(r) : null; };
const seatEl = p => zEl(`seat-${p}`);
const isMe = p => p === me() && !(G.mode === 'local' && !revealed);
const fromHand = p => isMe(p) ? cRect(`hand-${p}`, 110) : cRect(`hand-${p}`, 40);
const discAt = p => cRect(`disc-${p}`);
const killGhost = g => { if (g) g.remove(); };

async function playEvent(e, b) {
  const s = S();
  if (!s || !s.players[e.p]) return;
  const W = FX.wait;
  switch (e.t) {
    case 'turn': {
      const el = seatEl(e.p);
      FX.pulse(el && el.closest('.rival,.mine'), 'glowup');
      await FX.banner(soloMe(e.p) ? 'Your turn' : `${s.players[e.p].name}'s turn`);
      break;
    }
    case 'skip':
      FX.pulse(seatEl(e.p), 'shake');
      await FX.banner(`${s.players[e.p].name} loses this turn`);
      break;
    case 'shuffle': {
      const from = discAt(e.p) || cRect(`deck-${e.p}`), to = cRect(`deck-${e.p}`);
      for (let j = 0; j < 4; j++) FX.card({ from, to, back: BACK, dur: 300, delay: j * 50, arc: 30, spin: j % 2 ? 14 : -14 });
      await W(420);
      FX.pulse(zEl(`deck-${e.p}`), 'shake');
      break;
    }
    case 'draw': {
      const from = cRect(`deck-${e.p}`);
      if (isMe(e.p)) {
        const cards = $$('.hand .card');
        const base = Math.max(0, cards.length - arr.hand);
        for (let j = 0; j < e.n; j++) {
          const el = cards[base + j];
          const to = el ? FX.cardRect(rectOfEl(el)) : cRect(`hand-${e.p}`, 100);
          FX.card({ from, to, front: el ? el.querySelector('img').getAttribute('src') : BACK, back: BACK, flip: !!el, dur: 460, delay: j * 110, arc: 70, spin: -6, onLand: landHand });
        }
        await W(e.n * 110 + 380);
      } else {
        const to = cRect(`hand-${e.p}`, 30);
        for (let j = 0; j < e.n; j++) FX.card({ from, to, back: BACK, dur: 340, delay: j * 70, arc: 24, fade: true });
        await W(e.n * 70 + 240);
      }
      break;
    }
    case 'coins': {
      const from = fromHand(e.p);
      const base = Math.max(0, $$('.fcard').length - arr.forum);
      e.idx.forEach((_, j) => {
        const g = e.gs && e.gs[j];
        const gh = e.ghs && e.ghs[j];
        const el = $$('.fcard')[base + j];
        const src = el ? el.dataset.src : g ? g.src : BACK;
        killGhost(gh);
        const to = forumSlot(base + j);
        FX.card({ from: g ? g.r : from, to, front: src, dur: 360, delay: j * 70, arc: 40, onLand: () => { landForum(); if (!in3d) FX.burst(to, 'I'); else if (j === 0 && FX.fancy) World.burst('forum', 'I'); } });
      });
      await W(e.idx.length * 70 + 320);
      break;
    }
    case 'play': {
      const from = e.g ? e.g.r : fromHand(e.p);
      killGhost(e.gh);
      const slot = Math.max(0, $$('.fcard').length - arr.forum);
      const who = s.players[e.p].name;
      const mine = isMe(e.p);
      await FX.showcase({ from, to: forumSlot(slot), front: kImg(e.k), caption: mine ? `You play ${E.CARDS[e.k].name}` : `${who} plays ${E.CARDS[e.k].name}`, holdMs: mine ? 260 : 900, onLand: () => { landForum(); if (in3d && FX.fancy) World.burst('forum', E.CARDS[e.k].type === 'F' ? 'F' : 'L'); }, kind: E.CARDS[e.k].type === 'F' ? 'F' : 'L' });
      break;
    }
    case 'clean': {
      const to = discAt(e.p);
      let j = 0;
      (e.fs || []).forEach((g, i) => {
        killGhost(e.fhs && e.fhs[i]);
        FX.card({ from: g ? g.r : (b.before && b.before.forumBox) || cRect('forum', 60), to, front: g ? g.src : BACK, dur: 360, delay: j++ * 45, arc: 30 });
      });
      (e.gs || []).forEach((g, i) => {
        killGhost(e.ghs && e.ghs[i]);
        FX.card({ from: g ? g.r : fromHand(e.p), to, front: g ? g.src : BACK, dur: 360, delay: j++ * 45, arc: 30 });
      });
      if (!isMe(e.p)) {
        const rest = Math.max(0, e.n - (e.fs || []).length);
        for (let k = 0; k < Math.min(rest, 5); k++) FX.card({ from: fromHand(e.p), to, back: BACK, dur: 320, delay: j++ * 45, arc: 20 });
      }
      await W(j * 45 + 320);
      break;
    }
    case 'buy': {
      const pile = zEl(`pile-${e.k}`);
      FX.pulse(pile, 'pop');
      if (e.hit) { FX.pulse(seatEl(e.p), 'shake'); FX.floatText(seatAt(e.p), '+ Doubt', 'neg small'); }
      await FX.card({ from: FX.cardRect(rectOfEl(pile && (pile.querySelector('img') || pile))), to: discAt(e.p), front: kImg(e.k), dur: e.hit ? 420 : 520, arc: 80, spin: 8 });
      if (in3d) World.bump(`disc-${e.p}`);
      break;
    }
    case 'phil': {
      const from = (b.before && b.before.phils[e.ph]) || cRect(`phil-${e.ph}`);
      const st = zEl(`stage-${e.p}`);
      await FX.card({ from: FX.cardRect(from), to: FX.cardRect(rectOfEl(st)), front: pImg(e.ph), dur: 700, arc: 120, spin: -12 });
      delete arr.stage[e.p]; applyArrivals();
      if (in3d) World.bump(`stage-${e.p}`);
      FX.pulse(st, 'glowup');
      FX.floatText(seatAt(e.p), E.PHILS[e.ph].name, 'small');
      await W(300);
      break;
    }
    case 'take': {
      const to = isMe(e.p) ? handSlot(Math.max(0, $$('.hand .card').length - arr.hand)) : cRect(`hand-${e.p}`, 30);
      await FX.card({ from: discAt(e.from), to, front: kImg(e.k), dur: 520, arc: 90, onLand: isMe(e.p) ? landHand : null, fade: !isMe(e.p) });
      break;
    }
    case 'give': {
      const meGet = isMe(e.p);
      const el = meGet ? $$('.hand .card')[Math.max(0, $$('.hand .card').length - arr.hand)] : null;
      await FX.card({ from: fromHand(e.from), to: el ? FX.cardRect(rectOfEl(el)) : cRect(`hand-${e.p}`, 30), front: el ? el.querySelector('img').getAttribute('src') : null, back: BACK, flip: !!el, dur: 520, arc: 70, onLand: meGet ? landHand : null, fade: !meGet });
      break;
    }
    case 'counter':
      FX.pulse(seatEl(e.p), 'shake');
      FX.stampAt(seatAt(e.p) || { x: innerWidth / 2, y: innerHeight / 2 }, 'Countered');
      await W(900);
      break;
    case 'pts': {
      FX.floatText(seatAt(e.p), (e.d > 0 ? '+' : '−') + Math.abs(e.d), e.d > 0 ? '' : 'neg');
      if (e.d < 0) { FX.pulse(seatEl(e.p), 'shake'); FX.pulse(seatEl(e.p), 'hitflash'); if (in3d && isMe(e.p)) World.shake(); }
      FX.pulse(zEl(`pawn-${e.p}`), 'glowup');
      await W(260);
      break;
    }
    case 'trash': {
      const to = cRect('trash');
      for (let j = 0; j < e.n; j++) FX.card({ from: fromHand(e.p), to, back: BACK, dur: 520, delay: j * 80, arc: 50, spin: 20, fade: true });
      await W(e.n * 80 + 420);
      FX.pulse(zEl('trash'), 'glowup');
      break;
    }
    case 'disc': {
      if (e.hit) { FX.pulse(seatEl(e.p), 'shake'); FX.pulse(seatEl(e.p), 'hitflash'); }
      const to = discAt(e.p);
      for (let j = 0; j < e.n; j++) FX.card({ from: fromHand(e.p), to, back: BACK, dur: 380, delay: j * 70, arc: 30 });
      await W(e.n * 70 + 300);
      break;
    }
    case 'agoraOut':
      FX.floatText(zRect('agoraOut') ? FX.center(zRect('agoraOut')) : null, `${E.CARDS[e.k].name} leaves the Agora`, 'small');
      FX.pulse(zEl('agoraOut'), 'glowup');
      await W(300);
      break;
    case 'agoraShuffle':
      FX.pulse(zEl('agoraDeck'), 'shake');
      await W(250);
      break;
    case 'karma':
      FX.floatText(seatAt(e.p), e.ins ? `${-e.d} Karma to spend` : `+${e.d} Karma`, 'small karma');
      if (!e.ins && !(in3d && FX.fancy && World.burst(`seat-${e.p}`, 'karma'))) FX.burst(seatAt(e.p), 'karma');
      await W(220);
      break;
    case 'lasting':
      FX.pulse(zEl('forum'), 'glowup');
      FX.floatText(seatAt(e.p), `${E.CARDS[e.k].name} lasts`, 'small');
      await W(420);
      break;
    case 'hit':
      FX.pulse(seatEl(e.p), 'shake'); FX.pulse(seatEl(e.p), 'hitflash');
      if (in3d && isMe(e.p)) World.shake();
      FX.floatText(seatAt(e.p), 'Loses a turn', 'neg small');
      await W(500);
      break;
    case 'win':
      await FX.banner(`${s.players[e.p].name} reaches enlightenment`, true);
      break;
  }
}

// ---------- rendering ----------
function render() {
  const before = snapBoard();
  layer.innerHTML = '';
  if (G.mode === 'menu' || G.mode === 'setup') { setThree(false); FX.setVenue(menuVenue); renderModal(); return; }
  if (G.mode === 'lobby') { setThree(false); renderLobby(); renderModal(); return; }
  const s = S();
  if (!s) return renderModal();
  FX.setVenue(s.cfg.venue);
  if (want3d() !== in3d) setThree(want3d());
  if (in3d) renderTable3d(); else renderTable();
  layoutHand();
  queueEvents(before);
  applyArrivals();
  if (s.phase === 'over') renderOver();
  else if (G.mode === 'local' && !revealed) renderCover();
  if (G.mode === 'guest' && G.hostGone) {
    layer.insertAdjacentHTML('beforeend', `<div class="ov"><div class="panel"><h2>Host disconnected</h2><p>The person who opened this room has left, so the game is paused. If they come back, it carries on.</p><div class="row"><button class="btn" data-go="menu">Back to menu</button></div></div></div>`);
  }
  renderModal();
}

function setStatus() {
  const s = S(), d = E.decider(s);
  const name = d >= 0 ? s.players[d].name : '';
  statusEl.textContent = s.phase === 'over' ? 'Game over'
    : s.phase === 'counter' ? `${name} may counter`
    : `Round ${s.round} · ${name} is ${s.phase === 'buy' ? 'buying' : 'playing'} · ${FX.VENUES[s.cfg.venue] || ''}`;
}

function badges(p) {
  const b = [];
  if (p.skip) b.push(`<span class="badge warn">Loses ${p.skip > 1 ? p.skip + ' turns' : 'next turn'}</span>`);
  if (p.noLogic) b.push(`<span class="badge warn">No Logic cards next turn</span>`);
  if (p.phil === E.P.MARCUS) b.push(`<span class="badge">Counters left: ${p.mc}</span>`);
  if (p.karma) b.push(`<span class="badge karma" title="${esc(E.KEYWORDS.Karma)}">Karma ${p.karma}: to spend next turn</span>`);
  for (const e of p.lasting || []) b.push(`<button class="badge last" data-zoom="${e.k}" title="${esc(E.KEYWORDS.Lasting)}">Lasting: ${esc(E.CARDS[e.k].name)}</button>`);
  const s = S(), i = s && s.players.indexOf(p);
  if (s && p.phil === E.P.FREUD && s.turn === i && s.phase !== 'over') {
    const f = E.freudSource(s, i);
    b.push(`<span class="badge">Freud: ${f >= 0 ? `next hand takes ${esc(E.CARDS[s.players[f].disc[s.players[f].disc.length - 1]].name)} from ${esc(s.players[f].name)}` : 'next hand draws normally'}</span>`);
  }
  return b.length ? `<div class="badges">${b.join('')}</div>` : '';
}

function seatLabel(i) {
  const k = G.seats[i] && G.seats[i].k;
  if (G.mode === 'guest' && i === G.mySeat) return ' (you)';
  return k === 'a' ? ' · computer' : k === 'r' ? ' · online' : '';
}

// Insight you could spend now: Insight gained this turn plus the Insight cards in hand (they stay there until you pay).
const handIns = p => p.hand.reduce((a, k) => a + (E.CARDS[k] && E.CARDS[k].type === 'I' ? E.CARDS[k].coin : 0), 0);
const insightNow = s => s.act.coin + handIns(s.players[s.turn]);
function spendable(s, p) {
  return s.act.coin + handIns(p) + (s.act.karma || 0);
}
function buyState(s, m) {
  const p = s.players[m];
  const turn = canAct() && (s.phase === 'action' || s.phase === 'buy');
  const mine = turn && s.act.buys > 0;
  return { mine, turn, coin: turn ? spendable(s, p) : 0, p };
}

function stackHtml(i, which, label) {
  const s = S(), p = s.players[i];
  const list = which === 'deck' ? p.deck : p.disc;
  const n = list.length;
  const top = which === 'disc' && n ? kImg(list[n - 1]) : BACK;
  const layers = Math.min(3, n);
  const imgs = [...Array(layers)].map((_, j) => `<img src="${j === layers - 1 ? top : (which === 'disc' && n ? kImg(list[Math.max(0, n - layers + j)]) : BACK)}" alt="">`).join('');
  const can = which === 'disc' || i === me();
  const what = which === 'deck' ? 'draw pile' : 'discard pile';
  return `<button class="stack" ${can ? `data-view="${which}-${i}"` : 'disabled style="cursor:default"'} aria-label="${esc(nameOf(i))}${i === me() ? '' : "'s"} ${what}: ${n} card${n === 1 ? '' : 's'}${can ? '. Look through it.' : ''}">
    <div class="pile3" data-z="${which}-${i}">${n ? imgs : '<span class="empty"></span>'}</div><span class="n">${n}</span>${label ? `<span class="lab">${label}</span>` : ''}</button>`;
}

function stageHtml(i, cls) {
  const p = S().players[i];
  return p.phil >= 0
    ? `<button class="${cls}" data-zoomp="${p.phil}" data-z="stage-${i}" data-stage="${i}" aria-label="${esc(E.PHILS[p.phil].name)} on ${esc(p.name)}'s Stage"><img src="${pImg(p.phil)}" alt="${esc(E.PHILS[p.phil].name)}"></button>`
    : `<div class="${cls} slot" data-z="stage-${i}" data-stage="${i}">Empty Stage</div>`;
}

function trackHtml(s) {
  const g = s.cfg.goal;
  const step = g <= 30 ? 1 : g <= 60 ? 2 : 5, lab = g <= 40 ? 5 : 10;
  let h = '';
  for (let v = step; v < g; v += step) h += `<i class="tick" style="left:${v / g * 100}%;${v % lab ? 'opacity:.45;height:8px;top:18px' : ''}"></i>`;
  for (let v = lab; v < g; v += lab) h += `<span class="num" style="left:${v / g * 100}%">${v}</span>`;
  const seen = {};
  const pawns = s.players.map((p, i) => {
    const v = Math.min(p.pts, g), k = seen[v] = (seen[v] || 0) + 1;
    return `<span class="pawn" data-z="pawn-${i}" title="${esc(p.name)}: ${p.pts}" style="left:calc(${v / g * 100}% + ${(k - 1) * 9}px);background:${COLORS[i]};z-index:${10 - k}">${esc(p.name[0] || '?')}</span>`;
  }).join('');
  return `<div class="track" role="img" aria-label="The path to enlightenment: ${s.players.map(p => `${esc(p.name)} ${p.pts}`).join(', ')} of ${g}">
    <div class="rail"><div class="lane"></div>${h}${pawns}</div><span class="goal" title="Enlightenment">${g}</span></div>`;
}

function renderTable() {
  const s = S();
  setStatus();
  const m = me(), mp = s.players[m];
  const d = E.decider(s);
  const order = s.players.map((_, i) => i).filter(i => i !== m);
  const bs = mp ? buyState(s, m) : { mine: false };
  const pileBtn = (k, j) => {
    const c = E.CARDS[k], left = s.supply[k];
    const can = (bs.mine && left > 0 && PR(k) <= bs.coin && E.forSale(s, k)) || (bs.turn && E.canDebt(s, k));
    return `<button class="pile ${can ? 'can' : ''} ${left ? '' : 'out'} ${j === 0 ? 'oldest' : ''}" data-pile="${k}" data-z="pile-${k}" aria-label="${esc(c.name)}, costs ${PR(k)}, ${left} left${j === 0 ? ', leaves the Agora next' : ''}">
      <img src="${kImg(k)}" alt="${esc(c.name)}">${priceTag(k)}<span class="left">${left}</span></button>`;
  };
  const philBtn = ph => {
    const can = bs.mine && bs.p.phil < 0 && E.PHILS[ph].cost <= bs.coin;
    return `<button class="pile ${can ? 'can' : ''}" data-philbuy="${ph}" data-z="phil-${ph}" aria-label="${esc(E.PHILS[ph].name)}, costs ${E.PHILS[ph].cost}">
      <img src="${pImg(ph)}" alt="${esc(E.PHILS[ph].name)}"><span class="cost">${E.PHILS[ph].cost}</span></button>`;
  };
  const byType = t => KD().filter(k => E.CARDS[k].type === t).sort((a, b) => E.CARDS[a].cost - E.CARDS[b].cost);
  const logs = s.log.slice(-14).reverse();
  const tp = s.players[s.turn];
  const tr = s.trash;
  const forum = s.phase === 'over' ? '' : `
      <div class="who">${esc(soloMe(s.turn) ? 'Your' : tp.name + "'s")} turn</div>
      <div class="played">${s.act.played.map(k => `<button class="fcard" data-src="${kImg(k)}" data-zoom="${k}" aria-label="${esc(E.CARDS[k].name)}"><img src="${kImg(k)}" alt="${esc(E.CARDS[k].name)}"></button>`).join('')}</div>
      <div class="res"><span>Claims <b>${s.phase === 'action' ? s.act.actions : 0}</b></span><span>Insight <b>${insightNow(s)}</b></span>${s.act.karma ? `<span>Karma <b>${s.act.karma}</b></span>` : ''}<span>Buys <b>${s.act.buys}</b></span></div>`;
  app.innerHTML = `<div class="tbl">
  <section class="rivals" aria-label="Other players">${order.map(i => {
    const p = s.players[i];
    const backs = Math.min(p.hand.length, 7);
    return `<div class="rival ${d === i ? 'on' : ''}">
      <div class="plaque" data-z="seat-${i}"><b><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COLORS[i]};border:1px solid #000;margin-right:6px"></i>${esc(p.name)}</b><small>${p.phil >= 0 ? esc(E.PHILS[p.phil].name) : 'No philosopher'}${seatLabel(i)}</small><span class="pts">${p.pts}</span></div>
      <div class="rv-row">${stageHtml(i, 'mini')}
        <div class="backs" data-z="hand-${i}" aria-label="${p.hand.length} cards in hand">${[...Array(backs)].map((_, j) => `<img src="${BACK}" alt="" style="left:${j * 13}px;transform:rotate(${(j - (backs - 1) / 2) * 6}deg)">`).join('')}<span>${p.hand.length} in hand</span></div>
        ${stackHtml(i, 'deck')}${stackHtml(i, 'disc')}</div>
      ${badges(p)}</div>`;
  }).join('')}<div class="chron"><h4 class="insc">Chronicle</h4><div class="log" aria-live="polite">${logs.map(l => `<p>${esc(l)}</p>`).join('')}</div></div></section>
  <section class="board" aria-label="The board">
    ${trackHtml(s)}
    <div class="zones">
      <div class="agora">
        <div class="group"><h4 class="insc">The Agora<small>oldest on the left leaves next</small></h4><div class="piles">${ROWK().map(pileBtn).join('')}</div></div>
        <div class="group"><h4 class="insc">Agora deck · Left the Agora</h4><div class="piles">
          <button class="stack" disabled style="cursor:default" aria-label="Agora deck: ${s.agora.deck.length} cards still to come"><div class="pile3" data-z="agoraDeck">${s.agora.deck.length ? `<img src="${BACK}" alt="">` : '<span class="empty"></span>'}</div><span class="n">${s.agora.deck.length}</span></button>
          <button class="stack" data-view="agora-0" aria-label="Cards that left the Agora: ${s.agora.out.length}. Look through them."><div class="pile3" data-z="agoraOut">${s.agora.out.length ? `<img src="${kImg(s.agora.out[s.agora.out.length - 1])}" alt="">` : '<span class="empty"></span>'}</div><span class="n">${s.agora.out.length}</span></button></div></div>
      </div>
      <div class="center">
        <div class="rowz">
          ${s.phils.length ? `<div class="group"><h4 class="insc">The Pantheon<small>one each</small></h4><div class="piles">${s.phils.map(philBtn).join('')}</div></div>` : ''}
          <div class="group"><h4 class="insc">The Treasury</h4><div class="piles">${[1, 2].map(pileBtn).join('')}</div></div>
        </div>
      <div class="forumrow"><div class="forum" data-z="forum"><h4 class="insc">The Forum<small>cards played this turn</small></h4>${forum}</div>
          <div class="oblivion"><h4 class="insc">Oblivion</h4>
            <button class="stack" data-view="trash-0" aria-label="Oblivion: ${tr.length} cards removed from the game. Look through them."><div class="pile3" data-z="trash">${tr.length ? `<img src="${kImg(tr[tr.length - 1])}" alt="">` : '<span class="empty"></span>'}</div><span class="n">${tr.length}</span></button></div></div>
      </div>
    </div>
    ${mp ? `<div class="sep"></div>
    <section class="mine ${d === m ? 'on' : ''}" aria-label="Your side of the board">
      <div class="mycol">
        <div class="plaque" data-z="seat-${m}"><b><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${COLORS[m]};border:1px solid #000;margin-right:6px"></i>${esc(mp.name)}</b><small>${G.mode === 'guest' ? 'You · ' : ''}${mp.phil >= 0 ? esc(E.PHILS[mp.phil].name) : 'No philosopher'}</small><span class="pts">${mp.pts}</span></div>
        <div class="stg">${stageHtml(m, 'stage')}</div>
        <div><h4 class="insc">The Stage</h4>${badges(mp)}</div>
      </div>
      ${stackHtml(m, 'deck', 'DRAW')}
      <div class="handwrap"><div class="handlbl">${s.turn !== m ? 'Your hand for your next turn' : 'Your hand'} · ${mp.hand.length} card${mp.hand.length === 1 ? '' : 's'}</div>${handHtml()}</div>
      ${stackHtml(m, 'disc', 'DISCARD')}
      <div class="dock">${actionHtml()}</div>
    </section>` : `<p class="wait">You are watching this game</p>`}
  </section>
  </div>`;
}

// The 3D table: the world draws the board; these buttons sit over its piles and seats.
function renderTable3d() {
  const s = S();
  setStatus();
  const m = me(), mp = s.players[m];
  const d = E.decider(s);
  const order = s.players.map((_, i) => i).filter(i => i !== m);
  const bs = mp ? buyState(s, m) : { mine: false };
  const can = new Set(), canPhil = new Set();
  const hits = [];
  [1, 2, ...ROWK()].forEach((k, j) => {
    const c = E.CARDS[k], left = s.supply[k];
    const ok = (bs.mine && left > 0 && PR(k) <= bs.coin && E.forSale(s, k)) || (bs.turn && E.canDebt(s, k));
    if (ok) can.add(k);
    const hit = j < 2 ? `pile-${k}` : `slot-${j - 2}`;
    hits.push(`<button class="hit pl ${ok ? 'can' : ''} ${left ? '' : 'out'}" data-hit="${hit}" data-z="pile-${k}" data-pile="${k}" aria-label="${esc(c.name)}, costs ${PR(k)}, ${left} left">${priceTag(k)}<span class="left">${left}</span></button>`);
  });
  hits.push(`<span class="hit" data-hit="agoraDeck" data-z="agoraDeck" aria-label="Agora deck: ${s.agora.deck.length} cards still to come"><span class="left">${s.agora.deck.length}</span></span>`);
  hits.push(`<button class="hit" data-hit="agoraOut" data-z="agoraOut" data-view="agora-0" aria-label="Cards that left the Agora: ${s.agora.out.length}. Look through them."><span class="left">${s.agora.out.length}</span></button>`);
  for (const ph of s.phils) {
    const ok = bs.mine && bs.p.phil < 0 && E.PHILS[ph].cost <= bs.coin;
    if (ok) canPhil.add(ph);
    hits.push(`<button class="hit pl ${ok ? 'can' : ''}" data-hit="phil-${ph}" data-z="phil-${ph}" data-philbuy="${ph}" aria-label="${esc(E.PHILS[ph].name)}, costs ${E.PHILS[ph].cost}"><span class="cost">${E.PHILS[ph].cost}</span></button>`);
  }
  s.players.forEach((p, i) => {
    const who = i === m ? 'Your' : `${esc(p.name)}'s`;
    hits.push(`<button class="hit" data-hit="deck-${i}" data-z="deck-${i}" ${i === m ? `data-view="deck-${i}"` : 'disabled'} aria-label="${who} draw pile: ${p.deck.length} cards"><span class="left">${p.deck.length}</span></button>`);
    hits.push(`<button class="hit" data-hit="disc-${i}" data-z="disc-${i}" data-view="disc-${i}" aria-label="${who} discard pile: ${p.disc.length} cards. Look through it."><span class="left">${p.disc.length}</span></button>`);
    hits.push(p.phil >= 0 ? `<button class="hit" data-hit="stage-${i}" data-z="stage-${i}" data-stage="${i}" data-zoomp="${p.phil}" aria-label="${esc(E.PHILS[p.phil].name)} on ${who.toLowerCase() === 'your' ? 'your' : who} Stage"></button>`
      : `<span class="hit" data-hit="stage-${i}" data-z="stage-${i}" data-stage="${i}"></span>`);
    hits.push(`<span class="hit" data-hit="pawn-${i}" data-z="pawn-${i}"></span>`);
  });
  order.forEach(i => {
    const p = s.players[i];
    hits.push(`<span class="hit" data-hit="hand-${i}" data-z="hand-${i}"></span>`);
    hits.push(`<div class="hit plate3 ${d === i ? 'on' : ''}" data-hit="seat-${i}" data-anchor="top">
      <div class="plaque" data-z="seat-${i}"><b><i class="dot" style="background:${COLORS[i]}"></i>${esc(p.name)}</b><small>${p.phil >= 0 ? esc(E.PHILS[p.phil].name) : 'No philosopher'}${seatLabel(i)} · ${p.hand.length} in hand</small><span class="pts">${p.pts}</span></div>${badges(p)}</div>`);
  });
  hits.push(`<button class="hit" data-hit="trash" data-z="trash" data-view="trash-0" aria-label="Oblivion: ${s.trash.length} cards removed from the game. Look through them."><span class="left">${s.trash.length}</span></button>`);
  hits.push(`<span class="hit" data-hit="forum" data-z="forum"></span>`);
  if (s.phase !== 'over') {
    s.act.played.forEach((k, j) => hits.push(`<button class="hit fcard" data-hit="forum-${j}" data-z="forum-${j}" data-src="${kImg(k)}" data-zoom="${k}" aria-label="${esc(E.CARDS[k].name)}, played this turn"></button>`));
    const tp = s.players[s.turn];
    hits.push(`<div class="hit res3" data-hit="forumInfo" data-anchor="center"><b>${esc(soloMe(s.turn) ? 'Your' : tp.name + "'s")} turn</b><span>Claims <b>${s.phase === 'action' ? s.act.actions : 0}</b></span><span>Insight <b>${insightNow(s)}</b></span>${s.act.karma ? `<span>Karma <b>${s.act.karma}</b></span>` : ''}<span>Buys <b>${s.act.buys}</b></span></div>`);
  }
  const logs = s.log.slice(-8).reverse();
  app.innerHTML = `<div class="t3">
    <div class="hits">${hits.join('')}</div>
    ${mp ? `<section class="mine3 ${d === m ? 'on' : ''}" aria-label="Your side of the table">
      <div class="mycol3">
        <div class="plaque" data-z="seat-${m}"><b><i class="dot" style="background:${COLORS[m]}"></i>${esc(mp.name)}</b><small>${G.mode === 'guest' ? 'You · ' : ''}${mp.phil >= 0 ? esc(E.PHILS[mp.phil].name) : 'No philosopher'}</small><span class="pts">${mp.pts}</span></div>
        ${badges(mp)}
        <div class="log" aria-live="polite">${logs.map(l => `<p>${esc(l)}</p>`).join('')}</div>
      </div>
      <div class="handwrap"><div class="handlbl">${s.turn !== m ? 'Your hand for your next turn' : 'Your hand'} · ${mp.hand.length} card${mp.hand.length === 1 ? '' : 's'}</div>${handHtml()}</div>
      <div class="dock">${actionHtml()}</div>
    </section>` : `<section class="mine3"><div class="mycol3"><div class="log" aria-live="polite">${logs.map(l => `<p>${esc(l)}</p>`).join('')}</div></div><p class="wait">You are watching this game</p></section>`}
  </div>`;
  fitWorld();
  World.sync({ s, me: m, order, decider: d, kingdom: ROWK(), cards: E.CARDS, img: kImg, pimg: pImg, can, canPhil, looks: looksOf() });
}

function handHtml() {
  const s = S(), m = me(), p = s.players[m];
  if (!p.hand.length) return `<div class="hand" data-z="hand-${m}"></div>`;
  const act = canAct() && s.phase === 'action';
  return `<div class="hand nofx" data-z="hand-${m}">${p.hand.map((k, i) => {
    const c = E.CARDS[k];
    let cls = '', mark = '';
    if (i === ui.i) { cls = 'sel'; mark = 'Play'; }
    else if (i === ui.copy) { cls = 'cp'; mark = 'Copy'; }
    else if (ui.sel.includes(i)) { cls = 'dis'; mark = E.CARDS[E.effectOf(s, m, playAction())]?.sel === 'trash' ? 'Remove' : 'Discard'; }
    else if (act && ui.i == null && !E.slotFor(s, m, k)) cls = 'dim';
    else if (canAct() && s.phase === 'buy' && s.turn === m) cls = c.type === 'I' ? 'money' : 'dim';
    return `<button class="card ${cls}" data-card="${i}" style="--i:${i}" aria-label="${esc(c.name)}: ${esc(c.text)}"><span class="cf"><img src="${kImg(k)}" alt="${esc(c.name)}"><i class="sh"></i></span>${mark ? `<span class="mark">${mark}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

// Spread the hand into a fan that fits its space.
function layoutHand() {
  const h = $('.hand');
  if (!h) return;
  const cards = [...h.children];
  const n = cards.length;
  if (matchMedia('(max-width:700px)').matches || !n) { h.classList.remove('nofx'); return; }
  const W = h.clientWidth, cw = cards[0].offsetWidth;
  const step = n > 1 ? Math.min(cw * .9, (W - cw) / (n - 1)) : 0;
  const x0 = (W - (cw + step * (n - 1))) / 2;
  const mid = (n - 1) / 2, rot = Math.min(5, 30 / n), sag = Math.min(3.2, 20 / n);
  cards.forEach((c, i) => {
    const dd = i - mid;
    c.style.setProperty('--x', `${x0 + i * step}px`);
    c.style.setProperty('--y', `${dd * dd * sag}px`);
    c.style.setProperty('--r', `${dd * rot}deg`);
    c.style.setProperty('--z', i + 1);
  });
  if (h.classList.contains('nofx')) {
    cards.forEach(c => { c.style.transition = 'none'; });
    void h.offsetWidth;
    requestAnimationFrame(() => { cards.forEach(c => { c.style.transition = ''; }); h.classList.remove('nofx'); });
  }
}
let rz;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layoutHand, 80); });

function chips(attr, cur) {
  const s = S(), m = me();
  return `<div class="row">${E.opponents(s, m).map(i => `<button class="chip" data-${attr}="${i}" aria-pressed="${cur === i}">${esc(s.players[i].name)} · ${s.players[i].pts} pts</button>`).join('')}</div>`;
}

function playAction() {
  const a = { t: 'play', i: ui.i };
  if (ui.copy != null) a.copy = ui.copy;
  if (ui.target != null) a.target = ui.target;
  if (ui.sel.length) a.sel = ui.sel.slice();
  if (ui.dbl) a.dbl = true;
  return a;
}

function actionHtml() {
  const s = S(), m = me(), p = s.players[m];
  const d = E.decider(s);
  if (s.phase === 'over') return `<p class="note">The game is over.</p>`;
  if (G.mode === 'guest' && G.waiting != null && d === m) return `<p class="wait">Sending</p>`;
  if (!canAct()) {
    const who = s.players[d].name;
    return `<h3>${s.phase === 'counter' ? 'A counter?' : 'Watch the table'}</h3><p class="wait">${s.phase === 'counter' ? `${esc(who)} is deciding whether to counter` : `${esc(who)} is ${s.phase === 'buy' ? 'buying' : 'thinking'}`}</p>
      <p class="note">Tap any discard pile or Oblivion to look through it. Tap a card to read it.</p>`;
  }
  if (s.phase === 'counter') {
    const pd = s.pend;
    return `<h3>${esc(s.players[pd.by].name)} played ${esc(pd.label)} at you</h3>
      <p class="note">${esc(E.CARDS[pd.eff].text)}${pd.dbl ? ' Doubled by Sun Tzu.' : ''}</p>
      <p class="note">Marcus Aurelius can counter it. You have ${p.mc} counter${p.mc === 1 ? '' : 's'} left this game.</p>
      <div class="row"><button class="btn red" data-counter="1">Counter it</button><button class="btn" data-counter="0">Let it happen</button></div>`;
  }
  const freud = () => {
    if (p.phil !== E.P.FREUD) return '';
    const src = E.freudSource(s, m), ts = E.freudTargets(s, m);
    if (!ts.length) return `<p class="note">Sigmund Freud: no one has a discard pile yet, so your next hand is drawn normally.</p>`;
    return `<p class="note">Sigmund Freud: 1 card of your next hand comes from the top of another player's discard pile.</p>
      <div class="row">${ts.map(o => { const t = s.players[o]; const k = t.disc[t.disc.length - 1]; return `<button class="chip" data-freud="${o}" aria-pressed="${src === o}">${esc(E.CARDS[k].name)} from ${esc(t.name)}</button>`; }).join('')}<button class="chip" data-freud="-1" aria-pressed="${src < 0}">Draw normally</button></div>`;
  };
  if (s.phase === 'buy') {
    const ck = s.act.buys > 0 ? E.contemplateCard(s) : null;
    const kNote = s.act.karma ? ` and <b style="color:var(--gold)">${s.act.karma} Karma</b>. Karma adds to your Insight, or${s.act.debt ? ' (already used this turn)' : ''} takes 1 Agora card for half its price without using a buy` : '';
    return `<h3>Buy</h3><p class="note">You have <b style="color:var(--gold)">${insightNow(s)} Insight</b>${kNote}. Tap a glowing card on the board${s.act.buys > 1 ? ` (${s.act.buys} buys left)` : s.act.buys < 1 ? ' (no buys left; Karma only)' : ''}.</p>${freud()}
      <div class="row">${ck != null ? `<button class="btn" data-contemplate="1" title="Use your buy to take the oldest Agora card for free">Contemplate: take ${esc(E.CARDS[ck].name)} free</button>` : ''}<button class="btn ghost" data-end="1">End turn</button></div><p class="err" id="err"></p>`;
  }
  if (ui.i == null) {
    const extras = [];
    const f = freud(); if (f) extras.push(f);
    const balHand = [...new Set(p.hand.filter(k => E.CARDS[k].bal))];
    if (balHand.length) extras.push(`<p class="note">${balHand.map(k => {
      const c = E.CARDS[k], other = c.type === 'L' ? 'F' : 'L';
      const on = s.act[other] > 0 || (p.phil === E.P.LAOZI && s.act.plays.length > 0);
      return on ? `<b style="color:var(--gold)">Balance ready:</b> ${esc(c.name)} gets its bonus if you play it now.`
        : `<b>Balance:</b> play a ${TYPE[other]} card before ${esc(c.name)} to get its bonus.`;
    }).join('<br>')}</p>`);
    if (p.phil === E.P.MARX && !s.act.marx) {
      extras.push(`<p class="note">Karl Marx: ask a player for a card type. Your next hand will be 1 card smaller.</p>
        ${chips('who', ui.who)}<div class="row">${['I', 'L', 'F'].map(t => `<button class="chip" data-type="${t}" aria-pressed="${ui.type === t}">${TYPE[t]}</button>`).join('')}
        <button class="btn sm" data-marx="1" ${ui.who == null ? 'disabled' : ''}>Ask</button></div>`);
    }
    const playable = p.hand.some(k => E.slotFor(s, m, k));
    return `<h3>Your move</h3><p class="note">${playable ? 'Tap a bright Logic or Fallacy card in your hand to play it.' : 'No cards left to play.'} Then buy from the board.</p>${extras.join('')}
      <div class="row"><button class="btn red" data-buyphase="1">Go to buying</button><button class="btn ghost" data-end="1">End turn</button></div><p class="err" id="err"></p>`;
  }
  const own = E.CARDS[p.hand[ui.i]];
  const a = playAction();
  const eff = E.effectOf(s, m, a);
  const err = E.check(s, m, a);
  let guide = '';
  if (p.hand[ui.i] === E.K.FALSE_EQUIVALENCE) guide += `<p class="note">${ui.copy == null ? 'Tap another Logic or Fallacy card in your hand to copy its effect.' : `Copying ${esc(E.CARDS[p.hand[ui.copy]].name)}. That card stays in your hand.`}</p>`;
  if (eff >= 0) {
    const c = E.CARDS[eff];
    if (c.tgt === 'one') guide += `<p class="note">Choose a target:</p>${chips('target', ui.target)}`;
    if (eff === E.K.LAW_OF_THOUGHT) guide += `<p class="note">Tap cards to remove from the game. ${ui.sel.length} chosen: gain ${Math.min(ui.sel.length + 2, 10)} points.</p>`;
    if (eff === E.K.TABULA_RASA) guide += `<p class="note">Tap up to 2 cards to remove from the game (${ui.sel.length} chosen).</p>`;
    if (eff === E.K.THOUGHT_EXPERIMENT) guide += `<p class="note">Tap up to 4 cards to discard. ${ui.sel.length} chosen: draw ${ui.sel.length + 1}.</p>`;
    if (E.canDouble(s, m, eff)) guide += `<div class="row"><button class="chip" data-dbl="1" aria-pressed="${ui.dbl}">Art of War: use the effect twice</button></div>`;
  }
  return `<div class="sub"><div class="big"><img src="${kImg(p.hand[ui.i])}" alt="${esc(own.name)}"></div>
    <div><h3>${esc(own.name)}</h3><p class="note">${esc(own.text)}</p>${guide}</div></div>
    <div class="row"><button class="btn red" data-play="1" ${err ? 'disabled' : ''}>Play ${esc(own.name)}</button><button class="btn ghost" data-cancel="1">Cancel</button></div>
    <p class="err" id="err">${err && !/Choose/.test(err) ? esc(err) : ''}</p>`;
}

function clickCard(i) {
  const s = S(), m = me(), p = s.players[m], k = p.hand[i];
  if (!canAct() || s.phase !== 'action') return openModal({ k: 'card', card: k });
  if (ui.i == null) {
    if (!E.slotFor(s, m, k)) return openModal({ k: 'card', card: k });
    resetUi(); ui.i = i;
    const opp = E.opponents(s, m);
    if (opp.length === 1) ui.target = opp[0];
  } else if (i === ui.i) {
    resetUi();
  } else if (p.hand[ui.i] === E.K.FALSE_EQUIVALENCE && (ui.copy == null || i === ui.copy)) {
    if (i === ui.copy) { ui.copy = null; ui.sel = []; ui.dbl = false; }
    else if (E.isAction(k) && k !== E.K.FALSE_EQUIVALENCE) { ui.copy = i; ui.sel = []; }
    else return openModal({ k: 'card', card: k });
  } else {
    const eff = E.effectOf(s, m, playAction());
    const c = eff >= 0 ? E.CARDS[eff] : null;
    if (c && c.sel) {
      const j = ui.sel.indexOf(i);
      if (j >= 0) ui.sel.splice(j, 1); else if (ui.sel.length < c.max) ui.sel.push(i);
    } else return openModal({ k: 'card', card: k });
  }
  if (ui.dbl && ui.i != null && !E.canDouble(s, m, E.effectOf(s, m, playAction()))) ui.dbl = false;
  render();
}

// ---------- pop-ups (card close-ups, buying, pile viewers, rules) ----------
function openModal(spec) { modal = spec; renderModal(); }
function closeModal() { modal = null; renderModal(); }

function renderModal() {
  if (!modal) { modalEl.innerHTML = ''; modalEl._key = null; mountLook(); return; }
  const key = modal.k + '|' + (modal.card ?? '') + '|' + (modal.id ?? '') + '|' + (modal.view ?? '');
  const html = modalHtml();
  if (html == null) { modal = null; modalEl.innerHTML = ''; return; }
  if (modalEl._html === html) return;
  const same = modalEl._key === key;
  const sc = same && modalEl.querySelector('.scroll') ? modalEl.querySelector('.scroll').scrollTop : 0;
  modalEl.innerHTML = html;
  modalEl._html = html; modalEl._key = key;
  const ov = modalEl.firstElementChild;
  if (same && ov) { ov.style.animation = 'none'; ov.querySelectorAll('.panel,.inner').forEach(e => { e.style.animation = 'none'; }); }
  if (sc && modalEl.querySelector('.scroll')) modalEl.querySelector('.scroll').scrollTop = sc;
  if (!same) { const f = modalEl.querySelector('[data-focus]') || modalEl.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
  mountLook();
}
let lookPrev = null;
function mountLook() {
  const c = modal && modal.k === 'look' ? $('#lookCanvas') : null;
  if (lookPrev && lookPrev.canvas !== c) { if (lookPrev.p) lookPrev.p.dispose(); lookPrev = null; }
  if (c && !lookPrev) lookPrev = { canvas: c, p: World.avatar(c, myLook) };
}
function setLook(lk) {
  myLook = LOOKS.clean(lk); store.set('look', myLook);
  $$('#modal [data-lk]').forEach(b => b.setAttribute('aria-pressed', myLook[b.dataset.lk] === +b.dataset.lv));
  if (lookPrev && lookPrev.p) lookPrev.p.set(myLook);
  // let the room see it
  if (G.host && G.seats && G.seats[0]) { G.seats[0].look = myLook; hostSync(); if (in3d && G.s) render(); }
  else if (G.mode === 'guest' && G.room) G.room.presence({ pf: 'g', n: G.name, act: null, look: myLook }).catch(() => {});
  else if (G.mode === 'local' && G.seats && G.seats[0] && G.seats[0].k === 'h') G.seats[0].look = myLook;
}

function cardInfo(k) { const c = E.CARDS[k]; return `${esc(c.name)} · ${TYPE[c.type]} · costs ${c.cost}<br>${esc(c.text)}`; }

function modalHtml() {
  const s = S();
  const back = modal.back ? `<button class="btn ghost" data-back="1">Back</button>` : '';
  const close = `<button class="btn" data-close="1" data-focus="1">Close</button>`;
  switch (modal.k) {
    case 'card':
      return `<div class="ov zoom" data-close="1" role="dialog" aria-label="${esc(E.CARDS[modal.card].name)}"><div class="inner"><img src="${kImg(modal.card)}" alt="${esc(E.CARDS[modal.card].name)}">
        <p style="color:var(--mute)">${cardInfo(modal.card)}${kwHtml(E.CARDS[modal.card])}</p><div class="row">${back}${close}</div></div></div>`;
    case 'phil': {
      const ph = E.PHILS[modal.id];
      return `<div class="ov zoom" data-close="1" role="dialog" aria-label="${esc(ph.name)}"><div class="inner"><img src="${pImg(modal.id)}" alt="${esc(ph.name)}">
        <p style="color:var(--mute)">${esc(ph.name)} · costs ${ph.cost}<br>${esc(ph.power)}: ${esc(ph.text)}</p><div class="row">${back}${close}</div></div></div>`;
    }
    case 'buy': {
      if (!s) return null;
      const m = me(), isPhil = modal.kind === 'phil', id = modal.id;
      const name = isPhil ? E.PHILS[id].name : E.CARDS[id].name;
      const cost = isPhil ? E.PHILS[id].cost : PR(id);
      const text = isPhil ? `${E.PHILS[id].power}: ${E.PHILS[id].text}` : E.CARDS[id].text;
      const bs = s.players[m] ? buyState(s, m) : { mine: false };
      let why = '';
      if (isPhil && !s.phils.includes(id)) why = 'Someone has already taken this philosopher.';
      const debt = !isPhil && bs.turn && E.canDebt(s, id);
      if (!bs.mine && !debt) why = canAct() ? 'No buys left this turn.' : 'You can buy on your turn.';
      else if (isPhil && bs.p.phil >= 0) why = 'You already have a philosopher on your Stage.';
      else if (!isPhil && s.supply[id] < 1) why = 'This pile is empty.';
      else if (!isPhil && !E.forSale(s, id)) why = 'This card is not in the Agora right now.';
      else if (cost > bs.coin && !debt) why = `You have ${bs.coin} Insight${s.act.karma ? ' and Karma together' : ''}; this costs ${cost}.`;
      const canBuy = !why && bs.mine && cost <= bs.coin;
      const btn = why ? `<p style="color:var(--mute)">${esc(why)}</p>` : (canBuy ? `<button class="btn red" data-buy="${isPhil ? 'p' : 'c'}${id}" data-focus="1">Buy ${esc(name)} for ${cost} Insight</button>` : '')
        + (debt ? `<button class="btn" data-debt="${id}"${canBuy ? '' : ' data-focus="1"'}>Take it for ${E.debtCost(s, id)} Karma (no buy used)</button>` : '');
      return `<div class="ov zoom" data-close="1" role="dialog" aria-label="${esc(name)}"><div class="inner"><img src="${isPhil ? pImg(id) : kImg(id)}" alt="${esc(name)}">
        <p style="color:var(--txt)">${esc(text)}${isPhil ? '' : `<span style="color:var(--mute)">${kwHtml(E.CARDS[id])}<br>${s.supply[id]} left in the pile${s.kingdom.includes(id) ? `<br>Price now ${PR(id)} (printed ${E.CARDS[id].cost}). Buying raises its price; waiting unbought in the Agora lowers it.` : ''}</span>`}</p>${btn}<div class="row">${close}</div></div></div>`;
    }
    case 'pile': return s ? pileViewer() : null;
    case 'rules': return rulesHtml();
    case 'index': return indexHtml();
    case 'look': {
      const row = k => {
        const o = LOOKS.L[k];
        const opts = (o.colors || o.names).map((v, i) => o.colors
          ? `<button class="sw" data-lk="${k}" data-lv="${i}" aria-pressed="${myLook[k] === i}" aria-label="${o.label} ${i + 1}" style="background:#${v.toString(16).padStart(6, '0')}"></button>`
          : `<button class="chip" data-lk="${k}" data-lv="${i}" aria-pressed="${myLook[k] === i}">${esc(v)}</button>`).join('');
        return `<div class="lrow"><span>${o.label}</span><div class="lopts">${opts}</div></div>`;
      };
      return `<div class="ov" role="dialog" aria-label="Your character"><div class="panel lookp">
        <h2>Your character</h2>
        <p class="muted">This is how you appear at the 3D table. In online games everyone sees each other's look.</p>
        <div class="lookgrid"><div class="lookprev">${window.World && World.ok ? '<canvas id="lookCanvas" aria-label="Preview of your character"></canvas>' : '<p class="muted">The preview needs 3D graphics, which this browser has turned off.</p>'}</div>
        <div class="lookrows scroll">${LOOKS.KEYS.map(row).join('')}</div></div>
        <div class="row"><button class="btn" data-lrand="1">Surprise me</button><button class="btn red" data-close="1" data-focus="1">Done</button></div>
      </div></div>`;
    }
    case 'leave':
      return `<div class="ov"><div class="panel" role="dialog" aria-label="Leave this game"><h2>Leave this game?</h2><p>${G.mode === 'host' || G.mode === 'lobby' ? 'Everyone in your room will be disconnected.' : 'The game in progress will be lost.'}</p>
        <div class="row"><button class="btn red" data-go="menu">Leave</button><button class="btn" data-close="1" data-focus="1">Keep playing</button></div></div></div>`;
  }
  return null;
}

// Browse any discard pile, your own draw pile (sorted, so its order stays secret) or Oblivion.
function pileViewer() {
  const s = S(), m = me();
  const [z, pi] = modal.view.split('-');
  const p = +pi;
  const tabs = [];
  if (s.players[m]) tabs.push([`deck-${m}`, 'Your draw pile'], [`disc-${m}`, 'Your discard']);
  s.players.forEach((q, i) => { if (i !== m) tabs.push([`disc-${i}`, `${q.name}'s discard`]); });
  tabs.push(['trash-0', 'Oblivion'], ['agora-0', 'Left the Agora']);
  let list, title, note;
  if (z === 'agora') { list = s.agora.out.slice().reverse(); title = 'Left the Agora'; note = `Cards that left the Agora, newest first. When the Agora deck (${s.agora.deck.length} left) runs out, these are shuffled into a new one.`; }
  else if (z === 'trash') { list = s.trash.slice().reverse(); title = 'Oblivion'; note = 'Cards removed from the game for good, newest first.'; }
  else if (z === 'deck') { list = s.players[p].deck.slice().sort((a, b) => a - b); title = 'Your draw pile'; note = 'What is left to draw before your next shuffle, in no particular order.'; }
  else { list = s.players[p].disc.slice().reverse(); title = p === m ? 'Your discard pile' : `${s.players[p].name}'s discard pile`; note = 'Newest on top, first in this list.'; }
  const counts = {};
  list.forEach(k => { counts[k] = (counts[k] || 0) + 1; });
  const summary = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map(k => `${counts[k]}× ${esc(E.CARDS[k].name)}`).join(' · ');
  return `<div class="ov" data-close="1"><div class="panel viewer scroll" role="dialog" aria-label="${esc(title)}">
    <h2>${esc(title)} <small style="font:600 16px Barlow,sans-serif">${list.length} card${list.length === 1 ? '' : 's'}</small></h2>
    <div class="tabs">${tabs.map(([v, l]) => `<button class="chip sm" data-view="${v}" aria-pressed="${v === modal.view}">${esc(l)}</button>`).join('')}</div>
    <p class="muted">${note}${summary ? `<br>${summary}` : ''}</p>
    ${list.length ? `<div class="grid">${list.map((k, i) => `<button data-zoomin="${k}" aria-label="${esc(E.CARDS[k].name)}"><img src="${kImg(k)}" alt="${esc(E.CARDS[k].name)}" loading="lazy">${z === 'disc' && i === 0 ? '<span class="x">top</span>' : ''}</button>`).join('')}</div>` : '<p>Nothing here yet.</p>'}
    <div class="row">${close()}</div></div></div>`;
  function close() { return `<button class="btn" data-close="1" data-focus="1">Close</button>`; }
}

// The card index: every card and philosopher, with filters by kind and pack.
function indexHtml() {
  const s = S();
  const cat = modal.cat || 'all', pk = modal.pack || 'all', here = !!(modal.here && s);
  const packName = k => E.PACKS.find(x => x.key === k).name;
  const inGame = (isPhil, i) => s ? (isPhil ? s.phils.includes(i) || s.players.some(p => p.phil === i) : E.CARDS[i].type === 'I' || E.CARDS[i].type === 'D' || s.kingdom.includes(i)) : false;
  const rows = [];
  E.CARDS.forEach((c, i) => rows.push({ i, c, isPhil: false, t: c.type }));
  E.PHILS.forEach((c, i) => rows.push({ i, c, isPhil: true, t: 'P' }));
  const order = { I: 0, D: 1, L: 2, F: 3, P: 4 };
  const list = rows.filter(r => (cat === 'all' || r.t === cat || (cat === 'I' && r.t === 'D')) && (pk === 'all' || r.c.pack === pk) && (!here || inGame(r.isPhil, r.i)))
    .sort((a, b) => order[a.t] - order[b.t] || a.c.cost - b.c.cost || a.c.name.localeCompare(b.c.name));
  const chip = (key, val, label, cur) => `<button class="chip sm" data-idx="${key}:${val}" aria-pressed="${cur === val}">${esc(label)}</button>`;
  const kinds = [['all', 'Everything'], ['L', 'Logic'], ['F', 'Fallacy'], ['I', 'Insight and Doubt'], ['P', 'Philosophers']];
  const label = r => r.isPhil ? 'Philosopher' : TYPE[r.t];
  return `<div class="ov" data-close="1"><div class="panel viewer index scroll" role="dialog" aria-label="Card index">
    <h2>Card index <small style="font:600 16px Barlow,sans-serif">${list.length} shown</small></h2>
    <div class="tabs">${kinds.map(([v, l]) => chip('cat', v, l, cat)).join('')}</div>
    <div class="tabs">${E.PACKS.length > 1 ? chip('pack', 'all', 'All packs', pk) + E.PACKS.map(x => chip('pack', x.key, x.name, pk)).join('') : ''}
      ${s ? `<button class="chip sm" data-idx="here:${here ? 0 : 1}" aria-pressed="${here}">Only this game</button>` : ''}</div>
    ${cat === 'all' || cat === 'L' || cat === 'F' ? `<details class="kw"><summary>Keywords</summary>${Object.entries(E.KEYWORDS).map(([w, t]) => `<p><b>${w}:</b> ${esc(t)}</p>`).join('')}</details>` : ''}
    ${list.length ? `<div class="ilist">${list.map(r => {
      const c = r.c, inG = s && inGame(r.isPhil, r.i);
      const left = !r.isPhil && s && inG && c.type !== 'D' ? `${s.supply[r.i]} left${s.kingdom.includes(r.i) ? `, price ${PR(r.i)}${s.agora.row.includes(r.i) ? ', in the Agora now' : ''}` : ''}` : '';
      const owner = r.isPhil && s ? s.players.find(p => p.phil === r.i) : null;
      return `<div class="irow ${s && !inG ? 'out' : ''}">
        <button ${r.isPhil ? `data-zoompin="${r.i}"` : `data-zoomin="${r.i}"`} aria-label="Show ${esc(c.name)} larger"><img src="${r.isPhil ? pImg(r.i) : kImg(r.i)}" alt="" loading="lazy"></button>
        <div><h4>${esc(c.name)} <span class="cost" title="Cost">${c.cost}</span></h4>
          <p class="meta">${label(r)}${E.PACKS.length > 1 ? ' · ' + esc(packName(c.pack)) : ''}${c.changed ? ' · rules changed' : ''}${s ? (inG ? (owner ? ` · on ${esc(owner.name)}'s Stage` : left ? ` · in this game, ${left}` : ' · in this game') : ' · not in this game') : ''}</p>
          <p>${r.isPhil ? `<b>${esc(c.power)}:</b> ` : ''}${esc(c.text)}</p>
          ${r.isPhil ? '' : E.kwOf(c).length ? `<p class="meta">${E.kwOf(c).map(w => `<b>${w}</b>`).join(' · ')}</p>` : ''}</div></div>`;
    }).join('')}</div>` : '<p>No cards match.</p>'}
    <div class="row"><button class="btn" data-close="1" data-focus="1">Close</button></div></div></div>`;
}

function rulesHtml() {
  const phil = E.PHILS.map(p => `<li><b>${esc(p.name)}</b> (costs ${p.cost}${p.pack !== 'base' ? ', ' + esc(E.PACKS.find(x => x.key === p.pack).name) : ''}): ${esc(p.text)}</li>`).join('');
  return `<div class="ov" data-close="1"><div class="panel rules scroll" role="dialog" aria-label="Rules">
  <h2>The Social Contract</h2>
  <p>Reach enlightenment: the first player to ${(G.s && G.s.cfg.goal) || 25} points wins. If a card contradicts the Social Contract, the card wins.</p>
  <h3>Setup</h3>
  <ul><li>Everyone starts with the same 10-card deck: 7 Minor Insight and 3 Doubt. Shuffle it and draw 5.</li>
  <li>The board holds piles of Insight (the Treasury), the rotating Agora of Logic and Fallacy cards, and one philosopher per player (the Pantheon), on sale for the whole game.</li>
</ul>
  <h3>The Agora</h3>
  <ul><li>Each game uses a set of 10 Logic and Fallacy cards (12 if you choose), each with its own supply pile. Three copies of each are shuffled into the Agora deck, and 6 lie face up in the Agora. Only cards showing in the Agora can be bought, and the same card can show more than once.</li>
  <li>When someone buys a card, they take a copy from its supply pile. That Agora copy leaves the Agora and comes back after the next reshuffle, and the next card is dealt in. A card is gone for good only when its supply pile is empty.</li>
  <li>After every turn, the card that has waited longest (on the left) leaves too, and a new one is dealt. When the Agora deck runs out, the cards that left are shuffled into a new one. A card whose pile is empty is gone for good.</li>
  <li><b>Prices move:</b> each purchase raises a card's price by 1, and every round it waits unbought in the Agora its price falls by ½. Prices are shown rounded, stay between 2 below and 3 above the printed cost, and never fall below 1.</li></ul>
  <h3>Your turn</h3>
  <ul><li><b>Play:</b> you start your turn with 1 Claim, and each Logic or Fallacy card you play uses 1 Claim. Played cards go to the Forum. Cards that say “+1 Claim” let you play another card.</li>
  <li><b>Buy:</b> add up the Insight in your hand and from cards you played, then buy 1 card. It goes into your discard pile. Insight cards stay in your hand until you pay: the ones you spend go to the Forum, then to your discard pile at the end of your turn. Unspent ones are discarded with the rest of your hand. A philosopher goes on your Stage instead; you can have only one.</li>
  <li><b>Contemplate:</b> instead of buying, you may use your buy to take the oldest card in the Agora (on the left) for free.</li>
  <li><b>Karma:</b> Karma you have at the start of your turn can be spent this turn only. Each Karma adds 1 Insight to a buy. Or, once a turn, take any Agora card without using a buy by paying half its price in Karma, rounded up.</li>
  <li><b>Clean up:</b> discard everything in the Forum and everything left in your hand, then draw 5 new cards. When your deck runs out, shuffle your discard pile to make a new one.</li></ul>
  <h3>Card types</h3>
  <ul><li><b>Insight</b> is money: Minor Insight 1, Insight 2, Major Insight 3.</li>
  <li><b>Logic</b> mostly helps you: points, more cards, more Claims.</li>
  <li><b>Fallacy</b> mostly hurts rivals, and many also give you Insight.</li>
  <li><b>Doubt</b> does nothing. Send it to Oblivion with Tabula Rasa or Law of Thought.</li></ul>
  <h3>Keywords</h3>
  <ul>${Object.entries(E.KEYWORDS).map(([w, t]) => `<li><b>${w}:</b> ${esc(t)}</li>`).join('')}</ul>
  <h3>The set</h3>
  <ul><li>Each game picks 10 of the ${E.KINGDOM.length} Logic and Fallacy cards (12 if you choose). Occam's Razor is always in the set. The Pantheon offers one philosopher per player, from all ${E.PHILS.length}.</li></ul>
  <h3>Philosophers</h3><ul>${phil}</ul>
  <h3>Card art</h3>
  <p>The art on the newer cards is public-domain work from the Cleveland Museum of Art, the Art Institute of Chicago and Wikimedia Commons. Every source is listed in <a href="cards/CREDITS.txt" target="_blank">the art credits</a>.</p>
  <h3>Details</h3>
  <ul><li>Every discard pile is open: tap one to look through it. You can also look through your own draw pile (in no particular order) and Oblivion.</li>
  <li>Your hand for your next turn is drawn at the end of your turn, so rivals' attacks hit that hand.</li>
  <li><b>Karma:</b> whenever another player's card hits you, you gain 1 Karma, to spend on your next turn. The karmic wheel turns once a round: you gain at most 1 Karma from hits between one of your turns and the next (Zhuangzi and Confucius: 2). A countered card gives no Karma. Insight is spent before Karma.</li>
  <li>When a card makes a player give away or discard cards, they are chosen at random (Slippery Slope keeps the most useful 3).</li>
  <li>Cards removed from the game by Law of Thought or Tabula Rasa go to Oblivion for good.</li>
  <li>If three Insight, Logic or Fallacy piles run out (four with 4 or 5 players), the game ends and the most points wins.</li>
  <li>Points never drop below 0. A countered card is still used up.</li></ul>
  <div class="row" style="margin-top:12px"><button class="btn" data-close="1" data-focus="1">Close</button></div></div></div>`;
}

function renderCover() {
  const s = S(), p = s.players[viewer];
  layer.insertAdjacentHTML('beforeend', `<div class="ov cover"><div class="inner">
    <img src="${BACK}" alt="">
    <h2>Pass to ${esc(p.name)}</h2>
    <p class="recap">${s.log.slice(-5).map(esc).join('<br>')}</p>
    <button class="btn red" data-reveal="1">I'm ${esc(p.name)}: show my hand</button></div></div>`);
}

function renderOver() {
  const s = S(), w = s.players[s.winner];
  const sorted = s.players.slice().sort((a, b) => b.pts - a.pts);
  const again = G.mode === 'local' ? `<button class="btn red" data-again="1">Play again</button>`
    : G.mode === 'host' ? `<button class="btn red" data-relobby="1">Back to the room</button>` : '';
  if (G.overSeen === s) return;
  layer.insertAdjacentHTML('beforeend', `<div class="ov late"><div class="panel" style="text-align:center">
    ${w.phil >= 0 ? `<img src="${pImg(w.phil)}" alt="" style="width:140px;margin:0 auto 12px;border-radius:10px">` : ''}
    <h2>${esc(w.name)} reaches enlightenment</h2>
    <div class="scores">${sorted.map(p => `<div><span>${esc(p.name)}${p.phil >= 0 ? ' · ' + esc(E.PHILS[p.phil].name) : ''} · ${p.deck.length + p.hand.length + p.disc.length} cards</span><b>${p.pts}</b></div>`).join('')}</div>
    <div class="row" style="justify-content:center">${again}<button class="btn" data-go="menu">Main menu</button><button class="btn ghost" data-seeboard="1">See the board</button></div>
    ${G.mode === 'guest' ? '<p class="muted">The host can start a new game from the room.</p>' : ''}</div></div>`);
}

// ---------- setup ----------
function optionsHtml() {
  const o = store.get('opts2', { goal: 25, venue: 'rotate' });
  const v = o.venue || 'rotate';
  return `<p class="muted" style="margin:0 0 8px">Each game picks a set of 10 Logic and Fallacy cards from all ${E.KINGDOM.length}, and one philosopher per player from all ${E.PHILS.length}. Six cards at a time are for sale in the rotating Agora.</p>
    <details><summary style="cursor:pointer;font-weight:600">Game options</summary>
    <div class="seats" style="margin-top:8px">
    <label>Where to play<select id="venue">
      <option value="rotate" ${v === 'rotate' ? 'selected' : ''}>A different place each game</option>
      ${VENUE_KEYS.map(k => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(FX.VENUES[k])}</option>`).join('')}</select></label>
    <label>Points to reach enlightenment<input id="goal" type="number" min="10" max="80" value="${o.goal}"></label>
    <label>Cards in the Agora set<select id="setSize">${[10, 12].map(n => `<option value="${n}" ${(o.setSize || 10) === n ? 'selected' : ''}>${n} (${n / 2} Logic, ${n / 2} Fallacy)</option>`).join('')}</select></label>
    </div></details>`;
}
function readOptions() {
  const prev = store.get('opts2', { goal: 25, venue: 'rotate' });
  const o = {
    goal: Math.max(10, Math.min(80, +($('#goal') && $('#goal').value) || prev.goal || 25)),
    venue: ($('#venue') && $('#venue').value) || prev.venue || 'rotate',
    setSize: +($('#setSize') && $('#setSize').value) || prev.setSize || 10,
    packs: $$('input[name=pack]').length ? $$('input[name=pack]:checked').map(x => x.value) : (prev.packs || ['base']),
  };
  if (!o.packs.length) o.packs = ['base'];
  store.set('opts2', o);
  return o;
}
let lastVenue = store.get('lastVenue', null);
function gameOpts(o) {
  let v = o.venue;
  if (!VENUE_KEYS.includes(v)) {
    const pool = VENUE_KEYS.filter(k => k !== lastVenue);
    v = pool[Math.floor(Math.random() * pool.length)];
  }
  lastVenue = v; store.set('lastVenue', v);
  return Object.assign({}, o, { venue: v });
}

function renderSetup(kind) {
  G = { mode: 'setup' };
  statusEl.textContent = '';
  layer.innerHTML = '';
  FX.clear();
  const saved = store.get('names', ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5']);
  const solo = kind === 'solo';
  app.innerHTML = `<form class="form panel" id="setup">
    <h2>${solo ? 'Play against the computer' : 'Pass and play'}</h2>
    ${solo ? `<label>Your name<input id="nm0" maxlength="16" value="${esc(saved[0])}" autocomplete="nickname"></label>
      <label>Computer opponents<select id="nai">${[1, 2, 3, 4].map(n => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`
    : `<label>Players<select id="nh">${[2, 3, 4, 5].map(n => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="seats" id="names"></div>
      <label>Add computer players<select id="nai"></select></label>`}
    ${optionsHtml()}
    <p class="err" id="err" style="color:#a40000"></p>
    <div class="row"><button class="btn red" type="submit">Start game</button><button class="btn ghost" type="button" data-go="menu">Back</button></div>
  </form>`;
  if (!solo) {
    const draw = () => {
      const n = +$('#nh').value;
      $('#names').innerHTML = [...Array(n)].map((_, i) => `<label class="seat">Player ${i + 1}<input id="nm${i}" maxlength="16" value="${esc(saved[i] || 'Player ' + (i + 1))}"></label>`).join('');
      $('#nai').innerHTML = [...Array(5 - n + 1).keys()].map(k => `<option>${k}</option>`).join('');
    };
    $('#nh').onchange = draw; draw();
  }
  $('#setup').onsubmit = e => {
    e.preventDefault();
    const nh = solo ? 1 : +$('#nh').value, nai = +$('#nai').value;
    if (nh + nai < 2) { $('#err').textContent = 'Add at least one more player.'; return; }
    if (nh + nai > 5) { $('#err').textContent = 'At most 5 players.'; return; }
    const names = [...Array(nh)].map((_, i) => ($('#nm' + i).value.trim() || 'Player ' + (i + 1)).slice(0, 16));
    const keep = saved.slice(); names.forEach((n, i) => keep[i] = n); store.set('names', keep);
    const bots = ['Plato', 'Hypatia', 'Kant', 'Avicenna', 'Diogenes', 'Simone', 'Hume'].filter(b => !names.includes(b)).sort(() => Math.random() - .5);
    startLocal(names.map((n, i) => ({ n, k: 'h', look: i === 0 ? myLook : lookFor(n) })).concat([...Array(nai)].map((_, i) => ({ n: bots[i], k: 'a', look: lookFor(bots[i]) }))), readOptions());
  };
}

function freshBoard() { Q.length = 0; arr = { hand: 0, forum: 0, stage: {} }; FX.clear(); modal = null; }

function startLocal(seats, opts) {
  freshBoard();
  G = { mode: 'local', seats, opts, s: E.newGame(seats.map(x => ({ name: x.n, ai: x.k === 'a' })), gameOpts(opts)), fxSeen: 0 };
  resetUi();
  const d = E.decider(G.s);
  viewer = G.seats[d].k === 'h' ? d : humansHere()[0];
  revealed = true;
  afterChange();
}

// ---------- online ----------
let roomP = null;
// On claude.ai the page's own room is used; anywhere else, NetRoom (PeerJS) stands in for it.
const onClaude = !!(window.claude && window.claude.use);
const getRoom = () => roomP || (roomP = onClaude ? window.claude.use('room').catch(() => null) : Promise.resolve(window.NetRoom || null));
const roomName = code => 'pf2-' + code.toLowerCase();

function renderOnline() {
  G = { mode: 'setup' };
  statusEl.textContent = '';
  const name = store.get('names', ['Player 1'])[0];
  app.innerHTML = `<div class="form panel">
    <h2>Play online</h2>
    <p class="muted" id="conn">Connecting…</p>
    <label>Your name<input id="oname" maxlength="16" value="${esc(name)}" autocomplete="nickname"></label>
    <div class="row"><button class="btn red" id="create" disabled>Open a new room</button></div>
    <label>Or join a room with its code<input id="ocode" maxlength="8" placeholder="e.g. KQZP" autocapitalize="characters"></label>
    <div class="row"><button class="btn" id="join" disabled>Join room</button><button class="btn ghost" data-go="menu">Back</button></div>
    <p class="err" id="err" style="color:#a40000"></p>
    <p class="muted">${onClaude ? 'Friends join from this same page. They need to be signed in and able to open it, so share the page with them first.' : 'Friends open this same web address, choose Play online, then Join room with your code.'} The host's screen runs the game, so the host keeps this page open until the game ends.</p>
  </div>`;
  getRoom().then(r => {
    const c = $('#conn');
    if (!c) return;
    if (!r) { c.textContent = onClaude ? 'Online play is not available in this view. Open the page on claude.ai while signed in, or use pass and play.' : 'Online play could not load. Check your internet connection, or use pass and play.'; return; }
    c.textContent = 'Ready.';
    $('#create').disabled = false; $('#join').disabled = false;
  });
  const nm = () => { const v = ($('#oname').value.trim() || 'Player').slice(0, 16); const k = store.get('names', ['Player 1']); k[0] = v; store.set('names', k); return v; };
  $('#create').onclick = () => hostRoom(nm());
  $('#join').onclick = () => {
    const code = $('#ocode').value.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length < 4) { $('#err').textContent = 'Enter the 4-letter room code.'; return; }
    joinRoom(code, nm());
  };
}

async function hostRoom(name) {
  const r = await getRoom();
  if (!r) return;
  const code = [...Array(4)].map(() => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  let room;
  try { room = await r.join(roomName(code)); } catch (e) { return flash('Could not open a room: ' + (e.code || e.message)); }
  G = { mode: 'lobby', host: true, room, code, seats: [{ n: name, k: 'h', look: myLook }], lastK: {}, s: null, opts: store.get('opts2', { goal: 25, venue: 'rotate' }) };
  viewer = 0; revealed = true;
  room.onPeers(ch => hostPeers(ch.peers));
  hostSync();
  render();
}

function hostPeers(peers) {
  if (!G.host) return;
  const present = new Set(peers.map(p => p.peer));
  let changed = false;
  for (const p of peers) {
    if (p.sameTab || !p.presence || p.presence.pf !== 'g') continue;
    const nm = String(p.presence.n || 'Guest').slice(0, 16);
    const seat = G.seats.findIndex(x => x.peer === p.peer);
    if (seat < 0) {
      const a = p.presence.act;
      G.lastK[p.peer] = (a && a.k) || 0;
      if (!G.s && G.seats.length < 5) { G.seats.push({ n: nm, k: 'r', peer: p.peer, look: LOOKS.clean(p.presence.look) }); changed = true; }
      else if (G.s) {
        const free = G.seats.findIndex(x => x.k === 'r' && !present.has(x.peer) && x.n === nm);
        if (free >= 0) { G.seats[free].peer = p.peer; changed = true; }
      }
      continue;
    }
    if (!G.s && G.seats[seat].n !== nm) { G.seats[seat].n = nm; changed = true; }
    if (p.presence.look && JSON.stringify(LOOKS.clean(p.presence.look)) !== JSON.stringify(G.seats[seat].look)) { G.seats[seat].look = LOOKS.clean(p.presence.look); changed = true; }
    const a = p.presence.act;
    if (G.s && a && typeof a.k === 'number' && a.k > (G.lastK[p.peer] || 0)) {
      G.lastK[p.peer] = a.k;
      if (!E.act(G.s, seat, a.a)) { if (ui.i != null && E.decider(G.s) !== viewer) resetUi(); afterChange(); changed = false; }
      else changed = true;
    }
  }
  if (!G.s) {
    const before = G.seats.length;
    G.seats = G.seats.filter(x => x.k !== 'r' || present.has(x.peer));
    if (G.seats.length !== before) changed = true;
  }
  if (changed) { hostSync(); render(); }
}

function hostSync() {
  if (!G.room) return;
  let st = null;
  if (G.s) {
    // Send what each screen needs; deck order stays on the host.
    st = Object.assign({}, G.s, { log: G.s.log.slice(-8), fx: G.s.fx.slice(-12), players: G.s.players.map(p => Object.assign({}, p, { deck: p.deck.slice().sort((a, b) => a - b) })), agora: Object.assign({}, G.s.agora, { deck: G.s.agora.deck.slice().sort((a, b) => a - b) }) });
  }
  const msg = { pf: 'h', code: G.code, seats: G.seats.map(x => ({ n: x.n, k: x.k, peer: x.peer || null, look: x.look || null })), opts: G.opts, s: st };
  G.room.presence(msg).catch(() => {
    if (st) { st.log = st.log.slice(-2); st.fx = st.fx.slice(-6); G.room.presence(msg).catch(() => {}); }
  });
}

async function joinRoom(code, name) {
  const r = await getRoom();
  if (!r) return;
  let room;
  try { room = await r.join(roomName(code)); } catch (e) { return flash('Could not join: ' + (e.code || e.message)); }
  freshBoard();
  G = { mode: 'guest', room, code, name, k: 0, s: null, seats: [], mySeat: -1, waiting: null, hostGone: false };
  room.presence({ pf: 'g', n: name, act: null, look: myLook });
  statusEl.textContent = 'Looking for the host…';
  app.innerHTML = `<div class="form panel"><h2>Room ${esc(code)}</h2><p>Looking for the host of this room…</p><div class="row"><button class="btn" data-go="menu">Leave</button></div></div>`;
  let seenHost = false;
  room.onPeers(ch => {
    const mine = ch.peers.find(p => p.sameTab);
    const host = ch.peers.find(p => !p.sameTab && p.presence && p.presence.pf === 'h');
    if (!host) { if (seenHost && !G.hostGone) { G.hostGone = true; render(); } return; }
    const wasGone = G.hostGone;
    seenHost = true; G.hostGone = false;
    if (host.presence === G.lastH && !wasGone) return;
    G.lastH = host.presence;
    const h = host.presence;
    G.seats = Array.isArray(h.seats) ? h.seats : [];
    G.mySeat = mine ? G.seats.findIndex(x => x.peer === mine.peer) : -1;
    G.opts = h.opts || {};
    const prev = G.s && G.s.seq;
    const was = G.s;
    G.s = h.s && Array.isArray(h.s.players) ? h.s : null;
    if (G.s && (!was || G.s.seq < (was.seq || 0))) { G.fxSeen = G.s.seq <= 2 ? 0 : G.s.fxn; }
    if (G.waiting != null && G.s && G.s.seq !== G.waiting) G.waiting = null;
    if (G.s && prev !== G.s.seq && (E.decider(G.s) !== G.mySeat || (ui.i != null && ui.i >= (G.s.players[G.mySeat] || { hand: [] }).hand.length))) resetUi();
    if (!G.s) return renderGuestLobby();
    render();
  });
}

function seatList() {
  return `<div class="seats">${G.seats.map((x, i) => `<div class="seat"><span style="flex:1;font-weight:600">${esc(x.n)}</span>
    <span class="tag">${x.k === 'a' ? 'Computer' : i === 0 ? 'Host' : 'Online'}</span>
    ${G.host && i > 0 ? `<button class="btn sm ghost" data-kick="${i}">Remove</button>` : ''}</div>`).join('')}</div>`;
}

function renderLobby() {
  statusEl.textContent = `Room ${G.code}`;
  FX.setVenue(menuVenue);
  const open = $('details') && $('details').open;
  app.innerHTML = `<div class="form panel">
    <h2>Your room</h2>
    <p>Share this code with friends. They choose Play online, then Join room.</p>
    <div class="row"><span class="code">${esc(G.code)}</span><button class="btn sm" id="copyCode">Copy code</button></div>
    <h3 style="font-size:20px">Players (${G.seats.length} of 5)</h3>
    ${seatList()}
    <div class="row"><button class="btn sm" id="addBot" ${G.seats.length >= 5 ? 'disabled' : ''}>Add a computer player</button></div>
    ${optionsHtml()}
    <p class="err" id="err" style="color:#a40000"></p>
    <div class="row"><button class="btn red" id="startOnline" ${G.seats.length < 2 ? 'disabled' : ''}>Start game</button><button class="btn ghost" data-go="menu">Close room</button></div>
  </div>`;
  if (open) $('details').open = true;
  $('#copyCode').onclick = () => navigator.clipboard.writeText(G.code).then(() => { $('#copyCode').textContent = 'Copied'; }, () => {});
  $('#addBot').onclick = () => {
    const bots = ['Plato', 'Hypatia', 'Kant', 'Avicenna', 'Diogenes'].filter(b => !G.seats.some(x => x.n === b));
    G.seats.push({ n: bots[0] || 'Bot', k: 'a', look: lookFor(bots[0] || 'Bot') }); hostSync(); render();
  };
  $('#startOnline').onclick = () => {
    G.opts = readOptions();
    freshBoard();
    G.s = E.newGame(G.seats.map(x => ({ name: x.n, ai: x.k === 'a' })), gameOpts(G.opts));
    G.fxSeen = 0;
    G.mode = 'host'; viewer = 0; revealed = true; resetUi();
    afterChange();
  };
}

function renderGuestLobby() {
  statusEl.textContent = `Room ${G.code}`;
  layer.innerHTML = '';
  FX.setVenue(menuVenue);
  app.innerHTML = `<div class="form panel"><h2>Room ${esc(G.code)}</h2>
    ${G.mySeat >= 0 ? '<p>You are in. Waiting for the host to start the game.</p>' : '<p>The room is full or the game has started. You can watch.</p>'}
    ${seatList()}
    <div class="row"><button class="btn ghost" data-go="menu">Leave</button></div></div>`;
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button,[data-close]');
  if (!t) return;
  const ds = t.dataset;
  if (ds.lk) { setLook(Object.assign({}, myLook, { [ds.lk]: +ds.lv })); modalEl._html = null; return; }
  if (ds.lrand != null) { setLook(LOOKS.random(Math.floor(Math.random() * 1e9))); modalEl._html = null; return; }
  if (ds.go === 'look') { openModal({ k: 'look' }); return; }
  if (ds.close != null && t.closest('#modal')) {
    // Close on the backdrop, on close buttons, or anywhere on a close-up except its buttons.
    const ov = t.closest('.ov');
    if (t.tagName === 'BUTTON' || e.target === ov || (ov.classList.contains('zoom') && !e.target.closest('button'))) closeModal();
    return;
  }
  if (ds.close != null) { const ov = t.closest('.ov'); if (ov && (t.tagName === 'BUTTON' || e.target === ov)) ov.remove(); return; }
  if (ds.go) {
    modal = null; renderModal();
    if (ds.go === 'menu') return goMenu();
    if (ds.go === 'online') return renderOnline();
    return renderSetup(ds.go);
  }
  if (ds.back) { modal = modal.back; return renderModal(); }
  if (ds.view) { modal = { k: 'pile', view: ds.view }; return renderModal(); }
  if (ds.idx) { const [k, v] = ds.idx.split(':'); modal = Object.assign({}, modal, { [k]: k === 'here' ? v === '1' : v }); return renderModal(); }
  if (ds.zoompin != null) { modal = { k: 'phil', id: +ds.zoompin, back: modal }; return renderModal(); }
  if (ds.zoomin != null) { modal = { k: 'card', card: +ds.zoomin, back: modal }; return renderModal(); }
  if (ds.zoom != null) return openModal({ k: 'card', card: +ds.zoom });
  if (ds.card != null) return clickCard(+ds.card);
  if (ds.zoomp != null) return openModal({ k: 'phil', id: +ds.zoomp });
  if (ds.pile != null) return openModal({ k: 'buy', kind: 'card', id: +ds.pile });
  if (ds.philbuy != null) return openModal({ k: 'buy', kind: 'phil', id: +ds.philbuy });
  if (ds.buy) { modal = null; renderModal(); return doAction(ds.buy[0] === 'p' ? { t: 'buy', phil: +ds.buy.slice(1) } : { t: 'buy', card: +ds.buy.slice(1) }); }
  if (ds.target != null) { ui.target = +ds.target; return render(); }
  if (ds.who != null) { ui.who = +ds.who; return render(); }
  if (ds.type) { ui.type = ds.type; return render(); }
  if (ds.dbl) { ui.dbl = !ui.dbl; return render(); }
  if (ds.cancel) { resetUi(); return render(); }
  if (ds.play) return doAction(playAction());
  if (ds.freud != null) return doAction({ t: 'freud', who: +ds.freud });
  if (ds.marx) return doAction({ t: 'marx', who: ui.who, type: ui.type });
  if (ds.debt != null) { modal = null; renderModal(); return doAction({ t: 'debt', card: +ds.debt }); }
  if (ds.contemplate) return doAction({ t: 'contemplate' });
  if (ds.buyphase) return doAction({ t: 'buyPhase' });
  if (ds.end) return doAction({ t: 'end' });
  if (ds.counter != null) return doAction({ t: 'counter', yes: ds.counter === '1' });
  if (ds.reveal) { revealed = true; return render(); }
  if (ds.again) return startLocal(G.seats, G.opts);
  if (ds.seeboard) { G.overSeen = S(); t.closest('.ov').remove(); return; }
  if (ds.relobby) { G.s = null; G.mode = 'lobby'; G.host = true; freshBoard(); hostSync(); return render(); }
  if (ds.kick != null) { G.seats.splice(+ds.kick, 1); hostSync(); return render(); }
});

document.addEventListener('change', e => { if (e.target.closest && e.target.closest('#venue,#goal,#setSize,input[name=pack]')) readOptions(); });
document.addEventListener('pointerover', e => { const h = e.target.closest && e.target.closest('button.hit[data-hit]'); if (in3d) World.hover(h ? h.dataset.hit : null); magnify(h); });
// On the 3D table, pointing at a card shows it large beside the pointer so it can be read.
let magEl = null;
function magnify(h) {
  const src = !h || !in3d || !matchMedia('(hover:hover)').matches ? null
    : h.dataset.pile != null ? kImg(+h.dataset.pile) : h.dataset.philbuy != null ? pImg(+h.dataset.philbuy)
    : h.dataset.zoomp != null ? pImg(+h.dataset.zoomp) : h.dataset.src || null;
  if (!src) { if (magEl) magEl.hidden = true; return; }
  if (!magEl) { magEl = document.createElement('div'); magEl.className = 'mag'; magEl.setAttribute('aria-hidden', 'true'); magEl.innerHTML = '<img alt="">'; document.body.appendChild(magEl); }
  magEl.querySelector('img').src = src;
  const r = h.getBoundingClientRect(), w = Math.min(260, innerWidth * .28), hh = w * 1122 / 822;
  const x = r.right + 16 + w < innerWidth ? r.right + 16 : Math.max(8, r.left - 16 - w);
  const y = Math.max(56, Math.min(innerHeight - hh - 8, r.top + r.height / 2 - hh / 2));
  magEl.style.cssText = `left:${x}px;top:${y}px;width:${w}px`;
  magEl.hidden = false;
}
document.addEventListener('pointerout', e => { if (magEl && e.target.closest && e.target.closest('button.hit[data-hit]') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('button.hit[data-hit]'))) magEl.hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (modal) { if (modal.back) { modal = modal.back; renderModal(); } else closeModal(); return; }
  const o = [...layer.querySelectorAll('.ov')].pop();
  if (o && o.querySelector('[data-seeboard]')) { G.overSeen = S(); o.remove(); }
});

function goMenu() {
  clearTimeout(aiTimer);
  if (G.room) { try { G.room.leave(); } catch {} }
  G = { mode: 'menu' };
  freshBoard();
  layer.innerHTML = '';
  renderModal();
  menuVenue = VENUE_KEYS[(VENUE_KEYS.indexOf(menuVenue) + 1) % VENUE_KEYS.length];
  showMenu();
  statusEl.textContent = '';
  snapshot();
}
function showMenu() {
  app.innerHTML = MENU_HTML;
  FX.setVenue(menuVenue);
  const vn = $('#venueName');
  if (vn) vn.textContent = 'Tonight: ' + FX.VENUES[menuVenue] + '.';
}

$('#homeBtn').onclick = () => {
  if (['local', 'host', 'guest', 'lobby'].includes(G.mode) && !(G.s && G.s.phase === 'over')) openModal({ k: 'leave' });
  else goMenu();
};
$('#rulesBtn').onclick = () => openModal({ k: 'rules' });
$('#fxBtn').onclick = () => setCardFx(!fxPref);
// How sharp the 3D table is drawn: chunky pixels, medium (default) or sharp.
const DETAILS = ['chunky', 'medium', 'sharp'];
let detailPref = DETAILS.includes(store.get('detail', 'medium')) ? store.get('detail', 'medium') : 'medium';
function setDetail(d) {
  detailPref = d; store.set('detail', d);
  if (window.World && World.ok) World.setDetail(d);
  const b = $('#detailBtn'); if (b) b.textContent = 'Pixels: ' + d;
}
setDetail(detailPref);
$('#detailBtn').onclick = () => setDetail(DETAILS[(DETAILS.indexOf(detailPref) + 1) % 3]);
setCardFx(fxPref);
$('#indexBtn').onclick = () => openModal({ k: 'index' });
$('#viewBtn').onclick = () => { viewPref = in3d ? '2d' : '3d'; store.set('view', viewPref); if (S() && !['menu', 'setup', 'lobby'].includes(G.mode)) render(); else setThree(false); };
$('#viewBtn').hidden = !(window.World && World.ok);

// ---------- survive a reload from a new version (local games only) ----------
function snapshot() {
  const h = window.claude && window.claude.hot;
  if (!h || !h.snapshot) return;
  h.snapshot(() => G.mode === 'local' ? { mode: 'local', v: 3, s: G.s, seats: G.seats, opts: G.opts, viewer, revealed } : {});
}
function start(data) {
  if (data && data.mode === 'local' && data.v === 3 && data.s) {
    G = { mode: 'local', s: data.s, seats: data.seats, opts: data.opts, fxSeen: data.s.fxn };
    viewer = data.viewer || 0; revealed = data.revealed !== false;
    render(); scheduleAi();
  } else showMenu();
  snapshot();
}
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data || {});
}
