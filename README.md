# Sistema Escolar V2

Portal en español para administrar varios colegios y sus gestiones. Cada colegio conserva sus matrículas, usuarios, instrumentos de evaluación, horarios, comunicados, auditoría y seguimiento.

## Primer inicio

En Windows puedes abrir **Configurar-Firebase.cmd** con Node.js 22 o posterior para preparar el acceso del administrador. [Consulta el alcance del asistente](functions/README.md#configurar-firebase-en-windows) antes de ejecutarlo. Si existen cuentas, el reinicio completo requiere una confirmación independiente.

Para la configuración manual y los módulos adicionales, sigue estos pasos.

1. Instala Node 22.15 o posterior, Git, Firebase CLI y Java 21 para los emuladores. Desde la carpeta del código ejecuta `npm ci` y `npm ci --prefix functions`.
2. En el [proyecto de Firebase](https://console.firebase.google.com/project/sistema-escolar-1415f/overview) habilita Authentication con correo y contraseña y crea la base de Firestore predeterminada. El cliente usa Firestore. La URL de Realtime Database se conserva en la configuración.
3. Revisa [las instrucciones de servidor](functions/README.md). Activa las reglas y los índices en el proyecto correcto. Comprueba el plan de facturación antes de desplegar Cloud Functions y guarda GEMINI_API_KEY en Secrets. La configuración pública del cliente por sí sola no da acceso para desplegar.
4. Para [reiniciar las cuentas y crear un solo administrador](functions/README.md#reiniciar-los-accesos), usa la utilidad de mantenimiento de Windows. Si necesitas conservar las cuentas, sigue el alta inicial de la misma guía. El primer usuario que entra nunca recibe permisos automáticamente.
5. Escribe el correo del gestor en **Usuario** y su contraseña. Se abrirá **Mis colegios**. Crea un colegio, revisa el código interno generado, carga el escudo y ajusta las horas del nivel. **Guardar y abrir** y **Abrir** entran directamente a la gestión actual de Bolivia. Al comenzar un año, el primer ingreso con conexión a un colegio configurado abre la nueva gestión. Se conservan las cuentas, las fichas de alumnos, la identidad y los horarios de periodos del colegio. Las matrículas, asignaciones, clases, asistencias y calificaciones de años anteriores se conservan por separado.

   En **Mis colegios**, solo el administrador general tiene el botón **Historial** (reloj con flecha) en cada colegio. Al elegir un año cerrado se consulta su resumen y se pueden descargar informes y boletines sin cambiar la gestión. Los nombres y el escudo corresponden a los perfiles actuales. El archivo requiere conexión y solo se consulta a pedido.
6. En **Mis colegios**, usa **Añadir administrador** para delegar un solo colegio. Cada persona ingresa desde el mismo enlace con su usuario, carnet o correo y contraseña. Los nombres de usuario y carnets de acceso son únicos en la plataforma. El sistema busca el colegio asignado al UID autenticado.
7. En la ficha del colegio abre Administración y registra alumnos, docentes, director y horarios. En **Registrar**, la opción predeterminada es **Solo matricular**, tanto para un alumno como para filas pegadas desde Excel. Con **Matricular y crear usuarios**, primero guardas la matrícula y luego confirmas qué alumnos de esa carga recibirán acceso. Descarga las credenciales privadas antes de cerrar. También puedes crear cuentas más adelante en **Alumnos → Crear accesos**.

### Reinscripción y consultas

La matrícula es manual en cada gestión. El administrador elige el curso, escribe o pega nombre y CI y confirma. Cuando hay una ficha coincidente de un año previo en ese colegio, la tabla y el listado muestran **Alumno antiguo**. Se conserva el acceso existente. La etiqueta no determina si aprobó, repitió o cambió de nivel.

Las altas nuevas guardan `primeraGestionId` en la ficha y `alumnoAntiguo` en la matrícula anual. Para las fichas de V2 anteriores a este cambio se usa la fecha de alta del servidor en hora de Bolivia. Si tampoco existe una fecha válida, la primera matrícula comprobable será la referencia. El administrador local no necesita leer años cerrados.

La búsqueda consulta por CI y nombre en grupos de hasta 15 filas. La numeración por curso se guarda en `configuracion/sistema.numeracionMatriculas` junto a la revisión de la carga. Si el año o la revisión no coinciden, se consulta el curso elegido, incluyendo retirados. Toda herramienta externa que cambie matrículas debe incrementar `revisionAlumnos` en la misma operación para invalidar la numeración. Las consultas de Dirección pueden reutilizar los datos del trimestre durante 60 segundos en la misma sesión. El botón de actualizar permite solicitar datos recientes.

## Operación

- Primaria mantiene la planilla de evaluación, regularización, autoevaluación, asistencia y boletines. En móvil se puede alternar entre resumen por alumno y planilla completa. Al editar se usa la planilla original.
- Inicial y Preinicial conservan la evaluación cualitativa y los borradores de Gemini con revisión docente. Multigrado solo agrupa el trabajo cuando el colegio lo autoriza y una misma docente tiene ambos cursos. Los informes siguen separados. Cambiar esta opción no traslada las matrículas ni combina registros previos. Revisa las asignaciones si cambias la modalidad con una gestión iniciada.
- Las franjas horarias se configuran por colegio y nivel. Los recreos, el orden y la cantidad de periodos son fijos. Los horarios de las clases se asignan por gestión.
- La PWA permite registrar marcas de asistencia sin internet en un dispositivo de confianza con sesión y lista abiertas. Requiere sincronizar al reconectar y resolver posibles conflictos. Las observaciones, la finalización, las notas, el ingreso y la IA requieren conexión. No cierres la sesión antes de verificar los pendientes.
- La cuenta de plataforma puede acceder a todos los colegios. Las cuentas locales de personal y alumnado pertenecen a un solo colegio. Las identidades y contraseñas del sistema anterior no se importan.

## Desarrollo y verificación

```sh
npm ci
npm ci --prefix functions
npm run typecheck
npm test
npm run test:seguridad
npm run test:reinicio
npm run build
npm run preview
```

Usa `npm run dev` para desarrollo. Las rutas locales de acceso e IA requieren las credenciales del servidor descritas en [functions/README.md](functions/README.md). El cliente de desarrollo apunta por defecto al proyecto configurado, así que usa únicamente cuentas de prueba autorizadas. Las pruebas de seguridad emplean un proyecto aislado cuyo nombre comienza por demo-.

La entrada, administración de colegios, gestión y el informe de Dirección están construidos con React y TypeScript. El Button local sigue el patrón shadcn/ui con Radix Slot y Tailwind. Los módulos académicos adaptados continúan en JavaScript para mantener la lógica de registro y los flujos probados. Dirección usa TanStack Query y ECharts con una representación SVG alternativa. La cola de asistencia usa IndexedDB.

## Publicación

En [Sistema-Escolar-V2](https://github.com/Sxmmy123/Sistema-Escolar-V2) configura Settings → Pages → GitHub Actions. El flujo verifica los tests, genera la PWA y publica el frontend en Pages. El despliegue de Firebase es independiente. Autoriza el dominio de Pages y configura el enlace de recuperación con la ruta del repositorio y `restablecer.html`.

Antes de usar expedientes reales, comprueba en Chrome y en un teléfono el acceso de cada rol, las dos modalidades de Inicial, el corte y retorno de internet con una lista de prueba, los boletines de uno a tres trimestres, la impresión con un escudo ancho y otro vertical, las horas editadas y la recuperación de clave. Comprueba la configuración de respaldos en Firebase.

