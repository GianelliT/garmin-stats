// Sur téléphone, les pages longues (Aperçu, VDOT) sont découpées en rubriques.
const DASH = [["Résumé", ["week", "fit"]], ["Progrès", ["volume", "pace", "load", "cum", "year", "catvol", "catsplit"]],
  ["Records", ["rec", "podium"]], ["Habitudes", ["cal", "dist", "dow", "hour", "places"]]];
const app = document.getElementById("app");
const current = { dash: 0, vdot: 0, serie: 0, cats: 2 };

function tabs(key, labels, cards, group) {
  const bar = document.createElement("div");
  bar.className = "dtabs";
  bar.setAttribute("role", "tablist");
  bar.innerHTML = labels.map((l, i) => `<button type="button" role="tab" data-i="${i}">${l}</button>`).join("");
  const show = i => {
    if (i >= labels.length) i = 0;
    current[key] = i;
    cards.forEach((c, n) => c.classList.toggle("dhide", group(c, n) !== i));
    [...bar.children].forEach((b, k) => b.setAttribute("aria-selected", k === i));
  };
  bar.onclick = e => { const b = e.target.closest("button"); if (b) { show(+b.dataset.i); app.scrollTop = 0; } };
  app.querySelector(".page").after(bar);
  show(current[key]);
}

function build() {
  if (app.querySelector(".dtabs")) return;
  const secs = app.querySelector("#secs");
  if (secs) {
    const summary = app.querySelector("#kpis").closest(".card");
    tabs("dash", DASH.map(t => t[0]), [summary, ...secs.children],
      c => c === summary ? 0 : Math.max(0, DASH.findIndex(t => t[1].includes(c.dataset.id))));
  } else if (app.querySelector("#cats")) {
    // une catégorie à la fois ; le choix est posé sur le conteneur car la liste est redessinée
    const list = app.querySelector("#cats");
    const bar = document.createElement("div");
    bar.className = "dtabs";
    bar.setAttribute("role", "tablist");
    bar.innerHTML = [...list.querySelectorAll(".catcard h3 a")].map((a, i) => `<button type="button" role="tab" data-i="${i}">${a.textContent.trim()}</button>`).join("");
    if (!bar.children.length) return;   // liste pas encore dessinée
    const show = i => {
      current.cats = i;
      list.dataset.show = i;
      [...bar.children].forEach((b, n) => b.setAttribute("aria-selected", n === i));
    };
    bar.onclick = e => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); };
    app.querySelector(".page").after(bar);
    show(current.cats);
  } else if (app.querySelector("#tbl") && app.querySelector("#evo")) {
    const cards = [app.querySelector("#evo"), app.querySelector("#rep, #repbox"), app.querySelector("#tbl")].filter(Boolean).map(e => e.closest(".card"));
    tabs("serie", cards.length === 3 ? ["Évolution", "Répétitions", "Séances"] : ["Évolution", "Séances"], cards, (c, n) => n);
  } else if (app.querySelector(".vd-fields")) {
    // convertisseur + chiffres clés, équivalents, allures, tables
    tabs("vdot", ["Calculer", "Équivalents", "Allures", "Tables"], [...app.querySelector(".grid").children], (c, n) => [0, 0, 1, 2, 3][n]);
  }
}
new MutationObserver(build).observe(app, { childList: true, subtree: true });
