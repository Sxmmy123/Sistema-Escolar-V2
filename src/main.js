import { createIcons, LogIn } from "lucide";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDocFromServer, onSnapshot } from "./firebase/scope.js";
import "./styles.css";
import "./theme.css";
import "./firebase/client.js";
import { auth, firestore } from "./firebase/client.js";
import { cargarConfiguracion, claveCache, configuracionActual, establecerConfiguracion, gestionActual, observarConfiguracion } from "./services/rutasFirestore.js";
import { gestionDelCalendario } from "./services/fechaEscolar.js";
import { gestionAdministrativaDisponible } from "./services/registroEscolar.js";
import { vincularMenuLateral } from "./ui/menuLateral.js";
import { bindRegistroDocente } from "./ui/gestionDocente.js";
import { setView } from "./ui/dom.js";
import { LoginView, bindLogin } from "./modules/login/LoginView.js";
import { crearCargaPorRol } from "./modules/cargaPorRol.js";
import { homeForRole, resolveUserRole, routeRequiredRole } from "./services/authSession.js";
import { falloTemporal } from "./services/conexion.js";
import { bindAccountSettings } from "./ui/accountSettings.js";
import { initializeTheme, bindThemeButtons } from "./ui/theme.js";
import { montarEstado } from "./offline/estado.js";
import { ADMIN_USER } from "./firebase/config.js";
import { limpiarDatosPrivados } from "./services/cachePrivada.js";
import { claveTemporalView, bindClaveTemporal, mostrarRecordatorioClave } from "./ui/claveTemporal.js";
import { passwordChangeBlocksAccess } from "../functions/password-policy.js";

initializeTheme();
try { limpiarDatosPrivados([localStorage]); } catch { /* Almacenamiento bloqueado. */ }


const modulosPorRol = crearCargaPorRol();

let authReady = false;
let retryVerification = false;
let authRevision = 0;
let activeUser = null;
let activeRole = "";
let passwordChangeRequired = false;
let passwordReminderShown = false;
let renderRevision = 0;
let moduloMontado = null;
let shellBindingsController = null;
let stopConfigurationWatch = null;
let stopAssignmentWatch = null;
let stopProfileWatch = null;
let configurationNeedsReload = false;
const calendarYear = gestionDelCalendario();

const TEACHER_SIDEBAR_COLLAPSE_KEY = "colegio-sidebar-docente-colapsado";

