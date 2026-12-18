// Location Finder Lagos: visitor page.
// Free services used:
//  - Map pictures: OpenStreetMap (tile.openstreetmap.org)
//  - Walking routes: FOSSGIS OSRM server (routing.openstreetmap.de), foot profile
{
  const ROUTER = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";
  const LAGOS = [6.5244, 3.3792];
  const $ = id => document.getElementById(id);

  let map, meMarker, accCircle, destMarker, routeLine;
  let dest = null, me = null, route = null, stepIdx = 0;
  let lastRouteAt = 0, routing = false, follow = true, watchId = null, arrived = false, manualStart = false;

  // ---------- helpers ----------
  const R = 6371000, rad = d => d * Math.PI / 180;
  function dist(a, b) {
    const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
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
      const ex = A[0] + t * dx - P[0], ey = A[1] + t * dy - P[1];
      best = Math.min(best, Math.hypot(ex, ey));
    }
    return best;
  }
  const fmtDist = m => m < 1000 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
  const fmtTime = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const compass = b => ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(((b % 360) + 360) % 360 / 45) % 8];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function setStatus(text, cls = "") { const s = $("status"); s.textContent = text; s.className = cls; }

  const ARROWS = { left: "←", right: "→", "slight left": "↖", "slight right": "↗", "sharp left": "↙", "sharp right": "↘", straight: "↑", uturn: "↩" };
  function stepInfo(s) {
    const m = s.maneuver, mod = m.modifier || "straight", road = s.name ? ` onto ${s.name}` : "";
    const on = s.name ? ` on ${s.name}` : "";
    let text, arrow = ARROWS[mod] || "↑";
    switch (m.type) {
      case "depart": text = `Start walking ${compass(m.bearing_after)}${on}`; arrow = "●"; break;
      case "arrive":
        text = mod === "left" ? "Your destination is on your left" : mod === "right" ? "Your destination is on your right" : "You have reached your destination";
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
    if (code) { const r = findCode(code, q.get("n"), q.get("d")); return r.error ? { missing: codeError(code, r.error) } : r; }
    if (q.get("to")) {
      const [lat, lng] = q.get("to").split(",").map(Number);
      if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
        return { name: q.get("n") || "Your destination", area: q.get("a") || "", note: q.get("d") || "", lat, lng };
    }
    return null;
  }

  function showStart(msg) {
    stopWatching();
    $("nav").classList.remove("on");
    $("start").hidden = false;
    $("codeMsg").textContent = msg || "";
    $("codeInput").focus();
  }

  function openPlace(p, push) {
    dest = p; route = null; stepIdx = 0; arrived = false; manualStart = false; follow = true;
    if (push) history.pushState(null, "", p.code ? `?c=${encodeURIComponent(p.code)}` : location.search);
    $("start").hidden = true;
    $("nav").classList.add("on");
    $("destName").textContent = p.name;
    $("destArea").textContent = p.area || "";
    $("destNote").textContent = p.note || "";
    $("destNote").hidden = !p.note;
    $("summary").hidden = true;
    $("next").classList.remove("on");
    $("steps").innerHTML = "";
    $("gmaps").href = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
    initMap();
    if (routeLine) { routeLine.remove(); routeLine = null; }
    if (destMarker) destMarker.remove();
    destMarker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [30, 30], iconAnchor: [15, 30] }) })
      .addTo(map).bindTooltip(p.name, { permanent: true, direction: "top", offset: [0, -28] });
    map.setView([p.lat, p.lng], 16);
    startWatching();
  }

  // ---------- map ----------
  function initMap() {
    if (map) { setTimeout(() => map.invalidateSize(), 0); return; }
    map = L.map("map", { zoomControl: true }).setView(LAGOS, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Routes: <a href="https://routing.openstreetmap.de/about.html">FOSSGIS</a>'
    }).addTo(map);
    map.on("dragstart", () => { follow = false; });
    map.on("click", e => {
      // If we can't get the phone's location, the visitor can tap where they are.
      if (!manualStart) return;
      updateMe([e.latlng.lat, e.latlng.lng], 0);
      setStatus("Starting point set. Tap the map again to move it.");
    });
    setTimeout(() => map.invalidateSize(), 0);
  }

  function updateMe(pos, acc) {
    me = pos;
    const icon = L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
    if (!meMarker) meMarker = L.marker(pos, { icon, zIndexOffset: 1000 }).addTo(map);
    else meMarker.setLatLng(pos);
    if (acc) {
      if (!accCircle) accCircle = L.circle(pos, { radius: acc, weight: 0, fillColor: "#0a5cff", fillOpacity: .1, interactive: false }).addTo(map);
      else accCircle.setLatLng(pos).setRadius(acc);
    }
    onMove(acc || 0);
  }

  // ---------- location ----------
  function startWatching() {
    stopWatching();
    if (!("geolocation" in navigator)) return noLocation("This phone or browser can't share its location.");
    setStatus("Finding where you are… If your phone asks, tap Allow.");
    watchId = navigator.geolocation.watchPosition(
      p => { manualStart = false; updateMe([p.coords.latitude, p.coords.longitude], p.coords.accuracy); },
      err => {
        if (me && !manualStart) return; // keep using the last known spot
        noLocation(err.code === 1
          ? "Location is turned off for this site."
          : "We couldn't find your location yet.");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
  }
  function stopWatching() { if (watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; }
  function noLocation(why) {
    manualStart = true;
    setStatus(`${why} Tap the map where you are standing to get directions, or allow location in your browser settings and reload.`, "warn");
  }

  // ---------- routing ----------
  async function getRoute() {
    if (!me || !dest || routing) return;
    routing = true; lastRouteAt = Date.now();
    try {
      const url = `${ROUTER}${me[1]},${me[0]};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data.code !== "Ok" || !data.routes?.length) throw new Error(data.code || "No route");
      route = data.routes[0];
      route.pts = route.geometry.coordinates.map(c => [c[1], c[0]]);
      route.steps = route.legs[0].steps;
      stepIdx = 0;
      drawRoute();
      setStatus("Follow the yellow line. The next turn is shown above.");
      if (follow) fitAll();
    } catch (e) {
      route = null;
      if (routeLine) routeLine.remove();
      routeLine = L.polyline([me, [dest.lat, dest.lng]], { color: "#d7261e", weight: 4, dashArray: "8 10" }).addTo(map);
      const d = dist(me, [dest.lat, dest.lng]);
      setStatus(`We couldn't load a walking route right now. The place is ${fmtDist(d)} away, towards the ${compass(bearing(me, [dest.lat, dest.lng]))} (dotted line). Try "Open in Google Maps" as a backup.`, "warn");
    } finally { routing = false; }
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return Math.atan2(y, x) * 180 / Math.PI;
  }

  function drawRoute() {
    if (routeLine) routeLine.remove();
    routeLine = L.layerGroup([
      L.polyline(route.pts, { color: "#111", weight: 9, opacity: .85 }),
      L.polyline(route.pts, { color: "#f7c600", weight: 5 })
    ]).addTo(map);
    $("summary").hidden = false;
    $("sumDist").textContent = fmtDist(route.distance);
    $("sumTime").textContent = fmtTime(route.duration);
    $("steps").innerHTML = route.steps.map((s, i) => {
      const { text, arrow } = stepInfo(s);
      return `<li data-i="${i}"><span class="arrow">${arrow}</span><span>${esc(text)}</span><span class="d">${s.distance ? fmtDist(s.distance) : ""}</span></li>`;
    }).join("");
    showStep();
  }

  function showStep() {
    if (!route) return;
    [...$("steps").children].forEach((li, i) => { li.className = i < stepIdx ? "past" : i === stepIdx ? "cur" : ""; });
    const nxt = route.steps[Math.min(stepIdx + 1, route.steps.length - 1)];
    const cur = route.steps[stepIdx];
    const target = stepIdx === 0 ? cur : nxt;
    const { text, arrow } = stepInfo(target);
    $("next").classList.add("on");
    $("nextArrow").textContent = arrow;
    $("nextText").textContent = text;
    const loc = target.maneuver.location;
    $("nextDist").textContent = me && stepIdx > 0 ? `in ${fmtDist(dist(me, [loc[1], loc[0]]))}` : "";
  }

  function onMove(acc) {
    if (!dest || !me) return;
    const toDest = dist(me, [dest.lat, dest.lng]);
    if (toDest <= Math.min(40, Math.max(25, acc))) {
      if (!arrived) { arrived = true; setStatus(dest.name === "Shared location" ? "You have arrived." : `You have arrived at ${dest.name}.`, "done"); }
      return;
    }
    arrived = false;
    if (follow && route) map.panTo(me, { animate: true });
    if (!route) { if (Date.now() - lastRouteAt > 8000) getRoute(); return; }

    const off = distToLine(me, route.pts);
    if (off > 45 && acc < 60 && Date.now() - lastRouteAt > 15000) {
      setStatus("You've left the route. Finding a new way…");
      getRoute();
      return;
    }
    // move to the next instruction once we're close to the next turn
    while (stepIdx < route.steps.length - 1) {
      const loc = route.steps[stepIdx + 1].maneuver.location;
      if (dist(me, [loc[1], loc[0]]) < 20) stepIdx++; else break;
    }
    showStep();
    setStatus(`${fmtDist(toDest)} to go in a straight line. Follow the yellow line.`);
  }

  function fitAll() {
    map.invalidateSize();
    const b = L.latLngBounds([[dest.lat, dest.lng]]);
    if (me) b.extend(me);
    if (route) b.extend(L.latLngBounds(route.pts));
    map.fitBounds(b, { padding: [40, 40], maxZoom: 17 });
  }

  // ---------- buttons ----------
  $("codeForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("codeInput").value;
    if (!v.trim()) return $("codeMsg").textContent = "Please type a place code.";
    const p = findCode(v);
    if (p.error) return $("codeMsg").textContent = codeError(v, p.error);
    openPlace(p, true);
  });
  $("sampleBtns").innerHTML = PLACES.slice(0, 4).map(p => `<button type="button" data-c="${esc(p.code)}">${esc(p.name)}</button>`).join("");
  $("sampleBtns").addEventListener("click", e => { const c = e.target.dataset.c; if (c) openPlace(findCode(c), true); });
  $("changeBtn").addEventListener("click", () => { history.pushState(null, "", location.pathname); showStart(); });
  $("recenterBtn").addEventListener("click", () => { follow = true; if (me) map.setView(me, 17); });
  $("overviewBtn").addEventListener("click", () => { follow = false; fitAll(); });
  $("steps").addEventListener("click", e => {
    const li = e.target.closest("li"); if (!li || !route) return;
    const loc = route.steps[+li.dataset.i].maneuver.location;
    follow = false; map.setView([loc[1], loc[0]], 18);
  });

  function boot() {
    const d = destFromUrl();
    if (!d) return showStart();
    if (d.missing) return showStart(d.missing);
    openPlace(d, false);
  }
  addEventListener("popstate", boot);
  boot();
}
