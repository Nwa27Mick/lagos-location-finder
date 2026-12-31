// "My store": the stores added on this phone. Their edit links are kept in this browser only.
//   my.html?go=profile   straight to "My profile"
//   my.html?go=locate    straight to "Locate store" and its QR code
// With one store these open it at once; with several, the page asks which one.
{
  const $ = id => document.getElementById(id), { esc } = Profile;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const SAY = { live: "Live. Customers can see your profile.", pending: "Waiting for approval.", rejected: "Not approved. Check your profile and send it again.", hidden: "Taken down. Check your profile and send it again.", draft: "Your profile isn't finished yet." };
  const GO = new URLSearchParams(location.search).get("go");
  const two = (profile, locate) => `<div class="two"><a class="big go" href="${esc(profile)}">My profile</a><a class="big ghost" href="${esc(locate)}">Locate store</a></div>`;

  async function show() {
    if (!Profile.ON) { $("say").textContent = "Store pages aren't available at this address."; $("lost").hidden = true; return; }
    const keys = [...new Set(Object.values(read("lf-businesses") || {}))].filter(k => /^[0-9a-f]{16}\.[0-9a-f]{32}$/.test(k));
    const spot = read("w2s-located"); // a store that has its code but no profile yet
    const begun = spot && /^[0-9A-Z]{4}-?[0-9A-Z]{4}$/.test(spot.c || "") ? `business.html?${new URLSearchParams({ c: spot.c, ...(spot.a && { a: spot.a }) })}` : "";
    if (GO === "locate" && !keys.length && !begun) return location.replace("create.html?business=1");
    if (GO && keys.length + !!begun === 1) return location.replace(GO === "locate" ? (begun ? `${begun}&view=code` : `business.html?view=code#${keys[0]}`) : begun || `business.html#${keys[0]}`);
    if (keys.length) $("say").textContent = "Opening your stores…";
    const shops = (await Promise.all(keys.map(async k => {
      const [id, key] = k.split(".");
      try { return { k, ...await Profile.call(`/api/shops/${id}`, { headers: { "x-edit-key": key } }) }; }
      catch (e) { return [403, 404].includes(e.status) ? null : { k, error: e.message }; }
    }))).filter(Boolean);
    const any = shops.length || begun;
    $("add").hidden = false;
    $("say").textContent = !any ? "First show us where your store is. You get a QR code for customers straight away, then you can fill in your profile." : GO && shops.length + !!begun > 1 ? "Which store?" : "";
    if (any) { $("add").className = "big ghost"; $("add").lastElementChild.textContent = "Add another store"; }
    $("mineRows").innerHTML = (begun ? `<div class="shopbit"><h3>${esc(spot.a || "Your new store")}</h3><p>Your QR code is ready. Fill in your profile so customers can see what you sell.</p>${two(begun, `${begun}&view=code`)}</div>` : "") + shops.map(s => s.error ? `<div class="shopbit"><p>${esc(s.error)}</p></div>` : `<div class="shopbit"><h3>${esc(s.profile.name)}</h3>
      <p>${s.isLive && s.state !== "live" ? "Live. Your last changes " + (s.state === "rejected" ? "were not approved." : "are waiting for approval.") : SAY[s.state] || ""}${s.state === "live" ? s.profile.listed ? " Your sign is on the map." : " Your sign is not on the map." : ""}</p>
      ${two(`business.html#${s.k}`, `business.html?view=code#${s.k}`)}
      ${s.profile.listed ? "" : `<div class="okbox"><p><b>Want new customers to find you?</b> Put your sign on the map, so people searching nearby can see your store.</p><a class="btn sv" href="business.html?at=listed#${s.k}">Put my sign on the map</a></div>`}</div>`).join("");
  }
  show();
}
