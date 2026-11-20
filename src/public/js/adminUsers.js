document.querySelectorAll(".admin-approval-form").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (form.dataset.saving === "true" || !form.reportValidity()) return;
    const button = form.querySelector('button[type="submit"]');
    const select = form.elements.namedItem("playerId");
    const error = form.closest(".admin-user-card").querySelector(".admin-approval-error");
    error.hidden = true;
    form.dataset.saving = "true";
    button.disabled = true;
    select.disabled = true;
    let approved = false;
    try {
      const response = await fetch(`/admin/users/${encodeURIComponent(form.dataset.userId)}/approve`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: select.value }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "No se pudo aprobar la cuenta");
      approved = true;
      window.location.reload();
    } catch (failure) {
      error.textContent = failure instanceof SyntaxError || failure instanceof TypeError
        ? "No se pudo aprobar la cuenta. Actualizá la página e intentá de nuevo."
        : failure.message;
      error.hidden = false;
    } finally {
      if (!approved) {
        delete form.dataset.saving;
        button.disabled = false;
        select.disabled = false;
      }
    }
  });
});
