(() => {
  const button = document.getElementById("copyStats");
  const table = document.getElementById("stats-table");
  if (!button || !table) return;
  let renderer;
  function loadRenderer() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (!renderer) renderer = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => { renderer = null; script.remove(); reject(new Error("Image renderer unavailable")); };
      document.head.append(script);
    });
    return renderer;
  }

  button.addEventListener("click", async () => {
    if (button.disabled || table.getAttribute("aria-busy") === "true") return;
    button.disabled = true;
    button.dataset.copying = "true";
    let snapshot;
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("Image clipboard unavailable");
      // Freeze the visible data before loading the renderer or changing filters.
      snapshot = table.cloneNode(true);
      snapshot.id = "stats-copy-snapshot";
      snapshot.className = "stats-copy-snapshot";
      snapshot.setAttribute("aria-hidden", "true");
      snapshot.inert = true;
      const heading = document.createElement("div");
      heading.className = "stats-copy-heading";
      const title = document.createElement("h2");
      title.textContent = "Toskos FC · Estadísticas";
      const season = document.createElement("p");
      season.textContent = document.getElementById("statsSeasonLabel").textContent.trim()
        + (table.dataset.includeGuests === "true" ? " · Incluye invitados" : "");
      heading.append(title, season);
      snapshot.prepend(heading);
      // Export trophy icons as self-contained SVG images with a concrete color.
      const icons = table.querySelectorAll("svg");
      snapshot.querySelectorAll("svg").forEach((svg, index) => {
        const color = getComputedStyle(icons[index]).color;
        const icon = svg.cloneNode(true);
        icon.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        icon.setAttribute("fill", color);
        icon.querySelectorAll("[fill], [stroke]").forEach((shape) => {
          for (const attribute of ["fill", "stroke"]) {
            if (shape.getAttribute(attribute)?.toLowerCase() === "currentcolor") shape.setAttribute(attribute, color);
          }
        });
        const image = document.createElement("img");
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(icon))}`;
        image.width = 14;
        image.height = 14;
        image.alt = "";
        svg.replaceWith(image);
      });
      document.body.append(snapshot);
      async function createImage() {
        const render = await loadRenderer();
        const width = snapshot.offsetWidth;
        const height = snapshot.offsetHeight;
        const canvas = await render(snapshot, {
          scale: Math.min(2, Math.sqrt(12000000 / Math.max(1, width * height))),
          useCORS: true,
          backgroundColor: getComputedStyle(document.body).backgroundColor,
          onclone: (clonedDocument) => {
            const clone = clonedDocument.getElementById(snapshot.id);
            clone.style.position = "relative";
            clone.style.left = "0";
            clone.style.top = "0";
          },
        });
        return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Empty statistics image")), "image/png"));
      }
      const image = createImage();
      image.catch(() => {});
      await Promise.all([image, navigator.clipboard.write([new ClipboardItem({ "image/png": image })])]);
      window.showToast?.("Imagen copiada", "success");
    } catch {
      window.showToast?.("No se pudo copiar la imagen. Intentá de nuevo.", "error");
    } finally {
      snapshot?.remove();
      delete button.dataset.copying;
      button.disabled = table.getAttribute("aria-busy") === "true";
    }
  });
})();
