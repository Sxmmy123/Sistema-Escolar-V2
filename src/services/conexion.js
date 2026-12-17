// Solo conservar la sesión cuando aún falta verificar acceso por un fallo temporal.
// Los errores de cuenta y permisos siguen por la ruta de cierre de sesión.
const transitorios = new Set([
  "auth/network-request-failed", "unavailable", "deadline-exceeded",
  "functions/unavailable", "functions/deadline-exceeded", "portal/modulo"
]);

export function falloTemporal(error) {
  if (error?.code) return transitorios.has(error.code);
  return /Failed to fetch|Load failed|NetworkError|dynamically imported module/i.test(error?.message || "");
}
