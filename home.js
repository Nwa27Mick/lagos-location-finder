// The home page: the opening, and the map of stores with its search box and banners.
const Home = (() => {
  const $ = id => document.getElementById(id), { esc, icon } = Profile, root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let map = null, signs, all = [], shown = [], cat = "", me = null, meDot = null, state = "loading", why = "", open = false, boards = false;
  try { boards = sessionStorage.getItem("w2s-boards") === "1"; } catch {}

  // ---------- the opening ----------
  if (calm) root.classList.add("skip");
  $("intro").addEventListener("click", e => {
    if (e.target.closest("#enter")) {
      try { sessionStorage.setItem("w2s-in", "1"); } catch {}
      root.classList.remove("intro"); show();
    } else root.classList.add("skip"); // a tap anywhere ends the animation
  });

  // ---------- signs and banners ----------
  const SPOTS = ["below", "left", "right"], pin = s => s.pin?.getElement();
  // With banners on, each store shows its picture, name and what it sells wherever there is room, closest first.
  // The others keep a small sign until the map is zoomed in or they are tapped.
  function arrange() {
    const taken = [], hits = (a, b) => a.left < b.right + 3 && a.right + 3 > b.left && a.top < b.bottom + 3 && a.bottom + 3 > b.top;
    const box = s => pin(s).querySelector(".sign").getBoundingClientRect();
    shown.forEach(s => pin(s)?.classList.remove("full", ...SPOTS));
    if (!boards) return;
    const small = new Map(shown.filter(pin).map(s => [s, box(s)])), view = $("homeMap").getBoundingClientRect(), top = $("over").getBoundingClientRect().bottom;
    // keep clear of the person's own dot and the buttons on the map
    for (const el of [meDot?.getElement(), $("near"), $("homeMap").querySelector(".layer-toggle")]) if (el) taken.push(el.getBoundingClientRect());
    for (const s of small.keys()) {
      const el = pin(s), fits = () => {
        const b = box(s);
        return b.left >= view.left && b.right <= view.right && b.top >= top && b.bottom <= view.bottom && !taken.some(t => hits(t, b)) && ![...small].some(([o, t]) => o !== s && !pin(o).classList.contains("full") && hits(t, b));
      };
      // above the spot, under it, or to one side
      el.classList.add("full");
      const free = ["", "below", "left", "right", "below left", "below right"].find(at => { el.classList.remove(...SPOTS); if (at) el.classList.add(...at.split(" ")); return fits(); });
      if (free === undefined) el.classList.remove("full", ...SPOTS); else taken.push(box(s));
    }
  }
  const banner = s => `<div><span class="sign"><em>${icon(s.cat)}</em>${s.photo ? `<img src="/media/${esc(s.id)}/${esc(s.photo)}" alt="">` : `<i class="nopic">${icon(s.cat)}</i>`}<span class="what"><b>${esc(s.name)}</b><small>${esc(s.sells || Profile.CATEGORIES[s.cat] || "")}</small></span></span><i class="pole"></i></div>`;
  function tap(s) { // a small sign opens into its banner; a banner opens the store's page
    const el = pin(s);
    if (el.classList.contains("full") || el.classList.contains("on")) return location.assign(Finder.link(s));
    shown.forEach(o => { pin(o)?.classList.remove("on"); o.pin.setZIndexOffset(0); });
    el.classList.add("on"); s.pin.setZIndexOffset(1000);
    const b = el.querySelector(".sign").getBoundingClientRect(), v = $("homeMap").getBoundingClientRect(), top = $("over").getBoundingClientRect().bottom;
    const x = b.left < v.left + 8 ? b.left - v.left - 8 : b.right > v.right - 8 ? b.right - v.right + 8 : 0, y = b.top < top + 6 ? b.top - top - 6 : 0;
    if (x || y) map.panBy([x, y], { animate: !calm });
  }
  function draw(move = true) {
    const text = $("find-q").value.trim();
    $("clear").hidden = !open; $("list").hidden = !open; $("codeHalf").hidden = open;
    const have = Object.keys(Finder.SHORT).filter(k => k === cat || all.some(s => s.cat === k));
    $("cats").hidden = !open || have.length < 2;
    $("cats").innerHTML = ["", ...have].map(k => `<button type="button" data-cat="${k}" aria-pressed="${k === cat && !(k === "" && text)}">${k ? Finder.SHORT[k] : "All"}</button>`).join("");
    shown = Finder.sort(Finder.search(all, text, cat), me);
    signs.clearLayers();
    for (const s of shown) {
      s.pin = L.marker(s.at, { title: s.name, alt: s.name, riseOnHover: true, icon: L.divIcon({ className: "signpin", iconSize: [0, 0], html: banner(s) }) }).on("click", () => tap(s)).addTo(signs);
    }
    const n = shown.length, what = cat ? `${Finder.SHORT[cat].toLowerCase()} ` : "";
    $("title").textContent = state === "loading" ? "Finding stores…" : state === "failed" ? "The stores didn't load" : !all.length ? "No stores on the map yet" : !n ? "No stores found" : `${n} ${what}${n === 1 ? "store" : "stores"}${me ? ", closest first" : ""}`;
    $("hint").innerHTML = state === "failed" ? `${esc(why)} <button type="button" class="textlink" id="again">Try again</button>`
      : state === "loading" ? "" : !all.length ? 'Own a store? <a href="my.html?go=locate">Be the first to put up your sign</a>.'
      : !n ? `Nothing matches ${text ? `"${esc(text)}"` : "that"} yet. Try another word, or <button type="button" class="textlink" id="seeAll">see all stores</button>` : esc(why);
    $("hint").hidden = !$("hint").innerHTML;
    $("rows").innerHTML = shown.map(Finder.row).join("");
    $("boards").setAttribute("aria-pressed", boards);
    $("boards").setAttribute("aria-label", boards ? "Hide store banners" : "Show all store banners");
    // while the list is closed, the map itself has to say why it is empty
    $("mapNote").textContent = open || !boards || state === "loading" ? "" : state === "failed" ? why : !all.length ? "No store has put up its sign yet." : "";
    $("mapNote").hidden = !$("mapNote").textContent;
    if (move) fit();
    arrange();
  }
  // With a location: the person and the five closest stores. Without: all of them.
  function fit() {
    map.invalidateSize({ pan: false });
    if (!shown.length) return me && map.setView(me, 15, { animate: false });
    const points = me && shown[0].away < 50000 ? [me, ...shown.slice(0, 5).map(s => s.at)] : shown.map(s => s.at);
    map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [55, $("over").offsetHeight + (boards ? 60 : 45)], paddingBottomRight: [70, 45], maxZoom: 17, animate: false });
  }
  function keep() { // so Back from a store returns to the same search
    const q = new URLSearchParams(), text = $("find-q").value.trim();
    if (text) q.set("q", text);
    if (cat) q.set("cat", cat);
    history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}`);
  }
  function close() { $("find-q").value = ""; cat = ""; open = false; $("find-q").blur(); keep(); draw(); }

  function locate(asked) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => {
      me = [p.coords.latitude, p.coords.longitude]; if (state !== "failed") why = "";
      meDot?.remove();
      meDot = L.marker(me, { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [20, 20] }), interactive: false }).addTo(map);
      draw();
    }, e => {
      if (state !== "failed") why = e.code === 1 ? "To see the closest stores first, allow location for this site in your phone's settings." : "We couldn't find where you are, so these aren't sorted by distance.";
      draw(asked);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }
  async function load() {
    state = "loading"; why = ""; draw(false);
    if (!Profile.ON) { state = "failed"; why = "The stores aren't available at this address."; return draw(false); }
    try { all = await Finder.load(); state = "ready"; } catch (e) { state = "failed"; why = e.message; }
    draw();
  }

  function start() {
    map = L.map("homeMap", { zoomControl: false, zoomSnap: .25 }).setView([6.5244, 3.3792], 11);
    addMapLayers(map, false, "bottomleft");
    signs = L.layerGroup().addTo(map);
    map.on("zoomend moveend", arrange);
    let typing;
    $("find-q").addEventListener("focus", () => { if (!open) { open = true; draw(); } });
    $("find-q").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(() => { cat = ""; keep(); draw(); }, 200); });
    $("find").addEventListener("submit", e => { e.preventDefault(); clearTimeout(typing); open = true; cat = ""; keep(); draw(); $("find-q").blur(); });
    $("clear").addEventListener("click", () => { clearTimeout(typing); close(); });
    $("cats").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; $("find-q").value = ""; cat = b.dataset.cat; keep(); draw(); });
    $("hint").addEventListener("click", e => { if (e.target.id === "again") load(); if (e.target.id === "seeAll") { $("find-q").value = ""; cat = ""; keep(); draw(); } });
    $("boards").addEventListener("click", () => { boards = !boards; try { sessionStorage.setItem("w2s-boards", boards ? "1" : "0"); } catch {} draw(); });
    $("near").addEventListener("click", () => locate(true));
  }
  // Called whenever the home page comes on screen. It waits while the introduction is up.
  function show() {
    if (root.classList.contains("intro")) return;
    const Q = new URLSearchParams(location.search), first = !map;
    if (first) start();
    $("find-q").value = Q.get("q") || ""; cat = Finder.SHORT[Q.get("cat")] ? Q.get("cat") : "";
    open = !!($("find-q").value || cat);
    if (first) { load(); locate(false); } else draw();
  }
  return { show };
})();
