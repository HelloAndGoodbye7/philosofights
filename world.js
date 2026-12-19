// Philosofights in 3D: a low-poly room (library, classroom or Parthenon), the table with its carved
// inscriptions, card piles, seated rivals and pawns. Rendered small and scaled up with hard pixels.
// The page puts buttons over the 3D objects (elements with data-hit); this file keeps them in place.
(function () {
  const T = window.THREE;
  if (!T) { window.World = { ok: false, init() { return false; } }; return; }
  const W = { ok: true, active: false, tune: { dist: 15.2, el: 56, lookZ: .3 } };
  const AR = 1122 / 822, CW = 0.68, CH = CW * AR;
  const TW = 12.6, TD = 7.6;                 // table top size
  const COLORS = [0xe0191b, 0x2f6fe0, 0xe8a91b, 0x2fa35a, 0xa35bd6];
  let renderer, scene, camera, host, canvas, venue = null, roomG = null, tableG = null, dyn = null;
  let flick = [], motes = null, clock = new T.Clock(), raf = 0, view = null, hidden = { forum: 0, stage: {} };
  let hover = null, sway = 0, shakeT = 0, look = new T.Vector3(0, 0, 1.35);
  const zones = new Map();                   // name -> () => [Vector3 corners]
  const piles = new Map();                   // name -> pile object
  const tl = new T.TextureLoader();
  const texCache = {};
  const BACK = 'cards/back.webp';

  function tex(src, pixel) {
    const key = src + (pixel ? '|p' : '');
    if (texCache[key]) return texCache[key];
    const t = tl.load(src);
    t.encoding = T.sRGBEncoding;
    if (pixel) { t.magFilter = T.NearestFilter; t.minFilter = T.NearestMipmapNearestFilter; }
    else { t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy()); }
    return texCache[key] = t;
  }
  const lam = (color, o) => new T.MeshLambertMaterial(Object.assign({ color, flatShading: true }, o || {}));
  const box = (w, h, d, m) => new T.Mesh(new T.BoxGeometry(w, h, d), m);
  const rnd = (() => { let s = 9; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

  // ---------- card piles ----------
  const unitBox = new T.BoxGeometry(1, 1, 1), unitPlane = new T.PlaneGeometry(1, 1);
  const edgeMat = lam(0xe6d5b0), darkEdge = lam(0x1a1430);
  function makePile(scale = 1, back = false) {
    const g = new T.Group(), w = CW * scale, h = CH * scale;
    const body = new T.Mesh(unitBox, back ? darkEdge : edgeMat);
    body.castShadow = true; body.receiveShadow = true;
    const fm = new T.MeshBasicMaterial({ color: 0xffffff });
    const face = new T.Mesh(unitPlane, fm);
    face.rotation.x = -Math.PI / 2; face.scale.set(w, h, 1);
    const empty = new T.Mesh(new T.RingGeometry(.001, .002, 4), lam(0));
    const outline = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(w, h)), new T.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: .35 }));
    outline.rotation.x = -Math.PI / 2; outline.position.y = .004;
    const glow = new T.Mesh(unitPlane, new T.MeshBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: 0, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.scale.set(w + .12, h + .12, 1); glow.position.y = .003;
    g.add(glow, body, face, outline);
    const p = { g, w, h, n: -1, src: null, top: 0, lift: 0, can: false, bump: 0, face, fm, glow, outline,
      set(n, src, grey) {
        const th = n > 0 ? .015 + Math.min(n, 14) * .006 : 0;
        p.top = th;
        body.visible = n > 0; body.scale.set(w, Math.max(th, .001), h); body.position.y = th / 2;
        face.visible = n > 0 || !!grey; face.position.y = th + .002;
        outline.visible = !(n > 0) && !grey;
        if (src && src !== p.src) { fm.map = tex(src); fm.needsUpdate = true; p.src = src; }
        fm.color.setHex(grey ? 0x4a4a4a : 0xffffff);
        p.n = n;
      } };
    void empty;
    return p;
  }
  function pileZone(name, p) {
    zones.set(name, () => {
      const o = p.g.position, y = o.y + p.top, r = p.g.rotation.y;
      const c = Math.cos(r), s = Math.sin(r);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const x = a * p.w / 2, z = b * p.h / 2;
        return new T.Vector3(o.x + x * c + z * s, y, o.z - x * s + z * c);
      });
    });
  }
  function pointZone(name, fn, rw = .3, rh = .3) {
    zones.set(name, () => { const v = fn(); return [new T.Vector3(v.x - rw, v.y, v.z - rh), new T.Vector3(v.x + rw, v.y, v.z + rh), new T.Vector3(v.x - rw, v.y + rh, v.z), new T.Vector3(v.x + rw, v.y - rh, v.z)]; });
  }

  // ---------- the table, with the board drawn into its surface ----------
  const VSTYLE = {
    library: { surf: 'venues/t_library.png', frame: 'venues/t_wood.png', font: '800 {s}px Cinzel', fill: 'gold', border: 'double', rim: 0x3b2211 },
    classroom: { surf: 'venues/t_classroom.png', frame: 'venues/t_wood.png', font: '700 {s}px "Cabin Sketch"', fill: 'chalk', border: 'dash', rim: 0x5c3b1f },
    parthenon: { surf: 'venues/t_parthenon.png', frame: 'venues/t_parthenon.png', font: '800 {s}px Cinzel', fill: 'carve', border: 'meander', rim: 0xb39478 },
  };
  const imgCache = {};
  const loadImg = src => imgCache[src] || (imgCache[src] = new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; }));
  const PX = 2048 / TW;
  const cx = x => (x + TW / 2) * PX, cz = z => (z + TD / 2) * PX;

  async function bakeTable(v, goal) {
    const st = VSTYLE[v];
    const c = document.createElement('canvas');
    c.width = 2048; c.height = Math.round(TD * PX);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const surf = await loadImg(st.surf);
    if (surf) { const pat = g.createPattern(surf, 'repeat'); g.save(); g.scale(3, 3); g.fillStyle = pat; g.fillRect(0, 0, c.width, c.height); g.restore(); }
    else { g.fillStyle = '#2c3f2a'; g.fillRect(0, 0, c.width, c.height); }
    // vignette toward the edges
    const vg = g.createRadialGradient(c.width / 2, c.height / 2, c.height * .3, c.width / 2, c.height / 2, c.width * .62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = vg; g.fillRect(0, 0, c.width, c.height);
    try { await Promise.race([document.fonts.load(st.font.replace('{s}', 40)), new Promise(r => setTimeout(r, 1500))]); } catch {}
    const ink = (x0, y0, x1) => {
      if (st.fill === 'gold') { const gr = g.createLinearGradient(0, y0 - 30, 0, y0 + 6); gr.addColorStop(0, '#ffe9a6'); gr.addColorStop(.55, '#c9952f'); gr.addColorStop(1, '#8a5a14'); return gr; }
      if (st.fill === 'chalk') return 'rgba(240,244,235,.86)';
      return '#4a3b31';
    };
    const text = (s, x, z, size, align = 'left') => {
      const px = size * PX;
      g.font = st.font.replace('{s}', Math.round(px));
      g.textAlign = align; g.textBaseline = 'alphabetic';
      const X = cx(x), Y = cz(z);
      if ('letterSpacing' in g) g.letterSpacing = Math.round(px * .18) + 'px';
      if (st.fill === 'carve') { g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(s, X, Y + 2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillText(s, X, Y - 1); }
      else { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(s, X + 2, Y + 3); }
      g.fillStyle = ink(X, Y); g.fillText(s, X, Y);
    };
    // border
    const m = .22 * PX;
    g.save();
    if (st.border === 'double') { g.strokeStyle = '#c9952f'; g.lineWidth = 5; g.strokeRect(m, m, c.width - 2 * m, c.height - 2 * m); g.lineWidth = 2; g.strokeRect(m + 14, m + 14, c.width - 2 * m - 28, c.height - 2 * m - 28); }
    else if (st.border === 'dash') { g.strokeStyle = 'rgba(240,244,235,.55)'; g.setLineDash([26, 14]); g.lineWidth = 5; g.strokeRect(m, m, c.width - 2 * m, c.height - 2 * m); }
    else {
      g.strokeStyle = '#6b5141'; g.lineWidth = 5;
      const u = 22, band = (x0, y0, len, horiz) => {
        for (let k = 0; k < len / u - 1; k++) {
          g.save(); g.translate(horiz ? x0 + k * u : x0, horiz ? y0 : y0 + k * u); if (!horiz) g.rotate(Math.PI / 2);
          g.beginPath(); g.moveTo(0, 18); g.lineTo(18, 18); g.lineTo(18, 2); g.lineTo(4, 2); g.lineTo(4, 13); g.lineTo(13, 13); g.lineTo(13, 7); g.lineTo(9, 7); g.moveTo(18, 18); g.lineTo(22, 18); g.stroke(); g.restore();
        }
      };
      band(m, m - 10, c.width - 2 * m, true); band(m, c.height - m - 10, c.width - 2 * m, true);
      band(m + 18, m, c.height - 2 * m, false); band(c.width - m + 4, m, c.height - 2 * m, false);
    }
    g.restore();
    // inscriptions
    text('THE AGORA', -5.45, ROW.logic - .66, .16);
    text('AGORA DECK     LEFT THE AGORA', -5.45, ROW.fall - .58, .16);
    text('THE PANTHEON', .95, ROW.logic - .58, .16);
    text('THE TREASURY', .95, ROW.fall - .58, .16);
    text('OBLIVION', 3.05, ROW.fall - .58, .16);
    text('THE FORUM', -5.45, ROW.forum - .58, .16);
    text('THE STAGE', -5.3, ROW.mine + .66, .12, 'center');
    text('DRAW', -4.45, ROW.mine + .66, .12, 'center');
    text('DISCARD', -3.6, ROW.mine + .66, .12, 'center');
    text('THE PATH TO ENLIGHTENMENT', 0, ROW.track - .24, .14, 'center');
    // score path numbers
    const lab = goal <= 40 ? 5 : 10;
    for (let k = 0; k <= goal; k += lab) text(String(k), trackX(k, goal), ROW.track + .36, .14, 'center');
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  const trackX = (v, goal) => -5.3 + Math.min(v, goal) / goal * 10.6;
  const ROW = { rival: -3.02, track: -2.25, logic: -1.05, fall: .25, forum: 1.6, mine: 2.85 };

  function buildTable(v) {
    const st = VSTYLE[v];
    const g = new T.Group();
    const topMat = lam(0x777777, { flatShading: false });
    const rimTex = tex(st.frame, true); rimTex.wrapS = rimTex.wrapT = T.RepeatWrapping; rimTex.repeat.set(4, 1);
    const rimMat = lam(0xffffff, { map: rimTex });
    const top = box(TW, .3, TD, [rimMat, rimMat, topMat, rimMat, rimMat, rimMat]);
    top.position.y = -.15; top.receiveShadow = true;
    g.add(top);
    const r = .28;
    [[0, -TD / 2 - r / 2, TW + 2 * r, r], [0, TD / 2 + r / 2, TW + 2 * r, r]].forEach(([x, z, w, d]) => { const b = box(w, .42, d, rimMat); b.position.set(x, -.1, z); b.castShadow = true; g.add(b); });
    [[-TW / 2 - r / 2, 0], [TW / 2 + r / 2, 0]].forEach(([x, z]) => { const b = box(r, .42, TD, rimMat); b.position.set(x, -.1, z); g.add(b); });
    // legs
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const l = box(.5, 2.4, .5, lam(st.rim)); l.position.set(a * (TW / 2 - .6), -1.5, b * (TD / 2 - .6)); g.add(l); });
    g.userData.topMat = topMat;
    return g;
  }

  // ---------- rooms ----------
  function light(color, intensity, dist, x, y, z, flicker) {
    const l = new T.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    if (flicker) flick.push({ l, base: intensity, ph: rnd() * 10 });
    return l;
  }
  function canvasTex(w, h, draw, pixel = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
    if (pixel) { t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; }
    return t;
  }
  function plane(w, h, mat) { return new T.Mesh(new T.PlaneGeometry(w, h), mat); }

  function bust(x, y, z, s = 1) {
    const g = new T.Group(), m = lam(0xb8ae9c);
    const ped = box(.7 * s, 1.6 * s, .7 * s, lam(0x3b3128)); ped.position.y = .8 * s; g.add(ped);
    const chest = new T.Mesh(new T.CylinderGeometry(.28 * s, .42 * s, .5 * s, 6), m); chest.position.y = 1.85 * s; g.add(chest);
    const head = new T.Mesh(new T.IcosahedronGeometry(.24 * s, 0), m); head.position.y = 2.3 * s; head.scale.y = 1.15; g.add(head);
    const beard = new T.Mesh(new T.IcosahedronGeometry(.16 * s, 0), m); beard.position.set(0, 2.12 * s, .12 * s); g.add(beard);
    g.position.set(x, y, z); return g;
  }

  function library(g) {
    scene.fog = new T.Fog(0x120a05, 12, 34);
    scene.background = new T.Color(0x0c0704);
    const floorT = tex('venues/t_wood.png', true); floorT.wrapS = floorT.wrapT = T.RepeatWrapping; floorT.repeat.set(10, 10);
    const floor = plane(60, 60, lam(0xffffff, { map: floorT })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2.7; floor.receiveShadow = true; g.add(floor);
    const wallM = lam(0x2a1a10);
    const back = box(40, 16, .5, wallM); back.position.set(0, 5, -13); g.add(back);
    [-15, 15].forEach(x => { const s = box(.5, 16, 40, wallM); s.position.set(x, 5, -2); g.add(s); });
    // shelves with books (instanced)
    const spines = [0x6b1a14, 0x7d2a17, 0x1f3d2a, 0x24365c, 0x5a3c12, 0x8a6a24, 0x3b1f3a, 0x4a2a16, 0x2c4a4a, 0x8c3a1c];
    const bookGeo = new T.BoxGeometry(1, 1, 1);
    const books = new T.InstancedMesh(bookGeo, lam(0xffffff), 2600);
    let bi = 0; const M = new T.Matrix4(), col = new T.Color();
    const shelfM = lam(0x3a210f);
    const unit = (x, z, ry, w) => {
      const u = new T.Group(); u.position.set(x, -2.7, z); u.rotation.y = ry; g.add(u);
      const fr = box(w + .3, 9, 1.1, lam(0x1b0d05)); fr.position.y = 4.5; u.add(fr);
      for (let k = 0; k < 6; k++) {
        const sy = .5 + k * 1.45;
        const sh = box(w, .12, 1.0, shelfM); sh.position.set(0, sy, .1); u.add(sh);
        let bx = -w / 2 + .05;
        while (bx < w / 2 - .2 && bi < books.count) {
          const bw = .1 + rnd() * .13, bh = .85 + rnd() * .4;
          if (rnd() < .05) { bx += bw; continue; }
          const tilt = rnd() < .05 ? .18 : 0;
          M.compose(new T.Vector3(bx + bw / 2, sy + .06 + bh / 2, .25).applyMatrix4(u.matrixWorld.identity().compose(u.position, u.quaternion, u.scale)),
            new T.Quaternion().setFromEuler(new T.Euler(0, ry, tilt)), new T.Vector3(bw, bh, .7));
          books.setMatrixAt(bi, M); books.setColorAt(bi, col.setHex(spines[Math.floor(rnd() * spines.length)])); bi++;
          bx += bw + .01 + tilt * .4;
        }
      }
    };
    for (const x of [-10.5, -6.4, 6.4, 10.5]) unit(x, -12.2, 0, 3.8);
    for (const z of [-8, -3.6, .8]) { unit(-14.2, z, Math.PI / 2, 4); unit(14.2, z, -Math.PI / 2, 4); }
    books.count = bi; books.instanceMatrix.needsUpdate = true; if (books.instanceColor) books.instanceColor.needsUpdate = true;
    g.add(books);
    // arched window with moon
    const win = plane(4.2, 7.5, new T.MeshBasicMaterial({ map: canvasTex(64, 112, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1d2a55'); gr.addColorStop(1, '#3d4f86'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,255,${.3 + Math.random() * .6})`; c.fillRect(Math.random() * w, Math.random() * h * .7, 1, 1); }
      c.fillStyle = '#e8e6d0'; c.beginPath(); c.arc(42, 22, 7, 0, 7); c.fill(); c.fillStyle = '#1d2a55'; c.beginPath(); c.arc(45, 19, 6, 0, 7); c.fill();
      c.fillStyle = '#121833'; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, h - 18 - (x * 7 % 13)); c.lineTo(w, h); c.fill();
      c.fillStyle = '#3a210f'; c.fillRect(w / 2 - 1, 0, 2, h); c.fillRect(0, h * .45, w, 2);
    }) }));
    win.position.set(0, 4.6, -12.7); g.add(win);
    const arch = new T.Mesh(new T.TorusGeometry(2.2, .18, 4, 12, Math.PI), lam(0x3a210f)); arch.position.set(0, 8.3, -12.65); g.add(arch);
    const moonL = new T.DirectionalLight(0x6f86d8, .35); moonL.position.set(0, 8, -12); g.add(moonL);
    // hanging lamps over the table
    for (const x of [-3.2, 3.2]) {
      const cord = box(.03, 4, .03, lam(0x000000)); cord.position.set(x, 8.2, -.6); g.add(cord);
      const shade = new T.Mesh(new T.ConeGeometry(.6, .5, 8, 1, true), lam(0x2a1a08, { side: T.DoubleSide })); shade.position.set(x, 6.1, -.6); g.add(shade);
      const bulb = new T.Mesh(new T.IcosahedronGeometry(.16, 0), new T.MeshBasicMaterial({ color: 0xffd890 })); bulb.position.set(x, 5.85, -.6); g.add(bulb);
      g.add(light(0xffb060, 1.1, 18, x, 5.6, -.6, true));
    }
    g.add(bust(-9, -2.7, -8.5, 1.2), bust(9.5, -2.7, -9, 1.1));
    // globe on stand
    const gl = new T.Group(); gl.position.set(-8.5, -2.7, 3);
    const stand = new T.Mesh(new T.CylinderGeometry(.08, .35, 2.2, 6), lam(0x5b3517)); stand.position.y = 1.1; gl.add(stand);
    const ball = new T.Mesh(new T.IcosahedronGeometry(.7, 1), lam(0x2f5c78)); ball.position.y = 2.7; gl.add(ball); g.add(gl);
    g.add(new T.HemisphereLight(0xffd7a0, 0x20100a, .35));
    return { mote: 0xffd9a0, rise: .08 };
  }

  function classroom(g) {
    scene.fog = new T.Fog(0x1e241c, 14, 36);
    scene.background = new T.Color(0x1a1f18);
    const floorT = tex('venues/t_wood.png', true); floorT.wrapS = floorT.wrapT = T.RepeatWrapping; floorT.repeat.set(12, 12);
    const floor = plane(60, 60, lam(0x9c8a7a, { map: floorT })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2.7; g.add(floor);
    const wallM = lam(0x4b5544), wain = lam(0x4d3420);
    const back = box(40, 16, .5, wallM); back.position.set(0, 5, -13); g.add(back);
    const wb = box(40, 2.4, .6, wain); wb.position.set(0, -1.5, -12.9); g.add(wb);
    [-15, 15].forEach(x => { const s = box(.5, 16, 40, wallM); s.position.set(x, 5, -2); g.add(s); const w2 = box(.6, 2.4, 40, wain); w2.position.set(x, -1.5, -2); g.add(w2); });
    // chalkboard
    const board = plane(13, 5.6, lam(0xffffff, { map: canvasTex(520, 224, (c, w, h) => {
      c.fillStyle = '#1f3a2b'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(220,230,220,${.03 + Math.random() * .05})`; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 4 + Math.random() * 10, Math.random() * 3, 0, 7); c.fill(); }
      c.fillStyle = 'rgba(235,240,230,.88)'; c.strokeStyle = 'rgba(235,240,230,.8)';
      c.font = 'bold 26px "DejaVu Serif", Georgia, serif'; c.fillText('COGITO, ERGO SUM', 20, 40);
      c.font = '17px "DejaVu Sans", sans-serif';
      c.fillText('All men are mortal.', 22, 80); c.fillText('Socrates is a man.', 22, 104);
      c.beginPath(); c.moveTo(20, 112); c.lineTo(200, 112); c.stroke(); c.fillText('\u2234 Socrates is mortal.', 22, 134);
      c.fillText('A = A      \u00ac(A \u2227 \u00acA)      A \u2228 \u00acA', 22, 190);
      c.beginPath(); c.moveTo(390, 60); c.lineTo(330, 170); c.lineTo(450, 170); c.closePath(); c.stroke();
      c.font = '12px "DejaVu Sans", sans-serif'; c.fillText('SYNTHESIS', 360, 50); c.fillText('THESIS', 300, 190); c.fillText('ANTITHESIS', 420, 190);
    }) }));
    board.position.set(0, 5.4, -12.7); g.add(board);
    const frame = box(13.5, 6.1, .2, lam(0x5c3b1f)); frame.position.set(0, 5.4, -12.82); g.add(frame);
    const ledge = box(13.5, .15, .4, lam(0x5c3b1f)); ledge.position.set(0, 2.55, -12.55); g.add(ledge);
    // clock
    const clk = new T.Mesh(new T.CylinderGeometry(.7, .7, .15, 12), lam(0xe9e1c6)); clk.rotation.x = Math.PI / 2; clk.position.set(9.5, 8.5, -12.65); g.add(clk);
    const hand1 = box(.06, .5, .05, lam(0x111111)); hand1.position.set(9.5, 8.7, -12.5); g.add(hand1);
    // windows on the left wall, with daylight
    for (const z of [-8, -3, 2]) {
      const w = plane(3, 4.5, new T.MeshBasicMaterial({ color: 0xd9d3b0 })); w.rotation.y = Math.PI / 2; w.position.set(-14.7, 4.5, z); g.add(w);
      const mull = box(.1, 4.5, .1, lam(0x2b2116)); mull.position.set(-14.6, 4.5, z); g.add(mull);
    }
    const sun = new T.DirectionalLight(0xffe6b0, .55); sun.position.set(-14, 8, -2); g.add(sun);
    // rows of student desks
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const x = side * (9.3 + row * 1.9), z = -8 + i * 3.2;
        const top = box(1.6, .12, 1.1, lam(0x6b4423)); top.position.set(x, -1.0, z); g.add(top);
        const leg = box(.12, 1.6, .9, lam(0x2a2a2a)); leg.position.set(x, -1.85, z); g.add(leg);
      }
    }
    g.add(bust(12, -2.7, -10, 1.1));
    // ceiling lights
    for (const x of [-4, 4]) {
      const tube = box(3, .15, .4, new T.MeshBasicMaterial({ color: 0xfff3d6 })); tube.position.set(x, 9.5, -1); g.add(tube);
      g.add(light(0xfff0d0, .7, 22, x, 9, -1, true));
    }
    g.add(new T.HemisphereLight(0xf2f0e0, 0x2a2418, .55));
    return { mote: 0xf2f4ee, rise: .05 };
  }

  function parthenon(g) {
    scene.fog = new T.Fog(0x3a1e36, 22, 70);
    const sky = new T.Mesh(new T.SphereGeometry(90, 16, 12), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, map: canvasTex(8, 128, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#120d2e'); gr.addColorStop(.38, '#4a2552'); gr.addColorStop(.47, '#c0563a'); gr.addColorStop(.5, '#f0a24a'); gr.addColorStop(1, '#2a1a1c');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
    }, false) }));
    g.add(sky);
    const starsG = new T.BufferGeometry(), sp = [];
    for (let i = 0; i < 300; i++) { const a = rnd() * Math.PI * 2, e = .25 + rnd() * 1.1; sp.push(Math.cos(a) * Math.cos(e) * 85, Math.sin(e) * 85, Math.sin(a) * Math.cos(e) * 85); }
    starsG.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    g.add(new T.Points(starsG, new T.PointsMaterial({ color: 0xfff6dd, size: .35, fog: false })));
    const moon = new T.Mesh(new T.IcosahedronGeometry(2.4, 1), new T.MeshBasicMaterial({ color: 0xffe8b8, fog: false })); moon.position.set(30, 34, -70); g.add(moon);
    const floorT = tex('venues/t_parthenon.png', true); floorT.wrapS = floorT.wrapT = T.RepeatWrapping; floorT.repeat.set(14, 14);
    const floor = plane(120, 120, lam(0x8a6a5e, { map: floorT })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2.7; floor.receiveShadow = true; g.add(floor);
    // the temple
    const stone = lam(0xd2ad8f), shade = lam(0xa98068);
    const T0 = new T.Group(); T0.position.set(0, -2.7, -24); g.add(T0);
    [[30, .7, 14, 0], [28.6, .7, 12.6, .7], [27.2, .7, 11.2, 1.4]].forEach(([w, h, d, y]) => { const s = box(w, h, d, shade); s.position.y = y + h / 2; T0.add(s); });
    const colGeo = new T.CylinderGeometry(.62, .72, 9.5, 10);
    const cols = [];
    for (let i = 0; i < 8; i++) cols.push([-11.2 + i * 3.2, 4.6]);
    for (let i = 0; i < 8; i++) cols.push([-11.2 + i * 3.2, -4.6]);
    for (let k = 1; k < 3; k++) { cols.push([-11.2, 4.6 - k * 3.1]); cols.push([11.2, 4.6 - k * 3.1]); }
    cols.forEach(([x, z], i) => {
      if (i === 6) { const b = new T.Mesh(new T.CylinderGeometry(.62, .72, 4.2, 10), stone); b.position.set(x, 2.1 + 2.1, z); T0.add(b); const d = new T.Mesh(new T.CylinderGeometry(.6, .62, 1.2, 10), stone); d.position.set(x + 1.3, 2.4, z + 1.6); d.rotation.set(1.4, 0, .3); T0.add(d); return; }
      const c = new T.Mesh(colGeo, stone); c.position.set(x, 2.1 + 4.75, z); c.castShadow = true; T0.add(c);
      const cap = box(1.7, .35, 1.7, stone); cap.position.set(x, 2.1 + 9.65, z); T0.add(cap);
    });
    const ent = box(26, 1.6, 11, stone); ent.position.y = 2.1 + 10.6; T0.add(ent);
    const fr = box(26.4, .4, 11.4, shade); fr.position.y = 2.1 + 11.6; T0.add(fr);
    const ped = new T.Mesh(new T.CylinderGeometry(1, 1, 11, 3, 1), stone); // triangular prism
    ped.rotation.set(Math.PI / 2, 0, Math.PI / 2); ped.scale.set(3.2, 1, 13.4); ped.position.y = 2.1 + 13.0; T0.add(ped);
    // a colonnade around the table, so the game is played inside the temple
    const colG = new T.CylinderGeometry(.55, .65, 11, 10);
    for (const x of [-9.5, 9.5, -13.5, 13.5]) for (const z of [-15, -10, -5, 0, 5, 10]) {
      if (Math.abs(x) > 10 && (z + 15) % 10) continue;
      const c = new T.Mesh(colG, stone); c.position.set(x, -2.7 + 5.5, z); c.castShadow = true; g.add(c);
      const base = box(1.5, .3, 1.5, shade); base.position.set(x, -2.55, z); g.add(base);
      const cap = box(1.6, .35, 1.6, stone); cap.position.set(x, 8.2, z); g.add(cap);
    }
    [-9.5, 9.5].forEach(x => { const beam = box(1.4, 1.1, 28, stone); beam.position.set(x, 8.9, -2.5); g.add(beam); });
    const fallen = new T.Mesh(new T.CylinderGeometry(.55, .6, 3.2, 10), stone); fallen.rotation.set(0, .5, Math.PI / 2); fallen.position.set(-7.6, -2.1, 6.5); g.add(fallen);
    // hills, cypresses, olive trees
    const hillM = lam(0x2b1828);
    for (let i = 0; i < 9; i++) { const h = new T.Mesh(new T.IcosahedronGeometry(12 + rnd() * 10, 0), hillM); h.position.set(-60 + i * 15, -10, -60 - rnd() * 10); h.scale.y = .5; g.add(h); }
    const treeM = lam(0x1d1420);
    [[-16, -14], [-19, -8], [17, -15], [20, -7], [-22, 2], [23, 3]].forEach(([x, z]) => { const t = new T.Mesh(new T.ConeGeometry(.9, 6 + rnd() * 2, 6), treeM); t.position.set(x, .3, z); g.add(t); });
    [[-12, 6], [13, 7]].forEach(([x, z]) => { const t = new T.Group(); const tr = box(.3, 2, .3, treeM); tr.position.y = -1.7; t.add(tr); for (let k = 0; k < 4; k++) { const b = new T.Mesh(new T.IcosahedronGeometry(1, 0), lam(0x3c4630)); b.position.set(rnd() * 1.4 - .7, -.3 + rnd() * .6, rnd() * 1.4 - .7); t.add(b); } t.position.set(x, 0, z); g.add(t); });
    // torches beside the table
    for (const x of [-8.5, 8.5]) {
      const post = new T.Mesh(new T.CylinderGeometry(.08, .12, 4.4, 6), lam(0x2a1a10)); post.position.set(x, -.5, -3); g.add(post);
      const bowl = new T.Mesh(new T.CylinderGeometry(.4, .2, .35, 7), lam(0x4a2e18)); bowl.position.set(x, 1.8, -3); g.add(bowl);
      const fl = new T.Mesh(new T.ConeGeometry(.3, .9, 6), new T.MeshBasicMaterial({ color: 0xffb040 })); fl.position.set(x, 2.4, -3); g.add(fl);
      flick.push({ mesh: fl, ph: rnd() * 10 });
      g.add(light(0xff8a30, 1.4, 16, x, 2.6, -3, true));
    }
    const dusk = new T.DirectionalLight(0xff9050, .45); dusk.position.set(-10, 6, -30); g.add(dusk);
    g.add(new T.HemisphereLight(0x8a5a9a, 0x2a1a1c, .55));
    return { mote: 0xffa050, rise: .22 };
  }

  function setVenue(v) {
    if (!VSTYLE[v]) v = 'library';
    if (v === venue) return;
    venue = v;
    flick = [];
    if (roomG) { scene.remove(roomG); disposeTree(roomG); }
    roomG = new T.Group();
    const info = ({ library, classroom, parthenon })[v](roomG);
    // a key light over the table so cards read well, with soft shadows
    const key = new T.SpotLight(0xfff0d8, .9, 30, .75, .6, 1.2);
    key.position.set(0, 13, 4); key.target.position.set(0, 0, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0005;
    roomG.add(key, key.target);
    roomG.add(new T.AmbientLight(0xffffff, .16));
    // floating dust, chalk or embers
    const n = 160, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rnd() - .5) * 24; pos[i * 3 + 1] = rnd() * 10 - 2; pos[i * 3 + 2] = (rnd() - .5) * 16 - 2; }
    const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.BufferAttribute(pos, 3));
    motes = new T.Points(mg, new T.PointsMaterial({ color: info.mote, size: .06, transparent: true, opacity: .75, depthWrite: false }));
    motes.userData.rise = info.rise;
    roomG.add(motes);
    scene.add(roomG);
    if (tableG) { scene.remove(tableG); disposeTree(tableG); }
    tableG = buildTable(v);
    scene.add(tableG);
    baked = null;
  }
  function disposeTree(o) { o.traverse(x => { if (x.geometry && x.geometry !== unitBox && x.geometry !== unitPlane && !x.geometry.keep) x.geometry.dispose(); }); }

  // ---------- figures around the table ----------
  // A seated figure dressed in a player's look (see looks.js). Faces +z, toward the table.
  const geo = {};
  const G_ = (k, f) => geo[k] || (geo[k] = Object.assign(f(), { keep: true }));
  function person(look) {
    const LK = window.LOOKS, L = LK.L, o = LK.clean(look);
    const g = new T.Group();
    const skinM = lam(L.skin.colors[o.skin]), hairM = lam(L.hairColor.colors[o.hairColor]);
    const clothC = L.outfitColor.colors[o.outfitColor], clothM = lam(clothC);
    const dark = lam(0x1a1410), white = lam(0xf4efe4);
    const add = (geom, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
      const m = new T.Mesh(geom, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m;
    };
    const cyl = G_('cyl', () => new T.CylinderGeometry(.42, .62, 1.5, 8));
    const ico = r => G_('ico' + r, () => new T.IcosahedronGeometry(r, 1));
    const ico0 = r => G_('ico0' + r, () => new T.IcosahedronGeometry(r, 0));
    const bx = G_('box', () => new T.BoxGeometry(1, 1, 1));
    const cone = G_('cone', () => new T.ConeGeometry(1, 1, 6));
    const tor = (r, t) => G_('tor' + r + t, () => new T.TorusGeometry(r, t, 5, 14));
    // body and clothes
    const outfit = o.outfit;
    if (outfit === 0) { // toga: cream body with a coloured sash
      add(cyl, lam(0xe6dcc6), 0, .2, 0);
      add(G_('sash', () => new T.CylinderGeometry(.47, .55, .32, 8)), clothM, 0, .45, 0, 1, 1, 1, 0, 0, .35);
    } else if (outfit === 1 || outfit === 4) { // robe / monk
      add(cyl, clothM, 0, .2, 0);
      add(tor(.34, .09), clothM, 0, 1.0, -.08, 1, 1, 1, Math.PI / 2.4, 0, 0); // hood folded back
      if (outfit === 4) add(tor(.5, .04), lam(0xc8a46a), 0, .25, 0, 1, 1, 1, Math.PI / 2, 0, 0); // rope belt
    } else if (outfit === 2) { // coat with white collar and buttons
      add(cyl, clothM, 0, .2, 0);
      add(cone, white, 0, .9, .18, .22, .3, .1, Math.PI, 0, 0);
      for (let k = 0; k < 3; k++) add(bx, lam(0xd9b44a), 0, .6 - k * .22, .5 + k * .025, .06, .06, .04);
    } else if (outfit === 3) { // hoodie with hood behind the head and a pocket
      add(cyl, clothM, 0, .2, 0);
      add(tor(.3, .12), clothM, 0, 1.02, -.12, 1, 1, 1, Math.PI / 2.6, 0, 0);
      add(bx, lam(new T.Color(clothC).multiplyScalar(.8).getHex()), 0, .15, .56, .5, .25, .05);
    } else { // sweater with a stripe
      add(cyl, clothM, 0, .2, 0);
      add(G_('stripe', () => new T.CylinderGeometry(.5, .53, .14, 8)), white, 0, .55, 0);
    }
    const armL = add(G_('arm', () => new T.CylinderGeometry(.11, .13, .8, 6)), outfit === 0 ? lam(0xe6dcc6) : clothM, -.42, .45, .3, 1, 1, 1, 1.2, 0, .35);
    const armR = armL.clone(); armR.position.x = .42; armR.rotation.z = -.35; g.add(armR);
    // head and face
    const head = add(ico(.3), skinM, 0, 1.25, 0, 1, 1.12, 1);
    const eyeG = G_('eye', () => new T.BoxGeometry(.055, .07, .03));
    add(eyeG, dark, -.1, 1.3, .27); add(eyeG, dark, .1, 1.3, .27);
    add(G_('mouth', () => new T.BoxGeometry(.1, .025, .03)), lam(0x7a3a2a), 0, 1.14, .285);
    if (o.face === 1) add(ico0(.2), hairM, 0, 1.06, .16, 1.1, 1, .9);
    if (o.face === 2) add(bx, hairM, 0, 1.19, .3, .2, .045, .05);
    if (o.face === 3) { add(ico0(.2), hairM, 0, 1.02, .17, 1.1, 1.1, .9); add(cone, hairM, 0, .78, .2, .14, .35, .1, Math.PI, 0, 0); }
    if (o.face === 4) { const ch = lam(0xe8798a); add(eyeG, ch, -.17, 1.2, .24, 1.2, .6, 1); add(eyeG, ch, .17, 1.2, .24, 1.2, .6, 1); }
    if (o.eyes === 1) { const gl = tor(.065, .012); add(gl, dark, -.1, 1.3, .3); add(gl, dark, .1, 1.3, .3); add(bx, dark, 0, 1.3, .3, .07, .015, .015); }
    if (o.eyes === 2) add(bx, lam(0x0b0b10), 0, 1.3, .3, .32, .08, .03);
    if (o.eyes === 3) { add(tor(.075, .014), lam(0xd9b44a), .1, 1.3, .3); add(bx, lam(0xd9b44a), .16, 1.18, .3, .01, .2, .01); }
    // hair
    const hs = o.hair;
    if (hs !== 0) add(ico0(.31), hairM, 0, 1.36, -.07, 1, .8, 1);
    if (hs === 2) add(bx, hairM, 0, 1.08, -.22, .58, .55, .2);
    if (hs === 3) add(ico0(.13), hairM, 0, 1.68, -.08);
    if (hs === 4) for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; add(ico0(.12), hairM, Math.cos(a) * .27, 1.36 + Math.sin(k * 2.3) * .06, Math.sin(a) * .22 - .05); }
    if (hs === 5) for (let k = 0; k < 7; k++) { const a = (k / 6 - .5) * 2.2; add(cone, hairM, Math.sin(a) * .2, 1.55, -.05 - Math.cos(a) * .05, .08, .3, .08, 0, 0, -a * .6); }
    if (hs === 6) add(bx, hairM, 0, 1.22, -.05, .66, .36, .58);
    // hats
    const hat = o.hat;
    if (hat === 1) add(tor(.3, .05), lam(0x4f8a3a), 0, 1.5, -.02, 1, 1, 1, Math.PI / 2.2, 0, 0);
    if (hat === 2) { add(G_('brim', () => new T.CylinderGeometry(.42, .42, .04, 10)), dark, 0, 1.55, -.03); add(G_('crown', () => new T.CylinderGeometry(.25, .27, .45, 10)), dark, 0, 1.8, -.03); add(G_('band', () => new T.CylinderGeometry(.272, .272, .08, 10)), clothM, 0, 1.62, -.03); }
    if (hat === 3) { add(G_('brim', () => new T.CylinderGeometry(.42, .42, .04, 10)), lam(0x2a2a7a), 0, 1.55, -.03); add(cone, lam(0x2a2a7a), 0, 1.95, -.05, .3, .8, .3, -.15, 0, 0); add(G_('star', () => new T.OctahedronGeometry(.06)), lam(0xffd66e), 0, 1.85, .14); }
    if (hat === 4) add(G_('beret', () => new T.CylinderGeometry(.33, .3, .1, 10)), clothM, .05, 1.6, -.04, 1, 1, 1, .15, 0, -.2);
    if (hat === 5) { add(G_('cap', () => new T.CylinderGeometry(.27, .29, .18, 10)), dark, 0, 1.58, -.03); add(bx, dark, 0, 1.69, -.03, .7, .03, .7, 0, Math.PI / 4, 0); add(bx, lam(0xd9b44a), .3, 1.6, .15, .02, .2, .02); }
    if (hat === 6) { const gold = lam(0xe6b422); add(G_('crownB', () => new T.CylinderGeometry(.3, .3, .14, 8, 1, true)), gold, 0, 1.6, -.04); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(cone, gold, Math.cos(a) * .29, 1.73, Math.sin(a) * .29 - .04, .06, .14, .06); } }
    g.userData.head = head;
    return g;
  }
  function figure(color, seed, look) {
    const g = new T.Group();
    const chair = box(1.5, 2.6, .25, lam(0x2a1a10)); chair.position.set(0, 0, -.55); g.add(chair);
    const cushion = box(1.1, 1.6, .06, lam(color)); cushion.position.set(0, .4, -.4); g.add(cushion);
    const p = person(look || window.LOOKS.random(seed)); g.add(p);
    const halo = new T.Mesh(new T.TorusGeometry(.38, .04, 4, 14), new T.MeshBasicMaterial({ color: 0xffcf4a })); halo.rotation.x = Math.PI / 2; halo.position.y = 2.25; halo.visible = false; g.add(halo);
    const fan = new T.Group(); fan.position.set(0, .62, .62); fan.rotation.x = -.95; g.add(fan);
    g.userData = { halo, fan, head: p };
    return g;
  }
  // A turning preview of one look, in its own small canvas (the look editor).
  W.avatar = function (canvas, look) {
    let r;
    try { r = new T.WebGLRenderer({ canvas, antialias: false, alpha: true }); } catch (e) { return null; }
    r.outputEncoding = T.sRGBEncoding;
    const sc = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 50);
    cam.position.set(0, 1.5, 5.2); cam.lookAt(0, 1.0, 0);
    sc.add(new T.HemisphereLight(0xfff3dc, 0x3a2a20, 1.1));
    const d = new T.DirectionalLight(0xffffff, .9); d.position.set(2, 4, 3); sc.add(d);
    let p = null, raf = 0, t = 0, alive = true;
    const set = lk => { if (p) { sc.remove(p); } p = person(lk); sc.add(p); };
    set(look);
    const size = () => { const w = canvas.clientWidth || 220, h = canvas.clientHeight || 260; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    size();
    const loop = () => { if (!alive) return; raf = requestAnimationFrame(loop); t += .016; if (p) p.rotation.y = Math.sin(t * .6) * .6; r.render(sc, cam); };
    loop();
    return { set, dispose() { alive = false; cancelAnimationFrame(raf); r.dispose(); try { r.forceContextLoss(); } catch {} } };
  };

  // ---------- syncing the board to the game ----------
  let baked = null, seatsG = null, seatsKey = '', forumG = null, forumKey = '', pawns = [];
  function getPile(name, scale, back) {
    let p = piles.get(name);
    if (!p) { p = makePile(scale, back); piles.set(name, p); dyn.add(p.g); pileZone(name, p); }
    return p;
  }

  W.sync = function (v) {
    if (!renderer) return;
    view = v;
    const s = v.s, n = s.players.length;
    setVenue(s.cfg.venue);
    const bk = venue + '|' + s.cfg.goal;
    if (!baked || baked.key !== bk) {
      baked = { key: bk };
      const mat = tableG.userData.topMat;
      bakeTable(venue, s.cfg.goal).then(t => { if (baked && baked.key === bk) { mat.map = t; mat.color.setHex(0xffffff); mat.needsUpdate = true; } });
    }
    const used = new Set();
    const use = (name, scale, back) => { used.add(name); return getPile(name, scale, back); };
    // market
    // the Agora: the face-up row (oldest on the left), the Agora deck, and the cards that left
    v.kingdom.forEach((k, i) => {
      const p = use('slot-' + i, 1); p.g.position.set(-5.05 + i * .76, 0, ROW.logic);
      const left = s.supply[k]; p.set(left > 0 ? Math.min(left, 10) : 0, v.img(k), left <= 0); p.can = v.can.has(k);
    });
    if (s.agora) {
      const ad = use('agoraDeck', 1, true); ad.g.position.set(-5.05, 0, ROW.fall); ad.set(s.agora.deck.length, BACK);
      const ao = use('agoraOut', 1); ao.g.position.set(-4.0, 0, ROW.fall); ao.g.rotation.y = -.12;
      ao.set(s.agora.out.length, s.agora.out.length ? v.img(s.agora.out[s.agora.out.length - 1]) : null);
    }
    s.phils.forEach((ph, i) => { const p = use('phil-' + ph, 1); p.g.position.set(1.3 + i * .76, 0, ROW.logic); p.set(1, v.pimg(ph)); p.can = v.canPhil.has(ph); });
    [1, 2].forEach((k, i) => { const p = use('pile-' + k, 1); p.g.position.set(1.3 + i * .76, 0, ROW.fall); const left = s.supply[k]; p.set(left > 0 ? Math.min(left, 14) : 0, v.img(k), left <= 0); p.can = v.can.has(k); });
    // oblivion
    const tp = use('trash', .85); tp.g.position.set(3.55, .02, ROW.fall + .02); tp.g.rotation.y = .3;
    tp.set(s.trash.length, s.trash.length ? v.img(s.trash[s.trash.length - 1]) : null); tp.fm.color.setHex(s.trash.length ? 0x8a7a6a : 0xffffff);
    // seats: me at the near edge, rivals across the table
    const me = v.me, rivals = v.order;
    const looks = v.looks || [];
    const key = rivals.join(',') + '|' + n + '|' + JSON.stringify(rivals.map(pi => looks[pi] || null));
    if (seatsKey !== key) {
      seatsKey = key;
      if (seatsG) { dyn.remove(seatsG); disposeTree(seatsG); }
      seatsG = new T.Group(); dyn.add(seatsG);
      const xs = rivals.length === 1 ? [0] : rivals.map((_, j) => -4.2 + j * 8.4 / (rivals.length - 1));
      rivals.forEach((pi, j) => {
        const f = figure(COLORS[pi], pi + 2, looks[pi]);
        f.position.set(xs[j], 0, -4.45); f.userData.pi = pi; f.userData.x = xs[j];
        seatsG.add(f);
      });
      seatsG.userData.xs = xs;
    }
    const xs = seatsG.userData.xs;
    rivals.forEach((pi, j) => {
      const x = xs[j], p = s.players[pi];
      const st = use('stage-' + pi, .8); st.g.position.set(x - .64, 0, ROW.rival); st.set(p.phil >= 0 ? 1 : 0, p.phil >= 0 ? v.pimg(p.phil) : null);
      const dk = use('deck-' + pi, .8, true); dk.g.position.set(x, 0, ROW.rival); dk.set(p.deck.length, BACK);
      const dc = use('disc-' + pi, .8); dc.g.position.set(x + .64, 0, ROW.rival); dc.set(p.disc.length, p.disc.length ? v.img(p.disc[p.disc.length - 1]) : null);
      const fig = seatsG.children[j];
      const fan = fig.userData.fan;
      const hn = Math.min(p.hand.length, 7);
      if (fan.children.length !== hn) {
        while (fan.children.length) fan.remove(fan.children[0]);
        for (let k = 0; k < hn; k++) {
          const c = new T.Mesh(unitPlane, new T.MeshLambertMaterial({ map: tex(BACK), side: T.DoubleSide }));
          c.scale.set(CW * .55, CH * .55, 1); c.position.set((k - (hn - 1) / 2) * .13, 0, k * .004); c.rotation.z = -(k - (hn - 1) / 2) * .16;
          fan.add(c);
        }
      }
      fig.userData.on = v.decider === pi;
      fig.userData.hit = v.hit === pi;
      pointZone('hand-' + pi, () => new T.Vector3(x, .75, -3.85), .35, .3);
      pointZone('seat-' + pi, () => new T.Vector3(x, 1.72, -4.45), .01, .01);
    });
    // my piles at the near-left corner
    if (s.players[me]) {
      const p = s.players[me];
      const st = use('stage-' + me, 1); st.g.position.set(-5.3, 0, ROW.mine); st.set(p.phil >= 0 ? 1 : 0, p.phil >= 0 ? v.pimg(p.phil) : null);
      const dk = use('deck-' + me, 1, true); dk.g.position.set(-4.45, 0, ROW.mine); dk.set(p.deck.length, BACK);
      const dc = use('disc-' + me, 1); dc.g.position.set(-3.6, 0, ROW.mine); dc.set(p.disc.length, p.disc.length ? v.img(p.disc[p.disc.length - 1]) : null);
    }
    // forum: the cards played this turn
    const played = s.phase === 'over' ? [] : s.act.played;
    const fk = played.join(',') + '|' + s.turn + '|' + s.seq;
    if (forumKey !== fk) {
      forumKey = fk;
      for (const [name, p] of [...piles]) if (name.startsWith('forum-')) { dyn.remove(p.g); piles.delete(name); zones.delete(name); }
    }
    const span = 7.2, step = played.length > 1 ? Math.min(.74, span / (played.length - 1)) : 0;
    played.forEach((k, j) => {
      const p = use('forum-' + j, .95); p.g.position.set(-5.0 + j * step, j * .004, ROW.forum); p.g.rotation.y = ((j * 37) % 7 - 3) * .025; p.set(1, v.img(k));
    });
    pointZone('forum', () => new T.Vector3(-1.4, 0, ROW.forum), 3.8, .5);
    pointZone('forumInfo', () => new T.Vector3(3.6, 0, ROW.forum), 1.2, .3);
    // drop piles no longer on the table
    for (const [name, p] of [...piles]) if (!used.has(name)) { dyn.remove(p.g); piles.delete(name); zones.delete(name); }
    // pawns on the path to enlightenment
    while (pawns.length < n) {
      const g = new T.Group(), m = lam(COLORS[pawns.length]);
      const c = new T.Mesh(new T.ConeGeometry(.13, .34, 7), m); c.position.y = .17; c.castShadow = true; g.add(c);
      const h = new T.Mesh(new T.IcosahedronGeometry(.1, 0), m); h.position.y = .38; g.add(h);
      g.position.set(trackX(0, s.cfg.goal), 0, ROW.track);
      dyn.add(g); pawns.push({ g, tx: 0, tz: 0 });
    }
    while (pawns.length > n) { const p = pawns.pop(); dyn.remove(p.g); }
    const seen = {};
    s.players.forEach((p, i) => {
      const v2 = Math.min(p.pts, s.cfg.goal), k = seen[v2] = (seen[v2] || 0) + 1;
      pawns[i].tx = trackX(v2, s.cfg.goal) + (k - 1) * .12; pawns[i].tz = ROW.track + (k - 1) * .16 - .1;
      const pg = pawns[i].g;
      pointZone('pawn-' + i, () => new T.Vector3(pg.position.x, .3, pg.position.z), .15, .15);
    });
    if (!trackG || trackG.userData.goal !== s.cfg.goal) buildTrack(s.cfg.goal);
    applyHidden();
    layout();
  };

  let trackG = null;
  function buildTrack(goal) {
    if (trackG) dyn.remove(trackG);
    trackG = new T.Group(); trackG.userData.goal = goal;
    const step = goal <= 30 ? 1 : goal <= 60 ? 2 : 5, m = lam(0x8f8678), m5 = lam(0xc9952f);
    for (let v = 0; v <= goal; v += step) {
      const big = v % 5 === 0;
      const st = new T.Mesh(new T.CylinderGeometry(big ? .13 : .09, big ? .15 : .1, .05, 6), big ? m5 : m);
      st.position.set(trackX(v, goal), .025, ROW.track); trackG.add(st);
    }
    const goalM = new T.Mesh(new T.CylinderGeometry(.26, .3, .14, 10), new T.MeshLambertMaterial({ color: 0xffcf4a, emissive: 0x7a4c08 }));
    goalM.position.set(trackX(goal, goal) + .45, .07, ROW.track); trackG.add(goalM);
    dyn.add(trackG);
  }

  W.setHidden = h => { hidden = h; applyHidden(); };
  function applyHidden() {
    if (!view) return;
    const played = view.s.phase === 'over' ? 0 : view.s.act.played.length;
    for (let j = 0; j < played; j++) { const p = piles.get('forum-' + j); if (p) p.g.visible = j < played - (hidden.forum || 0); }
    for (const [name, p] of piles) if (name.startsWith('stage-')) p.g.visible = !(hidden.stage || {})[name.slice(6)];
  }
  W.bump = name => { const p = piles.get(name); if (p) p.bump = 1; };
  W.shake = () => { shakeT = .35; };

  // ---------- play effects in the room: low-poly bits and a flash of light ----------
  const bits = [];
  const BITS = {
    L: { geo: () => new T.OctahedronGeometry(.07), color: 0xffd66e, light: 0xffc850, n: 22, up: 3.2, spread: 2.4, grav: 2.5, life: 1.1 },
    F: { geo: () => new T.TetrahedronGeometry(.09), color: 0xb3121c, light: 0xff2a2a, n: 18, up: 2.4, spread: 2.8, grav: 6, life: 1, smoke: 0x2a0a10 },
    I: { geo: () => new T.CylinderGeometry(.09, .09, .025, 8), color: 0xf1c24a, light: 0xffe08a, n: 10, up: 3.6, spread: 1.2, grav: 7, life: 1.1 },
    karma: { geo: () => new T.IcosahedronGeometry(.06), color: 0xd8c2ff, light: 0xa070ff, n: 12, up: 1.4, spread: .9, grav: -.6, life: 1.3, orbit: 1 },
  };
  const geoCache = {};
  W.burst = (name, kind) => {
    if (!renderer || !W.active || !zones.has(name) || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const B = BITS[kind] || BITS.L;
    const c = new T.Vector3(); const pts = zones.get(name)(); pts.forEach(v => c.add(v)); c.divideScalar(pts.length); c.y += .25;
    const geo = geoCache[kind] || (geoCache[kind] = B.geo());
    for (let i = 0; i < B.n; i++) {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: B.color, transparent: true }));
      const a = Math.random() * Math.PI * 2, sp = B.spread * (.4 + Math.random() * .6);
      m.position.copy(c);
      dyn.add(m);
      bits.push({ m, v: new T.Vector3(Math.cos(a) * sp, B.up * (.5 + Math.random() * .7), Math.sin(a) * sp * .6), spin: new T.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9), t: 0, life: B.life * (.7 + Math.random() * .5), grav: B.grav, orbit: B.orbit ? { c: c.clone(), a, r: .3 } : null });
    }
    if (B.smoke) for (let i = 0; i < 7; i++) {
      const m = new T.Mesh(geoCache.smoke || (geoCache.smoke = new T.IcosahedronGeometry(.22, 0)), new T.MeshBasicMaterial({ color: B.smoke, transparent: true, opacity: .7 }));
      m.position.copy(c).add(new T.Vector3((Math.random() - .5) * .8, 0, (Math.random() - .5) * .4));
      dyn.add(m);
      bits.push({ m, v: new T.Vector3((Math.random() - .5) * .6, .7 + Math.random() * .5, (Math.random() - .5) * .3), spin: new T.Vector3(1, 1, 0), t: 0, life: 1.3, grav: -.3, grow: 2.2, op: .7 });
    }
    const l = new T.PointLight(B.light, 3.5, 6, 2); l.position.copy(c).add(new T.Vector3(0, .8, 0)); dyn.add(l);
    bits.push({ light: l, t: 0, life: .7 });
    const ring = new T.Mesh(geoCache.ring || (geoCache.ring = new T.RingGeometry(.35, .45, 24)), new T.MeshBasicMaterial({ color: B.color, transparent: true, side: T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(c); ring.position.y -= .2; dyn.add(ring);
    bits.push({ m: ring, ring: 1, t: 0, life: .7 });
    const p = piles.get(name); if (p) p.bump = 1;
    return true;
  };
  function stepBits(dt) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.t += dt;
      const k = b.t / b.life;
      if (k >= 1) { if (b.m) { dyn.remove(b.m); b.m.material.dispose(); } if (b.light) dyn.remove(b.light); bits.splice(i, 1); continue; }
      if (b.light) { b.light.intensity = 3.5 * (1 - k); continue; }
      if (b.ring) { const s = 1 + k * 5; b.m.scale.set(s, s, s); b.m.material.opacity = 1 - k; continue; }
      if (b.orbit) { b.orbit.a += dt * 4; b.orbit.r += dt * .7; b.m.position.set(b.orbit.c.x + Math.cos(b.orbit.a) * b.orbit.r, b.m.position.y + b.v.y * dt, b.orbit.c.z + Math.sin(b.orbit.a) * b.orbit.r * .6); }
      else { b.v.y -= b.grav * dt; b.m.position.addScaledVector(b.v, dt); }
      b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt; b.m.rotation.z += b.spin.z * dt;
      if (b.grow) { const s = 1 + k * b.grow; b.m.scale.set(s, s, s); b.m.material.opacity = b.op * (1 - k); }
      else b.m.material.opacity = k < .6 ? 1 : 1 - (k - .6) / .4;
    }
  }

  // ---------- projection and the buttons over the scene ----------
  const tmp = new T.Vector3();
  function rectOf(name) {
    const z = zones.get(name);
    if (!z) return null;
    const r = canvas.getBoundingClientRect();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const v of z()) {
      tmp.copy(v).project(camera);
      const x = r.left + (tmp.x + 1) / 2 * r.width, y = r.top + (1 - tmp.y) / 2 * r.height;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { left: x0, top: y0, width: x1 - x0, height: y1 - y0, right: x1, bottom: y1 };
  }
  W.rect = rectOf;
  function layout() {
    document.querySelectorAll('[data-hit]').forEach(el => {
      const r = rectOf(el.dataset.hit);
      if (!r) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (el.dataset.anchor === 'top') {
        el.style.transform = `translate(${Math.round(r.left + r.width / 2)}px,${Math.round(r.top)}px) translate(-50%,-100%)`;
      } else if (el.dataset.anchor === 'center') {
        el.style.transform = `translate(${Math.round(r.left + r.width / 2)}px,${Math.round(r.top + r.height / 2)}px) translate(-50%,-50%)`;
      } else {
        el.style.transform = `translate(${Math.round(r.left)}px,${Math.round(r.top)}px)`;
        el.style.width = Math.round(r.width) + 'px'; el.style.height = Math.round(r.height) + 'px';
      }
    });
  }
  W.layout = layout;
  W.resize = () => { if (renderer) frame(); };
  W.hover = name => { hover = name; };

  // ---------- camera ----------
  function frame() {
    const w = host.clientWidth, h = host.clientHeight;
    const lines = { chunky: 560, medium: 1000, sharp: 1e5 }[W.detail] || 1000;
    const ps = Math.min(1, lines / h) * (W.crisp ? 2 : 1);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.max(2, Math.round(w * ps)), Math.max(2, Math.round(h * ps)), false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitCamera();
  }
  // Find the closest camera that still shows the whole table and the rivals' heads and nameplates.
  const FIT = [[-6.8, 0, -4.1], [6.8, 0, -4.1], [-6.8, 0, 4.15], [6.8, 0, 4.15], [-4.6, 2.9, -4.45], [4.6, 2.9, -4.45]].map(a => new T.Vector3(...a));
  function place(d, lz) {
    const el = T.MathUtils.degToRad(W.tune.el);
    camera.position.set(0, Math.sin(el) * d, lz + Math.cos(el) * d);
    camera.lookAt(0, 0, lz - .35);
    camera.updateMatrixWorld();
  }
  function spread() {
    let x = 0, y0 = 1, y1 = -1;
    for (const p of FIT) { tmp.copy(p).project(camera); x = Math.max(x, Math.abs(tmp.x)); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y); }
    return { x, y0, y1 };
  }
  function fitCamera() {
    let lz = .3, d = 15;
    const k = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    for (let it = 0; it < 5; it++) {
      let lo = 4, hi = 80;
      for (let n = 0; n < 24; n++) {
        const mid = (lo + hi) / 2; place(mid, lz);
        const f = spread();
        if (f.x <= .97 && f.y0 >= -.97 && f.y1 <= .95) hi = mid; else lo = mid;
      }
      d = hi; place(d, lz);
      const f = spread(), c = (f.y0 + f.y1) / 2;
      lz -= c * d * k * .9;
    }
    W.dist = d; W.lookZ = lz;
  }

  function tick() {
    raf = requestAnimationFrame(tick);
    if (!W.active || document.hidden) return;
    const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
    const el = T.MathUtils.degToRad(W.tune.el);
    sway += dt;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    const sx = Math.sin(sway * .23) * .25 * calm, sy = Math.sin(sway * .31) * .08 * calm;
    let shx = 0;
    if (shakeT > 0) { shakeT -= dt; shx = (Math.random() - .5) * shakeT * .5; }
    look.z = W.lookZ ?? .3;
    camera.position.set(look.x + sx + shx, look.y + Math.sin(el) * W.dist + sy, look.z + Math.cos(el) * W.dist);
    camera.lookAt(look.x + sx * .4, look.y, look.z - .35);
    for (const f of flick) {
      const n = Math.sin(t * 7 + f.ph) * .5 + Math.sin(t * 13.3 + f.ph * 2) * .3 + (Math.random() - .5) * .25;
      if (f.l) f.l.intensity = f.base * (1 + n * .12);
      if (f.mesh) f.mesh.scale.set(1 + n * .15, 1 + n * .3, 1 + n * .15);
    }
    if (motes) {
      const a = motes.geometry.attributes.position, rise = motes.userData.rise;
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) + dt * rise * (.5 + (i % 7) / 7);
        if (y > 8) y = -2;
        a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t * .3 + i) * dt * .05);
      }
      a.needsUpdate = true;
    }
    for (const [name, p] of piles) {
      const target = name === hover ? .16 : 0;
      p.lift += (target - p.lift) * Math.min(1, dt * 14);
      if (p.bump > 0) p.bump = Math.max(0, p.bump - dt * 3);
      const b = Math.sin(p.bump * Math.PI) * .12;
      p.g.position.y = (p.g.userData.y0 ?? (p.g.userData.y0 = p.g.position.y)) + p.lift + b;
      p.glow.material.opacity = p.can ? .45 + Math.sin(t * 4) * .25 : 0;
    }
    stepBits(dt);
    for (const p of pawns) {
      p.g.position.x += (p.tx - p.g.position.x) * Math.min(1, dt * 4);
      p.g.position.z += (p.tz - p.g.position.z) * Math.min(1, dt * 4);
      const moving = Math.abs(p.tx - p.g.position.x) > .02;
      p.g.position.y = moving ? Math.abs(Math.sin(t * 14)) * .18 : 0;
    }
    if (seatsG) seatsG.children.forEach((f, i) => {
      const u = f.userData;
      u.halo.visible = !!u.on;
      u.halo.rotation.z = t;
      f.position.y = Math.sin(t * 1.3 + i) * .03 + (u.on ? .08 : 0);
      f.rotation.x = u.on ? .08 : 0;
      u.head.rotation.y = Math.sin(t * .5 + i * 2) * .25;
    });
    renderer.render(scene, camera);
    layout();
  }

  W.init = function (el) {
    if (renderer) return true;
    try {
      canvas = document.createElement('canvas');
      renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    } catch (e) { W.ok = false; return false; }
    if (!renderer.getContext()) { W.ok = false; return false; }
    host = el;
    host.appendChild(canvas);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(36, 1, .1, 200);
    dyn = new T.Group(); scene.add(dyn);
    frame();
    addEventListener('resize', () => { if (renderer) frame(); });
    tick();
    return true;
  };
  W.setDetail = d => { W.detail = d; if (canvas) canvas.style.imageRendering = d === 'sharp' ? 'auto' : 'pixelated'; if (renderer) frame(); };
  W.setActive = on => { W.active = on; if (host) host.style.display = on ? '' : 'none'; if (on) { frame(); clock.getDelta(); } };
  W.preview = v => { setVenue(v); };
  window.World = W;
})();
