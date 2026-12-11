(() => {
  let installPrompt = null;

  function init() {
    if (document.getElementById("sp-floating-install")) return;

    const button = document.createElement("button");
    button.id = "sp-floating-install";
    button.type = "button";
    button.innerHTML = '<span class="sp-install-symbol">↓</span><span>Install App</span>';
    button.setAttribute("aria-label", "Install ServicePilot AI");

    const status = document.createElement("div");
    status.id = "sp-install-status";
    status.textContent = navigator.onLine ? "● Online" : "● Offline";

    document.body.append(button, status);

    button.addEventListener("click", async () => {
      if (!installPrompt) {
        alert("App install is not available yet. Open your browser menu and select Install app or Add to Home Screen.");
        return;
      }

      installPrompt.prompt();
      const result = await installPrompt.userChoice;

      if (result.outcome === "accepted") {
        button.innerHTML = '<span>✓</span><span>App Installed</span>';
      }
      installPrompt = null;
    });

    window.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      installPrompt = event;
      button.style.display = "flex";
    });

    window.addEventListener("appinstalled", () => {
      button.innerHTML = '<span>✓</span><span>App Installed</span>';
      installPrompt = null;
    });

    function updateStatus() {
      status.textContent = navigator.onLine ? "● Online" : "● Offline";
      status.classList.toggle("sp-is-offline", !navigator.onLine);
    }

    window.addEventListener("online", updateStatus);
    window.addEventListener("offline", updateStatus);
    updateStatus();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./service-worker.js")
        .then(() => console.log("ServicePilot PWA ready"))
        .catch(error => console.error("Service Worker:", error));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
