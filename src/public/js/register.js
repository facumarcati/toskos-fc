document
  .getElementById("registerForm")
  .addEventListener("submit", async (e) => {
    e.preventDefault();

    const username = document.getElementById("username").value;
    const password = document.getElementById("password").value;
    const button = e.target.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    const msg = document.getElementById("registerError");
    let registered = false;

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        credentials: "include",
      });

      const data = await response.json();

      if (response.ok && data.success) {
        registered = true;
        document.getElementById("password").value = "";
        msg.textContent = data.message || "Cuenta creada. El administrador te asignará un jugador y aprobará tu cuenta.";

        msg.className = "form-message success";
      } else {
        msg.textContent = data.message || "Error";

        msg.className = "form-message error";
      }
    } catch {
      msg.textContent = "No se pudo enviar el registro. Intentá de nuevo.";
      msg.className = "form-message error";
    } finally {
      button.disabled = registered;
      if (registered) button.textContent = "Registro enviado";
    }
    msg.style.display = "block";
  });
