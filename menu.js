// The menu behind the three-line button: Home, and "My store" with "My profile" and "Locate store" inside it.
// Any button with data-menu opens it; data-menu="store" opens it with "My store" already open.
{
  const line = (href, name, text) => `<a href="${href}"><b>${name}</b><span>${text}</span></a>`;
  const d = document.createElement("dialog");
  d.className = "menu"; d.setAttribute("aria-label", "Menu");
  d.innerHTML = `<div><div class="menutop"><b>WalkToShop</b><button type="button" class="menubtn" aria-label="Close menu">${Profile.icon("close")}</button></div>
    <a class="top" href="./" data-home>Home</a>
    ${Profile.ON ? `<details><summary>My store ${Profile.icon("next")}</summary>
      ${line("my.html?go=profile", "My profile", "Photos, prices, hours and socials")}
      ${line("my.html?go=locate", "Locate store", "Pin your store and get its QR code")}</details>` : ""}
    <a class="top" href="create.html">Event code</a></div>`;
  document.body.append(d);
  const part = d.querySelector("details"), inIntro = () => document.documentElement.classList.contains("intro");
  document.querySelectorAll("[data-menu]").forEach(b => b.addEventListener("click", () => {
    if (part) part.open = b.dataset.menu === "store" || !document.getElementById("start");
    d.showModal();
  }));
  d.addEventListener("click", e => {
    if (e.target === d || e.target.closest("button")) d.close();
    if (e.target.closest("a")) seen();
  });
  function seen() { try { sessionStorage.setItem("w2s-in", "1"); } catch {} }
  if (!inIntro()) seen();
}
