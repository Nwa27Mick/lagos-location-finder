// The Shops page: a map of shop signs with a search box, and the same shops in a list.
{
  const $ = id => document.getElementById(id), { esc, icon } = Profile;
    const Q = new URLSearchParams(location.search);
  let all = [], shown = [], cat = Finder.SHORT[Q.get("cat")] ? Q.get("cat") : "", me = null, meDot = null, picked = null, state = "loading", wait = "";

  const map = L.map("map", { zoomControl: false, zoomSnap: .25 }).setView([6.5244, 3.3792], 11);
  addMapLayers(map, false, "bottomleft");
  const signs = L.layerGroup().addTo(map);
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  $("q").value = Q.get("q") || "";

  function drawCats() {
    const have = Object.keys(Finder.SHORT).filter(k => k === cat || all.some(s => s.cat === k));
    $("cats").hidden = have.length < 2;
    $("cats").innerHTML = ["", ...have].map(k => `<button type="button" data-cat="${k}" aria-pressed="${k === cat && !(k === "" && $("q").value.trim())}">${k ? Finder.SHORT[k] : "All"}</button>`).join("");
  }
  // A sign shows its name if there is room for it; the closest shops come first.
  function names() {
    const taken = [], hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const signOf = s => s.pin.getElement()?.querySelector("span");
    shown.forEach(s => s.pin.getElement()?.classList.remove("named"));
    const small = new Map(shown.map(s => [s, signOf(s)?.getBoundingClientRect()]));
    for (const s of shown) {
      const el = signOf(s); if (!el) continue;
      s.pin.getElement().classList.add("named");
      const box = el.getBoundingClientRect();
      if (taken.some(t => hits(t, box)) || shown.some(o => o !== s && small.get(o) && hits(small.get(o), box))) s.pin.getElement().classList.remove("named");
      else taken.push(box);
    }
  }
  function draw(move = true) {
    const text = $("q").value.trim();
    $("clear").hidden = !text;
    drawCats();
    shown = Finder.sort(Finder.search(all, text, cat), me);
    picked = null;
    signs.clearLayers();
    for (const s of shown) {
      s.pin = L.marker(s.at, { title: s.name, alt: s.name, riseOnHover: true,
        icon: L.divIcon({ className: "signpin", iconSize: [0, 0], html: `<div><span><em>${icon(s.cat)}</em><b>${esc(s.name)}</b></span><i></i></div>` })
      }).on("click", () => pick(s)).addTo(signs);
    }
    const n = shown.length, what = cat ? `${Finder.SHORT[cat].toLowerCase()} ` : "";
    $("title").textContent = state === "loading" ? "Finding shops…" : state === "failed" ? "The shops didn't load" : !all.length ? "No shops here yet" : !n ? "No shops found" : `${n} ${what}${n === 1 ? "shop" : "shops"}${me ? ", closest first" : ""}`;
    $("hint").innerHTML = state === "failed" ? `${esc(wait)} <button type="button" class="textlink" id="again">Try again</button>`
      : state === "loading" ? "" : !all.length ? 'Own a shop? <a href="create.html?business=1">Be the first to put up your sign</a>.'
      : !n ? `Nothing matches ${text ? `"${esc(text)}"` : "that"} yet. Try another word, or <button type="button" class="textlink" id="seeAll">see all shops</button>` : esc(wait);
    $("hint").hidden = !$("hint").innerHTML;
    $("rows").innerHTML = shown.map(Finder.row).join("");
    $("list").scrollTop = 0;
    if (move) fit();
    names();
  }
  // With a location: the person and the five closest shops. Without: all of them.
  function fit() {
    if (!shown.length) return;
    map.invalidateSize({ pan: false });
    const points = me && shown[0].away < 50000 ? [me, ...shown.slice(0, 5).map(s => s.at)] : shown.map(s => s.at);
    map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [60, $("over").offsetHeight + 55], paddingBottomRight: [70, 55], maxZoom: 17, animate: false });
  }
  function pick(s) {
    picked?.pin.getElement()?.classList.remove("on"); picked?.pin.setZIndexOffset(0);
    $("rows").querySelector(".on")?.classList.remove("on");
    picked = s;
    s.pin.getElement()?.classList.add("on"); s.pin.setZIndexOffset(1000);
    const row = $("rows").children[shown.indexOf(s)];
    row.classList.add("on");
    row.scrollIntoView({ block: "center", behavior: calm ? "instant" : "smooth" });
  }
  function keep() { // so Back from a shop returns to the same search
    const q = new URLSearchParams();
    if ($("q").value.trim()) q.set("q", $("q").value.trim());
    if (cat) q.set("cat", cat);
    history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}`);
  }
  let typing;
  $("q").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(() => { cat = ""; keep(); draw(); }, 200); });
  $("find").addEventListener("submit", e => { e.preventDefault(); clearTimeout(typing); cat = ""; keep(); draw(); $("q").blur(); });
  const reset = () => { $("q").value = ""; cat = ""; keep(); draw(); };
  $("clear").addEventListener("click", () => { reset(); $("q").focus(); });
  $("cats").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; $("q").value = ""; cat = b.dataset.cat; keep(); draw(); });
  $("hint").addEventListener("click", e => { if (e.target.id === "again") load(); if (e.target.id === "seeAll") reset(); });
  map.on("zoomend", names);

  function locate(asked) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => {
      me = [p.coords.latitude, p.coords.longitude]; wait = "";
      meDot?.remove();
      meDot = L.marker(me, { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [20, 20] }), interactive: false }).addTo(map);
      if (state === "ready") draw(); else map.setView(me, 14, { animate: false });
    }, e => {
      wait = e.code === 1 ? "To see the closest shops first, allow location for this site in your phone's settings." : "We couldn't find where you are, so these aren't sorted by distance.";
      if (state === "ready") draw(asked);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }
  $("near").addEventListener("click", () => locate(true));

  async function load() {
    state = "loading"; draw(false);
    if (!Profile.ON) { state = "failed"; wait = "The shops aren't available at this address."; return draw(false); }
    try { all = await Finder.load(); state = "ready"; } catch (e) { state = "failed"; wait = e.message; }
    draw();
    if (state === "ready" && wait.startsWith("No conn")) { wait = ""; draw(); }
  }
  load(); locate(false);
}
