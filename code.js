// Place codes: an 8-character code that holds an exact spot in Lagos State by itself.
// No database is needed: any phone can turn the code back into the same spot.
//
// How it works (for whoever edits this later):
//  - Lagos State fits inside the box below.
//  - The box is cut into a fine grid (about 0.8 m north-south, 0.4 m east-west).
//  - The grid square number is written with 7 letters/digits (base 32), plus 1 check
//    character that catches most typing mistakes. Shown as XXXX-XXXX.
const PlaceCode = (() => {
  const BOX = { s: 6.30, n: 6.80, w: 2.65, e: 4.40 };
  const LAT_STEPS = 2 ** 16, LNG_STEPS = 2 ** 19;
  const ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O, U (easy to confuse)

  const inLagos = (lat, lng) => lat > BOX.s && lat < BOX.n && lng > BOX.w && lng < BOX.e;

  function check(vals) {
    let s = 0;
    vals.forEach((v, i) => { s += (i + 1) * v; });
    return ABC[s % 31];
  }

  function encode(lat, lng) {
    if (!inLagos(lat, lng)) return null;
    const a = Math.min(LAT_STEPS - 1, Math.floor((lat - BOX.s) / (BOX.n - BOX.s) * LAT_STEPS));
    const b = Math.min(LNG_STEPS - 1, Math.floor((lng - BOX.w) / (BOX.e - BOX.w) * LNG_STEPS));
    let n = a * LNG_STEPS + b;
    const vals = [];
    for (let i = 0; i < 7; i++) { vals.unshift(n % 32); n = Math.floor(n / 32); }
    const raw = vals.map(v => ABC[v]).join("") + check(vals);
    return raw.slice(0, 4) + "-" + raw.slice(4);
  }

  // Tidy what someone typed: capitals, no spaces or dashes, and fix look-alike letters.
  const clean = s => String(s).toUpperCase().replace(/[\s\-_.]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");

  // Returns {lat, lng} or {error}
  function decode(s) {
    const c = clean(s);
    if (c.length !== 8 || [...c].some(ch => !ABC.includes(ch))) return { error: "format" };
    const vals = [...c.slice(0, 7)].map(ch => ABC.indexOf(ch));
    if (check(vals) !== c[7]) return { error: "check" };
    const n = vals.reduce((t, v) => t * 32 + v, 0);
    const a = Math.floor(n / LNG_STEPS), b = n % LNG_STEPS;
    if (a >= LAT_STEPS) return { error: "check" };
    return {
      lat: BOX.s + (a + 0.5) / LAT_STEPS * (BOX.n - BOX.s),
      lng: BOX.w + (b + 0.5) / LNG_STEPS * (BOX.e - BOX.w),
      code: c.slice(0, 4) + "-" + c.slice(4)
    };
  }

  // A second spot near the first (for example the building behind an entrance gate),
  // written as 4 characters: up to 255 m away in each direction, to half a metre.
  const M = 111320;
  function encodeOffset(from, to) {
    const dy = Math.round((to.lat - from.lat) * M * 2) + 512;
    const dx = Math.round((to.lng - from.lng) * M * Math.cos(from.lat * Math.PI / 180) * 2) + 512;
    if (dx < 0 || dx > 1023 || dy < 0 || dy > 1023) return null;
    const n = dy * 1024 + dx;
    return [15, 10, 5, 0].map(sh => ABC[(n >> sh) & 31]).join("");
  }
  function decodeOffset(from, str) {
    const c = clean(str);
    if (c.length !== 4 || [...c].some(ch => !ABC.includes(ch))) return null;
    const n = [...c].reduce((t, ch) => t * 32 + ABC.indexOf(ch), 0);
    const dy = (Math.floor(n / 1024) - 512) / 2, dx = (n % 1024 - 512) / 2;
    return { lat: from.lat + dy / M, lng: from.lng + dx / (M * Math.cos(from.lat * Math.PI / 180)) };
  }

  return { encode, decode, clean, inLagos, encodeOffset, decodeOffset };
})();
