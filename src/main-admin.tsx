import { createRoot } from "react-dom/client";
import AppAdmin from "./AppAdmin.tsx";
import { installSupabaseLockPatch } from "./lib/navigatorLockPatch";
import "./index.css";

installSupabaseLockPatch();

// O painel não usa service worker: nada de tela do dono guardada no aparelho. Se um dia houve um neste endereço, sai.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((registros) => {
    registros.forEach((r) => r.unregister());
  });
}

createRoot(document.getElementById("root")!).render(<AppAdmin />);
