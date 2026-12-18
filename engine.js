// Philosofights (deck-building edition) rules engine. Pure state + actions, no DOM.
// The same file runs in the page and in Node (for tests and balance runs).
(function (root) {
  'use strict';

  // Card kinds. Arrays in the state hold kind numbers (indexes into CARDS).
  // Self effects: cards (+cards), actions (+plays), coin (+Insight), pts (enlightenment).
  // tgt: 'one' (target player) or 'each' (each other player).
  const CARDS = [
    { key: 'insight-1', name: 'Minor Insight', type: 'I', cost: 0, coin: 1, text: '+1 Insight.' },
    { key: 'insight-2', name: 'Insight', type: 'I', cost: 3, coin: 2, text: '+2 Insight.' },
    { key: 'insight-3', name: 'Major Insight', type: 'I', cost: 6, coin: 3, text: '+3 Insight.' },
    { key: 'doubt', name: 'Doubt', type: 'D', cost: 0, text: 'Does nothing. It only clutters your mind.' },
    // Logic: the original four
    { key: 'occams-razor', name: "Occam's Razor", type: 'L', cost: 7, pts: 5,
      text: 'When played gain 5 enlightenment points.' },
    { key: 'socratic-method', name: 'Socratic Method', type: 'L', cost: 5, tgt: 'one',
      text: 'When played, target player gives a card to you. Gain 3 enlightenment points.' },
    { key: 'law-of-thought', name: 'Law of Thought', type: 'L', cost: 4, sel: 'trash', max: 8,
      text: 'When played discard X cards. Gain enlightenment points equal to X+2 (up to 10). Discarded cards leave the game.' },
    { key: 'thought-experiment', name: 'Thought Experiment', type: 'L', cost: 2, sel: 'discard', max: 4, claim: 1, cards: 1, changed: true,
      text: 'When played discard up to 4 cards, then draw as many as you discarded, plus 1. +1 Claim.' },
    // Logic: new
    { key: 'syllogism', name: 'Syllogism', type: 'L', cost: 4, last: { cards: 3, actions: 1 }, isNew: true,
      text: 'Lasting: at the start of your next turn, +3 cards and +1 Claim.' },
    { key: 'dialectic', name: 'Dialectic', type: 'L', cost: 5, cards: 1, actions: 2, last: { cards: 1 }, isNew: true,
      text: '+1 card. +2 Claims. Lasting: at the start of your next turn, +1 card.' },
    { key: 'cogito', name: 'Cogito Ergo Sum', type: 'L', cost: 5, coin: 2, pts: 2, isNew: true,
      text: '+2 Insight. Gain 2 enlightenment points.' },
    { key: 'tabula-rasa', name: 'Tabula Rasa', type: 'L', cost: 2, coin: 1, sel: 'trash', max: 2, claim: 1, isNew: true,
      text: 'Remove up to 2 cards in your hand from the game. +1 Insight. +1 Claim.' },
    // Fallacy: the original four
    { key: 'ad-homonim', name: 'Ad Homonim', type: 'F', cost: 5, tgt: 'one', coin: 2, changed: true,
      text: '+2 Insight. When played target player loses 5 enlightenment points.' },
    { key: 'begging-the-question', name: 'Begging the Question', type: 'F', cost: 6, tgt: 'one', coin: 2, changed: true,
      text: '+2 Insight. When played target player loses a turn.' },
    { key: 'cherry-picking', name: 'Cherry Picking', type: 'F', cost: 4, tgt: 'one', coin: 2, changed: true,
      text: '+2 Insight. When played target player discards 3 cards.' },
    { key: 'false-equivalence', name: 'False Equivalence', type: 'F', cost: 5, claim: 1, changed: true,
      text: '+1 Claim. When played copy the "when played" effect of any card in your hand.' },
    // Fallacy: new
    { key: 'straw-man', name: 'Straw Man', type: 'F', cost: 3, coin: 2, tgt: 'one', isNew: true,
      text: '+2 Insight. Target player loses 2 enlightenment points.' },
    { key: 'red-herring', name: 'Red Herring', type: 'F', cost: 4, cards: 1, actions: 1, tgt: 'one', isNew: true,
      text: '+1 card. +1 Claim. Target player puts a Doubt into their discard pile.' },
    { key: 'slippery-slope', name: 'Slippery Slope', type: 'F', cost: 3, cards: 1, actions: 1, coin: 1, last: { down: 3 }, isNew: true,
      text: '+1 card. +1 Claim. +1 Insight. Lasting: at the start of your next turn, each other player discards down to 3 cards.' },
    { key: 'bandwagon', name: 'Bandwagon', type: 'F', cost: 6, cards: 1, tgt: 'each', isNew: true,
      text: '+1 card. Each other player loses 2 enlightenment points. Gain 1 for each player who lost any.' },

    // ===== Karma and Balance =====
    { key: 'yin-and-yang', name: 'Yin and Yang', type: 'L', cost: 3, cards: 1, actions: 1, bal: { coin: 2 },
      text: '+1 card. +1 Claim. Balance: +2 Insight.' },
    { key: 'middle-way', name: 'The Middle Way', type: 'L', cost: 4, coin: 2, bal: { pts: 3 },
      text: '+2 Insight. Balance: gain 3 enlightenment points.' },
    { key: 'good-karma', name: 'Good Karma', type: 'L', cost: 3, cards: 1, karma: 2,
      text: '+1 card. Gain 2 Karma.' },
    { key: 'wu-wei', name: 'Wu Wei', type: 'L', cost: 4, pts: 3, stop: true,
      text: 'Gain 3 enlightenment points. You cannot make any more Claims this turn.' },
    { key: 'satori', name: 'Satori', type: 'L', cost: 7, pts: 4,
      text: 'Gain 4 enlightenment points. If you had Karma at the start of this turn, gain 2 more.' },
    { key: 'the-tao', name: 'The Tao', type: 'L', cost: 4, cards: 2, bal: { actions: 2 },
      text: '+2 cards. Balance: +2 Claims.' },
    { key: 'middle-ground', name: 'Middle Ground', type: 'F', cost: 4, coin: 1, tgt: 'one',
      text: '+1 Insight. If target player has more points than you, they lose 2 and you gain 2.' },
    { key: 'appeal-to-tradition', name: 'Appeal to Tradition', type: 'F', cost: 3, coin: 2, tgt: 'one',
      text: '+2 Insight. Target player puts the worst card in their discard pile on top of their draw pile.' },
    { key: 'gamblers-fallacy', name: "Gambler's Fallacy", type: 'F', cost: 2, coin: 1, actions: 1, karma: 1, tgt: 'one',
      text: "+1 Insight. +1 Claim. Gain 1 Karma. Target player reveals the top card of their draw pile and discards it if it costs 3 or more." },
    { key: 'appeal-to-nature', name: 'Appeal to Nature', type: 'F', cost: 4, coin: 2, bal: { each: true },
      text: '+2 Insight. Balance: each other player discards a random card.' },

    // ===== More Lasting cards =====
    { key: 'will-to-power', name: 'Will to Power', type: 'L', cost: 6, last: { pts: 4 },
      text: 'Lasting: at the start of your next turn, gain 4 enlightenment points.' },
    { key: 'utilitarian-calculus', name: 'Utilitarian Calculus', type: 'L', cost: 5, actions: 2,
      text: '+2 Claims. Gain 1 enlightenment point for each different Logic or Fallacy card you have played this turn (up to 3).' },
    { key: 'historical-materialism', name: 'Historical Materialism', type: 'L', cost: 5, coin: 2, actions: 1, last: { coin: 2, cards: 1 },
      text: '+2 Insight. +1 Claim. Lasting: at the start of your next turn, +2 Insight and +1 card.' },
    { key: 'zeitgeist', name: 'Zeitgeist', type: 'L', cost: 5, cards: 1, last: { actions: 1, pts: 3 },
      text: '+1 card. Lasting: at the start of your next turn, gain 3 enlightenment points and +1 Claim.' },
    { key: 'positivism', name: 'Positivism', type: 'L', cost: 4, actions: 1,
      text: '+1 Claim. Reveal the top 3 cards of your draw pile. Put the Insight cards in your hand and discard the rest.' },
    { key: 'eternal-recurrence', name: 'Eternal Recurrence', type: 'L', cost: 5, coin: 1, actions: 1, last: { coin: 1, actions: 1 },
      text: '+1 Insight. +1 Claim. Lasting: at the start of your next turn, +1 Insight and +1 Claim.' },
    { key: 'genetic-fallacy', name: 'Genetic Fallacy', type: 'F', cost: 4, coin: 2, tgt: 'one',
      text: '+2 Insight. The top card of target player\'s discard pile leaves the game.' },
    { key: 'appeal-to-novelty', name: 'Appeal to Novelty', type: 'F', cost: 3, coin: 2, last: { each: true },
      text: '+2 Insight. Lasting: at the start of your next turn, each other player discards a random card.' },
    { key: 'moving-the-goalposts', name: 'Moving the Goalposts', type: 'F', cost: 5, tgt: 'one', last: { hit: 1, pts: 2 },
      text: 'Target player loses 1 enlightenment point. Lasting: at the start of your next turn, they lose 1 more and you gain 2.' },
    { key: 'survivorship-bias', name: 'Survivorship Bias', type: 'F', cost: 4, cards: 1, coin: 1, tgt: 'one',
      text: '+1 card. +1 Insight. Target player discards the most valuable card in their hand.' },
  ];
  CARDS.push(
    // ===== Hypatia and Mary Wollstonecraft =====
    { key: 'astrolabe', name: 'The Astrolabe', type: 'L', cost: 4, actions: 1, isNew: true,
      text: '+1 Claim. Reveal the top 2 cards of your draw pile. Put Logic and Fallacy cards into your hand, remove any Doubt from the game and discard the rest.' },
    { key: 'vindication', name: 'A Vindication', type: 'L', cost: 5, pts: 2, isNew: true,
      text: 'Gain 2 enlightenment points. If you are not in the lead, also +1 card and +1 Claim.' },
    { key: 'argument-from-ignorance', name: 'Argument from Ignorance', type: 'F', cost: 3, coin: 2, tgt: 'one', isNew: true,
      text: '+2 Insight. Target player cannot play Logic cards on their next turn.' },
    { key: 'appeal-to-authority', name: 'Appeal to Authority', type: 'F', cost: 4, coin: 2, tgt: 'one', isNew: true,
      text: '+2 Insight. If target player has a philosopher on their Stage, they lose 3 enlightenment points.' },
  );
  CARDS.forEach(c => { if (!c.pack) c.pack = 'base'; });
  const PACKS = [
    { key: 'base', name: 'Philosofights', blurb: 'Every Logic and Fallacy card and every philosopher.' },
  ];
  // Words with a rule of their own, shown in the rules and on hover.
  const KEYWORDS = {
    Claim: 'You start each turn with 1 Claim. Playing a Logic or Fallacy card uses 1 Claim. +1 Claim lets you play one more card this turn.',
    Karma: 'Whenever another player\'s card hits you, you gain 1 Karma, at most 1 between one of your turns and the next (the karmic wheel turns once a round). You can spend it on your next turn only: each Karma adds 1 Insight to a buy, or, once a turn, take a card from the Agora without using a buy by paying half its price in Karma (rounded up). Unspent Karma is lost at the end of that turn.',
    Balance: 'Order matters: a Balance bonus happens only if this card is played after a card of the other type this turn (a Logic card after a Fallacy, or a Fallacy card after a Logic). Played first, it gets no bonus.',
    Lasting: 'A Lasting card stays out after your turn and does its Lasting effect at the start of your next turn, then it is discarded. Some Lasting cards also do something when played; others act only at the start of your next turn.',
  };
  const K = {}; CARDS.forEach((c, i) => { K[c.key.replace(/-/g, '_').toUpperCase()] = i; });
  // K.INSIGHT_1, K.DOUBT, K.OCCAMS_RAZOR, K.SOCRATIC_METHOD, K.LAW_OF_THOUGHT, ...
  const isAction = k => CARDS[k].type === 'L' || CARDS[k].type === 'F';
  const KINGDOM = CARDS.map((c, i) => i).filter(isAction);
  const kwOf = c => [c.karma || /Karma/.test(c.text) ? 'Karma' : '', c.bal ? 'Balance' : '', c.last ? 'Lasting' : ''].filter(Boolean);

  const PHILS = [
    { key: 'aristotle', name: 'Aristotle', cost: 8, power: 'Father of Logic',
      text: 'Each turn, +1 Claim that can only be used for a Logic card.' },
    { key: 'karl-marx', name: 'Karl Marx', cost: 6, power: 'A Specter Haunting Europe',
      text: 'Once a turn, ask a player for a card type (Logic, Fallacy or Insight). If they have one, they give it to you.' },
    { key: 'marcus-aurelius', name: 'Marcus Aurelius', cost: 7, power: 'Power Over Your Mind',
      text: '3 times a game counter any card targeted at you.' },
    { key: 'sigmund-freud', name: 'Sigmund Freud', cost: 3, power: 'Father of Psychoanalysis',
      text: "When you draw your next hand, you may also take the top card of another player's discard pile as a 6th card. If you do, gain 1 Karma." },
    { key: 'sun-tzu', name: 'Sun Tzu', cost: 2, power: 'The Art of War',
      text: 'Cards that contain "target" may use their effect twice, and give you +1 card.' },
    { key: 'laozi', name: 'Laozi', cost: 6, power: 'The Way That Can Be Told',
      text: 'Your Balance bonuses happen after any earlier played card, of any type. The first time you play a second card each turn, gain 2 points and +1 Insight.' },
    { key: 'confucius', name: 'Confucius', cost: 7, power: 'The Rites',
      text: 'You can gain up to 2 Karma a round from hits. At the start of your turn, gain 1 enlightenment point for each Karma you have.' },
    { key: 'zhuangzi', name: 'Zhuangzi', cost: 6, power: 'The Butterfly Dream',
      text: "Whenever another player's card hits you, gain 2 Karma instead of 1 (up to 2 a round). At the start of your turn, your Karma doubles, and if you have any, draw 1 card." },
    { key: 'nietzsche', name: 'Friedrich Nietzsche', cost: 6, power: 'Eternal Return',
      text: 'When your Lasting cards take effect at the start of your turn, each one also gives +1 card, +1 Insight and 2 enlightenment points.' },
    { key: 'hypatia', name: 'Hypatia', cost: 6, power: 'The Teacher of Alexandria',
      text: 'At the start of your turn, remove each Doubt in your hand from the game, then +1 card. Whenever you play a Logic card, +1 Insight.' },
    { key: 'mill', name: 'John Stuart Mill', cost: 6, power: 'The Greatest Happiness',
      text: 'At the end of your turn, if you played 2 or more different Logic or Fallacy cards, gain 1 point for each different one (up to 3).' },
    { key: 'wollstonecraft', name: 'Mary Wollstonecraft', cost: 7, power: 'A Vindication of the Rights of Woman',
      text: 'At the start of your turn, if you are not in the lead, +1 Claim. If you have the fewest points (or tie for fewest), also +1 Insight.' },
  ];
  PHILS.forEach(p => { if (!p.pack) p.pack = 'base'; });
  const P = { ARISTOTLE: 0, MARX: 1, MARCUS: 2, FREUD: 3, SUNTZU: 4, LAOZI: 5, CONFUCIUS: 6, ZHUANGZI: 7, NIETZSCHE: 8, HYPATIA: 9, MILL: 10, WOLLSTONECRAFT: 11 };

  // The Agora: a set of cards is chosen for the game; one listing of each is shuffled into the
  // Agora deck and ROW of them lie face up for sale. Prices drift: up when bought, down while ignored.
  const TUNE = {
    row: 6,          // cards face up in the Agora
    setSize: 10,     // Logic and Fallacy cards chosen for a game
    up: 1,           // price rise each time a card is bought
    down: 0.5,       // price fall per round for each card left unbought in the Agora
    firstKarma: 0,   // Karma for players who go later in the first round (evens out seat order)
    lo: -2, hi: 3,   // how far a price may drift from the printed cost
    rotate: 'turn',  // 'turn': the oldest card leaves after every turn; 'round': after every round
    fresh: false,    // true: a newly dealt card can't be bought until the next turn
    copies: 3,
    karmaRound: 1,   // the karmic wheel: at most this much Karma from hits between your turns (Zhuangzi: 2)
    karma: 'spend',  // 'spend': Insight or half-price taking next turn; 'insight': 1 Insight each next turn; 'off': no Karma from hits       // copies of each card in the Agora deck; 'all': the Agora deck is the whole supply
  };

  // Philosopher power sizes (tuned by simulation).
  const BUFF = { sunCards: 1, confPts: 9, wollMode: 1, marxShrink: 0, zhuDouble: 1, niePts: 2, hypTrash: 1, wollBoth: 0, sunCoin: 0, freudExtra: 1, freudCoin: 1, st: 99, laoziPts: 2, laoziCoin: 1, zhuDraw: 1, nieCards: 1, millAll: 2, millCap: 3 };

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // players: [{name, ai}]; opts: {goal, first, costs:{card or phil overrides}}
  function newGame(players, opts, rnd) {
    rnd = rnd || Math.random;
    opts = Object.assign({ goal: 25 }, opts || {});
    const n = players.length;
    if (n < 2 || n > 5) throw new Error('2 to 5 players');
    let packs = (opts.packs || ['base']).filter(k => PACKS.some(x => x.key === k));
    if (!packs.length) packs = ['base'];
    const kingdom = opts.kingdom ? opts.kingdom.slice() : chooseMarket(packs, rnd, opts.setSize);
    const pool = PHILS.map((_, i) => i).filter(i => packs.includes(PHILS[i].pack));
    const pile = [0, 0, 8, 10, 12, 14][n];
    const supply = CARDS.map((c, i) => i === K.INSIGHT_1 ? 60 - 7 * n : i === K.INSIGHT_2 ? 15 + 8 * n : i === K.INSIGHT_3 ? 12 + 8 * n : i === K.DOUBT ? 10 * n : kingdom.includes(i) ? pile : 0);
    const s = {
      v: 3, seq: 0,
      cfg: { goal: opts.goal, venue: opts.venue || 'library', packs },
      kingdom, price: CARDS.map(c => c.cost), agora: { deck: shuffle(kingdom.flatMap(k => Array(TUNE.copies === 'all' ? pile : TUNE.copies).fill(k)), rnd), row: [], out: [], fresh: [] },
      players: players.map(p => ({
        name: String(p.name || 'Player').slice(0, 16), ai: !!p.ai,
        phil: -1, pts: 0, deck: [], hand: [], disc: [], skip: 0, mc: 3, st: BUFF.st, karma: 0, lasting: [],
      })),
      supply, phils: (opts.phils ? opts.phils.slice() : shuffle(pool, rnd).slice(0, n)).sort((a, b) => PHILS[a].cost - PHILS[b].cost),
      trash: [], turn: 0, phase: 'action', act: null, pend: null, winner: -1, log: [], round: 1,
      seed: Math.floor(rnd() * 1e9), fx: [], fxn: 0,
    };
    for (const p of s.players) {
      p.deck = shuffle([0, 0, 0, 0, 0, 0, 0, 3, 3, 3], rnd);
      draw(s, p, 5, rnd);
    }
    refill(s, rnd);
    s.agora.fresh = [];
    s.first = opts.first != null ? opts.first : Math.floor(rnd() * n);
    s.turn = s.first;
    if (TUNE.firstKarma) s.players[s.first].karma += TUNE.firstKarma;
    log(s, `${s.players[s.turn].name} goes first.`);
    startTurn(s, rnd);
    return s;
  }

  // Up to 8 Logic and 8 Fallacy piles, taken in turn from each chosen pack so every pack shows up.
  function chooseMarket(packs, rnd, size) {
    const out = [];
    const per = { L: Math.ceil((size || TUNE.setSize) / 2), F: Math.floor((size || TUNE.setSize) / 2) };
    for (const t of ['L', 'F']) {
      const lists = packs.map(pk => shuffle(KINGDOM.filter(k => CARDS[k].type === t && CARDS[k].pack === pk), rnd));
      const got = [];
      // Occam's Razor, the plainest way to score, is always on sale when the base cards are in play.
      if (t === 'L' && packs.includes('base')) { const l = lists[packs.indexOf('base')]; l.splice(l.indexOf(K.OCCAMS_RAZOR), 1); got.push(K.OCCAMS_RAZOR); }
      for (let r = 0; got.length < per[t] && lists.some(l => l.length); r++) {
        for (const l of lists) if (l.length && got.length < per[t]) got.push(l.shift());
      }
      out.push(...got);
    }
    return out.sort((a, b) => a - b);
  }

  // Deal Agora cards until the row is full, reshuffling the cards that left once the deck runs out.
  function refill(s, rnd) {
    const A = s.agora;
    while (A.row.length < TUNE.row) {
      if (!A.deck.length) {
        if (!A.out.length) break;
        A.deck = shuffle(A.out, rnd || Math.random); A.out = [];
        fx(s, { t: 'agoraShuffle' });
      }
      const k = A.deck.pop();
      if (s.supply[k] < 1) continue;
      A.row.push(k);
      if (TUNE.fresh) A.fresh.push(k);
    }
  }
  function leaveRow(s, k, bought) {
    const A = s.agora, i = A.row.indexOf(k);
    if (i < 0) return;
    A.row.splice(i, 1);
    if (bought && TUNE.copies === 'all') return; // that copy is now in someone's deck
    if (s.supply[k] > 0) A.out.push(k);
  }
  const base = k => CARDS[k].cost;
  const priceOf = (s, k) => s.price && s.kingdom.includes(k) ? Math.max(1, Math.round(s.price[k])) : CARDS[k].cost;
  const forSale = (s, k) => CARDS[k].type === 'I' || (s.agora.row.includes(k) && !(TUNE.fresh && s.agora.fresh.includes(k)));
  // The Agora turns: unbought cards get cheaper and the longest-waiting card leaves.
  function turnAgora(s, rnd) {
    const A = s.agora;
    const d = TUNE.rotate === 'turn' ? TUNE.down / s.players.length : TUNE.down;
    for (const k of A.row) s.price[k] = Math.max(base(k) + TUNE.lo, s.price[k] - d);
    if (A.row.length) { const k = A.row[0]; leaveRow(s, k); fx(s, { t: 'agoraOut', k }); }
    refill(s, rnd);
  }

  function log(s, msg) {
    s.log.push(msg);
    if (s.log.length > 40) s.log.splice(0, s.log.length - 40);
  }

  // Events for the screen to animate: {id, t, p, ...}. Only the latest few are kept.
  function fx(s, e) {
    if (!s.fx) return;
    e.id = ++s.fxn;
    s.fx.push(e);
    if (s.fx.length > 16) s.fx.splice(0, s.fx.length - 16);
  }

  function draw(s, p, n, rnd) {
    let got = 0;
    const pi = s.players.indexOf(p);
    for (let i = 0; i < n; i++) {
      if (!p.deck.length) {
        if (!p.disc.length) break;
        p.deck = shuffle(p.disc, rnd || Math.random);
        p.disc = [];
        fx(s, { t: 'shuffle', p: pi });
      }
      p.hand.push(p.deck.pop());
      got++;
    }
    if (got) fx(s, { t: 'draw', p: pi, n: got });
    return got;
  }

  function startTurn(s, rnd) {
    const p = s.players[s.turn];
    s.act = { actions: 1, ari: false, buys: 1, coin: 0, played: [], plays: [], marx: false,
      L: 0, F: 0, bal: false, last: [], freud: null, karma: 0, debt: false };
    s.phase = 'action';
    fx(s, { t: 'turn', p: s.turn });
    if (p.skip > 0) {
      fx(s, { t: 'skip', p: s.turn });
      p.skip--;
      log(s, `${p.name} loses this turn (Begging the Question).`);
      cleanup(s, rnd);
      return;
    }
    p.kRound = 0;
    // Karma from last round can be spent this turn only.
    if (p.karma > 0) {
      const k = p.karma; p.karma = 0;
      if (TUNE.karma === 'insight') s.act.coin += k; else s.act.karma = k * (p.phil === P.ZHUANGZI && BUFF.zhuDouble ? 2 : 1);
      s.act.karmaIn = k;
      fx(s, { t: 'karma', p: s.turn, d: -k, ins: 1 });
      log(s, `${p.name} has ${k} Karma to spend this turn.`);
      if (p.phil === P.CONFUCIUS) { const g = Math.min(BUFF.confPts, k); log(s, `${p.name} gains ${g} point${g === 1 ? '' : 's'} (Confucius).`); gain(s, s.turn, g); if (s.phase === 'over') return; }
      if (p.phil === P.ZHUANGZI && BUFF.zhuDraw) { draw(s, p, BUFF.zhuDraw, rnd); log(s, `${p.name} draws ${BUFF.zhuDraw} (Zhuangzi).`); }
    }
    if (p.noLogic) { s.act.noLogic = true; p.noLogic = 0; log(s, `${p.name} cannot play Logic cards this turn (Argument from Ignorance).`); }
    if (p.phil === P.HYPATIA) {
      if (BUFF.hypTrash) { const n = p.hand.filter(k => k === K.DOUBT).length; if (n) { p.hand = p.hand.filter(k => k !== K.DOUBT); s.trash.push(...Array(n).fill(K.DOUBT)); fx(s, { t: 'trash', p: s.turn, n }); log(s, `${p.name} removes ${n} Doubt from the game (Hypatia).`); } }
      draw(s, p, 1, rnd); log(s, `${p.name} draws 1 card (Hypatia).`);
    }
    if (p.phil === P.WOLLSTONECRAFT && !leads(s, s.turn)) {
      const last = s.players.every(q => q.pts >= p.pts);
      if (BUFF.wollMode === 1) { s.act.actions++; if (last) s.act.coin++; }
      else { s.act.coin++; if (last || BUFF.wollBoth) s.act.actions++; }
      log(s, `${p.name} gains 1 Insight${last ? ' and 1 Claim' : ''} (Wollstonecraft).`);
    }
    // Lasting cards from last turn do their second half now, then join this turn's played cards.
    const lasting = p.lasting; p.lasting = [];
    for (const e of lasting) {
      if (s.phase === 'over') return;
      s.act.played.push(e.k);
      const c = CARDS[e.e], l = c.last;
      fx(s, { t: 'lasting', p: s.turn, k: e.k });
      log(s, `${p.name}'s ${CARDS[e.k].name} lasts into this turn.`);
      if (l.coin) s.act.coin += l.coin;
      if (l.actions) s.act.actions += l.actions;
      if (l.cards) draw(s, p, l.cards, rnd);
      if (l.pts) gain(s, s.turn, l.pts);
      if (l.hit && e.t != null && e.ok) { hurtBy(s, s.turn, e.t); log(s, `${s.players[e.t].name} loses ${lose(s, e.t, l.hit)} more points.`); }
      if (l.each) for (const o of opponents(s, s.turn)) { hurtBy(s, s.turn, o); discardRandom(s, o, 1, rnd); }
      if (l.down) for (const o of opponents(s, s.turn)) {
        const tp = s.players[o]; if (tp.hand.length <= l.down) continue;
        hurtBy(s, s.turn, o);
        const keep = tp.hand.slice().sort((x, y) => worth(y) - worth(x)), out = keep.splice(l.down);
        tp.hand = keep; tp.disc.push(...out); fx(s, { t: 'disc', p: o, n: out.length, hit: 1 });
        log(s, `${tp.name} discards down to ${l.down} cards.`);
      }
      if (p.phil === P.NIETZSCHE) { if (BUFF.nieCards) draw(s, p, BUFF.nieCards, rnd); s.act.coin += 1; log(s, `${p.name} gains 1 card, 1 Insight and 2 points (Nietzsche).`); gain(s, s.turn, BUFF.niePts); if (s.phase === 'over') return; }
    }
    if (s.phase === 'over') return;
    if (!hasActionChoice(s, s.turn)) enterBuy(s);
  }

  function hurtBy(s, by, t) {
    const tp = s.players[t];
    if (by === t) return;
    if (TUNE.karma === 'off') return;
    if (TUNE.karmaCap && s.act) { s.act.kHit = s.act.kHit || {}; if (s.act.kHit[t]) return; s.act.kHit[t] = 1; }
    const lead = tp.pts >= Math.max(...s.players.map(x => x.pts)) && tp.pts > 0;
    let n = tp.phil === P.ZHUANGZI ? 2 : 1;
    if (TUNE.karmaLeader && lead) {
      if (TUNE.karmaLeader !== 'pass') return;
      const low = Math.min(...s.players.map(x => x.pts)), li = s.players.findIndex((x, i) => x.pts === low && i !== by);
      if (li < 0 || li === t) return;
      s.players[li].karma += 1; fx(s, { t: 'karma', p: li, d: 1 }); return;
    }
    if (TUNE.karmaRound) { n = Math.min(n, TUNE.karmaRound * (tp.phil === P.ZHUANGZI || (tp.phil === P.CONFUCIUS && BUFF.confPts > 2) ? 2 : 1) - (tp.kRound || 0)); if (n <= 0) return; tp.kRound = (tp.kRound || 0) + n; }
    if (TUNE.karmaHold) { n = Math.min(n, TUNE.karmaHold - tp.karma); if (n <= 0) return; }
    tp.karma += n; fx(s, { t: 'karma', p: t, d: n });
  }

  function discardRandom(s, t, n, rnd) {
    const tp = s.players[t];
    const out = [];
    for (let i = 0; i < n && tp.hand.length; i++) out.push(tp.hand.splice(Math.floor(rnd() * tp.hand.length), 1)[0]);
    tp.disc.push(...out);
    if (out.length) fx(s, { t: 'disc', p: t, n: out.length, hit: 1 });
    log(s, out.length ? `${tp.name} discards ${out.map(k => CARDS[k].name).join(' and ')}.` : `${tp.name} has no card to discard.`);
    return out.length;
  }

  // The top card of a draw pile, shuffling the discard pile in if needed.
  function takeTop(s, p, rnd) {
    if (!p.deck.length) {
      if (!p.disc.length) return null;
      p.deck = shuffle(p.disc, rnd || Math.random); p.disc = [];
      fx(s, { t: 'shuffle', p: s.players.indexOf(p) });
    }
    return p.deck.pop();
  }

  // Whose discard pile Freud will take from at the end of this turn (-1: none).
  function freudSource(s, pi) {
    const p = s.players[pi];
    if (p.phil !== P.FREUD) return -1;
    const ch = s.act && s.act.freud;
    if (ch === -1) return -1;
    if (ch != null && ch >= 0) return s.players[ch].disc.length ? ch : -1;
    let best = -1, bv = 2.5;
    for (const o of freudTargets(s, pi)) {
      const k = s.players[o].disc[s.players[o].disc.length - 1];
      if (worth(k) > bv) { bv = worth(k); best = o; }
    }
    return best;
  }

  function cleanup(s, rnd) {
    const p = s.players[s.turn];
    const a = s.act;
    // Mill: points for variety
    if (p.phil === P.MILL && a.plays.length) {
      const dif = new Set(a.plays).size;
      const g = Math.min(BUFF.millCap, BUFF.millAll === 2 ? (dif >= 2 ? dif : 0) : dif - (BUFF.millAll ? 0 : 1));
      if (g > 0) { log(s, `${p.name} gains ${g} point${g === 1 ? '' : 's'} (Mill).`); gain(s, s.turn, g); if (s.phase === 'over') return; }
    }
    for (const e of a.last) { a.played.splice(a.played.indexOf(e.k), 1); p.lasting.push(e); }
    fx(s, { t: 'clean', p: s.turn, n: a.played.length + p.hand.length });
    p.disc.push(...a.played, ...p.hand);
    p.hand = [];
    let size = a.marx && BUFF.marxShrink ? 4 : 5;
    const fs = freudSource(s, s.turn);
    if (fs >= 0) {
      const o = s.players[fs], k = o.disc.pop();
      p.hand.push(k);
      fx(s, { t: 'take', p: s.turn, from: fs, k });
      log(s, `${p.name} draws ${CARDS[k].name} from ${o.name}'s discard pile (Freud).`);
      if (!BUFF.freudExtra) size--;
      if (BUFF.freudCoin) { p.karma += BUFF.freudCoin; fx(s, { t: 'karma', p: s.turn, d: BUFF.freudCoin }); }
    }
    draw(s, p, size, rnd);
    if (s.phase === 'over') return;
    s.turn = (s.turn + 1) % s.players.length;
    s.agora.fresh = [];
    if (TUNE.rotate === 'turn') turnAgora(s, rnd);
    if (s.turn === s.first) { s.round++; if (TUNE.rotate === 'round') turnAgora(s, rnd); }
    startTurn(s, rnd);
  }

  // Can this card be played now, and which slot would it use?
  function slotFor(s, pi, k) {
    if (s.phase !== 'action' || !isAction(k)) return null;
    const p = s.players[pi];
    if (s.act.stop) return null;
    if (CARDS[k].type === 'L' && s.act.noLogic) return null;
    if (CARDS[k].type === 'L' && p.phil === P.ARISTOTLE && !s.act.ari) return 'ari';
    return s.act.actions > 0 ? 'action' : null;
  }

  function freudTargets(s, pi) {
    return s.players.map((_, i) => i).filter(i => i !== pi && s.players[i].disc.length);
  }

  function hasActionChoice(s, pi) {
    const p = s.players[pi];
    if (p.hand.some(k => slotFor(s, pi, k))) return true;
    if (p.phil === P.MARX && !s.act.marx) return true;
    return false;
  }

  function enterBuy(s) {
    const p = s.players[s.turn];
    s.phase = 'buy';
  }
  // Insight cards stay in your hand until you pay; then the ones used go to the Forum and are discarded with it.
  const handCoin = (s, pi) => s.players[pi].hand.reduce((a, k) => a + (CARDS[k].type === 'I' ? CARDS[k].coin : 0), 0);
  const canPay = (s, pi, price) => s.act.coin + handCoin(s, pi) + s.act.karma >= price;
  // Pay: Insight already gained this turn first, then the Insight cards that waste least, then Karma.
  function pay(s, pi, price) {
    const p = s.players[pi];
    const fromCoin = Math.min(s.act.coin, price);
    s.act.coin -= fromCoin;
    let need = price - fromCoin, cardsUsed = 0;
    if (need > 0) {
      const ins = p.hand.map((k, i) => CARDS[k].type === 'I' ? i : -1).filter(i => i >= 0).slice(0, 14);
      let best = null, bestWaste = 1e9, bestN = 99;
      const karma = s.act.karma;
      for (let m = 1; m < 1 << ins.length; m++) {
        let v = 0, n = 0;
        for (let b = 0; b < ins.length; b++) if (m >> b & 1) { v += CARDS[p.hand[ins[b]]].coin; n++; }
        const short = Math.max(0, need - v);
        if (short > karma) continue;
        // prefer covering with cards (Karma only for what cards cannot cover), then least waste, then fewest cards
        const waste = short * 100 + Math.max(0, v - need);
        if (waste < bestWaste || (waste === bestWaste && n < bestN)) { best = m; bestWaste = waste; bestN = n; }
      }
      if (best != null) {
        const idx = ins.filter((_, b) => best >> b & 1);
        let v = 0;
        for (const i of idx) v += CARDS[p.hand[i]].coin;
        fx(s, { t: 'coins', p: pi, idx });
        for (const i of [...idx].sort((a, b) => b - a)) s.act.played.push(p.hand.splice(i, 1)[0]);
        cardsUsed = Math.min(v, need);
        s.act.coin += Math.max(0, v - need);
        need -= cardsUsed;
      }
    }
    s.act.karma -= need;
    return { fromCoin: fromCoin + cardsUsed, karma: need };
  }

  // Karma: half price, rounded up, for one Agora card a turn without using a buy.
  const debtCost = (s, k) => Math.ceil(priceOf(s, k) / 2);
  const canDebt = (s, k) => !s.act.debt && s.act.karma > 0 && s.kingdom.includes(k) && s.agora.row.includes(k) && forSale(s, k) && s.supply[k] > 0 && debtCost(s, k) <= s.act.karma;
  const anyDebt = s => !s.act.debt && s.act.karma > 0 && s.agora.row.some(k => canDebt(s, k));
  const contemplateCard = s => s.agora.row.find(k => s.supply[k] > 0 && forSale(s, k));
  // Take a card from the Agora into a player's discard pile (bought, taken with Karma or contemplated).
  function takeFromAgora(s, pi, k, rnd) {
    const p = s.players[pi];
    s.supply[k]--;
    p.disc.push(k);
    fx(s, { t: 'buy', p: pi, k });
    s.price[k] = Math.min(base(k) + TUNE.hi, s.price[k] + TUNE.up);
    leaveRow(s, k, true);
    refill(s, rnd);
  }
  // A turn ends by itself once nothing is left to spend.
  const doneBuying = s => s.act.buys < 1 && !anyDebt(s);

  const leads = (s, pi) => s.players.every((q, i) => i === pi || q.pts < s.players[pi].pts);
  const opponents = (s, pi) => s.players.map((_, i) => i).filter(i => i !== pi);

  // Effect kind a play would use (False Equivalence copies another hand card).
  function effectOf(s, pi, a) {
    const p = s.players[pi];
    const k = p.hand[a.i];
    if (k !== K.FALSE_EQUIVALENCE) return k;
    if (a.copy == null || a.copy === a.i) return -1;
    const c = p.hand[a.copy];
    return c != null && isAction(c) && c !== K.FALSE_EQUIVALENCE ? c : -1;
  }

  function canDouble(s, pi, eff) {
    const p = s.players[pi];
    return p.phil === P.SUNTZU && p.st > 0 && eff >= 0 && CARDS[eff].tgt === 'one';
  }

  const costOf = k => CARDS[k].cost;
  const piles = s => s.supply.filter((n, k) => n === 0 && (s.kingdom.includes(k) || CARDS[k].type === 'I')).length;
  const pilesToEnd = s => s.players.length >= 4 ? 4 : 3;

  // Returns an error string, or null if the action is legal.
  function check(s, pi, a) {
    if (!a || typeof a !== 'object') return 'No action';
    if (s.phase === 'over') return 'The game is over';
    const p = s.players[pi];
    if (!p) return 'No such player';
    if (a.t === 'counter') return s.phase === 'counter' && s.pend && s.pend.q[0] === pi ? null : 'Nothing to counter';
    if (pi !== s.turn || s.phase === 'counter') return 'Not your turn';
    switch (a.t) {
      case 'play': {
        const k = p.hand[a.i];
        if (k == null) return 'That card is not in your hand';
        if (!isAction(k)) return 'Only Logic and Fallacy cards are played';
        if (!slotFor(s, pi, k)) return s.phase === 'action' ? 'You have no Claims left' : 'You are buying now';
        const eff = effectOf(s, pi, a);
        if (eff < 0) return 'Choose a Logic or Fallacy card in your hand to copy';
        const c = CARDS[eff];
        if (c.tgt === 'one' && !opponents(s, pi).includes(a.target)) return 'Choose a target player';
        if (c.sel) {
          const sel = a.sel || [];
          if (!Array.isArray(sel) || sel.length > c.max) return `Choose at most ${c.max} cards`;
          if (new Set(sel).size !== sel.length) return 'Duplicate card';
          for (const j of sel) if (p.hand[j] == null || j === a.i || j === a.copy) return 'Choose other cards in your hand';
        }
        if (a.dbl && !canDouble(s, pi, eff)) return 'Sun Tzu cannot double this';
        return null;
      }
      case 'freud':
        if (p.phil !== P.FREUD) return 'You do not have Freud';
        return a.who === -1 || freudTargets(s, pi).includes(a.who) ? null : 'Choose a player with a discard pile';
        return p.deck.length || p.disc.length ? null : 'You have no cards to draw';
      case 'marx':
        if (s.phase !== 'action') return 'Only before buying';
        if (p.phil !== P.MARX || s.act.marx) return 'Marx cannot do that now';
        if (!opponents(s, pi).includes(a.who)) return 'Choose another player';
        return ['L', 'F', 'I'].includes(a.type) ? null : 'Choose a card type';
      case 'buyPhase':
        return s.phase === 'action' ? null : 'Already buying';
      case 'buy': {
        if (s.phase === 'action') return null; // moves to buying first
        if (s.phase !== 'buy' || s.act.buys < 1) return 'No buys left';
        if (a.phil != null) {
          if (!s.phils.includes(a.phil)) return 'That philosopher is not for sale';
          if (p.phil >= 0) return 'You already have a philosopher on your Stage';
          return canPay(s, pi, PHILS[a.phil].cost) ? null : 'Not enough Insight';
        }
        if (!CARDS[a.card] || a.card === K.DOUBT) return 'Not for sale';
        if (s.supply[a.card] < 1) return 'That pile is empty';
        if (CARDS[a.card].type !== 'I' && !s.agora.row.includes(a.card)) return 'That card is not in the Agora right now';
        if (!forSale(s, a.card)) return 'That card just arrived; it can be bought from next turn';
        return canPay(s, pi, priceOf(s, a.card)) ? null : 'Not enough Insight';
      }
      case 'debt':
        if (s.phase !== 'action' && s.phase !== 'buy') return 'Not now';
        return check(s, pi, { t: 'debtOk', card: a.card });
      case 'debtOk':
        if (s.act.debt) return 'You already used Karma to take a card this turn';
        if (!s.act.karma) return 'You have no Karma';
        if (!CARDS[a.card] || !s.kingdom.includes(a.card) || !s.agora.row.includes(a.card)) return 'That card is not in the Agora right now';
        if (s.supply[a.card] < 1) return 'That pile is empty';
        if (!forSale(s, a.card)) return 'That card just arrived';
        return debtCost(s, a.card) <= s.act.karma ? null : `That needs ${debtCost(s, a.card)} Karma`;
      case 'contemplate':
        if (s.phase !== 'action' && s.phase !== 'buy') return 'Not now';
        if (s.act.buys < 1) return 'No buys left';
        return contemplateCard(s) != null ? null : 'Nothing to contemplate';
      case 'end':
        return null;
    }
    return 'Unknown action';
  }

  function act(s, pi, a, rnd) {
    rnd = rnd || Math.random;
    let err = check(s, pi, a);
    if (err) return err;
    if ((a.t === 'buy' || a.t === 'debt' || a.t === 'contemplate') && s.phase === 'action') {
      enterBuy(s);
      err = check(s, pi, a);
      if (err) return err;
    }
    s.seq++;
    const p = s.players[pi];
    switch (a.t) {
      case 'play': return play(s, pi, a, rnd), null;
      case 'freud':
        s.act.freud = a.who;
        return null;
      case 'marx': {
        const o = s.players[a.who];
        const tn = { L: 'Logic', F: 'Fallacy', I: 'Insight' }[a.type];
        s.act.marx = true;
        const have = o.hand.map((k, j) => j).filter(j => CARDS[o.hand[j]].type === a.type);
        if (have.length) {
          const j = have[Math.floor(rnd() * have.length)];
          p.hand.push(o.hand.splice(j, 1)[0]);
          fx(s, { t: 'give', p: pi, from: a.who });
          log(s, `${p.name} asks ${o.name} for ${tn} and gets one (Marx).`);
        } else log(s, `${p.name} asks ${o.name} for ${tn}; they have none (Marx).`);
        afterAction(s, rnd);
        return null;
      }
      case 'buyPhase':
        enterBuy(s);
        return null;
      case 'buy': {
        s.act.buys--;
        const price = a.phil != null ? PHILS[a.phil].cost : priceOf(s, a.card);
        const paid = pay(s, pi, price);
        if (a.phil != null) {
          p.phil = a.phil;
          fx(s, { t: 'phil', p: pi, ph: a.phil });
          s.phils.splice(s.phils.indexOf(a.phil), 1);
          log(s, `${p.name} brings ${PHILS[a.phil].name} onto the Stage.`);
        } else {
          log(s, `${p.name} buys ${CARDS[a.card].name} for ${price}${paid.karma ? ` (${paid.karma} of it Karma)` : ''}.`);
          if (s.kingdom.includes(a.card)) takeFromAgora(s, pi, a.card, rnd);
          else { s.supply[a.card]--; p.disc.push(a.card); fx(s, { t: 'buy', p: pi, k: a.card }); }
        }
        if (piles(s) >= pilesToEnd(s)) return endByPiles(s), null;
        if (doneBuying(s)) cleanup(s, rnd);
        return null;
      }
      case 'debt': {
        const cost = debtCost(s, a.card);
        s.act.karma -= cost; s.act.debt = true;
        log(s, `${p.name} spends ${cost} Karma to take ${CARDS[a.card].name}.`);
        takeFromAgora(s, pi, a.card, rnd);
        if (piles(s) >= pilesToEnd(s)) return endByPiles(s), null;
        if (doneBuying(s)) cleanup(s, rnd);
        return null;
      }
      case 'contemplate': {
        const k = contemplateCard(s);
        s.act.buys--;
        log(s, `${p.name} contemplates and takes ${CARDS[k].name}, the oldest card in the Agora, for free.`);
        takeFromAgora(s, pi, k, rnd);
        if (piles(s) >= pilesToEnd(s)) return endByPiles(s), null;
        if (doneBuying(s)) cleanup(s, rnd);
        return null;
      }
      case 'end':
        if (s.phase === 'action') enterBuy(s);
        log(s, `${p.name} ends the turn.`);
        cleanup(s, rnd);
        return null;
      case 'counter': {
        const pd = s.pend;
        const t = pd.q.shift();
        const tp = s.players[t];
        if (a.yes) {
          tp.mc--;
          fx(s, { t: 'counter', p: t });
          for (const e of s.act.last) if (e.e === pd.eff && e.t === t) e.ok = false;
          log(s, `${tp.name} counters ${pd.label} with Marcus Aurelius (${tp.mc} left).`);
        } else applyTarget(s, pd, t, rnd);
        if (s.phase === 'over') { s.pend = null; return null; }
        s.phase = 'action';
        runQueue(s, rnd);
        return null;
      }
    }
  }

  function endByPiles(s) {
    let w = 0;
    s.players.forEach((p, i) => { if (p.pts > s.players[w].pts) w = i; });
    s.phase = 'over'; s.winner = w;
    fx(s, { t: 'win', p: w });
    log(s, `${pilesToEnd(s) === 4 ? 'Four' : 'Three'} piles are empty. ${s.players[w].name} wins with ${s.players[w].pts} points.`);
  }

  function gain(s, pi, n) {
    const p = s.players[pi];
    p.pts += n;
    fx(s, { t: 'pts', p: pi, d: n });
    if (p.pts >= s.cfg.goal && s.phase !== 'over') {
      s.phase = 'over'; s.winner = pi;
      fx(s, { t: 'win', p: pi });
      log(s, `${p.name} reaches enlightenment with ${p.pts} points!`);
    }
  }
  function lose(s, pi, n) {
    const p = s.players[pi];
    const before = p.pts;
    p.pts = Math.max(0, p.pts - n);
    if (before - p.pts) fx(s, { t: 'pts', p: pi, d: p.pts - before });
    return before - p.pts;
  }

  function play(s, pi, a, rnd) {
    const p = s.players[pi];
    const k = p.hand[a.i];
    const eff = effectOf(s, pi, a);
    const c = CARDS[eff];
    const slot = slotFor(s, pi, k);
    if (slot === 'ari') s.act.ari = true; else if (slot === 'action') s.act.actions--;
    if (CARDS[k].claim) s.act.actions += CARDS[k].claim; // the card's own +1 Claim, even when False Equivalence copies another card
    // pick out selected cards before the hand shifts
    const selK = (a.sel || []).slice().sort((x, y) => y - x);
    const chosen = selK.map(j => p.hand[j]);
    const remove = [a.i, ...selK].sort((x, y) => y - x);
    for (const j of remove) p.hand.splice(j, 1);
    s.act.played.push(k);
    s.act.plays.push(k);
    s.act[CARDS[k].type]++;
    if (p.phil === P.HYPATIA && CARDS[k].type === 'L') s.act.coin++;
    if (p.phil === P.SUNTZU && BUFF.sunCoin && eff >= 0 && CARDS[eff].tgt) s.act.coin += BUFF.sunCoin;
    if (p.phil === P.SUNTZU && BUFF.sunCards && eff >= 0 && CARDS[eff].tgt) draw(s, p, BUFF.sunCards, rnd);
    fx(s, { t: 'play', p: pi, k, i: a.i, sel: selK.length });
    const bal = balanced(s, pi);
    if (bal && !s.act.bal) {
      s.act.bal = true;
      if (p.phil === P.LAOZI) { s.act.coin += BUFF.laoziCoin; log(s, `${p.name} finds Balance and gains ${BUFF.laoziPts} point${BUFF.laoziPts === 1 ? '' : 's'}${BUFF.laoziCoin ? ` and ${BUFF.laoziCoin} Insight` : ''} (Laozi).`); gain(s, pi, BUFF.laoziPts); if (s.phase === 'over') return; }
    }
    if (c.last) s.act.last.push({ k, e: eff, t: c.tgt === 'one' ? a.target : null, ok: true });
    const dbl = !!a.dbl;
    if (dbl) p.st--;
    const label = k === K.FALSE_EQUIVALENCE ? `False Equivalence (as ${c.name})` : c.name;
    const tgtName = c.tgt === 'one' ? ` on ${s.players[a.target].name}` : '';
    log(s, `${p.name} plays ${label}${tgtName}${dbl ? ', doubled by Sun Tzu' : ''}.`);
    // effects on yourself
    if (c.cards) draw(s, p, c.cards, rnd);
    if (c.actions) s.act.actions += c.actions;
    if (c.coin) s.act.coin += c.coin;
    if (c.karma) { p.karma += c.karma; fx(s, { t: 'karma', p: pi, d: c.karma }); }
    if (c.bal && bal) {
      const b = c.bal;
      log(s, `Balance: ${p.name} gets the bonus of ${c.name}.`);
      if (b.coin) s.act.coin += b.coin;
      if (b.actions) s.act.actions += b.actions;
      if (b.cards) draw(s, p, b.cards, rnd);
      if (b.pts) gain(s, pi, b.pts);
    }
    if (c.stop) { s.act.stop = true; s.act.actions = 0; }
    if (eff === K.SATORI && s.act.karmaIn) {
      log(s, `${p.name}'s Karma brings 2 more points.`); gain(s, pi, 2);
    } else if (eff === K.UTILITARIAN_CALCULUS) {
      const n = Math.min(3, new Set(s.act.plays.filter(isAction)).size);
      log(s, `${p.name} gains ${n} point${n === 1 ? '' : 's'} from ${n} different card${n === 1 ? '' : 's'}.`);
      gain(s, pi, n);
    } else if (eff === K.ASTROLABE) {
      const seen = [];
      for (let j = 0; j < 2; j++) { const x = takeTop(s, p, rnd); if (x == null) break; seen.push(x); }
      const keep = seen.filter(isAction), gone = seen.filter(x => x === K.DOUBT), out = seen.filter(x => !isAction(x) && x !== K.DOUBT);
      p.hand.push(...keep); p.disc.push(...out); s.trash.push(...gone);
      if (keep.length) fx(s, { t: 'draw', p: pi, n: keep.length });
      if (gone.length) fx(s, { t: 'trash', p: pi, n: gone.length });
      if (out.length) fx(s, { t: 'disc', p: pi, n: out.length });
      log(s, `${p.name} reveals ${seen.map(x => CARDS[x].name).join(', ') || 'nothing'}.`);
    } else if (eff === K.VINDICATION) {
      if (!leads(s, pi)) { draw(s, p, 1, rnd); s.act.actions++; log(s, `${p.name} is not in the lead: +1 card and +1 Claim.`); }
    } else if (eff === K.POSITIVISM) {
      const seen = [];
      for (let j = 0; j < 3; j++) { const x = takeTop(s, p, rnd); if (x == null) break; seen.push(x); }
      const keep = seen.filter(x => CARDS[x].type === 'I'), out = seen.filter(x => CARDS[x].type !== 'I');
      p.hand.push(...keep); p.disc.push(...out);
      if (keep.length) fx(s, { t: 'draw', p: pi, n: keep.length });
      if (out.length) fx(s, { t: 'disc', p: pi, n: out.length });
      log(s, `${p.name} reveals ${seen.map(x => CARDS[x].name).join(', ') || 'nothing'} and keeps ${keep.length} Insight.`);
    } else if (eff === K.LAW_OF_THOUGHT) {
      s.trash.push(...chosen);
      if (chosen.length) fx(s, { t: 'trash', p: pi, n: chosen.length });
      const g = Math.min(chosen.length + 2, 10);
      log(s, `${p.name} removes ${chosen.length} card${chosen.length === 1 ? '' : 's'} and gains ${g} points.`);
      gain(s, pi, g);
    } else if (eff === K.TABULA_RASA) {
      s.trash.push(...chosen);
      if (chosen.length) fx(s, { t: 'trash', p: pi, n: chosen.length });
      if (chosen.length) log(s, `${p.name} removes ${chosen.map(x => CARDS[x].name).join(' and ')} from the game.`);
    } else if (eff === K.THOUGHT_EXPERIMENT) {
      p.disc.push(...chosen);
      if (chosen.length) fx(s, { t: 'disc', p: pi, n: chosen.length });
      const d = draw(s, p, chosen.length, rnd);
      log(s, `${p.name} discards ${chosen.length} and draws ${d}.`);
    }
    if (c.pts) { log(s, `${p.name} gains ${c.pts} points.`); gain(s, pi, c.pts); }
    if (s.phase === 'over') return;
    const tgt = c.tgt || (c.bal && c.bal.each && bal ? 'each' : null);
    if (tgt) {
      s.pend = { by: pi, eff, dbl, label, q: tgt === 'one' ? [a.target] : opponents(s, pi) };
      runQueue(s, rnd);
    } else afterAction(s, rnd);
  }

  // Apply a targeted card to each player in the queue, pausing for Marcus Aurelius.
  function runQueue(s, rnd) {
    const pd = s.pend;
    while (pd.q.length && s.phase !== 'over') {
      const t = pd.q[0];
      const tp = s.players[t];
      if (tp.phil === P.MARCUS && tp.mc > 0) { s.phase = 'counter'; return; }
      pd.q.shift();
      applyTarget(s, pd, t, rnd);
    }
    s.pend = null;
    if (s.phase !== 'over') { s.phase = 'action'; afterAction(s, rnd); }
  }

  function applyTarget(s, pd, t, rnd) {
    const me = s.players[pd.by], tp = s.players[t];
    const times = pd.dbl ? 2 : 1;
    hurtBy(s, pd.by, t);
    switch (pd.eff) {
      case K.MIDDLE_GROUND:
        for (let i = 0; i < times && s.phase !== 'over'; i++) {
          if (tp.pts > me.pts) { const l = lose(s, t, 2); log(s, `${tp.name} loses ${l}; ${me.name} gains 2.`); gain(s, pd.by, 2); }
          else log(s, `${tp.name} is not ahead of ${me.name}.`);
        }
        break;
      case K.APPEAL_TO_TRADITION:
        for (let i = 0; i < times; i++) {
          if (!tp.disc.length) { log(s, `${tp.name} has no discard pile.`); break; }
          let w = 0; tp.disc.forEach((x, j) => { if (worth(x) < worth(tp.disc[w])) w = j; });
          const x = tp.disc.splice(w, 1)[0]; tp.deck.push(x);
          fx(s, { t: 'hit', p: t });
          log(s, `${tp.name} puts ${CARDS[x].name} on top of their draw pile.`);
        }
        break;
      case K.GAMBLERS_FALLACY:
        for (let i = 0; i < times; i++) {
          const x = takeTop(s, tp, rnd);
          if (x == null) { log(s, `${tp.name} has no cards to reveal.`); break; }
          if (costOf(x) >= 3) { tp.disc.push(x); fx(s, { t: 'disc', p: t, n: 1, hit: 1 }); log(s, `${tp.name} reveals and discards ${CARDS[x].name}.`); }
          else { tp.deck.push(x); log(s, `${tp.name} reveals ${CARDS[x].name} and keeps it.`); }
        }
        break;
      case K.APPEAL_TO_NATURE: discardRandom(s, t, times, rnd); break;
      case K.GENETIC_FALLACY:
        for (let i = 0; i < times; i++) {
          if (!tp.disc.length) { log(s, `${tp.name} has no discard pile.`); break; }
          const x = tp.disc.pop(); s.trash.push(x);
          fx(s, { t: 'trash', p: t, n: 1, hit: 1 });
          log(s, `${tp.name}'s ${CARDS[x].name} leaves the game.`);
        }
        break;
      case K.MOVING_THE_GOALPOSTS: log(s, `${tp.name} loses ${lose(s, t, times)} point${times === 1 ? '' : 's'}.`); break;
      case K.SURVIVORSHIP_BIAS: {
        const out = [];
        for (let i = 0; i < times && tp.hand.length; i++) {
          let w = 0; tp.hand.forEach((x, j) => { if (worth(x) > worth(tp.hand[w])) w = j; });
          out.push(tp.hand.splice(w, 1)[0]);
        }
        tp.disc.push(...out);
        if (out.length) fx(s, { t: 'disc', p: t, n: out.length, hit: 1 });
        log(s, out.length ? `${tp.name} discards ${out.map(x => CARDS[x].name).join(' and ')}.` : `${tp.name} has no cards.`);
        break;
      }
      case K.SOCRATIC_METHOD:
        for (let i = 0; i < times && s.phase !== 'over'; i++) {
          if (tp.hand.length) {
            me.hand.push(tp.hand.splice(Math.floor(rnd() * tp.hand.length), 1)[0]);
            fx(s, { t: 'give', p: pd.by, from: t });
            log(s, `${tp.name} gives ${me.name} a card; ${me.name} gains 3 points.`);
          } else log(s, `${tp.name} has no card to give; ${me.name} gains 3 points.`);
          gain(s, pd.by, 3);
        }
        break;
      case K.AD_HOMONIM: log(s, `${tp.name} loses ${lose(s, t, 5 * times)} points.`); break;
      case K.ARGUMENT_FROM_IGNORANCE: tp.noLogic = 1; fx(s, { t: 'hit', p: t }); log(s, `${tp.name} cannot play Logic cards on their next turn.`); break;
      case K.APPEAL_TO_AUTHORITY:
        if (tp.phil >= 0) log(s, `${tp.name} loses ${lose(s, t, 3 * times)} points (${PHILS[tp.phil].name} is no help).`);
        else log(s, `${tp.name} has no philosopher to appeal to.`);
        break;
      case K.STRAW_MAN: log(s, `${tp.name} loses ${lose(s, t, 2 * times)} points.`); break;
      case K.BEGGING_THE_QUESTION:
        tp.skip += times;
        fx(s, { t: 'hit', p: t });
        log(s, `${tp.name} will lose ${times === 1 ? 'their next turn' : times + ' turns'}.`);
        break;
      case K.CHERRY_PICKING: {
        const n = Math.min(3 * times, tp.hand.length);
        const out = shuffle(tp.hand.slice(), rnd).slice(0, n);
        for (const x of out) tp.hand.splice(tp.hand.indexOf(x), 1);
        tp.disc.push(...out);
        if (out.length) fx(s, { t: 'disc', p: t, n: out.length, hit: 1 });
        log(s, `${tp.name} discards ${n} card${n === 1 ? '' : 's'}.`);
        break;
      }
      case K.RED_HERRING: {
        let n = 0;
        for (let i = 0; i < times; i++) if (s.supply[K.DOUBT] > 0) { s.supply[K.DOUBT]--; tp.disc.push(K.DOUBT); n++; }
        if (n) fx(s, { t: 'buy', p: t, k: K.DOUBT, hit: 1 });
        log(s, n ? `${tp.name} gets ${n === 1 ? 'a Doubt' : n + ' Doubts'}.` : 'There are no Doubts left.');
        break;
      }
      case K.BANDWAGON: {
        const l = lose(s, t, 2);
        log(s, l ? `${tp.name} loses ${l} points; ${me.name} gains 1.` : `${tp.name} has no points to lose.`);
        if (l) gain(s, pd.by, 1);
        break;
      }
    }
  }

  const worth = k => k === K.DOUBT ? -1 : CARDS[k].type === 'I' ? CARDS[k].coin * 2 : CARDS[k].cost;

  function balanced(s, pi) {
    const p = s.players[pi];
    return (s.act.L > 0 && s.act.F > 0) || (p.phil === P.LAOZI && s.act.plays.length >= 2);
  }

  function afterAction(s, rnd) {
    if (s.phase === 'action' && !hasActionChoice(s, s.turn)) enterBuy(s);
  }

  // Who must act now, or -1.
  function decider(s) {
    if (s.phase === 'over') return -1;
    if (s.phase === 'counter') return s.pend.q[0];
    return s.turn;
  }

  // ---------- computer player ----------
  const BUYV = {}; // base wish for each card
  Object.assign(BUYV, {
    [K.INSIGHT_1]: 0.2, [K.INSIGHT_2]: 4.5, [K.INSIGHT_3]: 8,
    [K.OCCAMS_RAZOR]: 8.5, [K.SOCRATIC_METHOD]: 6.4, [K.LAW_OF_THOUGHT]: 6.0, [K.THOUGHT_EXPERIMENT]: 4.2,
    [K.SYLLOGISM]: 4.4, [K.DIALECTIC]: 4.8, [K.COGITO]: 6.6, [K.TABULA_RASA]: 2.5,
    [K.AD_HOMONIM]: 6.0, [K.BEGGING_THE_QUESTION]: 6.4, [K.CHERRY_PICKING]: 4.2, [K.FALSE_EQUIVALENCE]: 5.4,
    [K.STRAW_MAN]: 4.6, [K.RED_HERRING]: 3.8, [K.SLIPPERY_SLOPE]: 5.0, [K.BANDWAGON]: 7.2,
    [K.YIN_AND_YANG]: 4.4, [K.MIDDLE_WAY]: 5.0, [K.GOOD_KARMA]: 4.4, [K.WU_WEI]: 5.2, [K.SATORI]: 8.2, [K.THE_TAO]: 5.4,
    [K.MIDDLE_GROUND]: 4.6, [K.APPEAL_TO_TRADITION]: 4.4, [K.GAMBLERS_FALLACY]: 3.2, [K.APPEAL_TO_NATURE]: 4.6,
    [K.WILL_TO_POWER]: 7.4, [K.UTILITARIAN_CALCULUS]: 5.0, [K.HISTORICAL_MATERIALISM]: 6.2, [K.ZEITGEIST]: 6.4,
    [K.POSITIVISM]: 4.2, [K.ETERNAL_RECURRENCE]: 5.0, [K.GENETIC_FALLACY]: 4.2, [K.APPEAL_TO_NOVELTY]: 4.8,
    [K.MOVING_THE_GOALPOSTS]: 5.4, [K.SURVIVORSHIP_BIAS]: 5.4,
    [K.ASTROLABE]: 4.8, [K.VINDICATION]: 6.0, [K.ARGUMENT_FROM_IGNORANCE]: 4.4, [K.APPEAL_TO_AUTHORITY]: 5.0,
  });
  const PHV = [9, 8, 7, 6, 5, 7, 7, 6, 8, 7, 7, 6];
  const allCards = p => p.deck.concat(p.hand, p.disc);

  function leader(s, pi) {
    let best = -1, bs = -Infinity;
    for (const i of opponents(s, pi)) {
      const o = s.players[i];
      const sc = o.pts * 2 + o.hand.length * 0.3 - (o.phil === P.MARCUS ? o.mc * 3 : 0) + Math.random() * 0.5; // ties broken at random
      if (sc > bs) { bs = sc; best = i; }
    }
    return best;
  }

  // Each computer player has its own taste in cards, fixed for the game.
  function taste(s, pi, k) {
    let h = (s.seed ^ (pi * 7919) ^ (k * 104729)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 3 - 1.5;
  }

  function aiBuy(s, pi, rnd) {
    const p = s.players[pi];
    const coin = s.act.coin + handCoin(s, pi) + s.act.karma;
    const mine = allCards(p);
    const size = mine.length;
    const terminals = mine.filter(k => isAction(k) && !CARDS[k].actions).length;
    const villages = mine.filter(k => CARDS[k].actions).length;
    const late = Math.max(...s.players.map(x => x.pts)) / s.cfg.goal;
    let best = null, bv = 0.5;
    if (p.phil < 0) for (const ph of s.phils) {
      if (PHILS[ph].cost <= coin) { const v = PHV[ph] + 1 - late * 4 + taste(s, pi, 50 + ph); if (v > bv) { bv = v; best = { t: 'buy', phil: ph }; } }
    }
    const value = k => {
      let v = BUYV[k];
      const c = CARDS[k];
      v -= (priceOf(s, k) - base(k)) * 0.7; // a bargain or a markup
      if (c.bal) v += (mine.filter(x => CARDS[x].type === (c.type === 'L' ? 'F' : 'L')).length / size) * 6 - 0.8;
      if (k === K.SATORI && (p.phil === P.ZHUANGZI || mine.includes(K.GOOD_KARMA))) v += 1.2;
      if (isAction(k) && !c.actions) v -= Math.max(0, (terminals - villages) / size - 0.18) * 30;
      if (c.actions && terminals <= villages) v -= 2;
      if (k === K.LAW_OF_THOUGHT || k === K.TABULA_RASA) v += mine.filter(x => x === K.DOUBT).length * 0.4 - mine.filter(x => x === k).length * 2;
      if (c.pts || k === K.SOCRATIC_METHOD) v += late * 3;
      if (c.type === 'I' && late > 0.7) v -= 2;
      v -= mine.filter(x => x === k).length * 0.25;
      return v + rnd() * 0.6 + (isAction(k) ? taste(s, pi, k) : 0);
    };
    // Karma first: a free card, without using a buy.
    if (anyDebt(s)) {
      let dk = -1, dv = 0.3;
      for (const k of s.agora.row) if (canDebt(s, k)) { const v = value(k) + (priceOf(s, k) - debtCost(s, k)) * 0.3; if (v > dv) { dv = v; dk = k; } }
      if (dk >= 0) return { t: 'debt', card: dk };
    }
    if (s.act.buys < 1) return { t: 'end' };
    for (let k = 0; k < CARDS.length; k++) {
      if (k === K.DOUBT || s.supply[k] < 1 || priceOf(s, k) > coin || !forSale(s, k) || (CARDS[k].type !== 'I' && !s.agora.row.includes(k))) continue;
      const v = value(k);
      if (v > bv) { bv = v; best = { t: 'buy', card: k }; }
    }
    // Contemplate: the oldest Agora card for free, when it beats what Insight can buy.
    const ck = contemplateCard(s);
    if (ck != null) { const v = value(ck) + 0.3; if (v > bv) { bv = v; best = { t: 'contemplate' }; } }
    return best || { t: 'end' };
  }

  function aiPlan(s, pi, i, copy) {
    const p = s.players[pi];
    const a = { t: 'play', i };
    if (copy != null) a.copy = copy;
    const eff = effectOf(s, pi, a);
    if (eff < 0) return null;
    const c = CARDS[eff];
    const goal = s.cfg.goal;
    const k0 = p.hand[i];
    let sc = (c.cards || 0) * 1.2 + (c.coin || 0) * 1.1 + (c.pts || 0) * 1.3 + (c.karma || 0) * 0.8;
    if (c.actions || CARDS[k0].claim) sc += 6; // play these first
    let pts = c.pts || 0;
    // Balance after this play?
    const t0 = CARDS[k0].type;
    const bal = (s.act.L + (t0 === 'L') > 0 && s.act.F + (t0 === 'F') > 0) || (p.phil === P.LAOZI && s.act.plays.length >= 1);
    if (bal && !s.act.bal && p.phil === P.LAOZI) { sc += 1.3; pts += 1; }
    if (c.bal) {
      if (bal) {
        sc += (c.bal.coin || 0) * 1.1 + (c.bal.actions || 0) * 4 + (c.bal.pts || 0) * 1.3 + (c.bal.each ? opponents(s, pi).length * 0.6 : 0);
        pts += c.bal.pts || 0;
      } else if (p.hand.some((x, j) => j !== i && isAction(x) && CARDS[x].type !== CARDS[k0].type && slotFor(s, pi, x))) sc -= 3; // wait for Balance
    }
    if (eff === K.SATORI && s.act.karmaIn) { sc += 2 * 1.3; pts += 2; }
    if (eff === K.WU_WEI) sc -= p.hand.filter((x, j) => j !== i && isAction(x) && slotFor(s, pi, x)).length * 4;
    if (eff === K.UTILITARIAN_CALCULUS) { const u = Math.min(3, new Set(s.act.plays.filter(isAction).concat([k0])).size); sc += u * 1.3 - 2; pts += u; }
    if (eff === K.POSITIVISM) sc += 1.5;
    if (eff === K.ASTROLABE) sc += 1.4;
    if (eff === K.VINDICATION && !leads(s, pi)) sc += 2.6;
    if (c.last) sc += ((c.last.coin || 0) * 1.1 + (c.last.cards || 0) * 1.2 + (c.last.actions || 0) * 1.5 + (c.last.pts || 0) * 1.3 + (c.last.hit || 0) * 0.9 + (c.last.each ? opponents(s, pi).length * 0.5 : 0) + (c.last.down ? opponents(s, pi).length * 1.1 : 0)) * 0.85 + (c.last && p.phil === P.NIETZSCHE ? 2 : 0);
    if (pts && p.pts + pts >= goal) sc += 100;
    if (c.tgt) sc -= 0.7 * (c.tgt === 'one' ? 1 : opponents(s, pi).length); // hits give Karma
    if (c.tgt === 'one') {
      const t = eff === K.SOCRATIC_METHOD
        ? opponents(s, pi).sort((x, y) => s.players[y].hand.length - s.players[x].hand.length)[0] : leader(s, pi);
      a.target = t;
      const tp = s.players[t];
      const mult = canDouble(s, pi, eff) ? 2 : 1;
      if (mult === 2) a.dbl = true;
      if (eff === K.SOCRATIC_METHOD) sc += (3 * 1.3 + 1) * mult + (p.pts + 3 * mult >= goal ? 100 : 0);
      if (eff === K.AD_HOMONIM) sc += Math.min(tp.pts, 5 * mult) * (0.8 + tp.pts / goal);
      if (eff === K.STRAW_MAN) sc += Math.min(tp.pts, 2 * mult) * 0.9;
      if (eff === K.BEGGING_THE_QUESTION) sc += (3 + tp.pts / 6) * mult;
      if (eff === K.CHERRY_PICKING) sc += Math.min(3 * mult, tp.hand.length) * 0.9;
      if (eff === K.RED_HERRING) sc += 1.2 * mult;
      if (eff === K.MIDDLE_GROUND) { sc += tp.pts > p.pts ? 3.5 * mult : 0; if (p.pts + 2 >= goal && tp.pts > p.pts) sc += 100; }
      if (eff === K.APPEAL_TO_TRADITION) sc += (tp.disc.includes(K.DOUBT) ? 1.8 : 0.6) * mult;
      if (eff === K.GAMBLERS_FALLACY) sc += 0.8 * mult;
      if (eff === K.GENETIC_FALLACY) sc += tp.disc.length ? Math.max(0, worth(tp.disc[tp.disc.length - 1])) * 0.3 * mult : 0;
      if (eff === K.MOVING_THE_GOALPOSTS) sc += Math.min(tp.pts, 2 * mult) * 0.9;
      if (eff === K.SURVIVORSHIP_BIAS) sc += (tp.hand.length ? 1.6 : 0) * mult;
      if (tp.phil === P.MARCUS && tp.mc > 0) sc -= 2;
    } else if (c.tgt === 'each') {
      for (const o of opponents(s, pi)) {
        const tp = s.players[o];
        if (eff === K.BANDWAGON) sc += Math.min(2, tp.pts) * 0.9 + (tp.pts > 0 ? 1.3 : 0);
      }
      if (eff === K.BANDWAGON && p.pts + opponents(s, pi).filter(o => s.players[o].pts > 0).length >= goal) sc += 100;
    }
    if (c.sel) {
      const rest = p.hand.map((k, j) => j).filter(j => j !== i && j !== copy);
      if (eff === K.LAW_OF_THOUGHT || eff === K.TABULA_RASA) {
        // remove Doubts, and Minor Insight once the deck has better money
        const money = allCards(p).filter(k => k === K.INSIGHT_2 || k === K.INSIGHT_3).length;
        let pick = rest.filter(j => p.hand[j] === K.DOUBT || (p.hand[j] === K.INSIGHT_1 && money >= 3));
        if (eff === K.LAW_OF_THOUGHT && p.pts + pick.length + 2 < goal) {
          const need = goal - p.pts - 2;
          if (need <= rest.length && need <= 8) pick = rest.slice(0, need); // just enough to win
        }
        a.sel = pick.slice(0, c.max);
        sc += eff === K.LAW_OF_THOUGHT ? Math.min(a.sel.length + 2, 10) * 1.3 + (p.pts + Math.min(a.sel.length + 2, 10) >= goal ? 100 : 0) : a.sel.length * 0.9;
      } else {
        a.sel = rest.filter(j => p.hand[j] === K.DOUBT || p.hand[j] === K.INSIGHT_1).slice(0, c.max);
        sc += a.sel.length * 0.6;
      }
    }
    if (p.hand[i] === K.FALSE_EQUIVALENCE) sc += 0.5;
    return { a, sc };
  }

  function aiAction(s, pi, rnd) {
    rnd = rnd || Math.random;
    const p = s.players[pi];
    if (s.phase === 'counter') {
      const pd = s.pend;
      const hurt = [K.AD_HOMONIM, K.BEGGING_THE_QUESTION, K.SOCRATIC_METHOD, K.CHERRY_PICKING].includes(pd.eff)
        || (pd.eff === K.BANDWAGON && p.pts >= 2) || (pd.eff === K.STRAW_MAN && p.pts >= 4);
      return { t: 'counter', yes: hurt && (pd.eff !== K.AD_HOMONIM || p.pts >= 3) };
    }
    if (s.phase === 'action') {
      if (p.phil === P.MARX && !s.act.marx) {
        const o = opponents(s, pi).sort((x, y) => s.players[y].hand.length - s.players[x].hand.length)[0];
        if (s.players[o].hand.length >= 4) return { t: 'marx', who: o, type: rnd() < 0.5 ? 'I' : 'L' };
      }
      let best = null;
      p.hand.forEach((k, i) => {
        if (!slotFor(s, pi, k)) return;
        const opts = k === K.FALSE_EQUIVALENCE
          ? p.hand.map((x, j) => j).filter(j => j !== i && isAction(p.hand[j]) && p.hand[j] !== K.FALSE_EQUIVALENCE).map(j => aiPlan(s, pi, i, j))
          : [aiPlan(s, pi, i)];
        for (const o of opts) if (o && (!best || o.sc > best.sc)) best = o;
      });
      if (best && best.sc > 0.2 && !check(s, pi, best.a)) return best.a;
      return { t: 'buyPhase' };
    }
    if (s.phase === 'buy') return aiBuy(s, pi, rnd);
    return null;
  }

  const E = { TUNE, BUFF, priceOf, forSale, CARDS, PHILS, PACKS, KEYWORDS, K, P, KINGDOM, kwOf, isAction, newGame, act, check, decider, slotFor, effectOf, canDouble,
    hasActionChoice, pilesToEnd, leads, debtCost, canDebt, anyDebt, contemplateCard, freudTargets, freudSource, balanced, opponents, aiAction, costOf, chooseMarket };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else root.Engine = E;
})(this);
