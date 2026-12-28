// The public map of shop signboards. Only approved businesses whose host asked for a signboard are here.
{
  const $ = id => document.getElementById(id), { esc } = Profile;
  const LAGOS = [6.5244, 3.3792], NAMES_FROM = 14; // zoom level where the pins show shop names
  let all = [], shown = [], cat = "", picked = null, me = null, meDot = null;

  const map = L.map("map", { zoomControl: false }).setView(LAGOS, 11);
  addMapLayers(map);
  const pins = L.layerGroup().addTo(map);

  const far = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m away` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km away`;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

  // "s" opens this shop's own page; "go" skips it and starts the directions.
  function link(b, go) {
    const q = new URLSearchParams({ c: b.code, s: b.id });
    if (go) {
      q.set("n", b.name); q.set("go", "1");
      if (b.addr) q.set("a", b.addr);
      if (b.note) q.set("d", b.note);
      if (b.gate) q.set("b", b.gate);
    }
    return `./?${q}`;
  }

  function say(html) { $("note").innerHTML = html; $("note").hidden = !html; }

  function drawCats() {
    const have = Object.keys(Profile.CATEGORIES).filter(k => all.some(b => b.board.cat === k));
    $("cats").hidden = have.length < 2;
    $("cats").innerHTML = ["", ...have].map(k => `<button type="button" data-cat="${k}" aria-pressed="${k === cat}">${k ? Profile.CATEGORIES[k] : "All"}</button>`).join("");
  }
  function draw() {
    shown = all.filter(b => !cat || b.board.cat === cat);
    if (me) shown.sort((a, b) => a.away - b.away);
    pins.clearLayers();
    for (const b of shown) {
      b.pin = L.marker(b.at, {
        title: b.name, alt: b.name, riseOnHover: true,
        icon: L.divIcon({ className: "signpin", iconSize: [0, 0], html: `<div><b>${esc(b.name)}</b><i></i></div>` })
      }).on("click", () => pick(b, true)).addTo(pins);
    }
    $("signs").innerHTML = shown.map((b, i) => `<article class="sign" data-i="${i}" aria-label="${esc(b.name)}">${Profile.sign(b)}
      <div class="signacts">${b.away === undefined ? "" : `<span>${far(b.away)}</span>`}<a class="ghost" href="${esc(link(b))}">See the shop</a><a class="go" data-go href="${esc(link(b, true))}">Get directions</a></div></article>`).join("");
    [...$("signs").children].forEach((c, i) => Profile.wire(c, shown[i]));
    $("signs").hidden = !shown.length;
    $("signs").scrollLeft = 0;
  }
  // The signboards cover the bottom of the map, so the map is centred on the part above them.
  const covered = () => $("signs").hidden ? 0 : $("signs").offsetHeight + 22; // 22 px gap below them
  function centre(at, zoom) {
    const p = map.project(at, zoom).add([0, covered() / 2]);
    map.setView(map.unproject(p, zoom), zoom, { animate: !calm });
  }
  function show(points) {
    const high = map.getSize().y, room = Math.max(60, high - covered()); // on a small phone there is little map left
    map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [50, Math.min(75, room * .4)], paddingBottomRight: [50, high - room + Math.min(30, room * .1)], maxZoom: 16, animate: false });
  }
  const fit = () => shown.length && show(shown.map(b => b.at));
  function mark(b) {
    picked?.pin?.getElement()?.classList.remove("on");
    picked?.pin?.setZIndexOffset(0);
    picked = b;
    b?.pin.getElement()?.classList.add("on");
    b?.pin.setZIndexOffset(1000);
  }
  function pick(b, scroll) {
    mark(b);
    centre(b.at, Math.max(map.getZoom(), NAMES_FROM));
    if (!scroll) return;
    const card = $("signs").children[shown.indexOf(b)];
    $("signs").scrollTo({ left: card.offsetLeft - ($("signs").clientWidth - card.offsetWidth) / 2, behavior: "instant" });
  }

  // Swiping through the signboards moves the map to the one in the middle.
  let still;
  $("signs").addEventListener("scroll", () => {
    clearTimeout(still);
    still = setTimeout(() => {
      const mid = $("signs").scrollLeft + $("signs").clientWidth / 2;
      let best = null, gap = Infinity;
      [...$("signs").children].forEach((c, i) => {
        const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
        if (d < gap) { gap = d; best = shown[i]; }
      });
      // On a wide screen several cards are in view, so a pin's card may not reach the middle.
      const p = picked && $("signs").children[shown.indexOf(picked)];
      const seen = p && p.offsetLeft >= $("signs").scrollLeft - 1 && p.offsetLeft + p.offsetWidth <= $("signs").scrollLeft + $("signs").clientWidth + 1;
      if (best && best !== picked && !seen) pick(best, false);
    }, 150);
  });
  $("signs").addEventListener("click", e => {
    const card = e.target.closest(".sign"); if (!card) return;
    const b = shown[+card.dataset.i];
    if (e.target.closest("[data-go]")) Profile.count(b.id, "directions");
    else if (!e.target.closest("a,button,video")) pick(b, true);
  });
  $("cats").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    cat = b.dataset.cat;
    $("cats").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    picked = null; draw(); fit();
  });
  const names = () => $("map").classList.toggle("names", map.getZoom() >= NAMES_FROM);
  map.on("zoomend", names);

  $("near").addEventListener("click", () => {
    $("near").disabled = true; $("near").textContent = "Finding you…";
    const done = text => { $("near").disabled = false; $("near").textContent = "Near me"; say(text); };
    if (!navigator.geolocation) return done("This phone can't share its location.");
    navigator.geolocation.getCurrentPosition(p => {
      me = [p.coords.latitude, p.coords.longitude];
      all.forEach(b => { b.away = map.distance(me, b.at); });
      meDot?.remove();
      meDot = L.marker(me, { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [20, 20] }), interactive: false }).addTo(map);
      draw(); done("");
      if (!shown.length) return;
      mark(shown[0]);
      show([me, shown[0].at]);
    }, e => done(e.code === 1 ? "Allow location for this site in your phone's settings, then press Near me again." : "We couldn't find where you are. Try again outside or near a window."),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });

  async function load() {
    if (!Profile.ON) return say("Signboards aren't available at this address yet.");
    say("Loading signboards…");
    let boards;
    try { ({ boards } = await Profile.call("/api/boards")); }
    catch (e) { say(`${esc(e.message)} <button type="button" class="ghost">Try again</button>`); $("note").querySelector("button").onclick = load; return; }
    all = boards.flatMap(b => { const at = PlaceCode.decode(b.code); return at.error ? [] : [{ ...b, at: [at.lat, at.lng] }]; });
    if (!all.length) return say('No signboards are up yet. Own a shop? <a href="create.html?business=1">Pin your place and put up the first one</a>.');
    say("");
    $("near").hidden = false;
    drawCats(); map.invalidateSize({ pan: false }); // the row of categories makes the map shorter
    draw(); fit(); names();
  }
  load();
}
