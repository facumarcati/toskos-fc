(() => {
  const form = document.getElementById("h2h-connections-form");
  if (!form) return;
  const section = document.getElementById("connections-section");
  const results = document.getElementById("h2h-connections-results");
  const status = document.getElementById("h2h-connections-status");
  const player = form.elements.namedItem("player");
  const partner = form.elements.namedItem("partner");
  const direction = form.elements.namedItem("direction");
  let request;
  let animation;
  let sortKey = "assists";
  let sortDirection = "descending";
  let hasChosenSort = false;

  function syncPartner() {
    partner.disabled = !player.value;
    if (!player.value || partner.value === player.value) partner.value = "";
    for (const option of partner.options) option.disabled = Boolean(option.value && option.value === player.value);
  }

  function sortRows() {
    const table = results.querySelector(".h2h-connections-table");
    if (!table) return;
    const sign = sortDirection === "ascending" ? 1 : -1;
    const rows = Array.from(table.querySelectorAll("[data-connection-row]"));
    rows.sort((a, b) => {
      const primary = sortKey === "name" ? a.dataset.name.localeCompare(b.dataset.name, "es")
        : Number(a.dataset[sortKey]) - Number(b.dataset[sortKey]);
      return primary * sign || Number(b.dataset.assists) - Number(a.dataset.assists)
        || a.dataset.name.localeCompare(b.dataset.name, "es");
    });
    table.querySelectorAll("[data-connection-sort]").forEach((button) => {
      const header = button.closest('[role="columnheader"]');
      const active = button.dataset.connectionSort === sortKey;
      header.setAttribute("aria-sort", active ? sortDirection : "none");
      header.classList.toggle("h2h-sort-active", active && hasChosenSort);
    });
    const missing = table.querySelector(".h2h-connections-missing");
    rows.forEach((row, index) => {
      row.querySelector(".col-num").textContent = index + 1;
      table.insertBefore(row, missing);
    });
  }

  results.addEventListener("click", (event) => {
    const button = event.target.closest("[data-connection-sort]");
    if (!button) return;
    const key = button.dataset.connectionSort;
    sortDirection = key === sortKey ? (sortDirection === "descending" ? "ascending" : "descending")
      : key === "name" ? "ascending" : "descending";
    sortKey = key;
    hasChosenSort = true;
    sortRows();
  });
  async function update() {
    syncPartner();
    request?.abort();
    animation?.cancel();
    const controller = new AbortController();
    request = controller;
    const url = new URL(form.action);
    url.search = new URLSearchParams(new FormData(form)).toString();
    if (section.style.display !== "none") history.replaceState(null, "", url);
    results.replaceChildren();
    results.setAttribute("aria-busy", "true");
    status.hidden = true;
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store", headers: { "X-Requested-With": "XMLHttpRequest" } });
      if (!response.ok) throw new Error("Connections request failed");
      const html = await response.text();
      if (controller.signal.aborted) return;
      results.innerHTML = html;
      sortRows();
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        animation = results.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 180 });
      }
    } catch {
      if (controller.signal.aborted) return;
      status.hidden = false;
      status.textContent = "No se pudieron cargar las conexiones. ";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "h2h-group-retry";
      retry.textContent = "Reintentar";
      retry.addEventListener("click", update);
      status.append(retry);
    } finally {
      if (request === controller) results.removeAttribute("aria-busy");
    }
  }
  form.addEventListener("change", update);
  form.addEventListener("submit", (event) => { event.preventDefault(); update(); });
  form.querySelectorAll("[data-connection-direction]").forEach((button) => {
    button.addEventListener("click", () => {
      direction.value = button.dataset.connectionDirection;
      form.querySelectorAll("[data-connection-direction]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      update();
    });
  });
  document.getElementById("h2h-connections-clear").addEventListener("click", () => { player.value = ""; partner.value = ""; update(); });
  window.addEventListener("h2h:section-visible", (event) => {
    if (event.detail === "connections") {
      const url = new URL(form.action);
      url.search = new URLSearchParams(new FormData(form)).toString();
      history.replaceState(null, "", url);
      if (!results.childElementCount) update();
    } else request?.abort();
  });
  sortRows();
  syncPartner();
})();
