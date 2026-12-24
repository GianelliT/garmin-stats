/** Carte Leaflet avec fond OpenStreetMap. */
export function osmMap(element, options = {}) {
  const m = L.map(element, options);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(m);
  return m;
}
