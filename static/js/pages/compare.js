import { api } from "../api.js";
import { axis, mk, timeSteps } from "../charts.js";
import { CATS, catPills, css, dateFr, esc, fr, isSpeed, mmss, pace, typeLabel } from "../format.js";
import { osmMap } from "../map.js";

const MAX = 26;                                                         // nombre maximal de séances comparées (A à Z)
const VARS = ["--ac", "--cmp-b", "--cmp-c", "--cmp-d", "--cmp-e"];      // couleurs des cinq premières séances, A à E
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const hue = i => `hsl(${Math.round(i * 137.5) % 360}, 60%, 50%)`;           // au-delà : teintes bien espacées
const swatch = i => i < VARS.length ? `var(${VARS[i]})` : hue(i);          // couleur pour le HTML
const COLORS = () => LETTERS.split("").map((_, i) => i < VARS.length ? css(VARS[i]) : hue(i));   // couleur pour les graphiques et la carte

let map, charts = [], ui = { ids: "", tab: "", avg: false };      // `ui` : onglet et interrupteur retenus quand la page est redessinée (après un réglage des tours rapides)
export function destroy() { map?.remove(); map = null; charts.forEach(c => c.destroy()); charts = []; }

const title = a => esc(a.name || typeLabel(a.type));
const label = (a, i) => `${LETTERS[i]} · ${dateFr(a.date)}`;
const chips = a => catPills(a.category, a.subtags);
const signed = (d, f) => { const t = f(Math.abs(d)); return /[1-9]/.test(t) ? (d > 0 ? "+" : "−") + t : t; };   // pas de « −0 bpm »
const ok = v => v != null && !Number.isNaN(v);
const secPerKm = a => a.distance_m > 0 ? a.duration_s / (a.distance_m / 1000) : null;
const kmh = a => a.distance_m > 0 ? a.distance_m / 1000 / (a.duration_s / 3600) : null;
const hasFast = a => a.fast?.length > 0;                                          // tours rapides détectés (voir series.split_efforts côté serveur)
const fastLaps = a => (a.laps || []).filter(l => a.fast?.includes(l.n));
const fastKmh = a => a.fast_pace_s > 0 ? 3600 / a.fast_pace_s : null;             // vitesse moyenne des tours rapides
const CHEV = '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>';

const TUNE = '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg>';

/** Une séance en pastille : lettre (couleur de la séance), nom, date · distance · catégorie, le réglage des tours rapides (en couleur quand il a été fait
 *  à la main) et la croix pour la retirer. */
const pill = (a, i, removable) => `<li style="--c:${swatch(i)}"><span class="cmp-badge">${LETTERS[i]}</span>
  <div class="cmp-main"><a class="cmp-name" href="#/activity/${a.id}" title="${title(a)}">${title(a)}</a><span class="cmp-sub"><span>${dateFr(a.date)} · ${fr(a.distance_m / 1000, 1)} km</span>${chips(a)}</span></div>
  ${removable && a.laps?.length ? `<button type="button" class="tune${a.fast_manual ? " on" : ""}" data-id="${a.id}" title="Ajuster les tours rapides${a.fast_manual ? " (réglés à la main)" : ""}" aria-label="Ajuster les tours rapides de la séance du ${dateFr(a.date)}">${TUNE}</button>` : ""}
  ${removable ? `<button type="button" class="x" data-id="${a.id}" title="Retirer cette séance" aria-label="Retirer la séance du ${dateFr(a.date)}">×</button>` : ""}</li>`;

/** Lignes du tableau, par groupe : [titre, [[libellé, valeur(séance), format, sens favorable : -1 = plus petit c'est mieux, 1 = plus grand, 0 = neutre]]].
 *  Les tours rapides (allure ou vitesse, FC, récupération) passent d'abord ; pas de ligne « vitesse » en plus de l'allure pour un sport à l'allure. */
const groups = (a, withFast) => {
  const bike = isSpeed(a.type);
  return [
    ...(withFast ? [["Tours rapides", [
      ["Nombre de tours", x => x.fast?.length || null, v => v, 0],
      bike ? ["Vitesse moyenne", fastKmh, v => fr(v, 1) + " km/h", 1] : ["Allure moyenne", x => x.fast_pace_s, v => mmss(v) + "/km", -1],
      ["FC moyenne", x => x.fast_hr, v => Math.round(v) + " bpm", 0],
      ["Récup. moyenne (±5 s)", x => x.rest_avg_s, mmss, 0],
    ]]] : []),
    [withFast ? "Séance entière" : "", [
      ["Distance", x => x.distance_m / 1000, v => fr(v, 2) + " km", 0],
      ["Durée", x => x.duration_s, mmss, 0],
      bike ? ["Vitesse moyenne", kmh, v => fr(v, 1) + " km/h", 1] : ["Allure moyenne", secPerKm, v => mmss(v) + "/km", -1],
      ["FC moyenne", x => x.avg_hr, v => Math.round(v) + " bpm", 0], ["FC max", x => x.max_hr, v => v + " bpm", 0],
      ["Dénivelé positif", x => x.elevation_m, v => Math.round(v) + " m", 0], ["Cadence", x => x.avg_cadence, v => Math.round(v) + " spm", 0],
      ["Calories", x => x.calories, v => Math.round(v), 0], ["Effet aérobie", x => x.aerobic_te, v => fr(v, 1), 0],
    ]],
  ];
};

