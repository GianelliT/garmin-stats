import { api } from "../api.js";
import { dateFr, fr, mmss } from "../format.js";
import { PREDICTIONS } from "./forme.js";
import { wheelPicker } from "../wheel.js";

export function destroy() {}

const MILE = 1609.344;

/* ───────── Données ───────── */
const DIST = [["400 m", 400], ["800 m", 800], ["1 000 m", 1000], ["1 200 m", 1200], ["1 500 m", 1500], ["1 600 m", 1600], ["1 mile", MILE], ["2 000 m", 2000], ["3 000 m", 3000], ["5 km", 5000], ["10 km", 10000],
  ["15 km", 15000], ["20 km", 20000], ["Semi", 21097.5], ["30 km", 30000], ["Marathon", 42195]];
DIST.sort((a, b) => a[1] - b[1]);
const PACE_COLS = ["5 km", "10 km", "15 km", "20 km", "Semi", "30 km", "Marathon"].map(l => DIST.find(d => d[0] === l));
const ok = x => x > 0 && isFinite(x);
const km = m => m / 1000;
const hms = s => mmss(s);
const pace = s => ok(s) ? mmss(s) : "–";
const mile = s => ok(s) ? mmss(s * MILE / 1000) : "–";
const kmh = s => ok(s) ? fr(3600 / s, 1) : "–";
const dFmt = d => ok(d) ? String(+d.toFixed(4)).replace(".", ",") : "";

