// WalkToShop: visitor page.
// Free services used:
//  - Map pictures: OpenStreetMap, satellite photos from Esri (see maplayers.js)
//  - Routes: FOSSGIS OSRM servers (routing.openstreetmap.de)
//      walking  -> routed-foot  (uses footpaths, ignores one-way streets)
//      driving  -> routed-car   (follows one-way streets, no footpaths)
{
  const ROUTERS = {
    foot: "https://routing.openstreetmap.de/routed-foot/route/v1/foot/",
    car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
  };
  const COLORS = { foot: "#0d8f52", car: "#0a5cff" };
  const LAGOS = [6.5244, 3.3792];
  const ROUGH = 100;        // metres: phone location worse than this is "rough"
  const CLOSE = 200;        // metres: show the pointing arrow when this close
  const SETTLED = 25;       // metres: wait for GPS this good before drawing a route
  const PIN_ERR = 15;       // metres: how far off a host's pin can be (their GPS has errors too)
  let near = false;
  const DETOUR = 3;         // a route this many times longer than straight-line is suspicious
  const $ = id => document.getElementById(id);

  let map, meMarker, accCircle, destMarker, bldLayer = null, lines = null, directLine = null;
  let dest = null, me = null, meAcc = 0, routes = {}, alts = {}, mode = "foot", stepIdx = 0;
  let lastRouteAt = 0, routing = false, follow = true, watchId = null, arrived = false, manualStart = false;
  let firstFixAt = 0, heading = null;

  // ---------- helpers ----------
  const R = 6371000, rad = d => d * Math.PI / 180;
  function dist(a, b) {
    const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  // shortest distance (metres) from point p to a line made of [lat,lng] points
  function distToLine(p, pts) {
    const k = Math.cos(rad(p[0]));
    const xy = q => [rad(q[1]) * k * R, rad(q[0]) * R];
    const P = xy(p);
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const A = xy(pts[i]), B = xy(pts[i + 1]);
      const dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
      let t = L ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(A[0] + t * dx - P[0], A[1] + t * dy - P[1]));
    }
    return best;
  }
  const fmtDist = m => m < 1000 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
  const fmtTime = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const compass = b => ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(((b % 360) + 360) % 360 / 45) % 8];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const destLL = () => [dest.lat, dest.lng];
  function setStatus(text, cls = "") { const s = $("status"); s.textContent = text; s.className = cls; }

  const ARROWS = { left: "←", right: "→", "slight left": "↖", "slight right": "↗", "sharp left": "↙", "sharp right": "↘", straight: "↑", uturn: "↩" };
  function stepInfo(s) {
    const m = s.maneuver, mod = m.modifier || "straight", road = s.name ? ` onto ${s.name}` : "";
    const on = s.name ? ` on ${s.name}` : "";
    const go = mode === "car" ? "driving" : "walking";
    let text, arrow = ARROWS[mod] || "↑";
    switch (m.type) {
      case "depart": text = `Start ${go} ${compass(m.bearing_after)}${on}`; arrow = "●"; break;
      case "arrive":
        text = mod === "left" ? "The place is on your left" : mod === "right" ? "The place is on your right" : "You have reached the end of the route";
        arrow = "★"; break;
      case "roundabout": case "rotary": case "roundabout turn":
        text = `At the roundabout, take exit ${m.exit || 1}${road}`; arrow = "⟳"; break;
      case "continue": case "new name":
        text = mod === "straight" ? `Keep going straight${on}` : `Keep ${mod}${on}`; break;
      case "fork": text = `At the fork, keep ${mod.replace("slight ", "")}${on}`; break;
      case "end of road": text = `At the end of the road, turn ${mod}${road}`; break;
      default:
        text = mod === "straight" ? `Go straight${on}` : mod === "uturn" ? "Turn around" : `Turn ${mod}${road}`;
    }
    return { text, arrow };
  }

  // ---------- destination from link or code ----------
  // A typed code can be a saved place (like FPARK) or a host's 8-character place code.
  function findCode(code, name, note) {
    const plain = code.trim().toUpperCase().replace(/[\s-]/g, "");
    const saved = PLACES.find(p => p.code.toUpperCase().replace(/[\s-]/g, "") === plain);
    if (saved) return saved;
    const d = PlaceCode.decode(code);
    if (d.error) return { error: d.error };
    return { name: name || "Shared location", area: `Place code ${d.code}`, note: note || "", lat: d.lat, lng: d.lng, code: d.code };
  }
  function codeError(code, err) {
    const c = code.trim().toUpperCase();
    return err === "check"
      ? `The code "${c}" has a mistake in it. Check each letter and number with the person who sent it.`
      : `We don't know the code "${c}". Place codes look like 9GY6-TCY9. Check the spelling and try again.`;
  }
  function destFromUrl() {
    const q = new URLSearchParams(location.search);
    const code = q.get("c") || q.get("p");
    if (code) {
      const r = findCode(code, q.get("n"), q.get("d"));
      if (r.error) return { missing: codeError(code, r.error) };
      // the code is the entrance; "b" (from the link) is where the building itself is
      if (q.get("b")) r.building = PlaceCode.decodeOffset(r, q.get("b"));
      if (q.get("a") && r.code) r.area = q.get("a");
      return r;
    }
    if (q.get("to")) {
      const [lat, lng] = q.get("to").split(",").map(Number);
      if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
        return { name: q.get("n") || "Your destination", area: q.get("a") || "", note: q.get("d") || "", lat, lng };
    }
    return null;
  }

  // ---------- the business's own page, shown before the directions ----------
  // Places without a business, or a slow connection, go straight to the directions.
  let asking = 0, moved = false; // moved: a page was opened from within this one, so Back stays on the site
  async function openShop(p, push) {
    const turn = ++asking;
    if (push) { moved = true; history.pushState(null, "", p.code ? `?c=${encodeURIComponent(p.code)}` : location.search); }
    if (!Profile.ON || !p.code || new URLSearchParams(location.search).has("go")) return openPlace(p, false);
    stopWatching();
    $("nav").classList.remove("on");
    $("start").hidden = true;
    $("shop").hidden = false;
    $("shop").innerHTML = '<p class="shopwait" role="status">Opening the place…</p>';
    let shops = await Profile.at(p.code);
    if (turn !== asking) return; // they went back or typed another code meanwhile
    const from = new URLSearchParams(location.search).get("s"); // opened from this the shop search
    if (shops.some(s => s.id === from)) shops = shops.filter(s => s.id === from);
    if (!shops.length) return openPlace(p, false);
    if (shops.length === 1) showShop(p, shops[0]); else chooseShop(p, shops);
  }
  function chooseShop(p, shops) {
    $("shop").innerHTML = `${BACK}<div class="picker"><h1>Which business are you looking for?</h1><p>These are at the same place.</p>
      ${shops.map(s => Finder.row({ ...s, code: p.code, photo: s.logo || s.photos[0] })).join("")}
      <p><button type="button" class="big go" data-go>Just get directions</button></p></div>`;
    $("shop").onclick = e => {
      const row = e.target.closest("[data-id]");
      if (row) { e.preventDefault(); moved = true; history.pushState(null, "", row.href); return showShop(p, shops.find(s => s.id === row.dataset.id)); }
      if (e.target.closest("[data-back]")) return goBack();
      if (e.target.closest("[data-go]")) goThere(p);
    };
  }
  const BACK = `<button type="button" class="back" data-back aria-label="Back">${Profile.icon("back")}</button>`;
  // Back to the shop search if the visitor came from it, otherwise to the home page.
  function goBack() {
    if (history.length > 1 && (moved || document.referrer.startsWith(location.origin))) history.back(); else { history.replaceState(null, "", "./"); showStart(); }
  }
  let mini = null;
  function showShop(p, s) {
    Profile.count(s.id, "opens");
    const turn = asking;
    document.title = `${s.name} · WalkToShop`;
    $("shop").innerHTML = `${BACK}${Profile.html(s)}
      <div class="profile"><section><details class="report"><summary>Report this business</summary>
        <form><label for="why">What is wrong?</label><input id="why" maxlength="300" placeholder="e.g. This is not their shop" required>
        <button class="ghost" type="submit">Send report</button><p class="small" role="status"></p></form></details></section></div>
      <div class="shopgo"><button type="button" class="big go" data-go>${Profile.icon("go")}<span id="goText">Walk there</span></button></div>`;
    $("shop").scrollTop = 0;
    Profile.wire($("shop"), { ...s, code: p.code });
    const box = $("shop").querySelector(".minimap");
    box.hidden = false;
    mini?.remove();
    mini = L.map(box, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false }).setView([p.lat, p.lng], 17);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(mini);
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [30, 30], iconAnchor: [15, 30] }), interactive: false }).addTo(mini);
    // A rough walking time: streets are about a third longer than a straight line, at 80 m a minute.
    Profile.quietSpot().then(spot => {
      if (!spot || turn !== asking || !$("goText")) return;
      const min = Math.max(1, Math.round(dist(spot, [p.lat, p.lng]) * 1.35 / 80));
      $("goText").textContent = min <= 60 ? `Walk there, about ${min} min` : "Get directions";
    });
    $("shop").onclick = e => {
      if (e.target.closest("[data-back]")) return goBack();
      if (!e.target.closest("[data-go]")) return;
      Profile.count(s.id, "directions");
      const place = { ...p, name: s.name, note: s.note || p.note || "", area: s.addr || p.area };
      if (s.gate) place.building = PlaceCode.decodeOffset(p, s.gate);
      goThere(place);
    };
    $("shop").querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const out = e.target.querySelector("[role=status]");
      try { await Profile.call(`/api/shops/${s.id}/report`, { method: "POST", body: { reason: $("why").value } }); out.textContent = "Thank you. We'll look into it."; }
      catch (err) { out.textContent = err.message; }
    };
  }
  function goThere(p) { // "go" keeps the directions open if the page is reloaded
    const q = new URLSearchParams(location.search); q.set("go", "1");
    moved = true; history.pushState(null, "", `?${q}`);
    openPlace(p, false);
  }

  // A few shops on the home page: the closest ones if the phone already shares its location with this site.
  let shopsLoaded = false;
  async function showNearby() {
    if (shopsLoaded || !Profile.ON) return;
    shopsLoaded = true;
    try {
      const [shops, spot] = await Promise.all([Finder.load(), Profile.quietSpot()]);
      if (!shops.length) return;
      $("nearbyRows").innerHTML = Finder.sort(shops, spot).slice(0, 3).map(Finder.row).join("");
      if (spot) $("nearbyTitle").textContent = "Shops near you";
      $("nearby").hidden = false;
    } catch { shopsLoaded = false; } // the rest of the page works without it
  }

  const HOME = document.title;
  function showStart(msg) {
    asking++;
    $("shop").hidden = true; $("shop").innerHTML = "";
    stopWatching();
    $("nav").classList.remove("on");
    $("start").hidden = false;
    $("codeMsg").textContent = msg || "";
    document.title = HOME;
    if (msg || location.hash === "#code") $("codeInput").focus();
    showNearby();
  }

  function openPlace(p, push) {
    asking++;
    $("shop").hidden = true; $("shop").innerHTML = "";
    dest = p; routes = {}; alts = {}; near = false; stepIdx = 0; arrived = false; manualStart = false; follow = true; firstFixAt = 0; me = null;
    document.title = `Directions to ${p.name} · WalkToShop`;
    if (push) history.pushState(null, "", p.code ? `?c=${encodeURIComponent(p.code)}` : location.search);
    $("eta").hidden = true; $("turnsBtn").hidden = true; showTurns(false);
    $("start").hidden = true;
    $("nav").classList.add("on");
    $("destName").textContent = p.name;
    $("destArea").textContent = p.area || "";
    $("destNote").textContent = p.note || "";
    $("destNote").hidden = !p.note;
    $("modes").hidden = true;
    $("next").classList.remove("on");
    $("pointer").hidden = true;
    $("detour").hidden = true;
    $("steps").innerHTML = "";
    setGmaps();
    initMap();
    clearLines();
    if (destMarker) destMarker.remove();
    if (bldLayer) { bldLayer.remove(); bldLayer = null; }
    if (p.building) {
      // separate entrance: guests are routed to the gate, then see the building behind it
      destMarker = L.marker(destLL(), { icon: L.divIcon({ className: "", html: '<div class="gate">IN</div>', iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 500 })
        .addTo(map).bindTooltip("Entrance", { permanent: true, direction: "bottom", offset: [0, 16] });
      const bl = [p.building.lat, p.building.lng];
      bldLayer = L.layerGroup([
        L.polyline([destLL(), bl], { color: "#0b6b43", weight: 3, dashArray: "2 6", interactive: false }),
        L.marker(bl, { icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [30, 30], iconAnchor: [15, 30] }) })
          .bindTooltip(p.name, { permanent: true, direction: "top", offset: [0, -28] })
      ]).addTo(map);
      $("destArea").textContent = `${p.area} · Directions go to the entrance (green IN)`;
    } else {
      destMarker = L.marker(destLL(), { icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [30, 30], iconAnchor: [15, 30] }) })
        .addTo(map).bindTooltip(p.name, { permanent: true, direction: "top", offset: [0, -28] });
    }
    map.setView(destLL(), 16);
    startWatching();
  }
  function setGmaps() {
    $("gmaps").href = `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}&travelmode=${mode === "car" ? "driving" : "walking"}`;
  }

  // ---------- map ----------
  function initMap() {
    if (map) { setTimeout(() => map.invalidateSize(), 0); return; }
    map = L.map("map", { zoomControl: false }).setView(LAGOS, 12);
    addMapLayers(map, false, "bottomleft");
    map.attributionControl.addAttribution('Routes: <a href="https://routing.openstreetmap.de/about.html">FOSSGIS</a>');
    map.on("dragstart", () => { follow = false; });
    map.on("click", e => {
      // If we can't get the phone's location, the visitor can tap where they are.
      if (!manualStart) return;
      updateMe([e.latlng.lat, e.latlng.lng], 0);
      setStatus("Starting point set. Tap the map again to move it.");
    });
    setTimeout(() => map.invalidateSize(), 0);
  }
  function clearLines() {
    if (lines) { lines.remove(); lines = null; }
    if (directLine) { directLine.remove(); directLine = null; }
  }

  // ---------- "still finding your exact location" notice ----------
  // Shown over the map until the phone's GPS is accurate to FOUND metres or better.
  const FOUND = 20;
  let foundAt = 0, hideTimer = null;
  function locating(acc) {
    const box = $("locating"), t = $("locText");
    clearTimeout(hideTimer);
    if (acc === null) { box.hidden = false; box.className = ""; t.textContent = "Finding your exact location… If your phone asks, tap Allow."; return; }
    if (acc === 0) { box.hidden = true; return; } // the visitor tapped their spot by hand
    if (acc <= FOUND) {
      if (!foundAt) {
        foundAt = Date.now();
        box.hidden = false; box.className = "found";
        t.textContent = `Location found (accurate to about ${Math.round(acc)} m)`;
        hideTimer = setTimeout(() => { box.hidden = true; }, 3000);
      }
      return;
    }
    foundAt = 0; // got worse again: show the notice again
    box.hidden = false;
    const waited = firstFixAt ? (Date.now() - firstFixAt) / 1000 : 0;
    box.className = waited > 20 ? "slow" : "";
    t.textContent = waited > 20
      ? `Still finding your exact location (within about ${fmtDist(acc)} so far). Step outside or away from tall buildings.`
      : `Finding your exact location… within about ${fmtDist(acc)} so far`;
  }

  function updateMe(pos, acc) {
    me = pos; meAcc = acc;
    locating(acc);
    const icon = L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
    if (!meMarker) meMarker = L.marker(pos, { icon, zIndexOffset: 1000 }).addTo(map);
    else meMarker.setLatLng(pos);
    if (acc) {
      if (!accCircle) accCircle = L.circle(pos, { radius: acc, weight: 1, color: "#0a5cff", fillColor: "#0a5cff", fillOpacity: .1, interactive: false }).addTo(map);
      else accCircle.setLatLng(pos).setRadius(acc);
    } else if (accCircle) { accCircle.remove(); accCircle = null; }
    onMove();
  }

  // ---------- location ----------
  function startWatching() {
    stopWatching();
    if (!("geolocation" in navigator)) return noLocation("This phone or browser can't share its location.");
    setStatus("Finding where you are… If your phone asks, tap Allow.");
    foundAt = 0; locating(null);
    watchId = navigator.geolocation.watchPosition(
      p => {
        manualStart = false;
        if (!firstFixAt) firstFixAt = Date.now();
        updateMe([p.coords.latitude, p.coords.longitude], p.coords.accuracy);
      },
      err => {
        if (me && !manualStart) return; // keep using the last known spot
        noLocation(err.code === 1 ? "Location is turned off for this site." : "We couldn't find your location yet.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }
  function stopWatching() {
    $("locating").hidden = true; if (watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; }
  function noLocation(why) {
    manualStart = true;
    $("locating").hidden = true;
    setStatus(`${why} Tap the map where you are standing to get directions, or allow location in your browser settings and reload.`, "warn");
  }

  // ---------- routing ----------
  async function fetchRoute(kind) {
    const url = `${ROUTERS[kind]}${me[1]},${me[0]};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true&alternatives=3`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (data.code !== "Ok" || !data.routes?.length) throw new Error(data.code || "No route");
    // the first route the server gives is the quickest: that's the "best" one
    return data.routes.slice(0, 3).map((r, i) => {
      r.pts = r.geometry.coordinates.map(c => [c[1], c[0]]);
      r.steps = r.legs[0].steps;
      r.n = i;
      return r;
    });
  }
  async function getRoute() {
    if (!me || !dest || routing) return;
    routing = true; lastRouteAt = Date.now();
    const from = me.slice(), fromAcc = meAcc;
    try {
      // walking first; driving a moment later (the free server asks for at most 1 request a second)
      alts.foot = await fetchRoute("foot").catch(() => []);
      await new Promise(r => setTimeout(r, 1100));
      alts.car = await fetchRoute("car").catch(() => []);
      routes.foot = alts.foot[0] || null;
      routes.car = alts.car[0] || null;
      routes.from = from; routes.fromAcc = fromAcc;
      if (!routes[mode]) mode = routes.foot ? "foot" : routes.car ? "car" : "foot";
      stepIdx = 0;
      if (near) return;
      drawRoutes();
      if (follow) fitAll();
      onMove();
    } finally { routing = false; }
  }

  // Lines: the chosen route is solid; other choices and the other travel mode are
  // thinner and see-through, so overlapping lines stay readable.
  function drawRoutes() {
    clearLines();
    lines = L.layerGroup().addTo(map);
    const other = mode === "foot" ? "car" : "foot";
    if (routes[other]) L.polyline(routes[other].pts, { color: COLORS[other], weight: 3, opacity: .35, dashArray: "6 7", interactive: false }).addTo(lines);
    (alts[mode] || []).forEach(x => {
      if (x === routes[mode]) return;
      const l = L.polyline(x.pts, { color: COLORS[mode], weight: 4, opacity: .4 }).addTo(lines);
      l.bindTooltip(`Route ${x.n + 1}: ${fmtDist(x.distance)} · ${fmtTime(x.duration)}. Tap to use it`, { sticky: true });
      l.on("click", () => pickRoute(x.n));
    });
    if (routes[mode]) {
      const casing = "#fff";
      L.polyline(routes[mode].pts, { color: casing, weight: 11, opacity: .95, interactive: false }).addTo(lines);
      L.polyline(routes[mode].pts, { color: COLORS[mode], weight: 6, opacity: 1, interactive: false }).addTo(lines);
      if ((alts[mode] || []).length > 1) {
        const p = routes[mode].pts[Math.floor(routes[mode].pts.length / 2)];
        L.marker(p, { icon: L.divIcon({ className: "", html: "", iconSize: [0, 0] }), interactive: false }).addTo(lines)
          .bindTooltip(routes[mode].n ? `Route ${routes[mode].n + 1}` : "Best route", { permanent: true, direction: "right", className: "route-tag" });
      }
    }
    const r = routes[mode];
    // the last few metres from the end of the road to the exact pin
    if (r) {
      const end = r.pts[r.pts.length - 1];
      if (dist(end, destLL()) > 10) L.polyline([end, destLL()], { color: "#d7261e", weight: 3, dashArray: "4 7", interactive: false }).addTo(lines);
      // and from where the guest stands to the nearest road the route starts on
      if (routes.from && dist(routes.from, r.pts[0]) > 10) L.polyline([routes.from, r.pts[0]], { color: "#d7261e", weight: 3, dashArray: "4 7", interactive: false }).addTo(lines);
    }
    // the two choices
    $("modes").hidden = false;
    [["foot", "Walk"], ["car", "Drive"]].forEach(([k, label]) => {
      const b = $("mode-" + k), x = routes[k];
      b.className = "mode" + (k === mode ? " on" : "");
      b.setAttribute("aria-pressed", k === mode);
      b.disabled = !x;
b.textContent = x ? label : `${label}: no route`;
    });
    // route choices for the chosen mode, best first
    const list = alts[mode] || [];
    $("alts").hidden = list.length < 2;
    $("alts").innerHTML = list.length < 2 ? "" : `<p class="small">${list.length} ways to get there. Tap one to follow it:</p>` + list.map(x => {
      const extra = x.n ? ` · ${fmtTime(x.duration - list[0].duration)} longer` : "";
      return `<button type="button" class="alt${x === r ? " on" : ""}" data-n="${x.n}"><b>${x.n ? `Route ${x.n + 1}` : "Best route"}</b> ${fmtDist(x.distance)} · ${fmtTime(x.duration)}${extra}</button>`;
    }).join("");
    if (!r) {
      setStatus(`We couldn't load a route right now. Follow the arrow, or use Google Maps.`, "warn");
      $("steps").innerHTML = "";
      $("next").classList.remove("on");
      $("eta").hidden = true; $("turnsBtn").hidden = true; showTurns(false);
      return;
    }
    $("turnsBtn").hidden = false;
    $("steps").innerHTML = r.steps.map((s, i) => {
      const { text, arrow } = stepInfo(s);
      return `<li data-i="${i}"><span class="arrow">${arrow}</span><span>${esc(text)}</span><span class="d">${s.distance ? fmtDist(s.distance) : ""}</span></li>`;
    }).join("");
    showStep();
  }

  function showStep() {
    const r = routes[mode]; if (!r) return;
    [...$("steps").children].forEach((li, i) => { li.className = i < stepIdx ? "past" : i === stepIdx ? "cur" : ""; });
    // at the very start say which way to set off, after that say what comes next
    const begin = stepIdx === 0 && (!me || dist(me, r.pts[0]) < 25);
    const target = begin ? r.steps[0] : r.steps[Math.min(stepIdx + 1, r.steps.length - 1)];
    const { text, arrow } = stepInfo(target);
    $("next").classList.add("on");
    $("nextArrow").textContent = arrow;
    $("nextText").textContent = text;
    // what is left: to the next turn, plus every step after it
    const loc = target.maneuver.location, ahead = r.steps[Math.min(stepIdx + 1, r.steps.length - 1)].maneuver.location;
    const left = Math.min(r.distance, (me ? dist(me, [ahead[1], ahead[0]]) : 0) + r.steps.slice(stepIdx + 1).reduce((t, x) => t + x.distance, 0));
    $("eta").hidden = false;
    $("etaTime").textContent = fmtTime(r.duration * (r.distance ? left / r.distance : 1));
    $("etaDist").textContent = `${fmtDist(left)}${mode === "car" ? ", without traffic" : ""}`;
    $("nextDist").textContent = me && !begin ? `in ${fmtDist(dist(me, [loc[1], loc[0]]))}` : "";
  }

  // ---------- the pointing arrow for the last stretch ----------
  function showPointer(d, b, why) {
    $("pointer").hidden = false;
    $("ptDist").textContent = `${fmtDist(d)} away, to the ${compass(b)}`;
    $("ptWhy").textContent = why;
    const rot = heading === null ? b : b - heading;
    $("ptArrow").style.transform = `rotate(${rot}deg)`;
    $("ptHint").textContent = heading === null
      ? "Face the same way as the map. North is up."
      : "Hold your phone flat. The arrow turns as you turn.";
    $("compassBtn").hidden = heading !== null || !needsPermission();
    if (directLine) directLine.setLatLngs([me, destLL()]);
    else directLine = L.polyline([me, destLL()], { color: "#d7261e", weight: 4, dashArray: "4 8", interactive: false }).addTo(map);
  }
  function hidePointer() {
    $("pointer").hidden = true;
    if (directLine) { directLine.remove(); directLine = null; }
  }
  // Phone compass. Android gives it straight away; iPhone asks permission after a tap.
  const needsPermission = () => typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
  function onOrient(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
    else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;
    if (h === null) return;
    heading = (h + (screen.orientation?.angle || 0)) % 360;
    if (me && dest && !$("pointer").hidden) showPointer(dist(me, destLL()), bearing(me, destLL()), $("ptWhy").textContent);
  }
  if ("ondeviceorientationabsolute" in window) addEventListener("deviceorientationabsolute", onOrient);
  else if (!needsPermission()) addEventListener("deviceorientation", onOrient);
  $("compassBtn").addEventListener("click", async () => {
    try { if (await DeviceOrientationEvent.requestPermission() === "granted") addEventListener("deviceorientation", onOrient); }
    catch { $("ptHint").textContent = "Compass isn't available. Use the map: north is up."; }
  });

  // ---------- every time the phone's location changes ----------
  function onMove() {
    if (!dest || !me) return;
    const toDest = dist(me, destLL()), b = bearing(me, destLL());
    const rough = meAcc > ROUGH;

    if (toDest <= Math.min(40, Math.max(20, meAcc))) {
      hidePointer();
      if (!arrived) {
        arrived = true;
        $("next").classList.remove("on"); $("eta").hidden = true;
        if (dest.building) {
          const bl = [dest.building.lat, dest.building.lng];
          setStatus(`You're at the entrance. ${dest.name === "Shared location" ? "The place" : dest.name} is about ${fmtDist(dist(me, bl))} inside, to the ${compass(bearing(me, bl))}.`, "done");
        } else setStatus(dest.name === "Shared location" ? "You have arrived." : `You have arrived at ${dest.name}.`, "done");
      }
      return;
    }
    arrived = false;

    // Very near: both GPS dots can be 10 to 30 m off, so a route would only send people
    // round the block. Within the combined error, just say so and point the way.
    const nearR = Math.min(60, Math.max(30, (meAcc || 0) + PIN_ERR));
    if (toDest <= nearR || (near && toDest <= nearR + 15)) {
      if (!near) { near = true; hideRoute(); }
      showPointer(toDest, b, "Look around. The arrow shows roughly which way.");
      setStatus(`You're at or very near ${dest.name === "Shared location" ? "the place" : dest.name}.`, "done");
      return;
    }
    if (near) { near = false; routes = {}; alts = {}; lastRouteAt = 0; } // walked away again: plan a fresh route

    if (follow && routes[mode]) map.panTo(me, { animate: true });

    // Don't draw a route from a rough reading: wait for GPS to settle (up to 20 seconds)
    const settled = meAcc <= SETTLED || Date.now() - firstFixAt > 20000;
    if (!routes.foot && !routes.car) {
      if (!settled) { setStatus("Waiting for your exact location before showing the route…"); return; }
      if (alts.foot) showPointer(toDest, b, "The route didn't load. This is the straight way there."); // tried already
      if (Date.now() - lastRouteAt > 8000) { setStatus("Finding the best route…"); getRoute(); }
      return;
    }

    const r = routes[mode];
    // location got noticeably better since the route was planned? redraw it from the better spot
    if (routes.from && routes.fromAcc - meAcc > 15 && dist(me, routes.from) > 15 && Date.now() - lastRouteAt > 5000) {
      setStatus("Your location got more exact. Updating the route…");
      getRoute();
      return;
    }
    // left the route? find a new one
    if (r && distToLine(me, r.pts) > 45 && meAcc < 60 && Date.now() - lastRouteAt > 15000) {
      setStatus("You've left the route. Finding a new way…");
      getRoute();
      return;
    }
    if (r) {
      while (stepIdx < r.steps.length - 1) {
        const loc = r.steps[stepIdx + 1].maneuver.location;
        if (dist(me, [loc[1], loc[0]]) < 20) stepIdx++; else break;
      }
      showStep();
    }

    // Fix F: a route far longer than the straight distance means the map is missing a shortcut
    const straightAtStart = routes.from ? dist(routes.from, destLL()) : toDest;
    const detour = mode === "foot" && r && straightAtStart < 1500 && r.distance > DETOUR * Math.max(straightAtStart, 50);
    $("detour").hidden = !detour;

    // Fix E: when close, or when the route is a big detour, point straight at the place
    if (toDest <= CLOSE) showPointer(toDest, b, "You're close. Follow the arrow; small paths may not be on the map.");
    else if (detour) showPointer(toDest, b, "The route is a long way round. The arrow shows the direct way.");
    else hidePointer();

    // The banner on the map says what to do next, so stay quiet unless something is wrong.
    if (rough) setStatus(`Your location is rough (within about ${fmtDist(meAcc)}), so the route may be off. Step outside for a better signal.`, "warn");
    else if (r) setStatus("");
  }

  function hideRoute() {
    clearLines();
    showTurns(false);
    ["modes", "alts", "detour", "eta", "turnsBtn"].forEach(id => $(id).hidden = true);
    $("next").classList.remove("on");
    $("steps").innerHTML = "";
  }

  function fitAll() {
    map.invalidateSize();
    const b = L.latLngBounds([destLL()]);
    if (me) b.extend(me);
    if (routes[mode]) b.extend(L.latLngBounds(routes[mode].pts));
    map.fitBounds(b, { paddingTopLeft: [40, $("next").offsetHeight + 50], paddingBottomRight: [70, 45], maxZoom: 18 });
  }

  // ---------- buttons ----------
  $("codeForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("codeInput").value;
    if (!v.trim()) return $("codeMsg").textContent = "Please type a place code.";
    const p = findCode(v);
    if (p.error) return $("codeMsg").textContent = codeError(v, p.error);
    openShop(p, true);
  });
  $("changeBtn").addEventListener("click", () => { moved = true; history.pushState(null, "", location.pathname); showStart(); });
  function showTurns(on) {
    $("turns").hidden = !on;
    $("turnsBtn").setAttribute("aria-expanded", on);
    $("turnsBtn").textContent = on ? "Hide turns" : "See all turns";
  }
  $("turnsBtn").addEventListener("click", () => showTurns($("turns").hidden));
  $("recenterBtn").addEventListener("click", () => { follow = true; if (me) map.setView(me, 17); });
  $("overviewBtn").addEventListener("click", () => { follow = false; fitAll(); });
  $("modes").addEventListener("click", e => {
    const b = e.target.closest("button.mode"); if (!b || b.disabled) return;
    mode = b.id === "mode-car" ? "car" : "foot";
    stepIdx = 0; setGmaps(); drawRoutes(); onMove();
  });
  function pickRoute(n) {
    const x = (alts[mode] || [])[n]; if (!x) return;
    routes[mode] = x; stepIdx = 0; drawRoutes(); onMove();
  }
  $("alts").addEventListener("click", e => { const b = e.target.closest("button.alt"); if (b) pickRoute(+b.dataset.n); });
  $("steps").addEventListener("click", e => {
    const li = e.target.closest("li"), r = routes[mode]; if (!li || !r) return;
    const loc = r.steps[+li.dataset.i].maneuver.location;
    follow = false; map.setView([loc[1], loc[0]], 18);
  });

  $("hosts").hidden = !Profile.ON;

  function boot() {
    const d = destFromUrl();
    if (!d) return showStart();
    if (d.missing) return showStart(d.missing);
    openShop(d, false);
  }
  addEventListener("popstate", boot);
  boot();
}
