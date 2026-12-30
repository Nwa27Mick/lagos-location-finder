// Map backgrounds: the normal street map and a satellite (aerial photo) view,
// with a big "Satellite / Map" button. The visitor's choice is remembered on their phone.
// Satellite photos: Esri World Imagery (free to show with the credit line below).
function addMapLayers(map, satByDefault, corner = "topright") {
  const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  });
  const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const satellite = L.layerGroup([
    L.tileLayer(esri + "World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, maxNativeZoom: 19,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics &middot; Roads &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }),
    // street names and roads drawn on top of the photos
    L.tileLayer(esri + "Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, opacity: .9 }),
    L.tileLayer(esri + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 })
  ]);

  let sat = !!satByDefault;
  try { const v = localStorage.getItem("lf-sat"); if (v !== null && !satByDefault) sat = v === "1"; } catch {}
  (sat ? satellite : street).addTo(map);

  const Toggle = L.Control.extend({
    options: { position: corner },
    onAdd() {
      const b = L.DomUtil.create("button", "layer-toggle");
      b.type = "button";
      const label = () => { b.textContent = sat ? "Map" : "Satellite"; b.setAttribute("aria-pressed", sat); };
      label();
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => {
        sat = !sat;
        if (sat) { map.removeLayer(street); satellite.addTo(map); }
        else { map.removeLayer(satellite); street.addTo(map); }
        try { localStorage.setItem("lf-sat", sat ? "1" : "0"); } catch {}
        label();
      });
      return b;
    }
  });
  map.addControl(new Toggle());
}
