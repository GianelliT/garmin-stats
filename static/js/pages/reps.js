/* Analyse des tours rapides sur la page d'une séance. */
import { api } from "../api.js";
import { fr, mmss, speedText, isSpeed, paceLabel } from "../format.js";
import { fastChart, restChart } from "./compare.js";

let charts = [];
export function destroyReps() { charts.forEach(c => c.destroy()); charts = []; }

export function repsCard(el, a, onPick) {
  const box = el.querySelector("#reps");
  if (!box) return;
  const paint = open => {
    const fast = new Set(a.fast || []), R = a.laps.filter(l => fast.has(l.n));
    const avg = L => L.reduce((s, l) => s + (l.spd || 0), 0) / L.length;
    const max = Math.max(...R.map(l => l.spd || 0)), half = Math.floor(R.length / 2);
    const trend = half ? (avg(R.slice(-half)) / avg(R.slice(0, half)) - 1) * 100 : null;
    const kpi = R.length ? [["Répétitions", R.length], [`${paceLabel(a.type)} moyenne`, speedText(a.fast_pace_s ? 1000 / a.fast_pace_s : avg(R), a.type)],
      ["FC moyenne", a.fast_hr ? Math.round(a.fast_hr) : "–"], ["Récup. moyenne", a.rest_avg_s ? mmss(a.rest_avg_s) : "–"],
      ["Distance rapide", fr(R.reduce((s, l) => s + (l.dist || 0), 0) / 1000, 2) + " km"],
      ["Fin vs début", trend == null ? "–" : `${trend > 0 ? "+" : ""}${fr(trend, 1)} % de vitesse`]] : [];
    box.innerHTML = `<header class="card-h"><div><h3>Analyse des tours rapides</h3><p class="sub">${R.length ? "Touchez une répétition pour la voir sur la carte" : "Aucun tour rapide détecté, choisissez-les ci-dessous"}</p></div></header>
      <dl class="rp-kpi">${kpi.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      ${R.length ? `<h4>${isSpeed(a.type) ? "Vitesse" : "Allure"} par répétition</h4><div class="rp-chart"><canvas id="rp-fast"></canvas></div>` : ""}
      ${a.rests?.length ? '<h4>Récupération entre répétitions</h4><div class="rp-chart small"><canvas id="rp-rest"></canvas></div>' : ""}
      <div class="rp-list">${R.map((l, i) => `<button type="button" data-n="${l.n}"><b>${i + 1}</b><span>${fr((l.dist || 0) / 1000, 2)} km · ${mmss(l.time)}</span><i><u style="width:${max ? Math.pow((l.spd || 0) / max, 4) * 100 : 0}%"></u></i><strong>${speedText(l.spd, a.type)}</strong><small>${l.hr ? Math.round(l.hr) + " bpm" : ""}</small></button>`).join("")}</div>
      <details class="rp-edit"${open ? " open" : ""}><summary>Choisir les tours rapides</summary><button type="button" class="btn sm" data-all>${a.laps.every(l => fast.has(l.n)) ? "Tout désélectionner" : "Tout sélectionner"}</button><div>${a.laps.map(l => `<label><input type="checkbox" value="${l.n}"${fast.has(l.n) ? " checked" : ""}>${l.n} · ${fr((l.dist || 0) / 1000, 2)} km</label>`).join("")}</div>
      ${a.fast_manual ? '<button type="button" class="btn sm" data-auto>Revenir à la détection automatique</button>' : ""}</details>`;
    destroyReps();
    const c1 = box.querySelector("#rp-fast"), c2 = box.querySelector("#rp-rest");
    if (c1) charts.push(fastChart(c1, [a], isSpeed(a.type), true));
    if (c2) charts.push(restChart(c2, [a]));
  };
  const send = async laps => {
    try {
      Object.assign(a, await (laps ? api.setFast(a.id, laps) : api.resetFast(a.id))); paint(true);
    } catch { paint(true); box.insertAdjacentHTML("beforeend", '<p class="err">Enregistrement impossible, réessayez.</p>'); }
  };
  box.onchange = () => send([...box.querySelectorAll("input:checked")].map(i => +i.value));
  box.onclick = e => {
    if (e.target.closest("[data-auto]")) return send(null);
    if (e.target.closest("[data-all]")) return send(a.laps.every(l => a.fast?.includes(l.n)) ? [] : a.laps.map(l => l.n));
    const b = e.target.closest("[data-n]");
    if (b) { const on = !b.classList.contains("sel"); box.querySelectorAll(".sel").forEach(x => x.classList.remove("sel")); b.classList.toggle("sel", on); onPick(on ? a.laps.find(l => l.n === +b.dataset.n) : null); }
  };
  paint(false);
}
