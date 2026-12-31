// Reads a shop's QR code with the phone's camera. The pictures never leave the phone.
{
  const $ = id => document.getElementById(id), say = t => { $("say").textContent = t; };
  const OURS = /(^|\.)walktoshop\.com$|^location-finder\.casiijeff94\.workers\.dev$|^nwa27mick\.github\.io$/i;
  let stream = null, done = false, told = 0;

  // Where the code leads on this site, or null if it isn't one of ours.
  function target(text) {
    let q;
    try {
      const u = new URL(text);
      if (!OURS.test(u.hostname) && u.host !== location.host) return null;
      q = u.searchParams;
    } catch { q = new URLSearchParams({ c: text }); } // a code printed without a link
    const c = (q.get("c") || q.get("p") || "").trim();
    const known = c && (!PlaceCode.decode(c).error || PLACES.some(p => p.code === c.toUpperCase()));
    return known || (!c && q.get("to")) ? `./?${q}` : null;
  }
  function found(text) {
    const to = target(text);
    if (!to) { if (Date.now() - told > 2500) { told = Date.now(); say("That QR code isn't from WalkToShop. Try the one from the store."); } return; }
    done = true; stop(); say("Got it. Opening…");
    location.replace(to);
  }
  function stop() { stream?.getTracks().forEach(t => t.stop()); stream = null; }

  // Some phones can read QR codes by themselves; the rest use jsQR.
  async function reader() {
    try {
      if ((await BarcodeDetector.getSupportedFormats()).includes("qr_code")) {
        const d = new BarcodeDetector({ formats: ["qr_code"] });
        return async v => (await d.detect(v))[0]?.rawValue;
      }
    } catch {}
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/jsqr.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    return async v => {
      const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
      c.width = v.videoWidth * k; c.height = v.videoHeight * k;
      g.drawImage(v, 0, 0, c.width, c.height);
      return jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" })?.data;
    };
  }
  async function start() {
    if (stream || done) return;
    if (!navigator.mediaDevices?.getUserMedia) return say("This browser can't use the camera. Scan with your phone's own camera app, or type the code.");
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } }); }
    catch (e) {
      $("frame").hidden = true;
      return say(e.name === "NotAllowedError" ? "The camera is turned off for this site. Allow it in your phone's settings, or type the code." : "We couldn't open the camera. Close other apps that use it, or type the code.");
    }
    const v = $("cam");
    v.srcObject = stream;
    let read;
    try { await v.play(); read = await reader(); } catch { stop(); return say("The scanner didn't load. Check your internet and open this page again, or type the code."); }
    say("Point your camera at the store's QR code. It opens by itself.");
    const mine = stream;
    while (stream === mine && !done) {
      if (v.readyState >= 2) { try { const t = await read(v); if (t && !done) found(t); } catch {} }
      await new Promise(r => setTimeout(r, 150));
    }
  }
  document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
  start();
}
