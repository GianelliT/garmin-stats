/* Sélecteur à roues crantées : une fenêtre au centre de l'écran, une roue en boucle par colonne.
   wheelPicker({ title, cols: [{ n, label }], value: [..], onDone(values) })  — n = nombre de valeurs (0 … n-1). */
const ITEM = 52;
// La boucle : la liste 0 … n-1 est répétée, et on revient sans à-coup sur la copie du milieu dès que la roue s'arrête.
const copies = n => Math.ceil(420 / n) | 1;

export function wheelPicker({ title, cols, value, onDone }) {
  const opener = document.activeElement, root = document.documentElement, prevOverflow = root.style.overflow;
  const ov = document.createElement("div");
  ov.className = "wh-ov";
  ov.innerHTML = `<div class="wh-sheet" role="dialog" aria-modal="true" aria-label="${title}">
    <strong>${title}</strong>
    <div class="wh-cols"><div class="wh-band"></div>${cols.map((c, i) => `${i ? '<span class="wh-sep">:</span>' : ""}
      <div class="wh-wrap"><small>${c.label}</small><div class="wh-col" tabindex="0" role="spinbutton" aria-label="${c.label}" aria-valuemin="0" aria-valuemax="${c.n - 1}">
        ${Array.from({ length: c.n * copies(c.n) }, (_, k) => `<div class="wh-it">${String(k % c.n).padStart(2, "0")}</div>`).join("")}</div></div>`).join("")}</div>
    <footer><button type="button" class="btn" data-a="x">Annuler</button><button type="button" class="btn pri" data-a="ok">OK</button></footer></div>`;
  document.body.appendChild(ov);
  root.style.overflow = "hidden";

  const colEls = [...ov.querySelectorAll(".wh-col")];
  const pos = col => Math.round(col.scrollTop / ITEM);
  const idx = (col, n) => ((pos(col) % n) + n) % n;
  const mark = (col, n) => {
    col.querySelector(".wh-it.on")?.classList.remove("on");
    col.children[pos(col)]?.classList.add("on");
    col.setAttribute("aria-valuenow", idx(col, n));
  };
  const centre = (col, n, v) => { col.scrollTop = (Math.floor(copies(n) / 2) * n + v) * ITEM; mark(col, n); };
  colEls.forEach((col, i) => {
    const n = cols[i].n;
    centre(col, n, Math.min(n - 1, Math.max(0, value[i] || 0)));
    let raf = 0, timer = 0, touching = false;
    const settle = () => { clearTimeout(timer); timer = setTimeout(() => { if (!touching) centre(col, n, idx(col, n)); }, 160); };
    col.addEventListener("scroll", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => mark(col, n)); settle(); }, { passive: true });
    col.addEventListener("touchstart", () => { touching = true; }, { passive: true });
    for (const t of ["touchend", "touchcancel"]) col.addEventListener(t, () => { touching = false; settle(); }, { passive: true });
    col.addEventListener("click", e => { const it = e.target.closest(".wh-it"); if (it) col.scrollTo({ top: it.offsetTop - col.firstElementChild.offsetTop, behavior: "smooth" }); });
    col.addEventListener("keydown", e => {
      const d = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
      if (d) { e.preventDefault(); col.scrollBy({ top: d * ITEM, behavior: "smooth" }); }
    });
  });

  const close = () => { ov.remove(); root.style.overflow = prevOverflow; removeEventListener("keydown", onKey, true); opener?.focus?.({ preventScroll: true }); };
  const done = () => { const v = colEls.map((c, i) => idx(c, cols[i].n)); close(); onDone(v); };
  function onKey(e) { if (e.key === "Escape") { e.preventDefault(); close(); } else if (e.key === "Enter" && !e.target.closest(".wh-col")) { e.preventDefault(); done(); } }
  addEventListener("keydown", onKey, true);
  ov.addEventListener("click", e => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "ok") done(); else if (a === "x" || e.target === ov) close();
  });
  colEls[0]?.focus({ preventScroll: true });
}
