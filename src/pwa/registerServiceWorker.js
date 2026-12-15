export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(import.meta.env.BASE_URL+"service-worker.js",{updateViaCache:"none"})
    .catch(error=>console.warn("No se pudo instalar Sistema Escolar",error));
}
