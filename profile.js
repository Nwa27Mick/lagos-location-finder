// Business profiles: what the customer page, the host's form and the approval page share.
const Profile = (() => {
  // Profiles need the storage on Cloudflare, so they stay off on the old GitHub address.
  const ON = !location.hostname.endsWith("github.io");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const naira = n => n === null ? "Ask for price" : `₦${Number(n).toLocaleString("en-NG")}`;
  const size = b => b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
  const clock = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };

  async function call(path, { method = "GET", body, headers = {}, signal } = {}) {
    let r;
    try { r = await fetch(path, { method, signal, headers: body ? { "content-type": "application/json", ...headers } : headers, body: body && JSON.stringify(body) }); }
    catch { throw new Error("No connection. Check your internet and try again."); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: r.status });
    return data;
  }
  // Approved businesses at a code. Never holds up the directions for more than a few seconds.
  async function at(code) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 6000);
    try { return (await call(`/api/shops?code=${encodeURIComponent(code)}`, { signal: stop.signal })).shops || []; }
    catch { return []; }
    finally { clearTimeout(t); }
  }
  function count(id, what) {
    fetch(`/api/shops/${id}/count`, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ what }) }).catch(() => {});
  }

  // Open or closed right now, by Lagos time (always one hour ahead of UTC).
  function openNow(hours, at = Date.now()) {
    if (!hours || !hours.some(Boolean)) return null;
    const d = new Date(at + 3600e3), day = d.getUTCDay(), now = d.toISOString().slice(11, 16);
    const today = hours[day], before = hours[(day + 6) % 7];
    const late = h => h && h[1] <= h[0]; // closes after midnight
    if (late(before) && now < before[1]) return { open: true, text: `Open now, until ${clock(before[1])}` };
    if (today && now >= today[0] && (late(today) || now < today[1])) return { open: true, text: `Open now, until ${clock(today[1])}` };
    if (today && now < today[0]) return { open: false, text: `Closed now, opens today at ${clock(today[0])}` };
    for (let i = 1; i <= 7; i++) {
      const n = (day + i) % 7;
      if (hours[n]) return { open: false, text: `Closed now, opens ${i === 1 ? "tomorrow" : DAYS[n]} at ${clock(hours[n][0])}` };
    }
  }

  // src(file) gives the address of a photo; pages showing unapproved files pass their own.
  function html(s, src = f => `/media/${s.id}/${f}`) {
    const o = openNow(s.hours);
    return `${s.video ? `<div class="vid"><button type="button" data-video><span aria-hidden="true">▶</span>Play video${s.video.size ? ` (${size(s.video.size)})` : ""}</button></div>` : ""}
      <h2 class="shopname">${esc(s.name)}</h2>
      ${s.addr ? `<p class="shopaddr">${esc(s.addr)}</p>` : ""}
      ${o ? `<p class="openline ${o.open ? "yes" : "no"}">${esc(o.text)}</p>` : ""}
      ${s.sells ? `<p class="sells">${esc(s.sells)}</p>` : ""}
      ${s.photos.length ? `<div class="photos">${s.photos.map((f, i) => `<img src="${esc(src(f))}" alt="Photo ${i + 1} from ${esc(s.name)}" loading="lazy">`).join("")}</div>` : ""}
      ${s.items.length ? `<h3>Price list</h3><ul class="prices">${s.items.map(i => `<li>${i.photo ? `<img src="${esc(src(i.photo))}" alt="" loading="lazy">` : ""}<span>${esc(i.name)}</span><b>${naira(i.price)}</b></li>`).join("")}</ul>` : ""}
      ${o ? `<h3>Opening hours</h3><table class="hours">${[1, 2, 3, 4, 5, 6, 0].map(n => `<tr><th scope="row">${DAYS[n]}</th><td>${s.hours[n] ? `${clock(s.hours[n][0])} to ${clock(s.hours[n][1])}` : "Closed"}</td></tr>`).join("")}</table>` : ""}`;
  }
  // ---------- signboards ----------
  const CATEGORIES = { food: "Food and drinks", fashion: "Fashion and fabrics", phones: "Phones and electronics", beauty: "Beauty and hair", home: "Home and furniture", health: "Health", cars: "Cars and repairs", events: "Events", other: "Other" };
  // The signboard itself, as shown on the map page, in the host's form and on the approval page.
  function sign(s, src = f => `/media/${s.id}/${f}`) {
    const o = openNow(s.hours), photo = s.photos[0];
    return `<div class="signtop${photo ? "" : " plain"}">${photo ? `<img src="${esc(src(photo))}" alt="" loading="lazy">` : ""}
        ${s.board.line || !photo ? `<p class="signline">${esc(s.board.line || s.name)}</p>` : ""}
        ${s.video ? `<button type="button" class="signplay" data-video>▶ Video${s.video.size ? ` (${size(s.video.size)})` : ""}</button>` : ""}</div>
      <div class="signbody"><h3>${esc(s.name)}</h3>
        <p class="signinfo">${o ? `<span class="openline ${o.open ? "yes" : "no"}">${esc(o.text)}</span>` : esc(CATEGORIES[s.board.cat] || "")}</p>
        ${s.items.length ? `<ul>${s.items.slice(0, 3).map(i => `<li><span>${esc(i.name)}</span><b>${naira(i.price)}</b></li>`).join("")}</ul>` : ""}</div>`;
  }
  // The video is only fetched when someone presses play, so it never uses data by surprise.
  function wire(box, s, src = f => `/media/${s.id}/${f}`) {
    const b = box.querySelector("[data-video]");
    if (b) b.addEventListener("click", () => {
      const v = document.createElement("video");
      Object.assign(v, { controls: true, playsInline: true, autoplay: true, src: src(s.video.file) });
      v.addEventListener("error", () => { const p = document.createElement("p"); p.textContent = "This phone couldn't play the video."; v.replaceWith(p); });
      b.replaceWith(v);
    });
  }
  return { ON, DAYS, esc, naira, size, call, at, count, openNow, CATEGORIES, html, sign, wire };
})();
