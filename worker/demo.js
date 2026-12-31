// Sample shops for trying out a draft of the site. Cloudflare's previews have no storage, so they can't
// show real shops. This is never used on the real site, which always has storage.
const HOURS = [null, ...Array(6).fill(["08:00", "20:00"])];
const COLOURS = { ankara: ["#f2a33a", "#0e5e8c", "#b8322a"], lace: ["#8e3b63", "#f6dce8", "#8e3b63"], asooke: ["#1f3f77", "#d9b45b", "#a5352b"], leaf: ["#1e7a5a", "#f3c64b", "#f4ebd3"], rice: ["#c4532a", "#f6d28b", "#4d7a2a"], phone: ["#27364a", "#8fb3d9", "#f4f4f2"], hair: ["#5a3a6b", "#e9c7f0", "#f3c64b"] };
const shop = (id, code, cat, name, sells, addr, look, items, more = {}) => ({
  id, code, cat, name, sells, addr, note: "", gate: "", wa: "", logo: null, listed: true, video: null, hours: HOURS,
  photos: look.map(l => `${l}.svg`), items: items.map(([n, price, photo]) => ({ name: n, price, photo: photo ? `${photo}.svg` : null })), ...more
});
// The codes are real spots on Lagos Island.
const SHOPS = [
  shop("demo1", "9PNPS3RK", "fashion", "Mama Tola Fabrics", "Ankara, lace and aso-oke. We also sew.", "Sample address, Lagos Island", ["ankara", "lace", "asooke", "leaf"],
    [["Ankara, 6 yards", 12000, "ankara"], ["Lace, 5 yards", 35000, "lace"], ["Aso-oke set", null, "asooke"], ["Sewing, per dress", 15000, "leaf"]], { note: "Blue gate, 2nd floor", wa: "2340000000000", social: { instagram: "https://www.instagram.com/", facebook: "https://www.facebook.com/", tiktok: "https://www.tiktok.com/" } }),
  shop("demo2", "9TZ6RHYN", "fashion", "Sample Boutique", "Dresses, shoes and bags", "Sample address, Lagos Island", ["lace"], [["Dress", 18000], ["Shoes", 22000]]),
  shop("demo3", "9JC6SX01", "fashion", "Sample Menswear", "Shirts, trousers and caps", "Sample address, Lagos Island", ["asooke"], [["Shirt", 9500], ["Cap", 4000]], { hours: Array(7).fill(null).map((_, i) => i ? ["06:00", "06:01"] : null) }),
  shop("demo4", "9XV6SGVR", "food", "Sample Kitchen", "Rice, soups and small chops", "Sample address, Lagos Island", ["rice"], [["Jollof rice, plate", 2500], ["Small chops, pack", 3000]]),
  shop("demo5", "9RQ6T5E5", "phones", "Sample Phone Repairs", "Screens, batteries and chargers", "Sample address, Lagos Island", ["phone"], [["Screen change", null], ["Battery", 8000]]),
  shop("demo6", "9N16R9HY", "beauty", "Sample Hair Salon", "Braids, wigs and haircuts", "Sample address, Lagos Island", ["hair"], [["Braids", 12000], ["Haircut", 3000]])
];

const json = (data, status = 200) => new Response(JSON.stringify({ demo: true, ...data }), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const picture = look => {
  const [a, b, c] = COLOURS[look] || COLOURS.leaf;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><pattern id="p" width="128" height="128" patternUnits="userSpaceOnUse"><rect width="128" height="128" fill="${a}"/><circle cx="64" cy="64" r="48" fill="${b}"/><circle cx="64" cy="64" r="30" fill="${a}"/><circle cx="64" cy="64" r="14" fill="${c}"/><path d="M0 0h26L0 26zM128 0v26L102 0zM0 128v-26l26 26zM128 128h-26l26-26z" fill="${c}"/></pattern></defs><rect width="640" height="640" fill="url(#p)"/></svg>`;
};

export function demo(url, method) {
  const [top, kind, id, action] = url.pathname.slice(1).split("/");
  if (top === "media") return new Response(picture((id || "").split(".")[0]), { headers: { "content-type": "image/svg+xml", "content-security-policy": "default-src 'none'" } });
  if (kind === "listed") return json({ shops: SHOPS.map(s => ({ id: s.id, code: s.code, name: s.name, sells: s.sells, cat: s.cat, hours: s.hours, photo: s.photos[0], items: s.items.map(i => i.name) })) });
  if (kind === "shops" && !id && method === "GET") return json({ shops: SHOPS.filter(s => s.code === (url.searchParams.get("code") || "").replace(/[^0-9A-Z]/gi, "").toUpperCase()) });
  // The form can be tried to the end, but nothing is kept.
  if (kind === "shops" && !id) return json({ id: "0".repeat(16), key: "0".repeat(32) }, 201);
  if (kind === "shops" && method === "PUT") return json({ state: "pending" });
  if (action === "files") return json({ file: "leaf.svg", size: 1 }, 201);
  if (action === "count" || action === "report") return json({ ok: true });
  return json({ error: "This is a test version, so it doesn't keep stores." }, 404);
}
