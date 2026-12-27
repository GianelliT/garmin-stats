// Améliorations PWA : installation, état réseau et mise à jour du shell.
const isLocal = location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname);
if ("serviceWorker" in navigator && isLocal) {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {
    console.warn("Service worker indisponible : le mode hors ligne ne sera pas actif.");
  }));
}

const app = document.getElementById("app");
let installPrompt = null;
const network = document.createElement("div");
network.className = "network-status";
network.setAttribute("role", "status");
network.setAttribute("aria-live", "polite");
network.hidden = true;
document.body.prepend(network);

function updateNetwork() {
  const offline = !navigator.onLine;
  network.hidden = !offline;
  network.textContent = offline
    ? "Mode hors ligne — les données Garmin nécessitent une connexion au serveur."
    : "";
  document.documentElement.dataset.network = offline ? "offline" : "online";
}
addEventListener("online", updateNetwork);
addEventListener("offline", updateNetwork);
updateNetwork();

addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  const header = document.querySelector(".top");
  if (!header || header.querySelector("[data-install-app]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn install-app";
  button.dataset.installApp = "";
  button.textContent = "Installer";
  button.setAttribute("aria-label", "Installer l’application sur cet appareil");
  button.addEventListener("click", async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    button.remove();
  });
  header.append(button);
});
addEventListener("appinstalled", () => {
  installPrompt = null;
  document.querySelector("[data-install-app]")?.remove();
});
