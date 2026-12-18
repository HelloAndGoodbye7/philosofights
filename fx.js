// Philosofights: the room (venue backdrop, lamp, motes) and the motion helpers cards use to fly around.
(function () {
  const fly = () => document.getElementById('fly');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let speed = 1;          // < 1 plays faster (used to catch up when many events queue)
  const T = ms => ms * speed;
  const wait = ms => new Promise(r => setTimeout(r, reduced() ? 0 : T(ms)));
  const AR = 1122 / 822;

  const VENUES = {
    library: 'The Library of Alexandria, after hours',
    classroom: 'A classroom, after the last bell',
    parthenon: 'The Parthenon at dusk',
  };
  function setVenue(v) {
    if (!VENUES[v]) v = 'library';
    if (document.body.dataset.venue === v && document.querySelector('#scene .motes i')) return v;
    document.body.dataset.venue = v;
    const m = document.querySelector('#scene .motes');
    let h = '';
    for (let i = 0; i < 26; i++) {
      const dur = 14 + Math.random() * 20;
      h += `<i style="left:${Math.random() * 100}%;--dx:${(Math.random() - .5) * 160}px;animation-duration:${dur}s;animation-delay:${-Math.random() * dur}s;transform:scale(${.5 + Math.random()})"></i>`;
    }
    m.innerHTML = h;
    return v;
  }

  // A card-shaped rectangle centred in an element's box (or the box itself if it is card-like).
  function cardRect(r, maxW) {
    if (!r) return null;
    let w = Math.min(r.width, maxW || r.width);
    let h = w * AR;
    if (h > r.height && r.height > 20 && r.width / r.height < .6) { h = r.height; w = h / AR; }
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h };
  }
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

  // Fly a card from one rectangle to another. front/back are image URLs; flip turns it over on the way.
  function card({ from, to, front, back, flip = false, dur = 420, delay = 0, arc = 60, spin = 0, fade = false, hold = 0, onLand }) {
    if (!from || !to || reduced()) { onLand && onLand(); return Promise.resolve(); }
    const el = document.createElement('div');
    el.className = 'fc';
    el.style.width = to.width + 'px'; el.style.height = to.height + 'px';
    const showBack = !front;
    el.innerHTML = `<div class="f"><img src="${front || back}" alt=""></div>${flip ? `<div class="b"><img src="${back}" alt=""></div>` : ''}`;
    el.style.transform = `translate(${from.left}px,${from.top}px) scale(${from.width / to.width})`;
    el.style.opacity = delay ? 0 : 1;
    fly().appendChild(el);
    const s0 = from.width / to.width;
    const mx = (from.left + to.left) / 2, my = Math.min(from.top, to.top) - arc;
    const sm = (s0 + 1) / 2 * (arc > 40 ? 1.12 : 1);
    const r0 = flip ? 180 : 0;
    const k = [
      { transform: `translate(${from.left}px,${from.top}px) scale(${s0}) rotateY(${r0}deg) rotate(${spin}deg)`, opacity: 1 },
      { transform: `translate(${mx}px,${my}px) scale(${sm}) rotateY(${r0 / 2}deg) rotate(${spin / 2}deg)`, opacity: 1, offset: .5 },
      { transform: `translate(${to.left}px,${to.top}px) scale(1) rotateY(0deg) rotate(0deg)`, opacity: fade ? 0 : 1 },
    ];
    return new Promise(res => {
      setTimeout(() => {
        el.style.opacity = 1;
        const a = el.animate(k, { duration: T(dur), easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'forwards' });
        a.onfinish = () => {
          onLand && onLand();
          setTimeout(() => { el.remove(); res(); }, T(hold));
        };
      }, T(delay));
    });
  }

  // Show a card large in the middle of the screen, then send it on to its resting place.
  // Card effects: a 3D look on cards and small bursts when they are played. Off when the player turns it off or asks for less motion.
  let fancy = true;
  const fancyOn = () => fancy && !reduced();
  function part(cls, x, y, frames, opts) {
    const el = document.createElement('i');
    el.className = 'pt ' + cls;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    fly().appendChild(el);
    const a = el.animate(frames, Object.assign({ fill: 'forwards' }, opts));
    a.finished.catch(() => {}).then(() => el.remove());
    return a;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  // kind: 'L' Logic (gold rays and sparks), 'F' Fallacy (ink smoke and red shards), 'I' Insight (coins), 'karma', 'pts'
  function burst(r, kind) {
    if (!r || !fancyOn()) return;
    const c = r.width != null ? center(r) : r;
    const x = c.x, y = c.y, D = T(1);
    part('ring ' + kind, x, y, [{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0 }], { duration: 650 * D, easing: 'cubic-bezier(.2,.7,.3,1)' });
    if (kind === 'L') {
      for (let i = 0; i < 14; i++) {
        const ang = i / 14 * 360 + rnd(-6, 6);
        part('ray', x, y, [{ transform: `rotate(${ang}deg) translateY(-20px) scaleY(.2)`, opacity: 0 }, { transform: `rotate(${ang}deg) translateY(-70px) scaleY(1)`, opacity: .9, offset: .35 }, { transform: `rotate(${ang}deg) translateY(-140px) scaleY(.3)`, opacity: 0 }], { duration: rnd(600, 850) * D, easing: 'ease-out' });
      }
      for (let i = 0; i < 18; i++) {
        const ang = rnd(0, Math.PI * 2), d = rnd(60, 170);
        part('spark', x, y, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px),calc(-50% + ${Math.sin(ang) * d}px)) scale(.2)`, opacity: 0 }], { duration: rnd(500, 900) * D, delay: rnd(0, 120) * D, easing: 'cubic-bezier(.2,.8,.4,1)' });
      }
    } else if (kind === 'F') {
      for (let i = 0; i < 9; i++) {
        const ang = rnd(0, Math.PI * 2), d = rnd(30, 110), s = rnd(1.4, 2.6);
        part('smoke', x, y, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .85 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px),calc(-50% + ${Math.sin(ang) * d - 30}px)) scale(${s})`, opacity: 0 }], { duration: rnd(700, 1100) * D, delay: rnd(0, 100) * D, easing: 'ease-out' });
      }
      for (let i = 0; i < 12; i++) {
        const ang = rnd(0, Math.PI * 2), d = rnd(70, 160), rot = rnd(-360, 360);
        part('shard', x, y, [{ transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px),calc(-50% + ${Math.sin(ang) * d + 40}px)) rotate(${rot}deg)`, opacity: 0 }], { duration: rnd(550, 850) * D, easing: 'cubic-bezier(.2,.6,.5,1)' });
      }
    } else if (kind === 'I') {
      for (let i = 0; i < 8; i++) {
        const dx = rnd(-50, 50), up = rnd(50, 100);
        part('coin', x + rnd(-14, 14), y, [{ transform: 'translate(-50%,-50%) rotateY(0deg)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx * .6}px),calc(-50% - ${up}px)) rotateY(360deg)`, opacity: 1, offset: .55 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% - ${up * .5}px)) rotateY(720deg)`, opacity: 0 }], { duration: rnd(650, 900) * D, delay: i * 30 * D, easing: 'ease-out' });
      }
    } else {
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * Math.PI * 2, d = 46;
        part('mote ' + kind, x, y, [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px),calc(-50% + ${Math.sin(ang) * d}px)) scale(1)`, opacity: 1, offset: .4 }, { transform: `translate(calc(-50% + ${Math.cos(ang + 1.2) * d * 1.6}px),calc(-50% + ${Math.sin(ang + 1.2) * d * 1.6 - 20}px)) scale(.3)`, opacity: 0 }], { duration: 800 * D, easing: 'ease-out' });
      }
    }
  }

  async function showcase({ from, to, front, caption, holdMs = 700, onLand, stamp, kind }) {
    if (reduced()) { onLand && onLand(); return; }
    const vw = innerWidth, vh = innerHeight;
    const w = Math.min(230, vw * .42, vh * .36), h = w * AR;
    const mid = { left: vw / 2 - w / 2, top: vh * .44 - h / 2, width: w, height: h };
    const el = document.createElement('div');
    el.className = 'fc';
    el.style.width = w + 'px'; el.style.height = h + 'px';
    const fz = fancyOn();
    el.innerHTML = `<div class="f"><img src="${front}" alt="">${fz ? '<i class="gl"></i>' : ''}</div>`;
    if (fz) el.classList.add('fz');
    fly().appendChild(el);
    const s0 = from ? from.width / w : .3;
    const f = from || { left: vw / 2 - 20, top: vh, width: w * .3 };
    let a = el.animate(fz ? [
      { transform: `perspective(900px) translate(${f.left}px,${f.top}px) scale(${s0}) rotateX(25deg) rotateY(-30deg) rotate(-8deg)` },
      { transform: `perspective(900px) translate(${mid.left}px,${mid.top - 22}px) scale(1.1) rotateX(-8deg) rotateY(12deg) rotate(2deg)`, offset: .7 },
      { transform: `perspective(900px) translate(${mid.left}px,${mid.top}px) scale(1) rotateX(0deg) rotateY(0deg) rotate(0deg)` },
    ] : [
      { transform: `translate(${f.left}px,${f.top}px) scale(${s0}) rotate(-8deg)` },
      { transform: `translate(${mid.left}px,${mid.top - 16}px) scale(1.06) rotate(2deg)`, offset: .75 },
      { transform: `translate(${mid.left}px,${mid.top}px) scale(1) rotate(0deg)` },
    ], { duration: T(fz ? 440 : 380), easing: 'cubic-bezier(.3,1.2,.5,1)', fill: 'forwards' });
    await a.finished.catch(() => {});
    if (fz) {
      burst(mid, kind || 'L');
      const gl = el.querySelector('.gl');
      gl && gl.animate([{ transform: 'translateX(-120%) skewX(-20deg)' }, { transform: 'translateX(220%) skewX(-20deg)' }], { duration: T(700), easing: 'ease-in-out', fill: 'forwards' });
      el.animate([{ filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], { duration: T(450), easing: 'ease-out' });
    }
    let cap = null;
    if (caption) {
      cap = document.createElement('div');
      cap.className = 'caption'; cap.textContent = caption;
      cap.style.left = vw / 2 + 'px'; cap.style.top = (mid.top + h + 12) + 'px';
      fly().appendChild(cap);
      cap.animate([{ opacity: 0, transform: 'translate(-50%,8px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: T(200), fill: 'forwards' });
    }
    if (stamp) stampAt(center(mid), stamp);
    await wait(holdMs);
    if (cap) cap.remove();
    const t = to || { left: mid.left, top: vh + 40, width: w };
    a = el.animate([
      { transform: `translate(${mid.left}px,${mid.top}px) scale(1)` },
      { transform: `translate(${t.left}px,${t.top}px) scale(${t.width / w}) rotate(${to ? 0 : 10}deg)`, opacity: to ? 1 : 0 },
    ], { duration: T(340), easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
    await a.finished.catch(() => {});
    onLand && onLand();
    el.remove();
  }

  function floatText(at, text, cls) {
    if (!at || reduced()) return;
    const el = document.createElement('div');
    el.className = 'float ' + (cls || '');
    el.textContent = text;
    el.style.left = at.x + 'px'; el.style.top = at.y + 'px';
    fly().appendChild(el);
    el.animate([
      { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
      { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: .2 },
      { transform: 'translate(-50%,-160%) scale(1)', opacity: 1, offset: .7 },
      { transform: 'translate(-50%,-220%) scale(.9)', opacity: 0 },
    ], { duration: T(1300), easing: 'ease-out' }).onfinish = () => el.remove();
  }

  function stampAt(at, text) {
    if (reduced()) return;
    const el = document.createElement('div');
    el.className = 'stamp'; el.textContent = text;
    el.style.left = at.x + 'px'; el.style.top = at.y + 'px';
    fly().appendChild(el);
    el.animate([
      { transform: 'translate(-50%,-50%) rotate(-12deg) scale(2.4)', opacity: 0 },
      { transform: 'translate(-50%,-50%) rotate(-12deg) scale(.95)', opacity: 1, offset: .35 },
      { transform: 'translate(-50%,-50%) rotate(-12deg) scale(1)', opacity: 1, offset: .8 },
      { transform: 'translate(-50%,-50%) rotate(-12deg) scale(1)', opacity: 0 },
    ], { duration: T(1300), easing: 'ease-out' }).onfinish = () => el.remove();
  }

  async function banner(text, win) {
    if (reduced()) return;
    const el = document.createElement('div');
    el.className = 'banner' + (win ? ' win' : '');
    el.innerHTML = `<span></span>`;
    el.firstChild.textContent = text;
    fly().appendChild(el);
    const hold = win ? 1400 : 520;
    const a = el.animate([
      { transform: 'scaleY(0)', opacity: 0 },
      { transform: 'scaleY(1)', opacity: 1, offset: .15 },
      { transform: 'scaleY(1)', opacity: 1, offset: .85 },
      { transform: 'scaleY(0)', opacity: 0 },
    ], { duration: T(hold + 360), easing: 'ease-in-out' });
    el.firstChild.animate([{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1, offset: .25 }, { transform: 'translateX(10px)', opacity: 1, offset: .85 }, { transform: 'translateX(60px)', opacity: 0 }], { duration: T(hold + 360) });
    await wait(hold * .6);
    a.onfinish = () => el.remove();
  }

  function pulse(el, cls) {
    if (!el || reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 900);
  }

  function clear() { const f = fly(); if (f) f.innerHTML = ''; }

  window.FX = { setVenue, VENUES, card, showcase, burst, floatText, stampAt, banner, pulse, wait, cardRect, center, clear, reduced,
    setFancy(v) { fancy = !!v; }, get fancy() { return fancyOn(); },
    setSpeed(v) { speed = v; }, get speed() { return speed; } };
})();
