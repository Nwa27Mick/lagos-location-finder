// Business profiles: what the customer pages, the owner's form and the approval page share.
const Profile = (() => {
  // Profiles need the storage on Cloudflare, so they stay off on the old GitHub address.
  const ON = !location.hostname.endsWith("github.io");
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const naira = n => n === null ? "Ask for price" : `₦${Number(n).toLocaleString("en-NG")}`;
  const size = b => b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
  const clock = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };

  // ---------- icons ----------
  const ICONS = {
    search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21", close: "M6 6l12 12M18 6 6 18", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7",
    go: "M3 11 21 3l-8 18-2-8z", chat: "M4 20l1.5-4A8 8 0 1 1 8.5 19zM9 10h6M9 13h4", share: "M12 15V4M8 8l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7", play: "M8 5l11 7-11 7z",
    shop: "M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3 9l2-5h14l2 5c0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0 0 3-4.5 3-4.5 0C7.5 12 3 12 3 9z",
    fashion: "M8 4 3 7l2 5 2-1v9h10v-9l2 1 2-5-5-3c-1 2.5-7 2.5-8 0z", food: "M6 3v6a3 3 0 0 0 6 0V3M9 3v18M17 3c-2 2-3 5-3 9h3zM17 12v9",
    phones: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2", beauty: "M6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 8l12 10M8 16 20 6",
    home: "M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2", health: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
    cars: "M4 16v-4l2-6h12l2 6v4zM4 12h16M6 16v3M18 16v3M7.5 14h.1M16.5 14h.1", instagram: "M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM16.8 7.2h.1", facebook: "M17 4h-2.5A3.5 3.5 0 0 0 11 7.5V21M7.5 12H15", tiktok: "M13 4v11.5a3.5 3.5 0 1 1-3.5-3.5M13 4c.3 3 2.5 5 5.5 5", x: "M5 4l14 16M19 4 5 20",
    events: "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4"
  };
  const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k] || ICONS.shop}"/></svg>`;

  async function call(path, { method = "GET", body, headers = {}, signal } = {}) {
    let r;
    try { r = await fetch(path, { method, signal, headers: body ? { "content-type": "application/json", ...headers } : headers, body: body && JSON.stringify(body) }); }
    catch { throw new Error("No connection. Check your internet and try again."); }
    const data = await r.json().catch(() => ({}));
    if (data.demo && !document.querySelector(".demo")) document.body.insertAdjacentHTML("beforeend", '<div class="demo">Test version: sample stores</div>');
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

  // Days with the same hours are put together: "Monday to Saturday".
  function hoursTable(hours) {
    const say = h => h ? `${clock(h[0])} to ${clock(h[1])}` : "Closed", runs = [];
    for (const n of [1, 2, 3, 4, 5, 6, 0]) {
      const last = runs[runs.length - 1], text = say(hours[n]);
      if (last && last.text === text) last.to = n; else runs.push({ from: n, to: n, text });
    }
    return `<table class="hours">${runs.map(r => `<tr><th scope="row">${DAYS[r.from]}${r.to === r.from ? "" : ` to ${DAYS[r.to]}`}</th><td>${r.text}</td></tr>`).join("")}</table>`;
  }
  const CATEGORIES = { fashion: "Clothes and fabrics", food: "Food and drinks", phones: "Phones and electronics", beauty: "Beauty and hair", home: "Home and furniture", health: "Health", cars: "Cars and repairs", events: "Events", other: "Other" };
  const SOCIALS = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", x: "X" };
  const initials = name => name.trim().split(/\s+/).slice(0, 2).map(w => [...w][0] || "").join("").toUpperCase();

  // The business's page, top to bottom, like a WhatsApp Business profile.
  // src(file) gives the address of a photo; the approval page passes its own for files that are still private.
  function html(s, src = f => `/media/${s.id}/${f}`) {
    const o = openNow(s.hours), pics = s.items.some(i => i.photo), many = s.items.length > 12;
    const socials = Object.keys(SOCIALS).filter(k => s.social?.[k]?.startsWith("https://"));
    const wa = s.wa ? `https://wa.me/${encodeURIComponent(s.wa)}?text=${encodeURIComponent(`Hello ${s.name}, I found your store on WalkToShop.`)}` : "";
    return `<div class="profile"><div class="ptop">
        ${s.photos.length ? `<img class="cover" src="${esc(src(s.photos[0]))}" alt="">` : '<div class="cover none"></div>'}
        <div class="pid">${s.logo ? `<img class="logo" src="${esc(src(s.logo))}" alt="">` : `<div class="logo" aria-hidden="true">${esc(initials(s.name))}</div>`}
          <h1>${esc(s.name)}</h1>
          ${s.cat ? `<p class="kind">${CATEGORIES[s.cat]}</p>` : ""}
          ${o ? `<p class="openline ${o.open ? "yes" : "no"}">${esc(o.text)}</p>` : ""}
          <div class="pacts"><button type="button" data-go>${icon("go")}Directions</button>${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener">${icon("chat")}Message</a>` : ""}<button type="button" data-share>${icon("share")}Share</button></div>
        </div></div>
      ${s.items.length ? `<section><h2>Items and prices</h2>${pics
        ? `<div class="goods${many ? " few" : ""}">${s.items.map(i => `<div>${i.photo ? `<img src="${esc(src(i.photo))}" alt="" loading="lazy">` : `<span class="nopic">${icon(s.cat)}</span>`}<span>${esc(i.name)}</span><b>${naira(i.price)}</b></div>`).join("")}</div>`
        : `<ul class="prices${many ? " few" : ""}">${s.items.map(i => `<li><span>${esc(i.name)}</span><b>${naira(i.price)}</b></li>`).join("")}</ul>`}
        ${many ? `<button type="button" class="textlink" data-all>See all ${s.items.length} items</button>` : ""}</section>` : ""}
      ${s.sells ? `<section><h2>About</h2><p class="about">${esc(s.sells)}</p></section>` : ""}
      ${s.photos.length || s.video ? `<section><h2>${s.video ? s.photos.length ? "Photos and video" : "Video" : "Photos"}</h2>
        ${s.video ? `<div class="vid"><button type="button" data-video><span>${icon("play")}</span>Play video${s.video.size ? ` (${size(s.video.size)})` : ""}</button></div>` : ""}
        <div class="photos">${s.photos.map((f, i) => `<button type="button" data-photo aria-label="Open photo ${i + 1}"><img src="${esc(src(f))}" alt="" loading="lazy"></button>`).join("")}</div></section>` : ""}
      <section><h2>Find us</h2><p class="about">${esc([s.addr, s.note].filter(Boolean).join("\n")) || "Press Directions and we'll take you to the door."}</p><div class="minimap" aria-hidden="true" hidden></div></section>
      ${o ? `<section><h2>Opening hours</h2>${hoursTable(s.hours)}</section>` : ""}
      ${socials.length ? `<section><h2>Follow us</h2><div class="socials">${socials.map(k => `<a href="${esc(s.social[k])}" target="_blank" rel="noopener nofollow">${icon(k)}${SOCIALS[k]}</a>`).join("")}</div></section>` : ""}</div>`;
  }
  // Makes the buttons inside html() work, except "Directions", which belongs to the page.
  function wire(box, s, src = f => `/media/${s.id}/${f}`) {
    box.querySelector("[data-video]")?.addEventListener("click", e => { // fetched only now, so it never uses data by surprise
      const v = document.createElement("video");
      Object.assign(v, { controls: true, playsInline: true, autoplay: true, src: src(s.video.file) });
      v.addEventListener("error", () => { const p = document.createElement("p"); p.textContent = "This phone couldn't play the video."; v.replaceWith(p); });
      e.currentTarget.replaceWith(v);
    });
    box.querySelector("[data-all]")?.addEventListener("click", e => { box.querySelector(".few").classList.remove("few"); e.currentTarget.remove(); });
    box.querySelectorAll("[data-photo]").forEach(b => b.addEventListener("click", () => {
      const d = document.createElement("dialog");
      d.className = "view";
      d.innerHTML = `<img src="${esc(b.firstElementChild.src)}" alt="Photo from ${esc(s.name)}"><button type="button" aria-label="Close">${icon("close")}</button>`;
      d.addEventListener("click", () => d.close());
      d.addEventListener("close", () => d.remove());
      document.body.append(d); d.showModal();
    }));
    box.querySelector("[data-share]")?.addEventListener("click", async e => {
      const b = e.currentTarget, url = `${location.origin}${location.pathname}?c=${encodeURIComponent(s.code)}${s.id ? `&s=${s.id}` : ""}`;
      if (navigator.share) return navigator.share({ title: s.name, text: `See what ${s.name} sells and walk there`, url }).catch(() => {});
      try { await navigator.clipboard.writeText(url); b.lastChild.textContent = "Copied"; setTimeout(() => { b.lastChild.textContent = "Share"; }, 1500); }
      catch { prompt("Copy this link:", url); }
    });
  }

  // Where the phone is, but only if the person already said yes: this never makes the phone ask.
  async function quietSpot() {
    try {
      if ((await navigator.permissions.query({ name: "geolocation" })).state !== "granted") return null;
      return await new Promise(ok => navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), () => ok(null), { maximumAge: 120000, timeout: 6000 }));
    } catch { return null; }
  }
  return { ON, DAYS, esc, naira, size, call, at, count, openNow, CATEGORIES, SOCIALS, icon, initials, html, wire, quietSpot };
})();