function currentRoute() {
  return (window.location.hash || "#/").replace(/^#/, "") || "/";
}

function loadingView(message = "Verificando sesion...") {
  return `
    <main class="grid min-h-screen place-items-center bg-slate-100 px-4">
      <section class="rounded-3xl bg-white p-8 text-center shadow-soft">
        <div class="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-school-navy"></div>
        <p class="mt-4 font-black text-slate-700">${message}</p>
      </section>
    </main>
  `;
}

function rememberSession(role, user) {
  try {
    sessionStorage.setItem("sesionRol", role);
    sessionStorage.setItem("sesionUsuario", user?.email || "");
    sessionStorage.setItem("sesionUid", user?.uid || "");
  } catch { /* La sesión verificada sigue disponible en memoria. */ }
}

function clearSession() {
  limpiarDatosPrivados();
  retryVerification = false;
  activeUser = null;
  activeRole = "";
  passwordChangeRequired = false;
  passwordReminderShown = false;
}

async function doLogout() {
  ++renderRevision;
  desmontarRol();
  shellBindingsController?.abort();
  await signOut(auth).catch(() => {});
  clearSession();
  if (currentRoute() !== "/") window.location.hash = "#/";
  render();
}

function bindShell() {
  shellBindingsController?.abort();
  shellBindingsController = new AbortController();
  const { signal } = shellBindingsController;
  bindThemeButtons({ signal });
  bindRegistroDocente(signal);
  if (document.querySelector("[data-offline]")) {
    const detenerAvisos = montarEstado();
    if (detenerAvisos) signal.addEventListener("abort", detenerAvisos, { once: true });
  }
  if (activeRole === "admin" && activeUser?.uid === ADMIN_USER.uid) {
    document.querySelectorAll("[data-colegios]").forEach(button=>{
      button.hidden = false;
      button.addEventListener("click",()=>{
        history.replaceState(null,"",location.pathname+"#/colegios");
        location.reload();
      },{signal});
    });
  }
  const sidebar = document.querySelector("[data-sidebar]");
  const close = sidebar ? vincularMenuLateral(sidebar, signal) : undefined;
  const collapseButton = document.querySelector("[data-action='toggle-sidebar-collapse']");

  const syncCollapsedSidebar = (collapsed, persist = false) => {
    document.documentElement.classList.toggle("teacher-sidebar-collapsed", collapsed);
    if (collapseButton) {
      const label = collapsed ? "Expandir menú" : "Contraer menú";
      collapseButton.setAttribute("aria-label", label);
      collapseButton.setAttribute("title", label);
      collapseButton.setAttribute("aria-expanded", String(!collapsed));
    }
    if (persist) {
      try {
        localStorage.setItem(TEACHER_SIDEBAR_COLLAPSE_KEY, collapsed ? "1" : "0");
      } catch {
        // El menu sigue funcionando aunque el navegador bloquee el almacenamiento.
      }
    }
  };

  if (collapseButton) {
    let savedCollapsed = false;
    try {
      savedCollapsed = localStorage.getItem(TEACHER_SIDEBAR_COLLAPSE_KEY) === "1";
    } catch {
      savedCollapsed = false;
    }
    syncCollapsedSidebar(savedCollapsed);
    collapseButton.addEventListener("click", () => {
      syncCollapsedSidebar(!document.documentElement.classList.contains("teacher-sidebar-collapsed"), true);
    }, { signal });
  }

  if (collapseButton) window.addEventListener("storage", (event) => {
    if (event.key === TEACHER_SIDEBAR_COLLAPSE_KEY) syncCollapsedSidebar(event.newValue === "1");
  }, { signal });

  document.querySelectorAll("[data-action='logout']").forEach((button) => {
    button.addEventListener("click", doLogout, { signal });
  });

  bindAccountSettings({ signal, beforeOpen: close });
}

function desmontarRol() {
  moduloMontado?.desmontar?.();
  moduloMontado = null;
  document.body.classList.remove("mobile-sidebar-open");
}

function invalidarGestion() {
  configurationNeedsReload = true;
  stopAssignmentWatch?.();
  stopAssignmentWatch = null;
  stopConfigurationWatch?.();
  stopConfigurationWatch = null;
  establecerConfiguracion({ ...configuracionActual(), gestionHabilitada: false });
}

function afterRender(route, modulo) {
  if (modulo) modulo.actualizarIconos();
  else {
    createIcons({ icons: { LogIn } });
    bindLogin();
  }
  bindShell();
  if (modulo) {
    Promise.resolve(modulo.vincular(route)).catch((error) => console.error("No se pudo cargar la pantalla", error));
    if (passwordChangeRequired && configuracionActual().modoDemostracion === true && !passwordReminderShown) {
      passwordReminderShown = true;
      mostrarRecordatorioClave({ signal: shellBindingsController.signal, logout: doLogout });
    }
  }
}

function redirectTo(route) {
  if (currentRoute() !== route) {
    window.location.hash = `#${route}`;
    return true;
  }
  return false;
}

async function render() {
  const revision = ++renderRevision;
  const sessionRevision = authRevision;
  const route = currentRoute();
  const vistaVigente = () => revision === renderRevision && sessionRevision === authRevision && route === currentRoute();

  try {
    if (!authReady) {
      setView(loadingView());
      return;
    }

    if (retryVerification) {
      setView(`
        <main class="grid min-h-screen place-items-center px-4">
          <section class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-soft">
            <h1 class="text-xl font-semibold">Conexión interrumpida</h1>
            <p role="alert" class="mt-2 text-sm text-slate-600">No pudimos verificar tu acceso. Revisa tu conexión y vuelve a intentarlo.</p>
            <button type="button" data-retry-session class="mt-5 min-h-11 w-full rounded-xl bg-school-navy px-4 text-sm font-semibold text-white">Reintentar</button>
            <button type="button" data-exit class="mt-1 min-h-11 w-full text-sm text-slate-600">Cerrar sesión</button>
          </section>
        </main>
      `);
      document.querySelector("[data-retry-session]")?.addEventListener("click", () => window.location.reload());
      document.querySelector("[data-exit]")?.addEventListener("click", doLogout);
      return;
    }

    if (activeUser && passwordChangeBlocksAccess({ passwordChangeRequired }, configuracionActual())) {
      if (document.querySelector("[data-temporary-password-form]")) return;
      desmontarRol();
      shellBindingsController?.abort();
      shellBindingsController = new AbortController();
      setView(claveTemporalView());
      bindClaveTemporal({ signal: shellBindingsController.signal, logout: doLogout });
      return;
    }

    if (activeUser && calendarYear !== gestionDelCalendario()) {
      if (!configurationNeedsReload) invalidarGestion();
      if (window.navigator?.onLine !== false) {
        // Una recarga completa renueva permisos, suscripciones y cachés sin trasladar pendientes.
        window.location.reload();
        return;
      }
    }

    if (configurationNeedsReload) {
      desmontarRol();
      shellBindingsController?.abort();
      setView(`<main class="mx-auto max-w-lg p-6"><h1 class="text-lg font-semibold">La gestion escolar cambio</h1><p class="mt-3 text-sm text-slate-700">Se necesita conexión para abrir la gestión actual. Los registros pendientes se mantienen en su año original.</p><button data-reload-configuration class="mt-4 rounded-lg bg-school-green px-4 py-2 text-sm text-white">Recargar sistema</button><button data-exit class="ml-3 text-sm text-slate-600">Cerrar sesion</button></main>`);
      document.querySelector("[data-reload-configuration]")?.addEventListener("click", () => window.location.reload());
      document.querySelector("[data-exit]")?.addEventListener("click", doLogout);
      return;
    }

    const requiredRole = routeRequiredRole(route);
    const sessionUser = activeUser;
    const sessionRole = activeRole;

    if (route === "/" && sessionUser && sessionRole) {
      if (redirectTo(homeForRole(sessionRole))) return;
    }

    if (requiredRole && (!sessionUser || !sessionRole)) {
      clearSession();
      if (redirectTo("/")) return;
    }

    if (requiredRole && requiredRole !== sessionRole) {
      if (redirectTo(homeForRole(sessionRole))) return;
    }

    if (requiredRole && !gestionAdministrativaDisponible(configuracionActual())) {
      if (sessionRole === "admin") {
        if (redirectTo("/admin")) return;
      } else {
        desmontarRol();
        shellBindingsController?.abort();
        setView(`<main class="mx-auto max-w-lg p-6"><h1 class="text-lg font-semibold">Gestion escolar pendiente</h1><p class="mt-3 text-sm">La gestión de este año aún no está disponible. Solicita al administrador general que revise el colegio.</p><button data-exit class="mt-4 rounded bg-school-green px-4 py-2 text-sm text-white">Cerrar sesion</button></main>`);
        document.querySelector("[data-exit]")?.addEventListener("click", doLogout);
        return;
      }
    }

    if (!requiredRole) {
      if (route !== "/" && redirectTo(sessionRole ? homeForRole(sessionRole) : "/")) return;
      desmontarRol();
      if (typeof location !== "undefined" && document.getElementById?.("portal")) {
        try { sessionStorage.removeItem("colegio.v2"); } catch { /* Almacenamiento bloqueado. */ }
        location.reload();
        return;
      }
      setView(LoginView());
      afterRender("/");
      return;
    }

    let modulo = modulosPorRol.obtener(sessionRole);
    if (!modulo) {
      desmontarRol();
      shellBindingsController?.abort();
      setView(loadingView("Cargando tu espacio..."));
      modulo = await modulosPorRol.cargar(sessionRole);
    }

    // Una descarga anterior no debe sustituir la pantalla de otra ruta o sesion.
    if (!vistaVigente() || auth.currentUser?.uid !== sessionUser.uid || activeUser?.uid !== sessionUser.uid || activeRole !== sessionRole) return;
    await modulo.preparar?.();
    if (!vistaVigente() || auth.currentUser?.uid !== sessionUser.uid || activeUser?.uid !== sessionUser.uid || activeRole !== sessionRole) return;
    const view = modulo.rutas[route];
    if (!view) {
      redirectTo(homeForRole(sessionRole));
      return;
    }
    if (moduloMontado !== modulo) desmontarRol();
    moduloMontado = modulo;
    setView(view());
    afterRender(route, modulo);
  } catch (error) {
    if (!vistaVigente()) return;
    console.error("No se pudo descargar el modulo", error);
    desmontarRol();
    shellBindingsController?.abort();
    setView(`<main class="mx-auto max-w-lg p-6"><h1 class="text-lg font-semibold">No se pudo cargar esta pantalla</h1><p class="mt-3 text-sm text-slate-700">Comprueba tu conexion y vuelve a intentar. Si el sistema acaba de actualizarse, recarga la pagina.</p><button data-retry-module class="mt-4 rounded-lg bg-school-green px-4 py-2 text-sm text-white">Reintentar</button><button data-reload-module class="ml-3 text-sm text-slate-600">Recargar</button><button data-exit class="ml-3 text-sm text-slate-600">Cerrar sesion</button></main>`);
    document.querySelector("[data-retry-module]")?.addEventListener("click", render);
    document.querySelector("[data-reload-module]")?.addEventListener("click", () => window.location.reload());
    document.querySelector("[data-exit]")?.addEventListener("click", doLogout);
  }
}

onAuthStateChanged(auth, async (user) => {
  if (activeUser?.uid && activeUser.uid !== user?.uid) limpiarDatosPrivados();
  const revision = ++authRevision;
  ++renderRevision;
  desmontarRol();
  shellBindingsController?.abort();
  stopConfigurationWatch?.();
  stopConfigurationWatch = null;
  stopAssignmentWatch?.();
  stopAssignmentWatch = null;
  stopProfileWatch?.();
  stopProfileWatch = null;
  configurationNeedsReload = false;
  authReady = false;
  retryVerification = false;
  activeUser = null;
  activeRole = "";
  passwordChangeRequired = false;
  passwordReminderShown = false;
  setView(loadingView());

  try {
    if (!user) {
      clearSession();
    } else {
      const profileRef = doc(firestore, "usuarios", user.uid);
      const profile = await getDocFromServer(profileRef);
      if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
      const role = await resolveUserRole(user, profile);
      if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
      passwordChangeRequired = profile.data()?.passwordChangeRequired === true;
      await cargarConfiguracion(firestore, {
        uid: user.uid, passwordChangeRequired,
        vigente: () => revision === authRevision && auth.currentUser?.uid === user.uid
      });
      if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
      if (passwordChangeBlocksAccess({ passwordChangeRequired }, configuracionActual())) {
        activeUser = user; activeRole = role;
        return;
      }
      activeUser = user;
      activeRole = role;
      rememberSession(role, user);
      stopProfileWatch = onSnapshot(profileRef, snapshot => {
        if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
        const data = snapshot.data();
        // El administrador general se valida en plataforma y puede no tener perfil local.
        if (user.uid !== ADMIN_USER.uid && (!data || data.activo === false)) {
          doLogout();
          return;
        }
        const pending = data?.passwordChangeRequired === true;
        if (pending !== passwordChangeRequired) {
          passwordChangeRequired = pending;
          if (!pending) return;
          if (passwordChangeBlocksAccess({ passwordChangeRequired }, configuracionActual())) limpiarDatosPrivados();
          if (authReady) render();
        }
      }, error => console.warn("No se pudo actualizar el estado del perfil", error));
      const observarAsignacion = () => {
        if (role !== "docente" || stopAssignmentWatch || !gestionAdministrativaDisponible(configuracionActual())) return;
        let previousAssignment = null;
        stopAssignmentWatch = onSnapshot(doc(firestore, "gestiones", gestionActual(), "asignaciones", user.uid), (snapshot) => {
          if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
          const next = JSON.stringify(snapshot.data() || {});
          if (next === previousAssignment) return;
          const firstSnapshot = previousAssignment === null;
          previousAssignment = next;
          try { sessionStorage.removeItem(claveCache("contexto_modalidad_v2", user.uid)); } catch { /* No hay cache local disponible. */ }
          window.dispatchEvent(new Event("teacher-assignment-changed"));
          // La primera lectura establece la referencia; no es un cambio de asignacion.
          if (!firstSnapshot && authReady) render();
        }, (error) => console.warn("No se pudo actualizar la asignacion docente", error));
      };
      observarAsignacion();
      stopConfigurationWatch = observarConfiguracion(firestore, (next) => {
        if (revision !== authRevision || auth.currentUser?.uid !== user.uid) return;
        next = { ...next, gestionActivaId: next.gestionActivaId || gestionDelCalendario(), versionModelo: Number(next.versionModelo || 0) };
        const previous = configuracionActual();
        if (next.gestionActivaId !== previous.gestionActivaId || next.versionModelo !== previous.versionModelo) {
          invalidarGestion();
          render();
        } else if (next.gestionHabilitada !== previous.gestionHabilitada || next.modoDemostracion !== previous.modoDemostracion) {
          establecerConfiguracion(next);
          observarAsignacion();
          render();
        } else {
          establecerConfiguracion(next);
        }
      }, (error) => {
        if (revision !== authRevision) return;
        console.warn("No se pudo verificar la habilitacion de la gestion", error);
        establecerConfiguracion({ ...configuracionActual(), gestionHabilitada: false });
        render();
      });
    }
  } catch (error) {
    if (revision !== authRevision || auth.currentUser?.uid !== user?.uid) return;
    if (user && !activeUser && falloTemporal(error)) {
      retryVerification = true;
      return;
    }
    console.error("Sesion invalida", error);
    try {
      sessionStorage.setItem("errorV2","No se pudo validar tu acceso al colegio. Comprueba la conexión y tus permisos.");
    } catch { /* Un fallo al guardar el aviso nunca debe impedir el cierre de sesión. */ }
    await signOut(auth).catch(() => {});
    if (revision === authRevision) clearSession();
  } finally {
    if (revision === authRevision && auth.currentUser?.uid === user?.uid) {
      authReady = true;
      render();
    }
  }
});

window.addEventListener("hashchange", render);
window.addEventListener("DOMContentLoaded", render);

// Los navegadores suspenden los temporizadores en segundo plano.
function revisarCalendario() {
  if (activeUser && authReady && calendarYear !== gestionDelCalendario()) render();
}
setInterval(revisarCalendario, 60000);
window.addEventListener("focus", revisarCalendario);
window.addEventListener("pageshow", revisarCalendario);
window.addEventListener("online", revisarCalendario);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) revisarCalendario();
});
