# Servicios de acceso e informes

Proyecto de destino `sistema-escolar-1415f`. La interfaz usa Firestore, Firebase Authentication y cinco funciones invocables en `us-central1`. La propiedad `databaseURL` de la configuración web no cambia la base de datos usada por los módulos.

## Configurar Firebase en Windows

1. Abre **Configurar-Firebase.cmd** desde la raíz de la copia local con Node.js 22 o posterior. Autoriza la sesión de Google del propietario en la ventana de Firebase CLI. Este asistente usa la versión 15.29.0 de Firebase CLI y sus adaptadores internos. Si falta, la instala en `.firebase/herramientas` dentro del proyecto.
2. Comprueba el destino `sistema-escolar-1415f`. Si falta la base de Firestore predeterminada, elige una de las ubicaciones disponibles escribiendo su identificador. La ubicación queda fija. El asistente conserva una copia de las reglas existentes en la carpeta local `.firebase`, publica las reglas de V2, comprueba su contenido y envía los índices. Activa correo y contraseña y añade `sxmmy123.github.io` a los dominios autorizados.
3. Comprueba el correo del gestor. Si no hay un correo local en `.firebase/administrador.txt`, el asistente lo pedirá. Ese archivo es opcional y solo contiene el correo. Si hay accesos existentes, revisa el recuento. **REINICIAR elimina todas las cuentas anteriores de Firebase Authentication del proyecto y sus permisos de V2**. Pulsa Intro para conservar las cuentas y salir después de la configuración de servicios. Si no hay cuentas, se prepara el primer gestor directamente.
4. Elige una contraseña privada para el sistema y repítela en la terminal. No uses tu contraseña de Google. Antes de retirar accesos anteriores, el asistente comprueba el inicio de sesión y la lectura del listado de colegios con los permisos del nuevo gestor. Espera la confirmación y abre [el ingreso](https://sxmmy123.github.io/Sistema-Escolar-V2/ingreso.html).

El asistente ejecuta operaciones en el proyecto real, sin cambiar el plan de facturación. La publicación de Cloud Functions para usuarios por alias, recuperación e IA se realiza por separado. Para comprobar el proyecto y las reglas sin modificar nada, con sesión vigente y dependencias instaladas ejecuta `node scripts/configurar-firebase.mjs --verificar`.

## Reiniciar los accesos

**Este procedimiento elimina todas las cuentas de Authentication del proyecto, incluso si fueron creadas fuera del portal.** Hazlo una sola vez al preparar el sistema. Si necesitas conservar las cuentas, usa el apartado de alta inicial.

1. Comprueba que el proyecto sea [sistema-escolar-1415f](https://console.firebase.google.com/project/sistema-escolar-1415f/overview), habilita correo y contraseña en Authentication y crea la base de Firestore predeterminada. Publica las reglas e índices de este repositorio según la sección de configuración del servidor. Evita que haya usuarios trabajando durante el reinicio.
2. Con Node.js 22 o posterior, abre `Configurar-Administrador.cmd` desde la carpeta del proyecto en Windows. En otros sistemas ejecuta `npm ci --prefix functions` y `node scripts/reiniciar-accesos.mjs --interactivo`.
3. Indica el correo del administrador. Usa credenciales de aplicación autorizadas para administrar Authentication y Firestore o indica la ruta de un JSON privado de Firebase Admin de este proyecto. Guarda el archivo fuera del repositorio. Nunca pegues su contenido en el portal, en un chat ni en GitHub.
4. Comprueba el recuento de cuentas de la simulación. Pulsa Intro para cancelar o escribe **REINICIAR** para continuar. Escribe dos veces una contraseña privada. No se muestra en pantalla. El proveedor de Firebase puede exigir una longitud o complejidad mínima.
5. Espera el mensaje **Comprobado un solo administrador activo**. Inicia sesión desde el portal con el correo en **Usuario**. El gestor verá **Mis colegios** y podrá crear su primera unidad educativa.

La herramienta crea un UID nuevo, comprueba el ingreso con Firebase y verifica el permiso de plataforma antes de retirar el resto de cuentas. Elimina los documentos de plataforma, perfiles e índices de acceso anteriores. Desvincula las cuentas de las fichas estudiantiles. Conserva colegios, matrículas, asistencia, calificaciones e historial académico. Los docentes necesitan nuevas cuentas y asignaciones. No hay una restauración automática después de eliminar las cuentas.

La operación se ejecuta por lotes. Si se interrumpe, revisa los cambios en Authentication y Firestore antes de volver a ejecutar la simulación. Si queda un bloqueo en `mantenimiento/reiniciar_accesos`, comprueba que ya no haya un proceso en curso antes de retirarlo. No se publica ninguna función de borrado en la web.

## Alta inicial

1. Habilita el proveedor de correo y contraseña en Authentication y crea una cuenta independiente para gestionar los colegios.
2. Crea la base Firestore predeterminada y publica las reglas e índices de la raíz.
3. En Firestore crea `plataforma/{uid}` con el campo booleano `activo` en `true`. Usa el UID de esa cuenta de Authentication. Para este primer gestor el documento de plataforma basta.
4. Inicia sesión con el correo de plataforma, crea el colegio y selecciona la gestión. Crea las cuentas del personal desde el sistema.

Como alternativa al paso 3, el propietario puede ejecutar la utilidad local en la raíz. Necesita permisos de administrador y la variable `GOOGLE_APPLICATION_CREDENTIALS` con la ruta de un archivo de credenciales del proyecto, fuera del repositorio. Reemplaza los valores de ejemplo por los datos de Authentication.

```powershell
npm ci --prefix functions
node functions/alta-plataforma.mjs --uid UID --email CORREO
node functions/alta-plataforma.mjs --uid UID --email CORREO --apply
```

La primera ejecución comprueba los datos. La segunda crea el documento y se detiene si ya existe otro gestor, si el correo no corresponde al UID o si la cuenta pertenece a un colegio. El script no crea contraseñas ni actualiza usuarios de Authentication.

## Cuentas de colegio

Cada cuenta de personal o de alumno se asocia a un solo colegio. Un estudiante puede tener matrícula sin cuenta. La aplicación registra la vinculación al crear el acceso. Si preparas un administrador escolar manualmente, utiliza una cuenta propia habilitada en Authentication y crea los siguientes documentos.

| Ruta | Campos mínimos recomendados |
| --- | --- |
| `vinculaciones/{uid}` | `colegioId` con el identificador exacto del colegio |
| `colegios/{colegioId}/usuarios/{uid}` | `activo` booleano verdadero, `rol` con valor `admin`, `nombre`, `usuario`, `authEmail` y `passwordChangeRequired` booleano verdadero para una clave temporal |
| `colegios/{colegioId}/indice_accesos/{alias}` | `uid` y `authEmail` para ingresar por alias en minúsculas y sin espacios |
| `alias_acceso/{alias}` | `uid` y `colegioId` de la cuenta. El navegador no puede leer este índice ni sobrescribir el registro de otro colegio. |

El portal registra la reserva global al crear accesos. Si conservas cuentas antiguas, comprueba que no haya alias repetidos y añade las reservas que falten antes de usar el ingreso por usuario o carnet. El ingreso por correo va directamente a Firebase Authentication y requiere un permiso de plataforma o una vinculación válida con el colegio.

El vínculo global no concede permisos. La contraseña de cada usuario reside en Authentication. Al usuario escolar le corresponde un perfil local activo. Un administrador no puede restablecer la clave de un estudiante que tenga un UID asociado a otro colegio, aunque duplique su perfil. Los contadores de acceso globales de `limites_acceso` almacenan identificadores hash. Las operaciones de notas e informes se consultan dentro de la gestión del colegio.

## Configuración del servidor

Ejecuta desde la raíz del proyecto. Para producción configura la facturación requerida por Cloud Functions antes de publicar. Verifica el proyecto y el presupuesto con su responsable.

```powershell
npm ci --prefix functions
firebase functions:secrets:set GEMINI_API_KEY --project sistema-escolar-1415f
firebase deploy --only "firestore:rules,firestore:indexes" --project sistema-escolar-1415f
firebase deploy --only "functions:informes-inicial" --project sistema-escolar-1415f
```

Al publicar, elige un modelo habilitado para la clave en el parámetro `GEMINI_MODEL`. La clave web de Firebase ya está configurada en `SCHOOL_WEB_API_KEY`. El secreto de Gemini permanece en el servidor. Configura el dominio de Pages como autorizado en Authentication y la URL de acción de restablecimiento como la ruta publicada de `restablecer.html`.

Para el servidor local, configura `GOOGLE_APPLICATION_CREDENTIALS`, `GEMINI_API_KEY` y `GEMINI_MODEL` en el entorno local de desarrollo. La aplicación de desarrollo puede operar sobre datos reales si se conecta a ese proyecto. Las pruebas de seguridad de la raíz usan el proyecto de demostración de los emuladores.

## Contrato de llamadas

| Operación | Datos que delimitan el acceso |
| --- | --- |
| `accesoEscolar` con acción `ingresar` | Usuario o carnet y contraseña. El servidor comprueba el índice privado, el perfil y la vinculación del UID. |
| `accesoEscolar` con acción `recuperar` | Usuario, carnet o correo. Se usa el correo asociado a la cuenta activa. Los alias con dominio interno no reciben correos. |
| `accesoEscolar` con acción `restablecer` | El servidor comprueba el código de Firebase y obtiene el colegio del UID verificado. Funciona desde otro dispositivo. |
| `cambiarClaveTemporal` | `colegioId`, sesión del titular, clave actual y nueva. |
| `restablecerClaveAlumno` | `colegioId`, administrador autenticado recientemente, ID del alumno, UID esperado y nueva clave temporal. |
| `generarCriteriosInicial` | `colegioId`, docente, gestión, curso, trimestre y actividad o borrador. |
| `generarInformeInicial` | `colegioId`, docente, gestión, curso, trimestre y alumno matriculado. |

La consulta de registros para Gemini se limita al alumno, curso, trimestre y docente. En multigrado se conserva el curso de matrícula de cada estudiante. Evita escribir datos identificativos en las observaciones que se envían al modelo. El docente debe revisar el borrador antes de aprobarlo.
