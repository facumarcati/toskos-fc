(() => {
  let renderer;
  function loadRenderer() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (renderer) return renderer;
    renderer = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => { renderer = null; script.remove(); reject(new Error("Image renderer unavailable")); };
      document.head.append(script);
    });
    return renderer;
  }

  async function createImage(panel) {
    const render = await loadRenderer();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const backgroundColor = getComputedStyle(document.body).backgroundColor;
    const medalImages = Array.from(panel.querySelectorAll("svg use"), (use) => {
      const reference = use.getAttribute("href");
      const symbol = reference?.startsWith("#") ? document.getElementById(reference.slice(1)) : null;
      if (!symbol) return null;
      const color = getComputedStyle(use.closest(".awards-step") || use.parentNode).color;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="50" viewBox="${symbol.getAttribute("viewBox")}">${symbol.innerHTML.replace(/currentColor/gi, color)}</svg>`;
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
    const canvas = await render(panel, {
      scale: 2, useCORS: true, backgroundColor,
      ignoreElements: (element) => element.classList?.contains("awards-season") && element.id !== panel.id,
      onclone: (clonedDocument) => {
        clonedDocument.documentElement.style.backgroundColor = backgroundColor;
        clonedDocument.body.style.backgroundColor = backgroundColor;
        const clone = clonedDocument.getElementById(panel.id);
        clone.hidden = false;
        clone.style.outline = "none";
        clone.style.padding = "16px";
        const heading = clone.querySelector("h2");
        heading.textContent = `Toskos FC · ${heading.textContent}`;
        clone.querySelector("[data-copy-awards]")?.remove();
        clone.querySelector(".match-copy-feedback")?.remove();
        // Use self-contained image sources; the renderer caches SVG <use> nodes before onclone.
        clone.querySelectorAll("svg use").forEach((use, index) => {
          const source = medalImages[index];
          if (!source) return;
          const svg = use.parentNode;
          const image = clonedDocument.createElement("img");
          image.src = source;
          image.width = Number(svg.getAttribute("width")) || 40;
          image.height = Number(svg.getAttribute("height")) || 50;
          image.className = svg.getAttribute("class") || "";
          image.alt = "";
          svg.replaceWith(image);
        });
      },
    });
    return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Empty awards image")), "image/png"));
  }

  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy-awards]");
    if (!button || button.disabled) return;
    const panel = button.closest(".awards-season");
    button.disabled = true;
    button.dataset.state = "copying";
    const feedback = document.createElement("div");
    feedback.className = "match-copy-feedback awards-copy-feedback";
    feedback.dataset.html2canvasIgnore = "true";
    feedback.dataset.state = "copying";
    feedback.setAttribute("role", "status");
    feedback.innerHTML = '<div class="match-copy-indicator"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="match-copy-ring" cx="32" cy="32" r="26"/><path class="match-copy-check" d="m20 32 8 8 16-17"/></svg><span>Copiando imagen…</span></div>';
    panel.append(feedback);
    function cleanup() {
      feedback.remove();
      button.disabled = false;
      delete button.dataset.state;
    }
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("Image clipboard unavailable");
      // Start clipboard access in the click event; the image is supplied as it finishes.
      const image = createImage(panel);
      image.catch(() => {});
      await Promise.all([image, navigator.clipboard.write([new ClipboardItem({ "image/png": image })])]);
      button.dataset.state = "copied";
      feedback.dataset.state = "copied";
      feedback.querySelector("span").textContent = "Imagen copiada";
      setTimeout(() => {
        feedback.dataset.state = "leaving";
        setTimeout(cleanup, 200);
      }, 1500);
    } catch {
      cleanup();
      window.showToast?.("No se pudo copiar la imagen. Intentá de nuevo.", "error");
    }
  });
})();
