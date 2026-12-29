// The shops on the public map: loading, searching and drawing them. Used by the home page and shops.html.
// Only approved shops whose owner ticked "Put my sign on the map" are here.
const Finder = (() => {
  const { esc, icon } = Profile;
  const SHORT = { fashion: "Clothes", food: "Food", phones: "Phones", beauty: "Beauty", home: "Home", health: "Health", cars: "Cars", events: "Events", other: "Other" };
  // Other words people type for each kind of shop.
  const WORDS = {
    fashion: "cloth clothes clothing fashion wear dress boutique tailor", food: "food eat eating restaurant buka kitchen canteen drinks bar snacks", phones: "phone phones gadget electronics repair laptop computer",
    beauty: "beauty hair salon barber makeup nails cosmetics", home: "home furniture household decor", health: "health pharmacy chemist medicine drugs clinic", cars: "car cars mechanic auto spare parts repair tyre", events: "event events hall party venue", other: ""
  };
  const SKIP = new Set("a an the shop shops store stores near nearby me my around here in at to for of and i want buy sell sells selling seller where can find lagos place places".split(" "));
  const plain = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const words = t => plain(t).split(/[^a-z0-9]+/).filter(Boolean);
  const stem = w => w.length > 3 ? w.replace(/(ie)?s$/, "") : w; // cloths -> cloth, phones -> phone

  // Metres between two [lat, lng] spots.
  function metres(a, b) {
    const r = d => d * Math.PI / 180, h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }
  const far = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;

  async function load() {
    const { shops } = await Profile.call("/api/listed");
    return shops.flatMap(s => {
      const p = PlaceCode.decode(s.code);
      return p.error ? [] : [{ ...s, at: [p.lat, p.lng], words: words([s.name, s.sells, ...s.items, WORDS[s.cat] || ""].join(" ")) }];
    });
  }
  // Every word typed must start a word the shop uses. "cloths store" finds every clothes shop.
  function search(shops, text, cat) {
    const ask = words(text).filter(w => !SKIP.has(w)).map(stem);
    return shops.filter(s => (!cat || s.cat === cat) && ask.every(t => s.words.some(w => w.startsWith(t))));
  }
  function sort(shops, me) {
    if (!me) return shops;
    shops.forEach(s => { s.away = metres(me, s.at); });
    return shops.sort((a, b) => a.away - b.away);
  }
  const link = s => `./?c=${s.code}&s=${s.id}`;
  function row(s) {
    const o = Profile.openNow(s.hours);
    return `<a class="shoprow" href="${esc(link(s))}" data-id="${esc(s.id)}"><span class="tile">${s.photo ? `<img src="/media/${esc(s.id)}/${esc(s.photo)}" alt="" loading="lazy">` : icon(s.cat)}</span>
      <span><b>${esc(s.name)}</b><span class="what">${esc(s.sells || Profile.CATEGORIES[s.cat])}</span>${o ? `<span class="openline ${o.open ? "yes" : "no"}">${o.open ? "Open now" : "Closed now"}</span>` : ""}</span>
      ${s.away === undefined ? "" : `<span class="far">${far(s.away)}</span>`}</a>`;
  }
  return { SHORT, load, search, sort, row, metres };
})();
