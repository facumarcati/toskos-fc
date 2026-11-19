(() => {
  const form = document.getElementById("h2h-group-form");
  if (!form) return;
  const section = document.getElementById("group-section");
  const add = document.getElementById("h2h-group-add");
  const selected = document.getElementById("h2h-group-selected");
  const season = form.elements.namedItem("season");
  const results = document.getElementById("h2h-group-results");
  const status = document.getElementById("h2h-group-status");
  const clear = document.getElementById("h2h-group-clear");
  const names = new Map(Array.from(add.options, (option) => [option.value, option.textContent]));
  const ids = new Set(Array.from(selected.querySelectorAll("input"), (input) => input.value));
  let request;
  let animation;

  function chips() {
    selected.replaceChildren();
    selected.hidden = ids.size === 0;
    for (const id of ids) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "groupPlayers";
      input.value = id;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "h2h-group-chip";
      button.textContent = `${names.get(id)} ×`;
      button.setAttribute("aria-label", `Quitar a ${names.get(id)}`);
      button.addEventListener("click", () => {
        ids.delete(id);
        chips();
        update();
      });
      selected.append(input, button);
    }
    for (const option of add.options) option.disabled = ids.has(option.value);
    clear.disabled = ids.size === 0;
  }

  function draw() {
    if (section.style.display !== "none") renderH2HChart("h2hGroupChart");
  }

  async function update() {
    request?.abort();
    animation?.cancel();
    results.removeAttribute("aria-busy");
    const url = new URL(form.action);
    url.search = new URLSearchParams(new FormData(form)).toString();
    window.history.replaceState(null, "", url);
    if (ids.size < 2) {
      results.replaceChildren();
      const hint = document.createElement("div");
      hint.className = "list-empty-state";
      hint.textContent = "Seleccioná dos o más jugadores para ver sus partidos en el mismo equipo";
      results.append(hint);
      status.hidden = true;
      return;
    }
    const controller = new AbortController();
    request = controller;
    // Hide stale statistics while a different group is being requested.
    results.replaceChildren();
    results.setAttribute("aria-busy", "true");
    status.hidden = false;
    status.textContent = "Cargando grupo…";
    try {
      const response = await fetch(url, {
        signal: controller.signal, cache: "no-store",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      if (!response.ok) throw new Error("Group request failed");
      const html = await response.text();
      if (controller.signal.aborted) return;
      results.innerHTML = html;
      draw();
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        animation = results.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 180 });
      }
      status.hidden = true;
    } catch (error) {
      if (controller.signal.aborted) return;
      status.textContent = "No se pudo cargar el grupo. ";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "h2h-group-retry";
      retry.textContent = "Reintentar";
      retry.addEventListener("click", update);
      status.append(retry);
    } finally {
      if (request === controller) {
        request = null;
        results.removeAttribute("aria-busy");
      }
    }
  }

  results.addEventListener("click", (event) => {
    const button = event.target.closest("[data-group-sort]");
    if (!button) return;
    const table = button.closest(".h2h-group-individuals");
    const header = button.closest('[role="columnheader"]');
    const key = button.dataset.groupSort;
    const direction = header.getAttribute("aria-sort") === "descending" ? "ascending"
      : header.getAttribute("aria-sort") === "ascending" ? "descending"
      : key === "name" ? "ascending" : "descending";
    const sign = direction === "ascending" ? 1 : -1;
    const rows = Array.from(table.querySelectorAll("[data-group-player]"));
    rows.sort((a, b) => {
      const primary = key === "name" ? a.dataset.name.localeCompare(b.dataset.name, "es")
        : Number(a.dataset[key]) - Number(b.dataset[key]);
      const secondary = key === "assists" || key === "ga" ? "goals" : "assists";
      return primary * sign || Number(b.dataset[secondary]) - Number(a.dataset[secondary])
        || a.dataset.name.localeCompare(b.dataset.name, "es");
    });
    table.querySelectorAll('[role="columnheader"]').forEach((item) => {
      item.setAttribute("aria-sort", item === header ? direction : "none");
      item.classList.toggle("h2h-sort-active", item === header);
    });
    rows.forEach((row, index) => {
      row.querySelector(".col-num").textContent = index + 1;
    });
    table.append(...rows);
  });

  add.addEventListener("change", () => {
    if (!add.value) return;
    ids.add(add.value);
    add.value = "";
    chips();
    update();
  });
  season.addEventListener("change", update);
  clear.addEventListener("click", () => { ids.clear(); chips(); update(); });
  form.addEventListener("submit", (event) => { event.preventDefault(); update(); });
  window.addEventListener("h2h:group-visible", draw);
  window.addEventListener("resize", draw);
  chips();
  draw();
})();
