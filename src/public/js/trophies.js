document.addEventListener("DOMContentLoaded", () => {
  const checkboxes = document.querySelectorAll(".js-trophy-toggle");
  const rowContainers = document.querySelectorAll(".js-trophy-table-rows");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const animations = new WeakMap();
  let request;
  let confirmed = Boolean(checkboxes[0]?.checked);
  const cache = new Map();
  if (rowContainers[0]) cache.set(confirmed, rowContainers[0].innerHTML);

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function renderRows(leaderboard) {
    if (!leaderboard.length) {
      return `<div class="trophy-table-empty">Sin datos todavía</div>`;
    }
    return leaderboard
      .map((p, i) => {
        const rank = i + 1;
        return `
          <a class="trophy-table-row" href="/players/${encodeURIComponent(p.playerId)}?season=all" data-rank="${rank}">
            <span class="trophy-table-rank">${rank}</span>
            <span class="trophy-table-name">${escapeHtml(p.name)}</span>
            <span class="trophy-table-count">${p.titles}</span>
          </a>`;
      })
      .join("");
  }

  async function updateLeaderboard(includeCurrent) {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    rowContainers.forEach((el) => {
      animations.get(el)?.cancel();
      el.setAttribute("aria-busy", "true");
    });
    try {
      let html = cache.get(includeCurrent);
      if (html === undefined) {
        const res = await fetch(
          `/trophies/leaderboard?includeCurrent=${includeCurrent ? "1" : "0"}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("Error al obtener leaderboard");
        const data = await res.json();
        if (controller.signal.aborted) return;
        html = renderRows(data.leaderboard);
        cache.set(includeCurrent, html);
      }
      if (request !== controller) return;
      rowContainers.forEach((el) => {
        el.innerHTML = html;
        if (!reducedMotion.matches && el.offsetWidth > 0) {
          animations.set(el, el.animate([
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "translateY(0)" },
          ], { duration: 220, easing: "ease-out" }));
        }
      });
      confirmed = includeCurrent;
      const url = new URL(window.location.href);
      if (includeCurrent) url.searchParams.set("includeCurrent", "1");
      else url.searchParams.delete("includeCurrent");
      window.history.replaceState(null, "", url);
    } catch (err) {
      if (controller.signal.aborted) return;
      checkboxes.forEach((cb) => { cb.checked = confirmed; });
      window.showToast?.("No se pudo actualizar el ranking. Intentá de nuevo.", "error");
    } finally {
      if (request === controller) {
        request = null;
        rowContainers.forEach((el) => el.removeAttribute("aria-busy"));
      }
    }
  }

  checkboxes.forEach((checkbox) => {
    checkbox.addEventListener("change", (e) => {
      const checked = e.target.checked;
      checkboxes.forEach((cb) => (cb.checked = checked));
      updateLeaderboard(checked);
    });
  });
});

function initSeasonCountdown() {
  const elements = document.querySelectorAll(".season-countdown[data-end]");
  if (!elements.length) return;

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function tick() {
    elements.forEach((el) => {
      const endDate = new Date(el.dataset.end);
      const diff = endDate.getTime() - Date.now();

      const daysEl = el.querySelector('[data-unit="days"]');
      const hoursEl = el.querySelector('[data-unit="hours"]');
      const minutesEl = el.querySelector('[data-unit="minutes"]');
      const secondsEl = el.querySelector('[data-unit="seconds"]');

      if (diff <= 0) {
        daysEl.textContent = "00";
        hoursEl.textContent = "00";
        minutesEl.textContent = "00";
        secondsEl.textContent = "00";
        return;
      }

      const totalSeconds = Math.floor(diff / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      daysEl.textContent = pad(days);
      hoursEl.textContent = pad(hours);
      minutesEl.textContent = pad(minutes);
      secondsEl.textContent = pad(seconds);
    });
  }

  tick();
  setInterval(tick, 1000);
}

document.addEventListener("DOMContentLoaded", initSeasonCountdown);

function initSeasonTabs() {
  const tabs = [...document.querySelectorAll(".awards-tabs [role='tab']")];
  const panels = [...document.querySelectorAll(".awards-season")];
  const countdown = document.querySelector(".awards-countdown");

  function selectTab(tab) {
    tabs.forEach((item) => {
      const selected = item === tab;
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel) => { panel.hidden = panel.id !== tab.getAttribute("aria-controls"); });
    if (countdown) countdown.hidden = countdown.dataset.season !== tab.dataset.season;
    const url = new URL(window.location.href);
    url.searchParams.set("season", tab.dataset.season);
    window.history.replaceState(null, "", url);
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  });
}

document.addEventListener("DOMContentLoaded", initSeasonTabs);
