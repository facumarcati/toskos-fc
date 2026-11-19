(() => {
  const content = document.getElementById("matchesContent");
  if (!content) return;
  let observer;
  let request;
  let paused = false;
  let generation = 0;
  let anchor = location.hash.startsWith("#match-") ? location.hash.slice(1) : null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function watch() {
    observer?.disconnect();
    const link = content.querySelector("[data-matches-next]");
    if (!link || !("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { rootMargin: "0px 0px 500px 0px" });
    observer.observe(link);
  }

  function findAnchor() {
    if (!anchor) return false;
    const target = document.getElementById(anchor);
    if (target) {
      target.scrollIntoView({ block: "start" });
      anchor = null;
      return false;
    }
    if (content.querySelector("[data-matches-next]")) { loadMore(); return true; }
    anchor = null;
    return false;
  }

  async function loadMore() {
    const link = content.querySelector("[data-matches-next]");
    if (paused || request || !link) return;
    observer?.disconnect();
    const controller = new AbortController();
    request = controller;
    const currentGeneration = generation;
    const status = content.querySelector("[data-matches-page-status]");
    link.hidden = true;
    status.textContent = "Cargando partidos…";
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(link.href, { signal: controller.signal, cache: "no-store", headers: { "X-Matches-Page": "1" } });
      if (!response.ok) throw new Error("Match page failed");
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      if (currentGeneration !== generation) return;
      const batch = page.querySelector("[data-matches-batch]");
      const pagination = page.querySelector("[data-matches-pagination]");
      if (!batch || !pagination) throw new Error("Match page missing");
      // A page boundary may cut through the same month: keep just one heading.
      const headings = [...content.querySelectorAll("[data-month-heading]")];
      const firstHeading = batch.querySelector("[data-month-heading]");
      if (firstHeading?.dataset.monthHeading === headings.at(-1)?.dataset.monthHeading) firstHeading.remove();
      const existing = new Set([...content.querySelectorAll(".matches-list-card")].map((card) => card.id));
      batch.querySelectorAll(".matches-list-card").forEach((card) => { if (existing.has(card.id)) card.remove(); });
      content.querySelector("[data-matches-pagination]").remove();
      content.querySelector("#matchesList").append(batch, pagination);
      if (!reducedMotion.matches) batch.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 220, easing: "ease-out" });
      request = null;
      if (!findAnchor()) watch();
    } catch {
      if (currentGeneration !== generation) return;
      status.textContent = "No se pudieron cargar más partidos. ";
      link.hidden = false;
      link.textContent = "Reintentar";
    } finally {
      clearTimeout(timeout);
      if (request === controller) request = null;
    }
  }

  content.addEventListener("click", (event) => {
    const link = event.target.closest("[data-matches-next]");
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    loadMore();
  });
  document.addEventListener("matches:loading", () => {
    paused = true;
    generation++;
    observer?.disconnect();
    request?.abort();
    request = null;
    anchor = null;
  });
  document.addEventListener("matches:updated", () => {
    paused = false;
    const link = content.querySelector("[data-matches-next]");
    if (link) link.hidden = false;
    const status = content.querySelector("[data-matches-page-status]");
    if (status) status.textContent = "";
    watch();
  });
  window.addEventListener("hashchange", () => {
    anchor = location.hash.startsWith("#match-") ? location.hash.slice(1) : null;
    findAnchor();
  });
  if (!findAnchor()) watch();
})();
