export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // La URL nueva también renueva registros anteriores pendientes de activación.
  navigator.serviceWorker.register(import.meta.env.BASE_URL+"service-worker.js?ingreso=2",{updateViaCache:"none"})
    .catch(error=>console.warn("No se pudo instalar Sistema Escolar",error));
}
