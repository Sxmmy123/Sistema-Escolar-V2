// Preferencias opcionales. Los datos privados y los cambios pendientes usan sus propias cachés.
function preferencias(area) {
  return {
    getItem(clave) {
      try { return globalThis[area]?.getItem(clave) ?? null; }
      catch { return null; }
    },
    setItem(clave, valor) {
      try { globalThis[area]?.setItem(clave, valor); }
      catch { /* La vista sigue funcionando sin recordar la selección. */ }
    },
    removeItem(clave) {
      try { globalThis[area]?.removeItem(clave); }
      catch { /* El navegador bloqueó el almacenamiento. */ }
    }
  };
}

export const preferenciasSesion = preferencias("sessionStorage");
export const preferenciasLocales = preferencias("localStorage");
