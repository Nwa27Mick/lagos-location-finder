// "My shop": the shops added on this phone, with their edit links kept in this browser only.
{
  const $ = id => document.getElementById(id), { esc } = Profile;
  const SAY = { live: "Live. Customers can see your page.", pending: "Waiting for approval.", rejected: "Not approved. Check the details and send it again.", hidden: "Taken down. Check the details and send it again.", draft: "Not finished yet." };
  if (!Profile.ON) $("add").hidden = $("lost").hidden = true;

  async function show() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("lf-businesses")) || {}; } catch {}
    const keys = [...new Set(Object.values(saved))].filter(k => /^[0-9a-f]{16}\.[0-9a-f]{32}$/.test(k));
    if (!keys.length || !Profile.ON) return;
    const shops = await Promise.all(keys.map(async k => {
      const [id, key] = k.split(".");
      try { return { k, ...await Profile.call(`/api/shops/${id}`, { headers: { "x-edit-key": key } }) }; }
      catch (e) { return [403, 404].includes(e.status) ? null : { k, error: e.message }; }
    }));
    const have = shops.filter(Boolean); if (!have.length) return;
    $("mine").hidden = false;
    $("add").lastChild.textContent = "Add another shop";
    $("mineRows").innerHTML = have.map(s => s.error ? `<div class="shopbit"><p>${esc(s.error)}</p></div>` : `<div class="shopbit"><h3>${esc(s.profile.name)}</h3>
      <p>${s.isLive && s.state !== "live" ? "Live. Your last changes " + (s.state === "rejected" ? "were not approved." : "are waiting for approval.") : SAY[s.state] || ""}${s.state === "live" ? s.profile.listed ? " Your sign is on the map." : " Your sign is not on the map." : ""}</p>
      ${s.profile.listed ? "" : `<div class="okbox"><p><b>Want new customers to find you?</b> Put your sign on the map, so people searching nearby can see your shop.</p><a class="btn sv" href="business.html?at=listed#${s.k}">Put my sign on the map</a></div>`}
      <div class="two"><a class="big ghost" href="business.html#${s.k}">Change my page</a><a class="big ghost" href="business.html?view=code#${s.k}">My QR code</a></div></div>`).join("");
  }
  show();
}