/** 2 séances : colonne « Écart » (B moins A). 3 à 5 : la meilleure valeur de chaque ligne est mise en vert. */
function table(S) {
  const two = S.length === 2, cols = S.length + 1 + (two ? 1 : 0), gs = groups(S[0], S.some(hasFast));
  const body = gs.map(([name, list]) => {
    const trs = list.map(([l, get, f, dir]) => {
      const v = S.map(get), known = v.filter(ok), best = dir && !two && known.length > 1 && new Set(known).size > 1 ? (dir < 0 ? Math.min(...known) : Math.max(...known)) : null;
      const cells = v.map(x => `<td class="${best != null && x === best ? "best" : ""}">${ok(x) ? f(x) : "–"}</td>`).join("");
      let gap = "";
      if (two) { const d = ok(v[0]) && ok(v[1]) ? v[1] - v[0] : null; gap = `<td class="${dir && d ? (d * dir > 0 ? "good" : "bad") : ""}">${d == null ? "–" : signed(d, f)}</td>`; }
      return `<tr><td>${l}</td>${cells}${gap}</tr>`;
    }).join("");
    return (gs.length > 1 ? `<tr class="grp"><td colspan="${cols}">${name}</td></tr>` : "") + trs;
  }).join("");
  const dot = i => `<i class="dot" style="--c:${swatch(i)}"></i>`;
  return `<table class="tbl${two ? " two" : ""}"><thead><tr><th></th>${S.map((_, i) => `<th>${dot(i)}${LETTERS[i]}</th>`).join("")}${two ? "<th>Écart</th>" : ""}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Courbe y = f(donnée) en fonction de la distance, une ligne par séance. Les courbes empilées partagent le même axe des km (de 0 à la plus longue
 *  séance) pour que leurs zones de tracé s'alignent ; seule la dernière affiche les graduations (`showX`). */
function lineChart(canvas, S, key, f, scaleY = {}, fmt = v => v, showX = true) {
  const C = COLORS(), pts = a => (a.track?.dist || []).map((d, i) => d == null ? null : { x: d / 1000, y: a.track[key][i] == null ? null : f(a.track[key][i]) }).filter(Boolean);
  let xMax = 0; S.forEach(a => (a.track?.dist || []).forEach(d => { if (d > xMax) xMax = d; })); xMax /= 1000;
  return mk(canvas, { type: "line", data: { datasets: S.map((a, i) => ({ label: label(a, i), data: pts(a), borderColor: C[i], pointRadius: 0, spanGaps: true, borderWidth: 2.25 })) },
    options: { interaction: { mode: "nearest", axis: "x", intersect: false }, layout: { padding: { right: 14 } },
      scales: { x: { ...axis.x({}), type: "linear", min: 0, max: xMax || undefined, ticks: { display: showX, callback: v => fr(v, 0) + " km", maxTicksLimit: 8 } }, y: axis.y({ beginAtZero: false, width: 52, ...scaleY }) },
      plugins: { tooltip: { callbacks: { title: () => "", label: c => ` ${c.dataset.label} : ${fmt(c.parsed.y)}` } } } } });
}

/** Axe vertical pour des barres d'allure : on trace la VITESSE (plus la barre est haute, plus c'est rapide), mais les graduations
 *  s'écrivent en allure (4:00, 4:15…). L'axe ne démarre pas à zéro, sinon 4:00 et 4:10 se confondraient. */
function paceScale(speeds, speedMode) {
  const v = speeds.filter(x => x > 0), lo = Math.min(...v), hi = Math.max(...v), span = Math.max(hi - lo, hi * 0.08);
  const o = { beginAtZero: false, width: 52, min: Math.max(lo * 0.5, lo - span * 0.6), max: hi + span * 0.15 };
  if (speedMode) return axis.y({ ...o, ticks: { callback: x => fr(x, 0) } });
  return axis.y({ ...o, ticks: { callback: x => mmss(3600 / x) },
    afterBuildTicks(sc) {                      // graduations à des allures « rondes », placées à leur vitesse
      const pMin = 3600 / sc.max, pMax = 3600 / sc.min, step = [5, 10, 15, 20, 30, 60, 120].find(s => (pMax - pMin) / s <= 5) || 120, t = [];
      for (let p = Math.ceil(pMin / step) * step; p <= pMax; p += step) t.push({ value: 3600 / p });
      sc.ticks = t.sort((a, b) => a.value - b.value);
    } });
}

/** Épaisseur des barres calculée d'après la place réellement disponible. Avec un maximum fixe (ancien réglage), les barres restaient minces dans une
 *  case très large : elles flottaient loin les unes des autres. Ici, une case de n barres groupées par k séances occupe au plus 70 % de sa largeur,
 *  les barres d'un même groupe se touchent presque, et elles s'élargissent quand il y a peu de répétitions (jusqu'à 56 px). Recalculé à chaque redimensionnement. */
function fit(datasets, n, k, width) {
  const slot = Math.max(1, (width - 64) / n), thick = Math.max(6, Math.min(56, 130 / k, slot * 0.7 / k));
  datasets.forEach(d => { if (d.type !== "line") Object.assign(d, { categoryPercentage: Math.min(0.92, k * thick / slot), barPercentage: 0.9, maxBarThickness: 64 }); });
}
const fitBars = (n, k) => ({ id: "fitBars", beforeUpdate: chart => fit(chart.data.datasets, n, k, chart.width) });

/** Barres groupées : une série par séance, valeurs en km/h. `avgOf(séance)` (km/h), facultatif, ajoute pour chaque séance une fine ligne pointillée
 *  à sa moyenne. Les lignes passent DERRIÈRE les barres (order élevé), sans trait de fond : elles guident l'œil sans masquer les valeurs. */
function bars(canvas, S, valuesOf, what, speedMode, avgOf) {
  const C = COLORS(), k = S.length, sets = S.map(valuesOf), n = Math.max(1, ...sets.map(x => x.length));
  const datasets = sets.map((d, i) => ({ label: label(S[i], i), data: d, backgroundColor: C[i], borderRadius: 3 }));
  if (avgOf) S.forEach((a, i) => {
    const v = avgOf(a); if (!(v > 0)) return;
    datasets.push({ type: "line", data: Array(n).fill(v), label: `${label(a, i)} · moyenne`, borderColor: C[i], borderWidth: 1.5, borderDash: [2, 4], borderCapStyle: "round",
      pointRadius: 0, pointHoverRadius: 0, tension: 0, order: 10, isAvg: true });
  });
  fit(datasets, n, k, canvas.parentElement?.clientWidth || 900);
  const speeds = [...sets.flat(), ...(avgOf ? S.map(avgOf) : [])].filter(ok);
  return mk(canvas, { type: "bar", plugins: [fitBars(n, k)], data: { labels: Array.from({ length: n }, (_, i) => i + 1), datasets },
    options: { interaction: { mode: "index", intersect: false }, scales: { x: axis.x({}), y: paceScale(speeds, speedMode) },
      plugins: { tooltip: { filter: it => !it.dataset.isAvg && it.raw != null, callbacks: { title: i => `${what} ${i[0].label}`, label: c => ` ${c.dataset.label} : ${speedMode ? fr(c.raw, 1) + " km/h" : mmss(3600 / c.raw) + "/km"}` } } } } });
}
const splitsChart = (canvas, S, speed) => bars(canvas, S, a => a.splits.map(s => s.s > 0 ? 3600 / s.s : null), "Kilomètre", speed);
/** Allure (ou vitesse) de chaque répétition ; avec `withAvg`, l'allure moyenne des tours rapides de chaque séance en pointillés. */
export const fastChart = (canvas, S, speed, withAvg) => bars(canvas, S, a => fastLaps(a).map(l => l.spd > 0 ? l.spd * 3.6 : null), "Répétition", speed, withAvg ? fastKmh : null);

/** Récupération entre deux répétitions consécutives (valeurs déjà arrondies à 5 s par le serveur). La durée est écrite au-dessus de chaque barre
 *  tant qu'il reste assez de place entre deux barres voisines ; sinon, elle est dans l'infobulle. */
export function restChart(canvas, S) {
  const C = COLORS(), k = S.length, sets = S.map(a => a.rests || []), n = Math.max(...sets.map(x => x.length), 1), top = Math.max(...sets.flat(), 0);
  const labels = Array.from({ length: n }, (_, i) => `${i + 1}→${i + 2}`);
  const dmax = top * 1.12, step = [5, 10, 15, 30, 60, 120, 300, 600].find(x => Math.ceil(dmax / x) <= 4) || 600, max = Math.ceil(dmax / step) * step || step;   // graduations « rondes », 5 au plus
  const values = {
    id: "restValues",
    afterDatasetsDraw(chart) {
      const m = chart.getDatasetMeta(0), m2 = chart.getDatasetMeta(1);
      if (!m2?.data[0] || Math.abs(m2.data[0].x - m.data[0].x) < 28) return;
      const { ctx } = chart;
      ctx.save(); ctx.fillStyle = css("--ink-2"); ctx.font = `600 10px ${Chart.defaults.font.family}`; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      chart.data.datasets.forEach((d, j) => chart.getDatasetMeta(j).data.forEach((bar, i) => { if (d.data[i] != null) ctx.fillText(mmss(d.data[i]), bar.x, bar.y - 3); }));
      ctx.restore();
    },
  };
  const datasets = sets.map((d, i) => ({ label: label(S[i], i), data: d, backgroundColor: C[i], borderRadius: 3 }));
  fit(datasets, n, k, canvas.parentElement?.clientWidth || 900);
  return mk(canvas, { type: "bar", plugins: [fitBars(n, k), values], data: { labels, datasets },
    options: { interaction: { mode: "index", intersect: false }, scales: { x: axis.x({}), y: axis.y({ beginAtZero: true, min: 0, max, width: 52, ticks: { stepSize: step, callback: v => mmss(v) } }) },
      plugins: { tooltip: { filter: it => it.raw != null, callbacks: { title: i => `Récupération entre les répétitions ${i[0].label.replace("→", " et ")}`, label: c => ` ${c.dataset.label} : ${mmss(c.raw)}` } } } } });
}

const lapsChart = (canvas, S, speed) => bars(canvas, S, a => mergedLaps(a).map(l => l.spd > 0 ? l.spd * 3.6 : null), "Tour", speed);

/* Fusion de tours, propre au comparateur (mémorisée dans ce navigateur) : numéros des tours rattachés au précédent. La séance n'est pas modifiée. */
const glued = id => { try { return new Set(JSON.parse(localStorage.getItem("g.merge." + id)) || []); } catch { return new Set(); } };
const saveGlued = (id, set) => { try { localStorage.setItem("g.merge." + id, JSON.stringify([...set])); } catch { /* stockage indisponible */ } };
function mergedLaps(a, set = glued(a.id)) {
  const groups = [];
  (a.laps || []).forEach(l => { if (set.has(l.n) && groups.length) groups.at(-1).push(l); else groups.push([l]); });
  return groups.map(g => total(a, g));
}
/** Plusieurs tours comptés comme un seul. */
function total(a, g) {
  if (!g.length) return null;
  const sum = f => g.reduce((s, l) => s + (f(l) || 0), 0);
  const dist = sum(l => l.dist), time = sum(l => l.time), moving = sum(l => l.spd > 0 ? l.dist / l.spd : 0), hrTime = sum(l => l.hr ? l.time : 0);
  return { ns: g.map(l => l.n), fast: g.some(l => a.fast?.includes(l.n)), dist, time, spd: moving > 0 ? dist / moving : 0, hr: hrTime ? sum(l => l.hr * l.time) / hrTime : null };
}

/** Découpe une séance en échauffement, répétitions (avec la récupération qui suit chacune) et retour au calme.
 *  Sans tours rapides, chaque tour compte comme une ligne. */
function parts(a) {
  const l = mergedLaps(a), at = l.flatMap((x, i) => x.fast ? [i] : []);
  if (!at.length) return { warm: null, cool: null, reps: l, rests: [] };
  const join = list => total(a, a.laps.filter(x => list.some(g => g.ns.includes(x.n))));
  return { warm: join(l.slice(0, at[0])), cool: join(l.slice(at.at(-1) + 1)), reps: at.map(i => l[i]),
    rests: at.slice(0, -1).map((i, k) => join(l.slice(i + 1, at[k + 1]))) };
}

/** La séance telle qu'elle se lit après fusion : répétitions, allure, FC et récupérations recalculées. Inchangée sans fusion. */
function merged(a) {
  if (!hasFast(a) || !glued(a.id).size) return a;
  const p = parts(a), laps = p.reps.map(r => ({ ...r, n: r.ns[0] })), sum = f => laps.reduce((s, l) => s + (f(l) || 0), 0);
  const dist = sum(l => l.dist), moving = sum(l => l.spd > 0 ? l.dist / l.spd : 0), hrTime = sum(l => l.hr ? l.time : 0);
  const rests = p.rests.map(r => r ? Math.round(r.time / 5) * 5 : 0);
  return { ...a, laps, fast: laps.map(l => l.n), rests, rest_avg_s: rests.length ? rests.reduce((s, x) => s + x, 0) / rests.length : null,
    fast_pace_s: dist > 0 ? moving / dist * 1000 : null, fast_hr: hrTime ? sum(l => l.hr * l.time) / hrTime : null };
}

const METRICS = { pace: "Allure", time: "Temps", hr: "FC", dist: "Distance", rest: "Récup." };

/** Une ligne par répétition, une colonne par séance, une seule mesure à la fois. `edit` affiche les boutons de fusion. */
function lapTable(S, { edit, metric = "pace" } = {}) {
  const bike = isSpeed(S[0].type), two = S.length === 2, P = S.map(parts);
  const value = x => !x ? null : metric === "pace" ? (x.spd > 0 ? (bike ? x.spd * 3.6 : 1000 / x.spd) : null) : metric === "hr" ? x.hr : metric === "dist" ? x.dist : x.time;
  const show = v => metric === "pace" ? (bike ? fr(v, 1) + " km/h" : mmss(v) + "/km") : metric === "hr" ? Math.round(v) + " bpm"
    : metric === "dist" ? (v >= 1000 ? fr(v / 1000, 2) + " km" : Math.round(v) + " m") : mmss(v);
  const row = (name, segs, tools = () => "", cls = "") => {
    const v = segs.map(value), known = v.filter(x => x != null);
    const best = metric === "pace" && known.length > 1 && new Set(known).size > 1 ? (bike ? Math.max(...known) : Math.min(...known)) : null;
    let gap = "";
    if (two) {
      const d = known.length === 2 ? v[1] - v[0] : null;
      const text = d == null ? "" : signed(d, x => metric === "pace" ? (bike ? fr(x, 1) : mmss(x)) : show(x));
      gap = `<td class="${metric === "pace" && d ? ((bike ? d > 0 : d < 0) ? "good" : "bad") : ""}">${text}</td>`;
    }
    return `<tr class="${cls}"><th scope="row">${name}</th>${v.map((x, i) => `<td class="${best != null && x === best ? "good" : ""}">${x == null ? "–" : show(x)}${edit ? tools(i) : ""}</td>`).join("")}${gap}</tr>`;
  };
  const n = Math.max(...P.map(p => p.reps.length));
  const button = (i, kind, ns, text) => `<button type="button" class="btn sm" data-${kind}="${i}" data-ns="${ns}">${text}</button>`;
  const tools = r => i => {
    const p = P[i], x = p.reps[r], next = p.reps[r + 1], set = glued(S[i].id);
    if (!x) return "";
    return (x.ns.some(k => set.has(k)) ? button(i, "split", x.ns.slice(1), "Séparer") : "")
      + (next ? button(i, "merge", [...(p.rests[r]?.ns || []), ...next.ns], "+ suivant") : "");
  };
  let body = "";
  if (metric === "rest") body = Array.from({ length: n - 1 }, (_, r) => row(`${r + 1} → ${r + 2}`, P.map(p => p.rests[r]))).join("");
  else {
    if (P.some(p => p.warm)) body += row("Échauf.", P.map(p => p.warm), undefined, "side");
    body += Array.from({ length: n }, (_, r) => row(r + 1, P.map(p => p.reps[r]), tools(r))).join("");
    if (P.some(p => p.cool)) body += row("Retour", P.map(p => p.cool), undefined, "side");
  }
  return `<table class="cmp-laps"><thead><tr><th></th>${S.map((a, i) => `<th><i class="dot" style="--c:${swatch(i)}"></i>${LETTERS[i]}<small>${dateFr(a.date)}</small></th>`).join("")}${two ? "<th>Écart</th>" : ""}</tr></thead><tbody>${body}</tbody></table>`;
}

const route = T => T?.lat ? T.lat.map((la, i) => [la, T.lon[i]]).filter(p => p[0] != null) : [];

/** Séances à proposer : d'abord celles de la même série (tag en commun), puis les plus proches en distance. */
function options(S, acts) {
  S = S.map(a => ({ ...a, family: a.family || acts.find(x => x.id === a.id)?.family }));
  const used = new Set(S.map(a => a.id)), byId = new Map(acts.map(x => [x.id, x]));
  // les tags quand il y en a, à défaut les répétitions détectées, sinon l'allure ; le nom seulement s'il a été changé à la main
  const opt = x => {
    const subs = (x.subtags || []).join(", "), rest = subs || REPS[x.id] || "";
    const what = [CATS[x.category], rest || (!x.category && x.distance_m > 0 ? (isSpeed(x.type) ? fr(kmh(x), 1) + " km/h" : mmss(secPerKm(x)) + "/km") : "")].filter(Boolean).join(" · ");
    return `<option value="${x.id}">${[dateFr(x.date), what, fr(x.distance_m / 1000, 1) + " km", x.name !== x.garmin_name ? x.name : ""].filter(Boolean).map(esc).join(" — ")}</option>`;
  };
  const near = SIM.filter(m => byId.has(m.id) && !used.has(m.id));
  const seen = new Set(near.map(m => m.id));
  const rest = acts.filter(x => x.family === S[0].family && !used.has(x.id) && !seen.has(x.id)).sort((p, q) => q.start_local.localeCompare(p.start_local));
  return (near.length ? `<optgroup label="Séances similaires">${near.map(m => opt(byId.get(m.id))).join("")}</optgroup>` : `<optgroup label="Aucune séance similaire trouvée"></optgroup>`)
    + `<optgroup label="Toutes les autres, par date">${rest.map(opt).join("")}</optgroup>`;
}

/** Une seule séance : on propose d'ajouter la deuxième. */
async function picker(el, A, acts) {
  el.innerHTML = `<a href="#/activity/${A.id}" class="back">${CHEV}Retour à la séance</a>
    <header class="page cmp-head"><div><h1>Comparer avec…</h1></div><ul class="cmp-list">${pill(A, 0, false)}</ul></header>
    <section class="card"><div class="card-h"><div><h3>Choisissez une séance</h3><p class="sub">Les séances au contenu proche viennent en premier. Vous pourrez en ajouter jusqu'à ${MAX - 1} autres.</p></div></div>
    <select id="pick" style="width:100%;max-width:560px"><option value="">Sélectionner…</option>${options([A], acts)}</select></section>`;
  el.querySelector("#pick").onchange = e => { if (e.target.value) location.hash = `#/compare/${A.id}/${e.target.value}`; };
}

