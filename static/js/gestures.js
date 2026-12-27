// Confort tactile : tirer pour synchroniser, glisser d'une rubrique à l'autre, retour en haut.
import { api } from "./api.js";

const app = document.getElementById("app");
const toast = Object.assign(document.createElement("div"), { className: "toast", hidden: true });
toast.setAttribute("role", "status");
document.body.append(toast);
let hideTimer;
function say(text, ms = 3000) {
  clearTimeout(hideTimer);
  toast.textContent = text; toast.hidden = false;
  if (ms) hideTimer = setTimeout(() => { toast.hidden = true; }, ms);
}

let syncing = false;
async function sync() {
  if (syncing) return;
  const button = app.querySelector("#sb");
  if (button) return button.click();        // l'Aperçu affiche déjà la progression
  syncing = true;
  try {
    let s = await api.sync.start();
    while (s.state === "running") {
      say(`${s.step || "Synchronisation"}…`, 0);
      await new Promise(r => setTimeout(r, 1500));
      s = await api.sync.status();
    }
    if (s.state === "error") say(`Échec de la synchro : ${s.error}`, 6000);
    else {
      say(s.new ? `Synchronisé : ${s.new} nouvelle(s) activité(s)` : "Déjà à jour");
      api.refresh();
      dispatchEvent(new Event("datachange"));
    }
  } catch { say("Serveur injoignable, synchro impossible"); }
  finally { syncing = false; }
}

// ── Gestes ──
const BLOCK = ".leaflet-container,canvas,input,select,textarea,.scroll,.seg,.atabs,.dtabs,.wh-ov,.adv";
let start = null;
app.addEventListener("touchstart", e => {
  start = e.touches.length === 1 && !e.target.closest(BLOCK)
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY, top: app.scrollTop <= 0, pull: false } : null;
}, { passive: true });
app.addEventListener("touchmove", e => {
  if (!start?.top) return;
  const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
  const pulling = dy > 30 && dy > 2 * Math.abs(dx) && /^#\/(dashboard|activities)?$/.test(location.hash);
  if (pulling) say(dy > 90 ? "Relâchez pour synchroniser" : "Tirez pour synchroniser", 0);
  else if (start.pull) toast.hidden = true;
  start.pull = pulling;
}, { passive: true });
app.addEventListener("touchend", e => {
  if (!start) return;
  const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
  if (start.pull) { toast.hidden = true; if (dy > 90) sync(); }
  else if (Math.abs(dx) >= 60 && Math.abs(dx) > 2 * Math.abs(dy) && matchMedia("(max-width:760px)").matches) {
    // un geste = un effet : rubrique voisine (la page d'une séance gère les siennes, voir detail.js)
    const tabs = [...app.querySelectorAll(".dtabs button")];
    const i = tabs.findIndex(b => b.getAttribute("aria-selected") === "true");
    if (i >= 0) tabs[i + (dx < 0 ? 1 : -1)]?.click();
  }
  start = null;
}, { passive: true });
app.addEventListener("touchcancel", () => { if (start?.pull) toast.hidden = true; start = null; });

// toucher l'onglet déjà ouvert : retour en haut
document.getElementById("nav").addEventListener("click", e => {
  const a = e.target.closest("a");
  if (a && a.hash === (location.hash || "#/dashboard")) app.scrollTo({ top: 0, behavior: "smooth" });
});
