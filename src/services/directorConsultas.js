import { QueryClient } from "@tanstack/react-query";

const trimestres = ["t1", "t2", "t3"];

export function elegirTrimestreDireccion(conteos, preferido = "") {
  if (trimestres.includes(preferido) && conteos[preferido] > 0) return preferido;
  return trimestres.reduce((primero, siguiente) =>
    conteos[siguiente] > conteos[primero] ? siguiente : primero, "t1");
}

// Caché exclusivamente en memoria. Las pantallas y la campana se montan
// simultáneamente y comparten peticiones si coinciden ámbito y trimestre.
export function crearConsultasDireccion({ ambito, contar, alumnos, actividades, notas, asistencia, hoy, recientes }) {
  const cache = new QueryClient({
    defaultOptions: { queries: {
      retry: false, networkMode: "always", staleTime: 60_000,
      gcTime: 90_000, structuralSharing: false
    } }
  });
  function sesion(forzar) {
    const inicio = ambito();
    const [colegio, gestion, usuario] = inicio;
    if (!colegio || !gestion || !usuario) throw new Error("Selecciona un colegio y una gestión válidos.");
    function comprobar() {
      if (JSON.stringify(inicio) !== JSON.stringify(ambito())) {
        throw new Error("Cambió la sesión, el colegio o la gestión.");
      }
    }
    return async (clave, fn) => {
      comprobar();
      const valor = await cache.fetchQuery({
        queryKey: ["direccion", ...inicio, ...clave],
        queryFn: fn, ...(forzar ? { staleTime: 0 } : {})
      });
      comprobar();
      return valor;
    };
  }
  function leerAsistencia(leer, id) {
    if (!trimestres.includes(id)) throw new Error("Elige un trimestre válido.");
    return leer(["asistencia", id], () => asistencia(id));
  }
  async function trimestre(leer, preferido, curso = "") {
    if (!curso && trimestres.includes(preferido)) return preferido;
    const conteos = await leer(["conteos", curso], async () => Object.fromEntries(
      await Promise.all(trimestres.map(async (id) => [id, await contar(id, curso)]))
    ));
    return elegirTrimestreDireccion(conteos, preferido);
  }
  return {
    limpiar() { cache.clear(); },
    async estudiantes(forzar = false) {
      return sesion(forzar)(["alumnos"], alumnos);
    },
    async asistenciaInicial(preferido = "") {
      const leer = sesion(false);
      let trimesterId = preferido;
      if (!trimestres.includes(trimesterId)) {
        // Solo al entrar sin trimestre conocido necesitamos averiguarlo.
        const [actuales, ultimos] = await Promise.all([hoy(), recientes(1)]);
        const totales = { t1: 0, t2: 0, t3: 0 };
        for (const registro of actuales) {
          const id = registro.trimestreId || "t1";
          if (trimestres.includes(id)) totales[id]++;
        }
        trimesterId = actuales.length ? elegirTrimestreDireccion(totales) : ultimos[0]?.trimestreId || "t2";
      }
      return { trimesterId, records: await leerAsistencia(leer, trimesterId) };
    },
    async asistenciaTrimestre(id, forzar = false) {
      return leerAsistencia(sesion(forzar), id);
    },
    async trimestreCurso(curso, preferido) {
      if (!curso) throw new Error("Falta el curso para el informe.");
      return trimestre(sesion(true), preferido, curso);
    },
    async resumen(preferido = "", forzar = false) {
      const leer = sesion(forzar);
      const [students, periodo] = await Promise.all([
        leer(["alumnos"], alumnos),
        trimestre(leer, preferido).then(async (trimesterId) => {
          const [activities, grades, attendance] = await Promise.all([
            leer(["actividades", trimesterId], () => actividades(trimesterId)),
            leer(["notas", trimesterId], () => notas(trimesterId)),
            leerAsistencia(leer, trimesterId)
          ]);
          return { trimesterId, activities, grades, attendance };
        })
      ]);
      return { students, ...periodo };
    }
  };
}
