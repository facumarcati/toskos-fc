(() => {
  window.copyMatch = async (matchId) => {
    const card = document.getElementById(`match-${matchId}`);
    if (!card || card.dataset.copying) return;
    card.dataset.copying = "true";
    const button = card.querySelector(".btn-copy");
    const wasDisabled = button?.disabled;
    if (button) button.disabled = true;
    const feedback = document.createElement("div");
    feedback.className = "match-copy-feedback";
    feedback.dataset.html2canvasIgnore = "true";
    feedback.dataset.state = "copying";
    feedback.setAttribute("role", "status");
    feedback.innerHTML = '<div class="match-copy-indicator"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="match-copy-ring" cx="32" cy="32" r="26"/><path class="match-copy-check" d="m20 32 8 8 16-17"/></svg><span>Copiando imagen…</span></div>';
    card.append(feedback);

    function cleanup() {
      feedback.remove();
      delete card.dataset.copying;
      if (button) button.disabled = wasDisabled;
    }

    try {
      // Let the browser paint the feedback before the DOM snapshot starts.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const backgroundColor = getComputedStyle(document.body).backgroundColor;
      const canvas = await html2canvas(card, {
        scale: 2, useCORS: true, backgroundColor,
        ignoreElements: (element) => element.classList?.contains("matches-list-card") && element.id !== card.id,
        onclone: (clonedDocument) => {
          clonedDocument.documentElement.style.backgroundColor = backgroundColor;
          clonedDocument.body.style.backgroundColor = backgroundColor;
          const clone = clonedDocument.getElementById(card.id);
          const footer = clone?.querySelector(".match-card-footer");
          if (footer) footer.style.display = "none";
          clone?.querySelector(".match-copy-feedback")?.remove();
        },
      });
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Empty match image")), "image/png");
      });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      feedback.dataset.state = "copied";
      feedback.querySelector("span").textContent = "Imagen copiada";
      setTimeout(() => {
        feedback.dataset.state = "leaving";
        setTimeout(cleanup, 200);
      }, 1500);
    } catch (error) {
      cleanup();
      window.showToast?.("No se pudo copiar la imagen. Intentá de nuevo.", "error");
    }
  };
})();
