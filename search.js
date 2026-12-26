// Smarter free search for Lagos places and streets.
// The free map (OpenStreetMap) rarely has house numbers and some streets have no name,
// so a long search like "10 olaiya adio street obadore lagos" often finds nothing.
// We tidy the words, try a few variations on two free services, and if the street
// still isn't found we fall back to the area so the host can move the pin by hand.
const LagosSearch = (() => {
  const BBOX = "2.65,6.30,4.40,6.80";
  const TYPES = { st: "street", "st.": "street", str: "street", rd: "road", "rd.": "road", ave: "avenue", av: "avenue", "ave.": "avenue",
    cres: "crescent", cresc: "crescent", cl: "close", est: "estate", dr: "drive", ln: "lane", way: "way", off: "off" };
  const STREET_WORDS = /^(street|road|avenue|crescent|close|drive|lane|way|layout|estate|boulevard|expressway|highway)$/;
  const DROP = /^(lagos|nigeria|state|no|no\.|number|plot|house|block|flat|shop|along|by|near|beside|opposite|opp|in|at|the)$/;

  // "10, Olaiya Adio St. Obadore, Lagos" -> words without numbers, filler or "Lagos"
  function words(q) {
    return q.toLowerCase().replace(/[,;()]/g, " ").split(/\s+/).filter(Boolean)
      .map(w => TYPES[w] || w)
      .filter(w => !/^\d+[a-z]?$/.test(w) && !/^\d+[\/-]\d+$/.test(w) && !DROP.test(w));
  }
  // The searches to try, best first
  function variants(q) {
    const w = words(q);
    const out = [];
    const add = s => { s = s.trim(); if (s.length >= 3 && !out.includes(s)) out.push(s); };
    add(w.join(" "));                                  // olaiya adio street obadore
    const ti = w.findIndex(x => STREET_WORDS.test(x));
    if (ti > 0) {
      add(w.slice(0, ti + 1).join(" "));               // olaiya adio street
      add(w.slice(0, ti).join(" "));                   // olaiya adio
      const area = w.slice(ti + 1).join(" ");
      if (area) add(`${w.slice(0, ti).join(" ")} ${area}`); // olaiya adio obadore
    } else add(w.filter(x => !STREET_WORDS.test(x)).join(" "));
    return out;
  }
  // Words after the street type are usually the area ("obadore")
  function areaOf(q) {
    const w = words(q), ti = w.findIndex(x => STREET_WORDS.test(x));
    return ti >= 0 ? w.slice(ti + 1).join(" ") : "";
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));
  async function photon(q) {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=6.52&lon=3.38&limit=8&lang=en&bbox=${BBOX}`;
    const data = await (await fetch(url)).json();
    return (data.features || []).map(f => {
      const p = f.properties, [lng, lat] = f.geometry.coordinates;
      const main = p.name || [p.housenumber, p.street].filter(Boolean).join(" ") || p.district || p.city;
      const sub = [p.name && p.street ? [p.housenumber, p.street].filter(Boolean).join(" ") : null, p.district || p.locality, p.city].filter(Boolean).filter(x => x !== main).join(", ");
      return { lat, lng, main, sub, kind: p.osm_key === "highway" ? "street" : p.type };
    });
  }
  async function nominatim(q) {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=ng&bounded=1&viewbox=2.65,6.80,4.40,6.30&q=${encodeURIComponent(q)}`;
    const list = await (await fetch(url)).json();
    return list.map(r => {
      const [main, ...rest] = r.display_name.split(", ");
      return { lat: +r.lat, lng: +r.lon, main, sub: rest.filter(x => !/^(Nigeria|\d{6})$/.test(x)).slice(0, 3).join(", "), kind: r.category === "highway" ? "street" : r.type };
    });
  }
  function tidy(list) {
    const seen = new Set();
    return list.filter(s => s.main && PlaceCode.inLagos(s.lat, s.lng)).filter(s => {
      const k = s.main.toLowerCase() + "|" + s.lat.toFixed(3) + s.lng.toFixed(3);
      if (seen.has(k)) return false; seen.add(k); return true;
    });
  }

  // quick = while typing (one free service, two tries); full = on Search/Enter (everything)
  async function find(q, full) {
    const vs = variants(q);
    let found = [];
    for (const [i, v] of vs.entries()) {
      if (!full && i > 1) break;
      found = tidy(found.concat(await photon(v).catch(() => [])));
      if (found.length) return { list: found };
    }
    if (full) {
      for (const v of vs.slice(0, 2)) {
        await wait(1100); // the free Nominatim service allows 1 search a second
        found = tidy(await nominatim(v).catch(() => []));
        if (found.length) return { list: found };
      }
      const area = areaOf(q);
      if (area && area.length >= 3) {
        const a = tidy(await photon(area).catch(() => []));
        if (a.length) return { list: a.slice(0, 4), areaOnly: area };
      }
    }
    return { list: [], tried: full };
  }
  return { find, variants, areaOf, words };
})();
