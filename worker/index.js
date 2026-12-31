// Business profiles: the part of the site that runs on Cloudflare.
// The pages themselves are plain files; only /api/... and /media/... reach this code.
//
// Each business has two versions of its profile:
//   draft: what the host last saved
//   live:  what customers see (empty until the first approval)
// Prices and opening hours go live as soon as an approved host saves them.
// Everything else (name, description, address, WhatsApp number, social media, photos, video) waits for approval.
//
// "listed" puts the business on the public map and in the shop search. It is there only if the host asked
// for it and it was approved. The host can take it off again without waiting for anyone.

import { demo } from "./demo.js";

const MB = 1024 * 1024;
const MAX = { photo: 2 * MB, video: 25 * MB, files: 40, photos: 6, items: 100, json: 40000 };
const ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // same alphabet as code.js
const CATEGORIES = ["food", "fashion", "phones", "beauty", "home", "health", "cars", "events", "other"]; // names are in profile.js
const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});

let ready; // the table is made the first time it is needed
function setUp(env) {
  ready ||= env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY, code TEXT NOT NULL, key_hash TEXT NOT NULL,
      draft TEXT NOT NULL, live TEXT, state TEXT NOT NULL DEFAULT 'draft',
      version INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL,
      opens INTEGER NOT NULL DEFAULT 0, directions INTEGER NOT NULL DEFAULT 0)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS shops_code ON shops (code)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, shop TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)")
  ]).catch(e => { ready = null; throw e; });
  return ready;
}

// ---------- small helpers ----------
const random = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
async function hash(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function cleanCode(text) {
  const c = String(text || "").toUpperCase().replace(/[\s\-_.]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
  if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(c)) return null;
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += (i + 1) * ABC.indexOf(c[i]);
  return ABC[sum % 31] === c[7] ? c : null;
}
async function limit(limiter, request, what) {
  const { success } = await limiter.limit({ key: `${what}:${request.headers.get("cf-connecting-ip") || "local"}` });
  if (!success) throw new Fail(429, "Too many tries. Wait a minute and try again.");
}
async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX.json) throw new Fail(413, "That is too much text for one profile.");
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!data || typeof data !== "object") throw new Fail(400, "The page sent something we couldn't read.");
  return data;
}

// ---------- the profile itself ----------
const line = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const FILE = /^[0-9a-f]{24}\.(jpg|png|webp|mp4|mov|webm)$/;
const isPhoto = f => FILE.test(f) && /(jpg|png|webp)$/.test(f);
const isVideo = f => FILE.test(f) && /(mp4|mov|webm)$/.test(f);

// WhatsApp needs the country code: 0803 123 4567 becomes 2348031234567.
function phone(v) {
  const t = String(v ?? "").trim(); if (!t) return "";
  let n = t.replace(/[\s\-().]/g, "").replace(/^\+|^00/, "");
  if (/^0[789]\d{9}$/.test(n)) n = `234${n.slice(1)}`;
  if (!/^[1-9]\d{9,14}$/.test(n)) throw new Fail(400, "That WhatsApp number doesn't look right. Write it like 0803 123 4567.");
  return n;
}

