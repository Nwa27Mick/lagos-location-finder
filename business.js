// "My profile" and the QR code of a store.
//   business.html?c=CODE&a=...   a new store, already located: fill in its profile
//   business.html?c=CODE&view=code   a new store: its QR code first
//   business.html#ID.KEY         the owner's private edit link (the part after # is never sent to a server log)
//   business.html?view=code#ID.KEY   opens on the QR code instead of the form
{
  const $ = id => document.getElementById(id), { esc, DAYS, call } = Profile;
  const PHOTOS = 6, VIDEO_MB = 25, VIDEO_SECONDS = 60, KEY = "lf-businesses";
  const Q = new URLSearchParams(location.search);
  let id = null, key = null, code = Q.get("c"), gate = Q.get("b") || "", isLive = false, busy = false, step = 0; // 2 or 3 (the two parts of the form) for a new profile, 0 when changing one
  // Each file is { file, size } once stored, or { blob, size } while it waits to be sent. url is for showing it here.
  let photos = [], video = null, logo = null, items = [];

  const top = (text, cls = "") => { $("top").textContent = text; $("top").className = `gps ${cls}`; };
  const auth = () => ({ "x-edit-key": key });
  const editLink = () => new URL(`business.html#${id}.${key}`, location.href).href;

  function remember() { // on this phone, so a half-finished profile isn't lost
    try {
      const all = JSON.parse(localStorage.getItem(KEY)) || {};
      all[code] = `${id}.${key}`;
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {}
  }
  function showLink() {
    $("waEdit").href = `https://wa.me/?text=${encodeURIComponent(`My private link to edit ${$("name").value.trim()} on WalkToShop. Don't share it: ${editLink()}`)}`;
    showShare();
  }
  async function copy(text, b) {
    const old = b.dataset.label ||= b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; }
    catch { prompt("Copy this:", text); }
    setTimeout(() => { b.textContent = old; }, 1500);
  }
  $("copyEdit").addEventListener("click", e => copy(editLink(), e.currentTarget));

  // The code, link and QR code for customers. They work before approval too, but only show directions until then.
  const shown = () => `${code.replace(/-/g, "").slice(0, 4)}-${code.replace(/-/g, "").slice(4)}`;
  const shopLink = () => new URL(`./?c=${shown()}`, location.href).href;
  let qr = null;
  function showShare() {
    const name = $("name").value.trim() || "Your store";
    qr = qrcode(0, "M"); qr.addData(shopLink()); qr.make();
    $("qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
    $("shareCode").textContent = shown();
    $("waShare").href = `https://wa.me/?text=${encodeURIComponent(`${id ? `See what ${name} sells and get` : "Here is where my store is. Get"} walking directions: ${shopLink()}\n\nOr go to ${new URL("./", location.href).href.replace(/^https?:\/\/|\/$/g, "")} and type the code ${shown()}.`)}`;
    $("cardName").textContent = name; $("seeSpot").href = `./?c=${shown()}&go=1`;
  }
  // The page shows either the form or the finished code.
  function view(done) {
    $("linkBox").hidden = !id; $("editMore").textContent = id ? "Change my profile" : "Fill in my profile"; $("editMore").className = id ? "big ghost" : "big go";
    $("shareBox").hidden = !done; $("form").hidden = done; $("stepBar").hidden = done || !step;
    $("title").textContent = done ? "Locate store" : "My profile";
    scrollTo(0, 0);
  }
  function go(n) {
    step = n;
    $("about").hidden = n === 3; $("goods").hidden = n === 2;
    $("stepText").textContent = `Part ${n - 1} of 2`; $("bar3").classList.toggle("on", n === 3);
    $("save").textContent = n === 2 ? "Next: photos and prices" : n === 3 ? "Finish" : isLive ? "Save changes" : "Send for approval";
    $("msg").textContent = "";
    view(false);
  }
  $("editMore").addEventListener("click", () => go(id ? 0 : 2));
  $("back").addEventListener("click", e => {
    if (step === 3 && !$("form").hidden) { e.preventDefault(); if (!busy) go(2); }
    else if (step === 2) { e.preventDefault(); view(true); }
  });
  $("copyShare").addEventListener("click", e => copy(shopLink(), e.currentTarget));
  $("saveQr").addEventListener("click", () => {
    const n = qr.getModuleCount(), cell = 16, edge = 4, size = (n + edge * 2) * cell, c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = size; c.height = size + 90;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + edge) * cell, (r + edge) * cell, cell, cell);
    g.font = "bold 48px sans-serif"; g.textAlign = "center"; g.fillText(shown(), size / 2, size + 50);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png"); a.download = `shop-code-${shown()}.png`; a.click();
  });

  // ---------- photos and video ----------
  // Shrink to at most 1280 px and save as JPEG: about 0.3 MB instead of several.
  async function shrink(file) {
    let img;
    try { img = await createImageBitmap(file); } catch { throw new Error(`"${file.name}" couldn't be opened. Use a JPG or PNG photo.`); }
    const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise(done => c.toBlob(done, "image/jpeg", .8));
    return { blob, size: blob.size, url: URL.createObjectURL(blob) };
  }
  function checkVideo(file) {
    return new Promise((ok, no) => {
      if (file.size > VIDEO_MB * 1024 * 1024) return no(new Error(`That video is ${Profile.size(file.size)}. The limit is ${VIDEO_MB} MB. Trim it, or send it to yourself on WhatsApp and use that copy.`));
      const v = document.createElement("video"), url = URL.createObjectURL(file);
      v.preload = "metadata"; v.muted = true;
      const bad = () => no(new Error("This phone can't open that video. Try recording a new one."));
      const t = setTimeout(bad, 15000);
      v.onloadedmetadata = () => {
        clearTimeout(t);
        if (v.duration > VIDEO_SECONDS + 1 && isFinite(v.duration)) return no(new Error(`That video is ${Math.round(v.duration)} seconds long. The limit is ${VIDEO_SECONDS}.`));
        ok({ blob: file, size: file.size, url });
      };
      v.onerror = () => { clearTimeout(t); bad(); };
      v.src = url;
    });
  }
  async function stored(file) { // a file already on the site, which may still be private
    const r = await fetch(`/media/${id}/${file}`, { headers: auth() });
    return r.ok ? URL.createObjectURL(await r.blob()) : "";
  }
  async function send(f) {
    if (!f || f.file) return;
    let r;
    try { r = await fetch(`/api/shops/${id}/files`, { method: "POST", headers: auth(), body: f.blob }); }
    catch { throw new Error("The connection dropped while sending your files. Press the button again to carry on."); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "A file couldn't be sent. Try again.");
    f.file = data.file; f.size = data.size;
  }

  function drawPhotos() {
    $("photos").innerHTML = photos.map((p, i) => `<div><img src="${esc(p.url)}" alt="Photo ${i + 1}"><button type="button" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join("");
    $("photoPick").hidden = photos.length >= PHOTOS;
  }
  function drawVideo() {
    $("video").innerHTML = video ? `<video controls playsinline preload="metadata" src="${esc(video.url)}"></video><p class="small">${Profile.size(video.size)} <button type="button" class="ghost">Remove video</button></p>` : "";
    $("videoPick").hidden = !!video;
  }
  $("photos").addEventListener("click", e => { const b = e.target.closest("button"); if (b && !busy) { photos.splice(+b.dataset.i, 1); drawPhotos(); } });
  $("video").addEventListener("click", e => { if (e.target.closest("button") && !busy) { video = null; drawVideo(); } });
  $("photoIn").addEventListener("change", async e => {
    const files = [...e.target.files]; e.target.value = ""; $("msg").textContent = "";
    if (files.length > PHOTOS - photos.length) $("msg").textContent = `Only ${PHOTOS} photos fit, so some were left out.`;
    for (const f of files.slice(0, PHOTOS - photos.length)) {
      try { photos.push(await shrink(f)); drawPhotos(); } catch (err) { $("msg").textContent = err.message; }
    }
  });
  $("videoIn").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    $("msg").textContent = "";
    try { video = await checkVideo(f); drawVideo(); } catch (err) { $("msg").textContent = err.message; }
  });

  function drawLogo() {
    $("logoNow").innerHTML = logo ? `<img class="logo" src="${esc(logo.url)}" alt="Your logo">` : `<div class="logo" aria-hidden="true">${esc(Profile.initials($("name").value) || "?")}</div>`;
    $("logoOff").hidden = !logo;
  }
  $("logoIn").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { logo = await shrink(f); drawLogo(); } catch (err) { $("msg").textContent = err.message; }
  });
  $("logoOff").addEventListener("click", () => { if (!busy) { logo = null; drawLogo(); } });

  // ---------- price list ----------
  function drawItems() {
    $("items").innerHTML = items.map((it, i) => `<div class="item" data-i="${i}">
      <label class="itemphoto" aria-label="Photo of item ${i + 1}">${it.photo ? `<img src="${esc(it.photo.url)}" alt="">` : "+ Photo"}<input type="file" accept="image/*"></label>
      <input class="iname" aria-label="Item ${i + 1}" placeholder="Item, e.g. Ankara, 6 yards" maxlength="80" value="${esc(it.name)}">
      <input class="iprice" aria-label="Price of item ${i + 1} in naira" placeholder="₦ Price" inputmode="numeric" value="${esc(it.price ?? "")}">
      <button type="button" class="ghost" aria-label="Remove item ${i + 1}">×</button></div>`).join("");
  }
  const rowOf = e => items[+e.target.closest(".item").dataset.i];
  $("items").addEventListener("input", e => {
    if (e.target.classList.contains("iname")) rowOf(e).name = e.target.value;
    if (e.target.classList.contains("iprice")) rowOf(e).price = e.target.value;
  });
  $("items").addEventListener("change", async e => {
    if (e.target.type !== "file" || !e.target.files[0]) return;
    const it = rowOf(e);
    try { it.photo = await shrink(e.target.files[0]); drawItems(); } catch (err) { $("msg").textContent = err.message; }
  });
  $("items").addEventListener("click", e => { if (e.target.closest("button") && !busy) { items.splice(+e.target.closest(".item").dataset.i, 1); drawItems(); } });
  $("addItem").addEventListener("click", () => {
    if (items.length >= 100) return $("msg").textContent = "The price list can hold 100 items.";
    items.push({ name: "", price: "", photo: null }); drawItems();
    $("items").lastElementChild.querySelector(".iname").focus();
  });
  function price(text) { // "₦12,500" -> 12500, "" -> null
    const t = String(text ?? "").replace(/[₦,\s]/g, "").replace(/^(NGN|N)/i, "");
    if (!t) return null;
    if (!/^\d+(\.\d+)?$/.test(t)) throw new Error(`"${text}" isn't a price. Type numbers only, e.g. 12500.`);
    return Math.round(+t);
  }

  // ---------- opening hours ----------
  const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first on screen
  function drawHours(hours) {
    $("hours").innerHTML = ORDER.map(n => `<div class="day" data-n="${n}">
      <label><input type="checkbox" ${hours[n] ? "checked" : ""}> ${DAYS[n]}</label>
      <input type="time" aria-label="${DAYS[n]} opens" value="${hours[n]?.[0] || "09:00"}"> <span>to</span>
      <input type="time" aria-label="${DAYS[n]} closes" value="${hours[n]?.[1] || "18:00"}"></div>`).join("");
    drawDays();
    const open = hours.filter(Boolean), first = open[0] || ["09:00", "18:00"];
    [$("opens").value, $("closes").value] = first;
    each(open.some(h => h[0] !== first[0] || h[1] !== first[1]));
  }
  const days = () => [...$("hours").children];
  const showDays = () => days().forEach(d => d.classList.toggle("off", !d.querySelector("[type=checkbox]").checked));
  // Most shops keep the same times every day, so the form asks for the days and one pair of times.
  // The full list, one row a day, is there for the others. It is always what gets saved.
  const isOn = d => !d.classList.contains("off"), timesOf = d => [...d.querySelectorAll("[type=time]")];
  function drawDays() {
    showDays();
    $("dayBtns").innerHTML = days().map(d => `<button type="button" data-n="${d.dataset.n}" aria-pressed="${isOn(d)}" aria-label="${DAYS[d.dataset.n]}">${DAYS[d.dataset.n].slice(0, 2)}</button>`).join("");
  }
  function each(on) {
    $("hours").hidden = !on; $("oneTime").hidden = on; $("dayBtns").hidden = on;
    $("eachDay").textContent = on ? "Same times every day" : "Different times on some days";
  }
  $("hours").addEventListener("change", drawDays);
  $("dayBtns").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const c = days().find(d => d.dataset.n === b.dataset.n).querySelector("[type=checkbox]");
    c.checked = !c.checked; drawDays();
    $("dayBtns").querySelector(`[data-n="${b.dataset.n}"]`).focus();
  });
  const sameTimes = () => days().forEach(d => { [$("opens").value, $("closes").value].forEach((v, i) => { timesOf(d)[i].value = v; }); });
  $("oneTime").addEventListener("change", sameTimes);
  $("eachDay").addEventListener("click", () => { const on = $("hours").hidden; each(on); if (!on) sameTimes(); });
  function readHours() {
    const out = Array(7).fill(null);
    days().forEach(d => {
      const [a, b] = [...d.querySelectorAll("[type=time]")].map(t => t.value);
      if (d.classList.contains("off")) return;
      if (!a || !b) throw new Error(`Add the opening and closing time for ${DAYS[d.dataset.n]}.`);
      out[d.dataset.n] = [a, b];
    });
    return out;
  }

  // ---------- load and save ----------
  $("cat").insertAdjacentHTML("beforeend", Object.entries(Profile.CATEGORIES).map(([k, v]) => `<option value="${k}">${v}</option>`).join(""));
  $("socials").innerHTML = Object.entries(Profile.SOCIALS).map(([k, v]) => `<label class="sfield">${Profile.icon(k)}<span>${v}</span><input id="s-${k}" maxlength="300" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="@name or link"></label>`).join("");
  $("name").addEventListener("change", drawLogo);
  function checkAbout() {
    const bad = !$("name").value.trim() ? ["name", "Add the name of your store."] : $("listed").checked && !$("cat").value ? ["cat", "Choose what kind of store it is, so customers can find it."]
      : $("wa").value.trim() && $("wa").value.replace(/\D/g, "").length < 10 ? ["wa", "That WhatsApp number looks too short. Write it like 0803 123 4567."] : null;
    if (!bad) return;
    if (step === 3) go(2);
    $(bad[0]).focus();
    throw new Error(bad[1]);
  }
  function fill(p) {
    ["name", "sells", "addr", "note"].forEach(f => { $(f).value = p[f] || ""; });
    items = p.items; if (!items.length) items = [{ name: "", price: "", photo: null }];
    Object.keys(Profile.SOCIALS).forEach(k => { $(`s-${k}`).value = (p.social?.[k] || "").replace(/^https:\/\/(www\.)?/, ""); });
    $("listed").checked = !!p.listed; $("cat").value = p.cat || "";
    $("wa").value = (p.wa || "").replace(/^234(\d{3})(\d{3})(\d{4})$/, "0$1 $2 $3");
    drawPhotos(); drawVideo(); drawLogo(); drawItems(); drawHours(p.hours);
  }
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    if (busy) return;
    $("msg").textContent = "";
    const say = t => { $("save").textContent = t; };
    try { checkAbout(); } catch (err) { $("msg").textContent = err.message; return; }
    if (step === 2) return go(3);
    busy = true; $("save").disabled = true; say("Saving…");
    try {
      const list = items.filter(i => i.name.trim()).map(i => ({ ...i, price: price(i.price) }));
      if (items.some(i => !i.name.trim() && (String(i.price ?? "").trim() || i.photo))) throw new Error("One line in the price list has no item name.");
      const text = { code, gate, name: $("name").value, sells: $("sells").value, addr: $("addr").value, note: $("note").value, hours: readHours(), cat: $("cat").value, wa: $("wa").value, listed: $("listed").checked,
        social: Object.fromEntries(Object.keys(Profile.SOCIALS).map(k => [k, $(`s-${k}`).value.trim()])) };
      if (!id) {
        ({ id, key } = await call("/api/shops", { method: "POST", body: { ...text, items: [] } }));
        remember();
        try { localStorage.removeItem("w2s-located"); } catch {}
        history.replaceState(null, "", `business.html#${id}.${key}`);
      }
      const files = [logo, ...photos, ...list.map(i => i.photo), video].filter(f => f && !f.file);
      for (let i = 0; i < files.length; i++) { say(`Sending file ${i + 1} of ${files.length}…`); await send(files[i]); }
      say("Saving…");
      const { state } = await call(`/api/shops/${id}`, { method: "PUT", headers: auth(), body: {
        ...text, logo: logo?.file || null, photos: photos.map(p => p.file), video: video && { file: video.file, size: video.size },
        items: list.map(i => ({ name: i.name, price: i.price, photo: i.photo?.file || null }))
      } });
      if (state === "live") isLive = true;
      status(state);
      showLink();
      const added = step === 3; step = 0;
      $("about").hidden = $("goods").hidden = false;
      if (added) {
        $("doneTitle").textContent = "Your profile is sent";
        $("doneText").textContent = "Customers can already use your QR code to walk to you. They see your profile once we approve it.";
        $("top").textContent = "";
        view(true);
      } else scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) { $("msg").textContent = err.message; }
    busy = false; $("save").disabled = false; say(step === 3 ? "Finish" : isLive ? "Save changes" : "Send for approval");
  });
  function status(state) {
    if (state === "live") top(`Your profile is live. Customers see it when they open your link, scan your QR code or type your code.${$("listed").checked ? " Your sign is on the map." : ""}`, "good");
    else if (state === "pending") top(isLive ? "Saved. New prices and hours show straight away. Your other changes show once they are approved." : "Sent. Customers will see your profile once it is approved. Until then, your code goes straight to directions.", "good");
    else if (state === "rejected") top(isLive ? "Your last changes were not approved, so customers still see the earlier version. Edit them and send again." : "Your profile was not approved. Check the details, then send it again.", "rough");
    else if (state === "hidden") top("Your profile has been taken down. Check the details, then send it for approval again.", "rough");
    else top("Your profile isn't finished. Fill it in, then send it for approval.");
  }

  async function start() {
    if (!Profile.ON) return top("Store pages aren't available at this address yet.", "rough");
    let saved = location.hash.slice(1);
    if (!saved && code) { try { saved = (JSON.parse(localStorage.getItem(KEY)) || {})[code] || ""; } catch {} }
    if (/^[0-9a-f]{16}\.[0-9a-f]{32}$/.test(saved)) {
      [id, key] = saved.split(".");
      try {
        const s = await call(`/api/shops/${id}`, { headers: auth() }), p = s.profile;
        ({ code, isLive } = s); gate = p.gate;
        photos = await Promise.all(p.photos.map(async file => ({ file, url: await stored(file) })));
        logo = p.logo ? { file: p.logo, url: await stored(p.logo) } : null;
        video = p.video && { ...p.video, url: await stored(p.video.file) };
        p.items = await Promise.all(p.items.map(async i => ({ ...i, photo: i.photo && { file: i.photo, url: await stored(i.photo) } })));
        remember();
        fill(p); go(0); status(s.state); showLink();
        if (Q.get("view") === "code") { $("doneTitle").textContent = "Your QR code"; $("doneText").textContent = "Print it for your door, or send it to customers. It leads them to your store."; view(true); }
        if (Q.get("at") === "listed") { $("listedBox").scrollIntoView({ block: "center" }); $("listed").focus(); }
        return;
      } catch (err) {
        if (location.hash || ![403, 404].includes(err.status)) return top(err.message, "rough");
        id = key = null; // an old note on this phone: start again
      }
    }
    if (!code) { location.replace("create.html?business=1"); return; }
    top("");
    fill({ name: Q.get("n"), addr: Q.get("a"), note: Q.get("d"), items: [], hours: [null, ...Array(5).fill(["09:00", "18:00"]), null] });
    showShare(); go(2);
    if (Q.get("view") === "code") {
      $("doneTitle").textContent = Q.has("new") ? "Your store is located" : "Your QR code";
      $("doneText").textContent = "Here is its QR code. Send it to customers and it leads them to you. Next, fill in your profile so they can see what you sell.";
      view(true);
    }
  }
  addEventListener("hashchange", () => location.reload());
  start();
}
