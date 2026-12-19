// Character looks: what each player's little figure wears at the 3D table.
// A look is a small object of option indexes; clean() makes any value (even one sent by
// another player online) safe to use.
(function () {
  const L = {
    skin: { label: 'Skin', colors: [0xf6d5b8, 0xe8b98f, 0xcf9a6c, 0xa8744e, 0x8a5636, 0x5e3a24] },
    hair: { label: 'Hair', names: ['Bald', 'Short', 'Long', 'Topknot', 'Curly', 'Wild', 'Bob'] },
    hairColor: { label: 'Hair colour', colors: [0x16110d, 0x3b2414, 0x6b4423, 0x8a3b1c, 0xd8b35a, 0x9a9a9a, 0xece8de, 0x3a6fd8, 0xe06aa0, 0x2fa35a] },
    face: { label: 'Face', names: ['Plain', 'Beard', 'Moustache', 'Long beard', 'Rosy cheeks'] },
    eyes: { label: 'Eyes', names: ['Plain', 'Round glasses', 'Sunglasses', 'Monocle'] },
    outfit: { label: 'Clothes', names: ['Toga', 'Robe', 'Coat', 'Hoodie', 'Monk', 'Sweater'] },
    outfitColor: { label: 'Clothes colour', colors: [0xe6dcc6, 0xc0392b, 0x2f5fb0, 0xd9a520, 0x2f8a4e, 0x7b4bb0, 0x22252b, 0x1f9a9a, 0xe0789a, 0x8a5a32] },
    hat: { label: 'Hat', names: ['None', 'Laurel', 'Top hat', 'Wizard hat', 'Beret', 'Graduation cap', 'Crown'] },
  };
  const KEYS = Object.keys(L);
  const size = k => (L[k].colors || L[k].names).length;
  function clean(x) {
    const o = {};
    for (const k of KEYS) {
      const v = x && Number.isInteger(x[k]) ? x[k] : 0;
      o[k] = Math.max(0, Math.min(size(k) - 1, v));
    }
    return o;
  }
  // A random look from a seed (computer players, and first-time players).
  function random(seed) {
    let s = (Math.abs(seed | 0) * 2654435761 + 12345) >>> 0;
    const r = n => { s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; return s % n; };
    const o = {};
    for (const k of KEYS) o[k] = r(size(k));
    if (r(3)) o.hat = 0;             // most people go bare-headed
    if (r(2)) o.eyes = 0;
    return o;
  }
  const seedOf = str => [...String(str)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
  window.LOOKS = { L, KEYS, size, clean, random, seedOf };
})();