/** « 1:23:45 », « 23:45 », « 45 » (minutes) → secondes. */
function parseTime(str) {
  const p = String(str).trim().replace(/[hH'’]/g, ":").replace(/["″”s]/g, "").replace(/,/g, ".").split(":");
  if (p.length > 3 || p.some(x => x.trim() === "")) return null;
  const n = p.map(Number);
  if (n.some(x => !isFinite(x) || x < 0)) return null;
  const s = n.length === 1 ? n[0] * 60 : n.length === 2 ? n[0] * 60 + n[1] : n[0] * 3600 + n[1] * 60 + n[2];
  return ok(s) ? s : null;
}
/** « 10 », « 10,5 », « 400 m », « 1 mi » → kilomètres. */
function parseDist(str) {
  const m = String(str).trim().toLowerCase().replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(km|m|mi|mile|miles)?$/);
  if (!m) return null;
  const v = +m[1], u = m[2] || "km";
  const k = u === "km" ? v : u === "m" ? v / 1000 : v * MILE / 1000;
  return ok(k) ? k : null;
}

const FIELDS = ["dist", "time", "pace"];
const MAX_ROWS = 600;

export async function render(el) {
  const state = {
    v: { dist: 10, time: 3000, pace: 300 },   // km, s, s/km
    order: ["dist", "time"],                  // les deux derniers champs saisis : le troisième est calculé
    mode: "pace", step: 10, tstep: 0, tdist: 10000, custom: false,   // tstep 0 = pas automatique selon la distance
  };
  const solve = () => {
    const calc = FIELDS.find(k => !state.order.includes(k)), { dist, time, pace: p } = state.v;
    if (calc === "pace") state.v.pace = ok(dist) && ok(time) ? time / dist : null;
    else if (calc === "time") state.v.time = ok(dist) && ok(p) ? Math.round(dist * p) : null;
    else state.v.dist = ok(time) && ok(p) ? Math.round(time / p * 1000) / 1000 : null;
  };

  el.innerHTML = `<header class="page"><div><h1>Allures</h1><p class="sub">Convertissez temps, distance et allure, et retrouvez les prédictions de votre montre</p></div></header>
    <div class="grid">
      <section class="card c7"><header class="card-h"><div><h3>Convertisseur</h3><p class="sub">Renseignez deux champs, le troisième se calcule tout seul.</p></div>
        <div class="actions"><button type="button" class="btn sm" id="reset">Réinitialiser</button></div></header>
        <div class="vd-fields">
          <div class="vd-f"><label for="in-dsel">Distance</label>
            <span class="vd-in"><select id="in-dsel">${DIST.map(([l, m]) => `<option value="${m}">${l}</option>`).join("")}<option value="custom">Personnalisée…</option></select></span>
            <span class="vd-in" id="dcustom" hidden><input id="in-dist" inputmode="decimal" autocomplete="off" placeholder="10" aria-label="Distance personnalisée"><em>km</em></span></div>
          <label>Temps<span class="vd-in"><input id="in-time" inputmode="numeric" autocomplete="off" placeholder="h:mm:ss"><em>h:mm:ss</em></span></label>
          <label>Allure<span class="vd-in"><input id="in-pace" inputmode="numeric" autocomplete="off" placeholder="m:ss"><em>/km</em></span></label>
        </div>
        <p class="sub" id="hint" style="margin-top:10px"></p><dl class="mini" id="kp"></dl></section>
      <section class="card c5"><header class="card-h"><div><h3>Prédictions de votre montre</h3><p class="sub" id="psub">Touchez une ligne pour la reprendre dans le convertisseur</p></div></header><div id="pr"><div class="empty">Chargement…</div></div></section>
      <section class="card flush c12"><header class="card-h pad"><div><h3>Tables de correspondance</h3><p class="sub" id="tsub"></p></div>
        <div class="actions" id="tctl"></div></header>
        <div class="vd-tabs"><div class="seg" id="mode"><button data-v="pace">Par allure</button><button data-v="time">Par temps</button></div></div>
        <div class="scroll vd-scroll" id="tb"></div></section>
    </div>`;
  const $ = s => el.querySelector(s);
  const phone = matchMedia("(max-width:760px)").matches;
  if (phone) $(".vd-tabs").append($("#tctl"));
  // réglage du pas : boutons sur grand écran, menu compact sur téléphone
  const stepCtl = (id, items, cur) => phone
    ? `<select id="${id}" aria-label="Pas">${items.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("")}</select>`
    : `<div class="seg" id="${id}">${items.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const input = { dist: $("#in-dist"), time: $("#in-time"), pace: $("#in-pace") };
  const dsel = $("#in-dsel");

  const writeFields = except => {
    const val = { dist: dFmt(state.v.dist), time: ok(state.v.time) ? hms(state.v.time) : "", pace: ok(state.v.pace) ? pace(state.v.pace) : "" };
    for (const k of FIELDS) if (k !== except) input[k].value = val[k];
    syncDist();
  };
  /* le sélecteur de distance suit la valeur ; « Personnalisée » affiche le champ de saisie libre */
  const presetIdx = () => ok(state.v.dist) ? DIST.findIndex(([, m]) => Math.abs(m / 1000 - state.v.dist) < 1e-3) : -1;
  function syncDist() {
    const i = presetIdx();
    dsel.value = state.custom || i < 0 ? "custom" : String(DIST[i][1]);
    $("#dcustom").hidden = dsel.value !== "custom";
  }

  /* ───────── Affichage ───────── */
  function refresh() {
    const { dist, time, pace: p } = state.v;
    const calc = FIELDS.find(k => !state.order.includes(k));
    $("#hint").textContent = ok(dist) && ok(time) && ok(p) ? `Calculé : ${{ dist: "distance", time: "temps", pace: "allure" }[calc]}.`
      : "Saisissez deux valeurs valides : par exemple une distance et un temps.";
    $("#kp").innerHTML = [[kmh(p), "km/h"], [mile(p), "Allure au mile"], [ok(dist) ? fr(dist / (MILE / 1000), 2) : "–", "Distance en miles"]]
      .map(([v, l]) => `<div><dd>${v}</dd><dt>${l}</dt></div>`).join("");
    drawTable();
  }

  const nearest = (rows, target, f) => rows.reduce((best, r, i) => Math.abs(f(r) - target) < Math.abs(f(rows[best]) - target) ? i : best, 0);

  function drawTable() {
    const mode = state.mode, p = state.v.pace;
    el.querySelectorAll("#mode button").forEach(b => b.classList.toggle("on", b.dataset.v === mode));
    let head, rows, hl = -1;

    if (mode === "pace") {
      $("#tctl").innerHTML = stepCtl("step", [1, 5, 10, 15, 30].map(s => [s, `${s} s`]), state.step);
      $("#tsub").textContent = "Temps de passage pour une allure constante, de 3:00 à 8:00 /km";
      const list = []; for (let s = 180; s <= 480; s += state.step) list.push(s);
      head = `<th>Allure /km</th><th>km/h</th><th>/mile</th>${PACE_COLS.map(([l]) => `<th>${l}</th>`).join("")}`;
      rows = list.map(s => `<td>${pace(s)}</td><td>${kmh(s)}</td><td>${mile(s)}</td>${PACE_COLS.map(([, m]) => `<td>${hms(s * km(m))}</td>`).join("")}`);
      if (ok(p) && p >= 180 - state.step && p <= 480 + state.step) hl = nearest(list, p, x => x);
    } else {
      const dm = state.tdist, d = DIST.find(x => x[1] === dm);
      $("#tctl").innerHTML = `${stepCtl("tstep", [[0, "Auto"], [1, "1 s"], [5, "5 s"], [10, "10 s"], [30, "30 s"], [60, "1 min"]], state.tstep)}
        <select id="td" aria-label="Distance">${DIST.map(([l, m]) => `<option value="${m}" ${m === dm ? "selected" : ""}>${l}</option>`).join("")}</select>`;
      $("#tsub").textContent = `Allure nécessaire pour chaque temps sur ${d[0]}`;
      const step = state.tstep || (dm <= 1700 ? 5 : dm <= 3000 ? 10 : dm <= 5000 ? 30 : dm <= 10000 ? 60 : dm <= 21100 ? 120 : 300);
      const from = Math.ceil(dm / 1000 * 150 / step) * step;    // à partir de 2:30 /km
      const to = Math.floor(dm / 1000 * 480 / step) * step;                                      // jusqu'à 8:00 /km
      const list = []; for (let t = Math.max(step, from); t <= to; t += step) list.push(t);
      head = `<th>Temps</th><th>Allure /km</th><th>/mile</th><th>km/h</th>`;
      rows = list.map(t => `<td>${hms(t)}</td><td>${pace(t / km(dm))}</td><td>${mile(t / km(dm))}</td><td>${kmh(t / km(dm))}</td>`);
      if (ok(p)) hl = nearest(list, p * km(dm), x => x);
      // pas très fin sur une longue distance : on n'affiche qu'une fenêtre de lignes autour du temps saisi
      if (list.length > MAX_ROWS) {
        const start = Math.min(Math.max(0, (hl < 0 ? 0 : hl) - MAX_ROWS / 2), list.length - MAX_ROWS);
        rows = rows.slice(start, start + MAX_ROWS); hl = hl < 0 ? -1 : hl - start;
        $("#tsub").textContent += ` (${MAX_ROWS} lignes autour de votre temps)`;
      }
    }
    $("#tb").innerHTML = `<table class="tbl vd-tbl"><thead><tr>${head}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${i === hl ? "vd-hl" : ""}">${r}</tr>`).join("")}</tbody></table>`;
    const row = $("#tb .vd-hl"), box = $("#tb");
    if (row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2);
  }

  /* ───────── Interactions ───────── */
  const touch = k => { state.order = [...state.order.filter(x => x !== k), k].slice(-2); solve(); if (!state.order.includes("dist")) state.custom = presetIdx() < 0; writeFields(k); refresh(); };
  input.dist.addEventListener("input", () => { state.custom = true; state.v.dist = parseDist(input.dist.value); touch("dist"); });
  input.time.addEventListener("input", () => { state.v.time = parseTime(input.time.value); touch("time"); });
  input.pace.addEventListener("input", () => { state.v.pace = parseTime(input.pace.value); touch("pace"); });
  for (const k of FIELDS) input[k].addEventListener("change", () => writeFields());   // « 45 » → « 45:00 » une fois la saisie terminée
  input.dist.addEventListener("keydown", e => { if (e.key === "Enter") input.time.focus(); });

  dsel.onchange = () => {
    if (dsel.value === "custom") { state.custom = true; syncDist(); input.dist.focus(); return; }
    state.custom = false; state.v.dist = +dsel.value / 1000; touch("dist");
    writeFields();   // le champ distance n'est pas saisi à la main ici : il faut l'afficher aussi
  };

  /* écrans tactiles : pas de clavier (il n'a pas de « : »), on ouvre des roues h / min / s */
  if (matchMedia("(pointer: coarse)").matches) {
    const WHEELS = {
      time: { title: "Temps", cols: [{ n: 24, label: "h" }, { n: 60, label: "min" }, { n: 60, label: "s" }], def: 1800,
        to: s => [Math.floor(s / 3600), Math.floor(s % 3600 / 60), Math.round(s % 60)], from: ([h, m, sec]) => h * 3600 + m * 60 + sec },
      pace: { title: "Allure /km", cols: [{ n: 30, label: "min" }, { n: 60, label: "s" }], def: 300,
        to: s => [Math.floor(s / 60), Math.round(s % 60)], from: ([m, sec]) => m * 60 + sec },
    };
    for (const k of ["time", "pace"]) {
      const w = WHEELS[k], inp = input[k];
      inp.readOnly = true; inp.inputMode = "none";
      inp.addEventListener("click", () => wheelPicker({
        title: w.title, cols: w.cols, value: w.to(ok(state.v[k]) ? state.v[k] : w.def),
        onDone: v => { state.v[k] = w.from(v) || null; touch(k); writeFields(); },
      }));
    }
  }
  $("#reset").onclick = () => { state.v = { dist: 10, time: 3000, pace: 300 }; state.order = ["dist", "time"]; state.custom = false; writeFields(); refresh(); };

  $("#mode").onclick = e => { const b = e.target.closest("button"); if (b) { state.mode = b.dataset.v; drawTable(); } };
  $("#tctl").onclick = e => {
    const b = e.target.closest("#step button, #tstep button"); if (!b) return;
    if (b.parentElement.id === "step") state.step = +b.dataset.v; else state.tstep = +b.dataset.v;
    drawTable();
  };
  $("#tctl").onchange = e => {
    const key = { td: "tdist", step: "step", tstep: "tstep" }[e.target.id];
    if (key) { state[key] = +e.target.value; drawTable(); }
  };

  // prédictions de la montre : une ligne par distance, qu'on peut reprendre dans le convertisseur
  function drawPredictions(race) {
    const rows = race ? PREDICTIONS.filter(([k]) => race.times[k]) : [];
    if (!rows.length) { $("#psub").textContent = ""; $("#pr").innerHTML = '<div class="empty">Pas encore de valeurs de votre montre.<br>Lancez une fois <code>python connect_sync.py --login</code><br>puis cliquez sur Synchroniser.</div>'; return; }
    $("#psub").textContent = `Relevées le ${dateFr(race.date)} · touchez une ligne pour la reprendre`;
    $("#pr").innerHTML = `<div class="recs">${rows.map(([k, l, d]) => `<button type="button" class="rec" data-k="${k}" data-km="${d}"><div><b>${l}</b></div><div><b>${hms(race.times[k])}</b><span>${pace(race.times[k] / d)}/km</span></div></button>`).join("")}</div>`;
    $("#pr").onclick = e => {
      const b = e.target.closest("[data-k]");
      if (!b) return;
      state.v = { dist: +b.dataset.km, time: Math.round(race.times[b.dataset.k]), pace: null };
      state.order = ["dist", "time"]; state.custom = false; solve(); writeFields(); refresh();
    };
  }

  solve(); writeFields(); refresh();
  const g = await api.garminFitness().catch(() => null);
  drawPredictions(g?.race);
}