// Social media: a name like "@mamatola", or a link copied from the app. Kept as a full link to that site only.
const SOCIAL = {
  instagram: { name: "Instagram", hosts: ["instagram.com"], base: "https://www.instagram.com/", ok: /^[\w.]{1,30}$/ },
  facebook: { name: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"], base: "https://www.facebook.com/", ok: /^[\w.-]{2,80}$/ },
  tiktok: { name: "TikTok", hosts: ["tiktok.com"], base: "https://www.tiktok.com/@", ok: /^[\w.]{2,30}$/ },
  x: { name: "X", hosts: ["x.com", "twitter.com"], base: "https://x.com/", ok: /^\w{1,15}$/ }
};
function cleanSocial(d) {
  const out = {};
  for (const [k, s] of Object.entries(SOCIAL)) {
    const v = line(d?.[k], 300);
    if (!v) continue;
    const bad = new Fail(400, `We couldn't read your ${s.name}. Type your ${s.name} name, or paste the link to your page.`);
    if (!v.includes("/")) {
      const name = v.replace(/^@/, "");
      if (!s.ok.test(name)) throw bad;
      out[k] = s.base + name;
      continue;
    }
    let u;
    try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { throw bad; }
    const host = u.hostname.toLowerCase(), path = u.pathname.replace(/\/+$/, ""), page = u.searchParams.get("id");
    if (!s.hosts.some(h => host === h || host.endsWith(`.${h}`)) || !path) throw bad;
    out[k] = `https://${host}${path}${path === "/profile.php" && /^\d+$/.test(page || "") ? `?id=${page}` : ""}`;
  }
  return out;
}
function cleanProfile(d) {
  const p = {
    name: line(d.name, 60), sells: String(d.sells ?? "").trim().slice(0, 400),
    addr: line(d.addr, 100), note: line(d.note, 100), gate: /^[0-9A-Z]{4}$/i.test(d.gate || "") ? d.gate.toUpperCase() : "",
    cat: CATEGORIES.includes(d.cat) ? d.cat : "", wa: phone(d.wa), social: cleanSocial(d.social), listed: d.listed === true, logo: isPhoto(d.logo) ? d.logo : null,
    photos: (Array.isArray(d.photos) ? d.photos : []).filter(isPhoto).slice(0, MAX.photos),
    video: d.video && isVideo(d.video.file) ? { file: d.video.file, size: Math.max(0, Math.round(+d.video.size) || 0) } : null,
    items: (Array.isArray(d.items) ? d.items : []).slice(0, MAX.items).map(i => ({
      name: line(i?.name, 80),
      price: i?.price === null || i?.price === "" || !Number.isFinite(+i?.price) ? null : Math.min(1e10, Math.max(0, Math.round(+i.price))),
      photo: isPhoto(i?.photo) ? i.photo : null
    })).filter(i => i.name),
    // seven days, Sunday first: null when closed, or ["09:00", "18:00"]
    hours: Array.from({ length: 7 }, (_, n) => {
      const h = Array.isArray(d.hours) ? d.hours[n] : null, time = /^([01]\d|2[0-3]):[0-5]\d$/;
      return Array.isArray(h) && time.test(h[0]) && time.test(h[1]) ? [h[0], h[1]] : null;
    })
  };
  if (!p.name) throw new Fail(400, "Add the name of the business.");
  if (p.listed && !p.cat) throw new Fail(400, "Choose what kind of store it is, so customers can find it.");
  return p;
}
const filesIn = p => p ? [...(p.logo ? [p.logo] : []), ...p.photos, ...(p.video ? [p.video.file] : []), ...p.items.map(i => i.photo).filter(Boolean)] : [];
// Profiles saved before the shop search have no cat, wa, logo or listed, and later ones no social.
const checked = p => JSON.stringify([p.name, p.sells, p.addr, p.note, p.gate, p.cat || "", p.wa || "", p.logo || null, !!p.listed, p.social || {},
  p.photos, p.video, p.items.map(i => i.photo).filter(Boolean).sort()]);

async function getShop(env, id) {
  const s = /^[0-9a-f]{16}$/.test(id || "") && await env.DB.prepare("SELECT * FROM shops WHERE id = ?").bind(id).first();
  if (!s) throw new Fail(404, "We couldn't find that business.");
  s.draft = JSON.parse(s.draft);
  s.live = s.live ? JSON.parse(s.live) : null;
  return s;
}
async function needKey(request, shop) {
  if (await hash(request.headers.get("x-edit-key") || "") !== shop.key_hash)
    throw new Fail(403, "This edit link doesn't work. Check that you copied all of it.");
}
const strongKey = env => (env.ADMIN_KEY || "").length >= 16; // long enough that it can't be guessed
async function isAdmin(request, env) {
  const given = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  return strongKey(env) && !!given && await hash(given) === await hash(env.ADMIN_KEY);
}
// Delete uploads that neither version of the profile uses any more.
async function tidy(env, id, keep) {
  const list = await env.FILES.list({ prefix: `${id}/`, limit: 1000 });
  const old = list.objects.map(o => o.key).filter(k => !keep.has(k.slice(id.length + 1)));
  if (old.length) await env.FILES.delete(old);
}

// ---------- hosts ----------
async function createShop(request, env) {
  await limit(env.SLOW, request, "create");
  const data = await readJson(request), code = cleanCode(data.code);
  if (!code) throw new Fail(400, "Make a place code first, then add your business.");
  const profile = cleanProfile({ ...data, photos: [], video: null, logo: null });
  const id = random(8), key = random(16), now = Date.now();
  await env.DB.prepare("INSERT INTO shops (id, code, key_hash, draft, created, updated) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, code, await hash(key), JSON.stringify(profile), now, now).run();
  return json({ id, key }, 201);
}

async function saveShop(request, env, id) {
  const shop = await getShop(env, id);
  await needKey(request, shop);
  const draft = cleanProfile(await readJson(request));
  const names = [...new Set(filesIn(draft))];
  const have = new Set((await env.FILES.list({ prefix: `${id}/`, limit: 1000 })).objects.map(o => o.key.slice(id.length + 1)));
  if (names.some(f => !have.has(f))) throw new Fail(400, "One of the photos or the video didn't arrive. Add it again.");
  let live = shop.live, state = "pending";
  if (live) {
    const approved = new Set(filesIn(live));
    const next = { ...live, listed: draft.listed && !!live.listed, hours: draft.hours, items: draft.items.map(i => ({ ...i, photo: approved.has(i.photo) ? i.photo : null })) };
    if (checked(next) === checked(draft)) { live = draft; state = "live"; } else live = next;
  }
  const done = await env.DB.prepare("UPDATE shops SET draft = ?, live = ?, state = ?, version = version + 1, updated = ? WHERE id = ? AND version = ?")
    .bind(JSON.stringify(draft), live && JSON.stringify(live), state, Date.now(), id, shop.version).run();
  if (!done.meta.changes) throw new Fail(409, "The profile was changed somewhere else. Reload the page and try again.");
  await tidy(env, id, new Set([...names, ...filesIn(live)]));
  return json({ state });
}

// What a file really is, from its first bytes. The name and type the phone sends are not trusted.
function sniff(b) {
  const text = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "webp";
  if (text(4, 8) === "ftyp") return /^(heic|heix|hevc|mif1|msf1|avif)/.test(text(8, 12)) ? null : text(8, 10) === "qt" ? "mov" : "mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  return null;
}
async function upload(request, env, id) {
  await limit(env.UPLOADS, request, "upload");
  const shop = await getShop(env, id);
  await needKey(request, shop);
  if (+request.headers.get("content-length") > MAX.video) throw new Fail(413, "That file is too big. Videos can be up to 25 MB.");
  const body = await request.arrayBuffer();
  const ext = sniff(new Uint8Array(body, 0, Math.min(16, body.byteLength)));
  if (!ext) throw new Fail(415, "We can't use that kind of file. Use a photo or a phone video.");
  const video = isVideo(`${"0".repeat(24)}.${ext}`);
  if (body.byteLength > (video ? MAX.video : MAX.photo)) throw new Fail(413, video ? "That video is too big. The limit is 25 MB." : "That photo is too big.");
  const list = await env.FILES.list({ prefix: `${id}/`, limit: 1000 });
  if (list.objects.length >= MAX.files + MAX.items) throw new Fail(413, "Too many files. Save the profile, then add more.");
  if (video && list.objects.filter(o => isVideo(o.key.slice(id.length + 1))).length >= 4) throw new Fail(413, "Too many videos. Save the profile, then try again.");
  const file = `${random(12)}.${ext}`;
  await env.FILES.put(`${id}/${file}`, body, { httpMetadata: { contentType: TYPES[ext] } });
  return json({ file, size: body.byteLength }, 201);
}

// Customers only get approved files. Hosts and the approver can also see the ones still waiting.
async function media(request, env, id, file) {
  if (!FILE.test(file)) throw new Fail(404, "Not found");
  const shop = await getShop(env, id);
  const open = filesIn(shop.live).includes(file);
  if (!open && !await isAdmin(request, env)) await needKey(request, shop);
  // Phones ask for videos in pieces: "bytes=0-99", "bytes=100-" or "bytes=-50" (the last 50).
  const ask = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  let range = null, total = null;
  if (ask && (ask[1] || ask[2])) {
    total = (await env.FILES.head(`${id}/${file}`))?.size ?? 0;
    const from = ask[1] ? +ask[1] : Math.max(0, total - ask[2]);
    const to = ask[1] && ask[2] ? Math.min(+ask[2], total - 1) : total - 1;
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
    range = { offset: from, length: to - from + 1 };
  }
  const obj = await env.FILES.get(`${id}/${file}`, range ? { range } : undefined);
  if (!obj) throw new Fail(404, "Not found");
  const h = new Headers({
    "content-type": TYPES[file.split(".")[1]], "x-content-type-options": "nosniff", "accept-ranges": "bytes", etag: obj.httpEtag,
    "content-security-policy": "default-src 'none'", "cache-control": open ? "private, max-age=3600" : "no-store"
  });
  if (range) {
    h.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${total}`);
    h.set("content-length", range.length);
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set("content-length", obj.size);
  return new Response(obj.body, { headers: h });
}

// ---------- customers ----------
async function shopsAt(env, code) {
  const c = cleanCode(code);
  if (!c) return json({ shops: [] });
  const { results } = await env.DB.prepare("SELECT id, live FROM shops WHERE code = ? AND live IS NOT NULL ORDER BY created LIMIT 20").bind(c).all();
  return json({ shops: results.map(r => ({ id: r.id, ...JSON.parse(r.live) })) });
}
// Every shop that asked to be on the public map, with what the search needs. Other shops are never listed here.
async function listed(env) {
  const { results } = await env.DB.prepare("SELECT id, code, live FROM shops WHERE json_extract(live, '$.listed') = 1 ORDER BY updated DESC LIMIT 500").all();
  return json({ shops: results.map(r => {
    const p = JSON.parse(r.live);
    return { id: r.id, code: r.code, name: p.name, sells: p.sells, cat: p.cat, hours: p.hours, photo: p.logo || p.photos[0] || null, items: p.items.slice(0, 30).map(i => i.name) };
  }) });
}
async function count(request, env, id) {
  const { what } = await readJson(request);
  if (what !== "opens" && what !== "directions") throw new Fail(400, "Unknown count");
  await env.DB.prepare(`UPDATE shops SET ${what} = ${what} + 1 WHERE id = ? AND live IS NOT NULL`).bind(id).run();
  return json({ ok: true });
}
async function report(request, env, id) {
  await limit(env.SLOW, request, "report");
  const shop = await getShop(env, id), reason = line((await readJson(request)).reason, 300);
  if (!shop.live) throw new Fail(404, "We couldn't find that business.");
  if (!reason) throw new Fail(400, "Tell us what is wrong.");
  await env.DB.prepare("INSERT INTO reports (shop, reason, at) VALUES (?, ?, ?)").bind(id, reason, Date.now()).run();
  return json({ ok: true }, 201);
}

// ---------- approvals ----------
async function admin(request, env, id, action) {
  await limit(env.UPLOADS, request, "admin");
  if (!strongKey(env)) throw new Fail(503, "Set an approval password (ADMIN_KEY) of at least 16 characters in Cloudflare first.");
  if (!await isAdmin(request, env)) throw new Fail(401, "That password isn't right.");
  if (!id && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, code, draft, live, state, version, created, updated, opens, directions FROM shops WHERE state != 'draft' ORDER BY state = 'pending' DESC, updated DESC LIMIT 500").all();
    const reports = (await env.DB.prepare("SELECT shop, reason, at FROM reports ORDER BY at DESC LIMIT 500").all()).results;
    return json({ shops: results.map(s => ({ ...s, draft: JSON.parse(s.draft), live: s.live && JSON.parse(s.live), reports: reports.filter(r => r.shop === s.id) })) });
  }
  if (request.method !== "POST") throw new Fail(405, "Not allowed");
  const shop = await getShop(env, id), body = await readJson(request);
  if (action === "newlink") {
    const key = random(16);
    await env.DB.prepare("UPDATE shops SET key_hash = ? WHERE id = ?").bind(await hash(key), id).run();
    return json({ id, key });
  }
  if (action === "clear") {
    await env.DB.prepare("DELETE FROM reports WHERE shop = ?").bind(id).run();
    return json({ ok: true });
  }
  if (action === "unlist") { // off the public map; the business page itself stays as it was
    const off = p => p && JSON.stringify({ ...p, listed: false });
    const done = await env.DB.prepare("UPDATE shops SET draft = ?, live = ?, version = version + 1 WHERE id = ? AND version = ?")
      .bind(off(shop.draft), off(shop.live), id, +body.version || 0).run();
    if (!done.meta.changes) throw new Fail(409, "The host changed this profile since you opened it. Reload and look again.");
    return json({ ok: true });
  }
  // Only act on the version that was on screen, in case the host saved again meanwhile.
  const sets = { approve: ["live", shop.draft], reject: ["rejected", shop.live], hide: ["hidden", null] }[action];
  if (!sets) throw new Fail(404, "Not found");
  const done = await env.DB.prepare("UPDATE shops SET state = ?, live = ?, version = version + 1 WHERE id = ? AND version = ?")
    .bind(sets[0], sets[1] && JSON.stringify(sets[1]), id, +body.version || 0).run();
  if (!done.meta.changes) throw new Fail(409, "The host changed this profile since you opened it. Reload and look again.");
  await tidy(env, id, new Set([...filesIn(shop.draft), ...filesIn(sets[1])]));
  return json({ state: sets[0] });
}

async function route(request, env) {
  const url = new URL(request.url), [top, kind, id, action] = url.pathname.slice(1).split("/"), m = request.method;
  if (top !== "api" && top !== "media") throw new Fail(404, "Not found");
  if (!env.DB) return demo(url, m); // a preview of a draft has no storage: show sample shops
  await setUp(env);
  if (top === "media" && m === "GET") return media(request, env, kind, id || "");
  if (kind === "admin") return admin(request, env, id, action);
  if (kind === "listed" && !id && m === "GET") return listed(env);
  if (kind === "shops") {
    if (!id && m === "GET") return shopsAt(env, url.searchParams.get("code"));
    if (!id && m === "POST") return createShop(request, env);
    if (id && !action && m === "GET") {
      const s = await getShop(env, id);
      await needKey(request, s);
      return json({ code: s.code, state: s.state, isLive: !!s.live, profile: s.draft });
    }
    if (id && !action && m === "PUT") return saveShop(request, env, id);
    if (action === "files" && m === "POST") return upload(request, env, id);
    if (action === "count" && m === "POST") return count(request, env, id);
    if (action === "report" && m === "POST") return report(request, env, id);
  }
  throw new Fail(404, "Not found");
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
    }
  }
};