let SIM = [], REPS = {};

export async function render(el, idsParam) {
  const ids = [...new Set(idsParam.split("/").map(Number))].slice(0, MAX);
  const [S, acts] = await Promise.all([Promise.all(ids.map(id => api.activity(id))), api.activities()]);
  SIM = await fetch(`/api/activity/${ids[0]}/similar`).then(r => r.ok ? r.json() : []).catch(() => []);
  REPS = await fetch("/api/activity-reps").then(r => r.ok ? r.json() : {}).catch(() => ({}));
  if (S.length === 1) return picker(el, S[0], acts);
  S.sort((a, b) => a.start_local.localeCompare(b.start_local));      // toujours de la plus ancienne (A) à la plus récente
  if (ui.ids !== idsParam) ui = { ids: idsParam, tab: "", avg: false };
  const speed = isSpeed(S[0].type), C = COLORS();
  const hasMap = S.some(a => route(a.track).length > 1), bothTracks = S.every(a => a.track?.dist);
  const paceOf = s => !s || s < 0.5 ? null : speed ? s * 3.6 : Math.min(1000 / s, 900);

  /** Au plus trois onglets (avant : sept). Chacun est une pile de graphiques { h : hauteur, title, build(canvas, avecMoyennes) } ;
   *  `note(séance)` complète la légende, `avg` fait apparaître l'interrupteur « Afficher les moyennes ». */
  const views = [];
  if (S.some(hasFast)) views.push({ label: "Répétitions", avg: true,
    note: (a, m = merged(a)) => hasFast(a) ? ` · moy. ${speed ? fr(fastKmh(m), 1) + " km/h" : mmss(m.fast_pace_s) + "/km"}${a.fast_manual ? " · réglé à la main" : ""}`
      : ` · pas de tours rapides${a.laps?.length ? ` · <button type="button" class="lnk" data-tune="${a.id}">ajuster</button>` : ""}`,
    get charts() { const M = S.map(merged); return [{ h: 250, title: speed ? "Vitesse par répétition" : "Allure par répétition", build: (c, avg) => fastChart(c, M, speed, avg) },
      ...(M.some(a => a.rests?.some(x => x > 0)) ? [{ h: 130, title: "Récupération entre répétitions", build: c => restChart(c, M) }] : [])]; } });
  if (bothTracks) views.push({ label: "Courbes", charts: [
    { h: 170, title: speed ? "Vitesse" : "Allure", build: c => lineChart(c, S, "spd", paceOf, { reverse: !speed, afterBuildTicks: speed ? undefined : timeSteps, ticks: { callback: v => speed ? v : mmss(v) } }, v => speed ? fr(v, 1) + " km/h" : mmss(v) + "/km", false) },
    { h: 120, title: "Fréquence cardiaque", build: c => lineChart(c, S, "hr", v => v, {}, v => Math.round(v) + " bpm", false) },
    { h: 110, title: "Altitude", build: c => lineChart(c, S, "alt", v => v, {}, v => Math.round(v) + " m") }] });
  if (!S.every(hasFast)) {      // pour des séances de répétitions, l'onglet « Répétitions » remplace le détail par km ou par tour
    if (S.every(a => a.splits?.length)) views.push({ label: speed ? "Vitesse par km" : "Allure par km", charts: [{ h: 300, build: c => splitsChart(c, S, speed) }] });
    else if (S.every(a => a.laps?.length > 1)) views.push({ label: speed ? "Vitesse par tour" : "Allure par tour", charts: [{ h: 300, build: c => lapsChart(c, S, speed) }] });
  }

  const rest = id => S.filter(a => a.id !== id).map(a => a.id);
  const key = S.map((a, i) => route(a.track).length > 1 ? `<span style="--c:${swatch(i)}"><i></i>${LETTERS[i]}</span>` : "").join("");
  el.innerHTML = `<a href="#/activity/${ids[0]}" class="back">${CHEV}Retour à la séance</a>
    <header class="page cmp-head"><div><h1>Comparaison</h1></div>
      <div class="actions">${S.length < MAX ? `<select id="add" aria-label="Ajouter une séance"><option value="">+ Ajouter une séance (${S.length}/${MAX})</option>${options(S, acts)}</select>` : `<span class="sub">${MAX} séances au maximum</span>`}</div>
      <ul class="cmp-list">${S.map((a, i) => pill(a, i, true)).join("")}</ul></header>
    <section class="card cmp-fast" id="fastpanel" hidden></section>
    <div class="grid">
      <section class="card c${hasMap ? 7 : 12}"><header class="card-h"><div><h3>En chiffres</h3><p class="sub">${S.length === 2 ? "Écart = B moins A, en vert quand B est plus rapide" : "La meilleure valeur de chaque ligne est en vert"}</p></div></header><div class="scroll tblwrap">${table(S.map(merged))}</div></section>
      ${hasMap ? `<section class="card flush cmp-map c5"><div id="map" class="map"></div><div class="cmp-key">${key}</div></section>` : ""}
      ${views.length ? `<section class="card c12 cmp-chart"><header class="card-h">${views.length > 1 ? `<div class="seg">${views.map(v => `<button>${v.label}</button>`).join("")}</div>` : `<h3>${views[0].label}</h3>`}
        <label class="chk" id="avgwrap" hidden><input type="checkbox" id="avg">Afficher les moyennes</label></header>
        <div class="legend cmp-legend" id="lg"></div><div id="stage"></div></section>` : ""}
      ${S.some(a => a.laps?.length > 1) ? `<section class="card c12" id="lapcard"><header class="card-h"><div><h3>Tour par tour</h3></div><div class="actions"><button type="button" class="btn sm" data-edit>${ui.edit ? "Terminé" : "Fusionner des tours"}</button></div></header><div class="seg" style="align-self:flex-start;margin-bottom:12px">${Object.entries(METRICS).map(([k, v]) => `<button type="button" data-m="${k}" class="${(ui.metric || "pace") === k ? "on" : ""}">${v}</button>`).join("")}</div><div class="scroll" id="laps">${lapTable(S, ui)}</div></section>` : ""}
    </div>`;

  el.querySelector("#add")?.addEventListener("change", e => { if (e.target.value) location.hash = `#/compare/${[...ids, e.target.value].join("/")}`; });
  el.querySelectorAll(".cmp-list .x").forEach(b => { b.onclick = () => { const r = rest(+b.dataset.id); location.hash = r.length > 1 ? `#/compare/${r.join("/")}` : r.length ? `#/compare/${r[0]}` : "#/activities"; }; });

  if (hasMap) {
    map = osmMap(el.querySelector("#map"));
    const g = L.featureGroup().addTo(map);
    S.forEach((a, i) => { const r = route(a.track); if (r.length > 1) {
      L.polyline(r, { color: css("--surface"), weight: 8, opacity: .9 }).addTo(g);
      L.polyline(r, { color: C[i], weight: 4, opacity: 1 }).addTo(g); } });
    map.fitBounds(g.getBounds().pad(0.1));
  }

  /** Réglage manuel des tours rapides d'une séance (quand la détection automatique en rate un) : la liste de ses tours, à cocher.
   *  « Enregistrer » les envoie au serveur, qui recalcule allure, FC et récupérations ; la page est ensuite redessinée sur l'onglet Répétitions. */
  const panel = el.querySelector("#fastpanel");
  const closeEditor = () => { panel.hidden = true; panel.innerHTML = ""; };
  const reload = async tab => { ui.tab = tab; destroy(); await render(el, idsParam); };
  const edit = id => {
    const k = S.findIndex(a => a.id === id), a = S[k], laps = a.laps || [], auto = new Set(a.fast_auto || []), bike = isSpeed(a.type), vmax = Math.max(0.1, ...laps.map(l => l.spd || 0));
    const row = l => `<tr data-n="${l.n}"><td class="ck"><input type="checkbox" value="${l.n}" aria-label="Tour ${l.n}"${a.fast?.includes(l.n) ? " checked" : ""}></td>
      <td>Tour ${l.n}${auto.has(l.n) ? '<small class="fast-auto">détecté</small>' : ""}</td>
      <td>${l.dist >= 1000 ? fr(l.dist / 1000, 2) + " km" : Math.round(l.dist || 0) + " m"}</td><td>${ok(l.time) ? mmss(l.time) : "–"}</td>
      <td>${l.spd > 0 ? (bike ? fr(l.spd * 3.6, 1) + " km/h" : mmss(1000 / l.spd) + "/km") : "–"}</td><td>${l.hr ? Math.round(l.hr) + " bpm" : "–"}</td>
      <td class="fbar"><i style="width:${Math.round((l.spd || 0) / vmax * 100)}%"></i></td></tr>`;
    panel.innerHTML = `<header class="card-h"><div><h3>Tours rapides · ${label(a, k)}</h3>
        <p class="sub">Cochez les tours à compter comme répétitions ; laissez décochés l'échauffement, les récupérations et le retour au calme. Les barres montrent la vitesse de chaque tour.${a.fast_manual ? " Les tours sont réglés à la main." : ""}</p></div></header>
      ${laps.length ? `<div class="scroll fastlist"><table class="stbl2 fasttbl"><thead><tr><th></th><th>Tour</th><th>Distance</th><th>Durée</th><th>${bike ? "Vitesse" : "Allure"}</th><th>FC</th><th></th></tr></thead><tbody>${laps.map(row).join("")}</tbody></table></div>` : `<p class="empty">Cette séance n'a pas de tours enregistrés.</p>`}
      <div class="fast-foot"><span class="hint" id="fastcount"></span><span class="save err" id="fasterr"></span>
        <div class="actions">${laps.length ? '<button type="button" class="btn sm" data-all></button>' : ""}${a.fast_manual ? '<button type="button" class="btn sm" data-act="auto">Revenir à la détection automatique</button>' : ""}<button type="button" class="btn sm" data-act="close">Annuler</button><button type="button" class="btn pri sm" data-act="save">Enregistrer</button></div></div>`;
    const boxes = [...panel.querySelectorAll("input[type=checkbox]")], count = panel.querySelector("#fastcount"), err = panel.querySelector("#fasterr");
    const sync = () => {
      boxes.forEach(b => b.closest("tr").classList.toggle("on", b.checked));
      const n = boxes.filter(b => b.checked).length;
      const all = panel.querySelector("[data-all]");
      if (all) all.textContent = n === boxes.length ? "Tout désélectionner" : "Tout sélectionner";
      count.textContent = n ? `${n} tour${n > 1 ? "s" : ""} rapide${n > 1 ? "s" : ""}` : "Aucun tour rapide";
    };
    boxes.forEach(b => { b.onchange = sync; });
    panel.querySelector("tbody")?.addEventListener("click", e => { const b = e.target.closest("tr")?.querySelector("input"); if (b && e.target !== b) { b.checked = !b.checked; sync(); } });
    panel.onclick = async e => {
      if (e.target.closest("[data-all]")) { const on = !boxes.every(b => b.checked); boxes.forEach(b => { b.checked = on; }); return sync(); }
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (!act) return;
      if (act === "close") return closeEditor();
      const btns = [...panel.querySelectorAll("[data-act]")];
      err.textContent = "";
      btns.forEach(b => { b.disabled = true; });
      try {
        await (act === "save" ? api.setFast(a.id, boxes.filter(b => b.checked).map(b => +b.value)) : api.resetFast(a.id));
        await reload("Répétitions");
      } catch (x) {
        err.textContent = /HTTP 400/.test(x.message) ? "Ces tours ne correspondent plus à la séance : rechargez la page." : "Enregistrement impossible, réessayez.";
        btns.forEach(b => { b.disabled = false; });
      }
    };
    sync();
    panel.hidden = false;
    panel.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  };
  el.querySelectorAll(".cmp-list .tune").forEach(b => { b.onclick = () => edit(+b.dataset.id); });

  let redraw = () => {};
  const lapCard = el.querySelector("#lapcard"), drawLaps = () => { lapCard.querySelector("#laps").innerHTML = lapTable(S, ui); };
  lapCard?.addEventListener("click", e => {
    const b = e.target.closest("[data-m], [data-edit], [data-merge], [data-split]");
    if (!b) return;
    if (b.dataset.m) { ui.metric = b.dataset.m; lapCard.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("on", x === b)); return drawLaps(); }
    if (b.matches("[data-edit]")) { ui.edit = !ui.edit; b.textContent = ui.edit ? "Terminé" : "Fusionner des tours"; return drawLaps(); }
    const a = S[+(b.dataset.merge ?? b.dataset.split)], set = glued(a.id);
    b.dataset.ns.split(",").forEach(x => b.dataset.merge != null ? set.add(+x) : set.delete(+x));
    saveGlued(a.id, set);
    drawLaps();
    el.querySelector(".tblwrap").innerHTML = table(S.map(merged));
    redraw();
  });

  if (!views.length) return;
  const tabs = [...el.querySelectorAll(".cmp-chart .seg button")], avgWrap = el.querySelector("#avgwrap"), avgBox = el.querySelector("#avg"), lg = el.querySelector("#lg"), stage = el.querySelector("#stage");
  let cur = 0;       // les moyennes sont masquées par défaut : l'interrupteur les affiche
  const show = i => {
    cur = i;
    const v = views[i];
    ui.tab = v.label;
    charts.forEach(c => c.destroy()); charts = [];
    tabs.forEach((b, j) => b.classList.toggle("on", i === j));
    avgWrap.hidden = !v.avg;
    lg.innerHTML = S.map((a, k) => `<span><i style="--c:${swatch(k)}"></i>${label(a, k)}${v.note?.(a) || ""}</span>`).join("");
    stage.innerHTML = v.charts.map(c => `<div class="mc">${v.charts.length > 1 && c.title ? `<div class="mc-h"><b>${c.title}</b></div>` : ""}<div class="chart" style="--h:${c.h}px"><canvas></canvas></div></div>`).join("");
    const canvases = [...stage.querySelectorAll("canvas")];
    charts = v.charts.map((c, k) => c.build(canvases[k], ui.avg));
    lg.querySelectorAll("[data-tune]").forEach(b => { b.onclick = () => edit(+b.dataset.tune); });
  };
  tabs.forEach((b, i) => { b.onclick = () => show(i); });
  avgBox.checked = ui.avg;
  avgBox.onchange = () => { ui.avg = avgBox.checked; show(cur); };
  show(Math.max(0, views.findIndex(v => v.label === ui.tab)));
  redraw = () => show(cur);
}