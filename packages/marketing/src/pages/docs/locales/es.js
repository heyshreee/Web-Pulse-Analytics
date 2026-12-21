import { translator } from './translate';
import { API_DOMAIN, TRACKER_URL } from '../../../utils/urls';

// Match complete source strings so reordered sections keep their translations.
// Newly added content falls back to English until its translation is available.
const messages = new Map([
    // Deployment
    ["Cloud or self-hosted?", "¿Cloud o alojamiento propio?"],
    [
        "Compare WebPulse Cloud and Community, install a private instance with Docker Compose, and verify your first page view.",
        "Compara WebPulse Cloud y Community, instala una instancia privada con Docker Compose y comprueba que se registre tu primera página vista.",
    ],
    ["Choose who runs the service", "Elige quién administra el servicio"],
    ["Responsibility", "Responsabilidad"],
    ["Self-hosted Community", "Community con alojamiento propio"],
    ["Operations", "Operaciones"],
    [
        "WebPulse manages updates and infrastructure",
        "WebPulse se encarga de las actualizaciones y la infraestructura",
    ],
    [
        "You manage updates, backups and recovery",
        "Te encargas de las actualizaciones, las copias de seguridad y la recuperación",
    ],
    ["Data", "Datos"],
    [
        "Managed storage with project access controls",
        "Almacenamiento gestionado con controles de acceso por proyecto",
    ],
    ["Your own PostgreSQL volume", "Tu propio volumen de PostgreSQL"],
    ["Accounts", "Cuentas"],
    ["WebPulse accounts and plan limits", "Cuentas de WebPulse y límites del plan"],
    ["Local accounts and instance rate limits", "Cuentas locales y límites de solicitudes por instancia"],
    ["Billing", "Facturación"],
    ["Features depend on your plan", "Las funciones dependen de tu plan"],
    ["No payment provider required", "No necesitas un proveedor de pagos"],
    ["Use Cloud", "Usar Cloud"],
    ["Start with a hosted project.", "Empieza con un proyecto alojado en WebPulse."],
    ["Run Community", "Ejecutar Community"],
    ["Install on a private machine.", "Instala WebPulse en un equipo privado."],
    ["Start with Cloud", "Primeros pasos con Cloud"],
    [
        "Sign in to the hosted dashboard, create a project and verify your website origin. Copy the project’s installation snippet into your site. Open a page and check the dashboard for a visit. Your plan determines your quotas and Beta access.",
        "Inicia sesión en el panel de Cloud, crea un proyecto y verifica el origen de tu sitio web. Copia el fragmento de instalación del proyecto en tu sitio. Abre una página y comprueba que la visita aparezca en el panel. Tu plan determina las cuotas y el acceso a la versión beta.",
    ],
    ["Install the tracker", "Instalar el script de seguimiento"],
    ["Set up your first project.", "Configura tu primer proyecto."],
    ["Compare plans", "Comparar planes"],
    ["Review Cloud limits and features.", "Consulta los límites y las funciones de Cloud."],
    ["Run Community locally", "Ejecutar Community en local"],
    [
        "Install Docker Compose v2. Use the GitHub repository link in the footer to get a WebPulse checkout containing docker-compose.self-host.yml. Reserve local ports 3000, 5173–5175 and 8080. The stack includes PostgreSQL 17, PostgREST and a private gateway.",
        "Instala Docker Compose v2. Usa el enlace al repositorio de GitHub del pie de página para obtener una copia de WebPulse que incluya docker-compose.self-host.yml. Reserva los puertos locales 3000, 5173–5175 y 8080. La instalación incluye PostgreSQL 17, PostgREST y una puerta de enlace privada.",
    ],
    [
        "Create an owner-only `.env` file at the repository root. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.",
        "Crea un archivo `.env` en la raíz del repositorio al que solo pueda acceder su propietario. Configura `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` y `BILLING_HOLD=true`.",
    ],
    [
        "Generate four independent 32-byte hex strings for `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET`. Store them securely.",
        "Genera cuatro cadenas hexadecimales independientes de 32 bytes para `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` y `JWT_SECRET`. Guárdalas en un lugar seguro.",
    ],
    [
        "Set `SELF_HOSTED_ADMIN_EMAIL` and `SELF_HOSTED_ADMIN_PASSWORD` for the first start. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote the password in the file.",
        "Configura `SELF_HOSTED_ADMIN_EMAIL` y `SELF_HOSTED_ADMIN_PASSWORD` para el primer inicio. Usa entre 16 y 72 caracteres ASCII imprimibles sin espacios. Incluye mayúsculas, minúsculas, dígitos y signos de puntuación. Escribe la contraseña entre comillas simples en el archivo.",
    ],
    ["From the repository root", "Desde la raíz del repositorio"],
    [
        "Check that cloudMode and billingEnabled are false. Sign in at `http://localhost:5173` and check database access in Settings. Remove the two administrator variables from the file and shell. Run `wp down` followed by `wp up -d --wait` in the same shell. Keep the volume and verify you can sign in again.",
        "Comprueba que cloudMode y billingEnabled tengan el valor false. Inicia sesión en `http://localhost:5173` y comprueba el acceso a la base de datos en Settings. Elimina las dos variables de administrador del archivo y de la terminal. En esa misma terminal, ejecuta `wp down` y luego `wp up -d --wait`. Conserva el volumen y verifica que puedas volver a iniciar sesión.",
    ],
    [
        "Create a project and authorize a local HTTP test origin. Replace YOUR_TRACKING_ID below and add the snippet on that origin. Open the page and confirm the browser sends the visit to your local API. Check the dashboard for the new visit.",
        "Crea un proyecto y autoriza un origen HTTP local de prueba. Sustituye YOUR_TRACKING_ID en el fragmento siguiente e insértalo en una página de ese origen. Abre la página y confirma que el navegador envíe la visita a tu API local. Busca la nueva visita en el panel.",
    ],
    ["Local HTTP test only", "Solo para pruebas HTTP locales"],
    ["Before public access", "Antes de habilitar el acceso público"],
    [
        "Keep development servers private. Use static frontend builds, your own HTTPS origins and a trusted proxy. Back up PostgreSQL and uploads separately and rehearse recovery. See docs/self-host-mode.md in your checkout for account management and maintenance. Emailed resets require a mail provider.",
        "Mantén privados los servidores de desarrollo. Usa versiones estáticas de la interfaz, tus propios orígenes HTTPS y un proxy de confianza. Haz copias de seguridad por separado de PostgreSQL y de los archivos subidos. Ensaya la recuperación. Para gestionar cuentas y realizar tareas de mantenimiento, consulta docs/self-host-mode.md en tu copia del repositorio. Para restablecer contraseñas por correo necesitas un proveedor de correo electrónico.",
    ],
    ["Test Cloud and Community", "Probar Cloud y Community"],
    [
        "Open `/api/v1/meta` on the API you plan to test. Use separate browser profiles and databases for each installation. Changing the dashboard URL alone cannot switch modes.",
        "Abre `/api/v1/meta` en la API que quieras probar. Usa perfiles de navegador y bases de datos distintos para cada instalación. Cambiar solo la URL del panel no cambia el modo de funcionamiento.",
    ],
    ["Environment", "Entorno"],
    ["What to check", "Qué comprobar"],
    ["Cloud on localhost", "Cloud en localhost"],
    [
        "Run the disposable API with EDITION=cloud. Expect cloudMode=true. Sign in with a local account and compare the plan and limits in V1 with Beta access.",
        "Ejecuta la API temporal de prueba con EDITION=cloud. Comprueba que devuelva cloudMode=true. Inicia sesión con una cuenta local y compara el plan y los límites de V1 con el acceso a la versión beta.",
    ],
    ["Community on localhost", "Community en localhost"],
    [
        "Start the private stack above after freeing the local ports. Expect cloudMode=false and billingEnabled=false. Check instance settings and confirm a project survives a restart with the same volume.",
        "Libera los puertos locales e inicia los servicios privados descritos arriba. Comprueba que la respuesta incluya cloudMode=false y billingEnabled=false. Revisa la configuración de la instancia y confirma que el proyecto siga disponible tras reiniciar con el mismo volumen.",
    ],
    ["Hosted Cloud", "Cloud alojado en WebPulse"],
    [
        "Use an existing account. Open a project and compare usage and access with your plan. Leave checkout and project settings unchanged.",
        "Usa una cuenta existente. Abre un proyecto y compara el consumo y los permisos con tu plan. Deja el proceso de pago y la configuración del proyecto sin cambios.",
    ],
    ["Your Community host", "Tu servidor de Community"],
    [
        "Use your own HTTPS dashboard and API. Verify the tracker sends events only to your API. Check recovery from a backup on an isolated machine.",
        "Usa tu propio panel y tu API mediante HTTPS. Verifica que el script de seguimiento envíe eventos únicamente a tu API. Prueba la recuperación a partir de una copia de seguridad en un equipo aislado.",
    ],
    [
        "For a local tracking check, use a fresh project and open one permitted test page. Check the request destination in the Network panel and look for the page in the dashboard. Keep payment tests in a separate Cloud sandbox using Razorpay Test Mode. See docs/manual-testing.md in the repository for the full checklist.",
        "Para comprobar el seguimiento local, usa un proyecto nuevo y abre una página de prueba autorizada. Revisa el destino de la solicitud en el panel Red del navegador y busca la página en el panel de WebPulse. Haz las pruebas de pago en un entorno de Cloud independiente con Razorpay en modo de prueba. Consulta la lista completa en docs/manual-testing.md en el repositorio.",
    ],

    // Getting started
    ["Getting Started", "Primeros pasos"],
    [
        "Set up WebPulse tracking and see your first analytics in minutes.",
        "Configura el seguimiento de WebPulse y consulta tus primeras estadísticas en minutos.",
    ],
    ["Introduction", "Introducción"],
    [
        "WebPulse collects website activity — page views and custom events — and makes it available through a real-time dashboard and a small REST API. Everything is tied to a project: a project owns its tracking configuration, its analytics data, and a `tracking ID` used by the tracker and the API.",
        "WebPulse registra las páginas vistas y los eventos personalizados de tu sitio web. Puedes consultar esta actividad en un panel en tiempo real y mediante una API REST sencilla. Cada proyecto tiene su propia configuración de seguimiento, sus datos analíticos y un `ID de seguimiento` que usan el script y la API.",
    ],
    [
        "This guide covers the core workflow: create a project, add tracking, send events, and view analytics.",
        "En esta guía aprenderás a crear un proyecto, instalar el script de seguimiento, enviar eventos y consultar las estadísticas.",
    ],
    ["Quick Start", "Inicio rápido"],
    ["Create a project", "Crea un proyecto"],
    [
        "Sign in to your WebPulse console and create a project. WebPulse generates a tracking ID for that project, which you will use to configure tracking and authenticate public API requests.",
        "Inicia sesión en la consola de WebPulse y crea un proyecto. WebPulse genera un ID de seguimiento para el proyecto. Lo usarás para configurar el seguimiento y autenticar las solicitudes a la API pública.",
    ],
    ["Add the tracker to your website", "Añade el script de seguimiento a tu sitio"],
    [
        "Add the tracking script and initialize it with your tracking ID.",
        "Inserta el script de seguimiento e inicialízalo con tu ID de seguimiento.",
    ],
    ["Open your dashboard", "Abre el panel"],
    [
        "Once events arrive, your project overview in the console shows real-time visitors, page views, referrers, devices, and top pages.",
        "Cuando empiecen a llegar eventos, el resumen del proyecto en la consola mostrará los visitantes en tiempo real, las páginas vistas, los sitios de referencia, los dispositivos y las páginas más visitadas.",
    ],
    ["Query analytics by API (optional)", "Consulta las estadísticas mediante la API (opcional)"],
    [
        "Retrieve view counts directly from your backend.",
        "Obtén el número de páginas vistas directamente desde tu servidor.",
    ],
    ["Deployed domain", "Dominio de la instalación"],
    [
        `Replace ${API_DOMAIN} with the API domain your deployment actually uses before pointing production traffic at it.`,
        `Sustituye ${API_DOMAIN} por el dominio de la API de tu instalación antes de dirigir allí el tráfico de producción.`,
    ],
    ["Concepts", "Conceptos"],
    [
        "`Tracking ID` — a public identifier for your project. The tracking script and the public API use it (as the `x-api-key` header) to attribute events to a project.",
        "`ID de seguimiento` — Identificador público del proyecto. El script y la API pública lo usan para asignar los eventos al proyecto. En la API se envía en la cabecera `x-api-key`.",
    ],
    [
        "`Events` — the unit of tracking. A page view (`page_view`) is the default; you can also send custom events.",
        "`Eventos` — Unidad básica de seguimiento. El evento predeterminado es una página vista (`page_view`). También puedes enviar eventos personalizados.",
    ],
    [
        "`Sessions` — visitors are grouped into sessions so activity can be understood as visits, not an undifferentiated stream of events.",
        "`Sesiones` — Agrupan la actividad de cada visitante para que puedas analizarla por visitas.",
    ],
    [
        "`Allowed origins` — restrict browser-based tracking to domains you approve in your project settings.",
        "`Orígenes permitidos` — Limitan el seguimiento desde el navegador a los dominios que autorices en la configuración del proyecto.",
    ],
    [
        "`Console credentials` — protected project and account credentials for authenticated (server-side) requests. Never ship these to the browser.",
        "`Credenciales de la consola` — Credenciales protegidas de la cuenta y el proyecto para las solicitudes autenticadas desde el servidor. Nunca las envíes al navegador.",
    ],

    // Tracking
    ["Tracking", "Seguimiento"],
    [
        "Collect page views and custom events from your website.",
        "Registra las páginas vistas y los eventos personalizados de tu sitio web.",
    ],
    ["Installation", "Instalación"],
    [
        "Add the WebPulse tracker to your page with a single script tag and configure it with your tracking ID:",
        "Añade el script de seguimiento de WebPulse a tu página con una sola etiqueta de script y configúralo con tu ID de seguimiento.",
    ],
    ["Tracking snippet", "Fragmento de seguimiento"],
    [
        "Place the snippet on every page you want to track. The tracker is a small standalone function with no dependencies; it sends events with `navigator.sendBeacon` when available and falls back to `fetch` with `keepalive`.",
        "Inserta el fragmento en cada página que quieras medir. El script es una función pequeña y autónoma sin dependencias. Envía eventos con `navigator.sendBeacon` si está disponible. En caso contrario, usa `fetch` con `keepalive`.",
    ],
    ["Served from your API", "Desde tu API"],
    [
        `The tracking script is served at ${TRACKER_URL}. Replace the domain with the one your deployment actually uses.`,
        `El script de seguimiento se sirve desde ${TRACKER_URL}. Sustituye el dominio por el que usa tu instalación.`,
    ],
    ["Tracking ID", "ID de seguimiento"],
    [
        "Every project has a tracking ID shown in the project settings. It identifies the project whenever events are sent.",
        "Cada proyecto tiene un ID de seguimiento que aparece en su configuración. Este ID identifica el proyecto al enviar eventos.",
    ],
    [
        "The tracking ID is **public**: it travels in the browser and in API request headers. Treat it as an identifier, never a secret. Requests made with it are still subject to your plan usage limits and, for browser tracking, allowed-origin checks.",
        "El ID de seguimiento es **público**. Se transmite en el navegador y en las cabeceras de las solicitudes a la API. Trátalo como un identificador y nunca como un secreto. Las solicitudes que lo usan están sujetas a los límites de tu plan y, en el navegador, a la comprobación de orígenes permitidos.",
    ],
    ["Tracker: passed to `tracker('init', ...)`.", "El script lo recibe mediante `tracker('init', ...)`."],
    ["REST API: sent as the `x-api-key` header.", "La API REST lo recibe en la cabecera `x-api-key`."],
    [
        "Legacy endpoints: embedded in the URL path (`/track/:trackingId`).",
        "Las rutas antiguas lo incluyen en la URL (`/track/:trackingId`).",
    ],
    ["Page Views", "Páginas vistas"],
    [
        "`tracker('track', 'page_view')` records a page view. The tracker automatically attaches the page URL, the referring document, and the visitor's user agent.",
        "`tracker('track', 'page_view')` registra una página vista. El script adjunta automáticamente la URL de la página, el documento de referencia y el agente de usuario del visitante.",
    ],
    ["`url` — the page's current URL.", "`url` — URL actual de la página."],
    ["`referrer` — the referring document, if any.", "`referrer` — Documento de referencia, si lo hay."],
    [
        "`userAgent` — the visitor's browser user agent.",
        "`userAgent` — Agente de usuario del navegador del visitante.",
    ],
    [
        "The view is counted against your monthly view allowance and appears in your project analytics. WebPulse filters known bots and de-duplicates rapid repeat hits on the same visitor key.",
        "La página vista cuenta para tu cuota mensual y aparece en las estadísticas del proyecto. WebPulse filtra los bots conocidos y elimina las solicitudes duplicadas que llegan en poco tiempo con la misma clave de visitante.",
    ],
    ["Sessions", "Sesiones"],
    [
        "WebPulse groups visitor activity into sessions so you can reason about visits rather than an undifferentiated event stream. Sessions are derived server-side from the visitor key produced for a request (based on the visitor's IP, user agent, and your project).",
        "WebPulse agrupa la actividad en sesiones para que puedas analizar las visitas. El servidor determina la sesión a partir de la clave de visitante que genera para cada solicitud según la IP del visitante, el agente de usuario y el proyecto.",
    ],
    [
        "Sessions appear throughout the console: live visitors, project activity, and the analytics overview. Repeated activity from the same visitor refreshes their session instead of creating a new one.",
        "Las sesiones aparecen en varias vistas de la consola, como los visitantes en tiempo real, la actividad del proyecto y el resumen de estadísticas. La actividad posterior del mismo visitante actualiza su sesión sin crear otra.",
    ],

    // Custom events
    ["Custom Events", "Eventos personalizados"],
    ["Send events beyond page views.", "Envía otros eventos además de páginas vistas."],
    [
        "Besides page views, the tracker can send any named event:",
        "Además de las páginas vistas, el script puede enviar cualquier evento al que le asignes un nombre.",
    ],
    [
        "Pass extra data as a third argument; the tracker merges it into the payload sent to the API:",
        "Pasa datos adicionales como tercer argumento. El script los incorpora al contenido que envía a la API.",
    ],
    ["Stored fields", "Campos almacenados"],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and any additional fields are accepted on the wire but are not stored today.",
        "Solo se guardan `url`, `referrer` y `title`. La API acepta el nombre del evento y otros campos, pero actualmente no los almacena.",
    ],
    [
        "Custom events follow the same path as page views: they are subject to bot filtering, duplicate protection, and your monthly usage limits.",
        "Los eventos personalizados siguen el mismo proceso que las páginas vistas. Se aplican el filtrado de bots, la protección contra duplicados y los límites de uso mensuales.",
    ],

    // API reference
    ["API Reference", "Referencia de la API"],
    [
        "Send events and retrieve analytics programmatically.",
        "Envía eventos y consulta estadísticas desde tu aplicación.",
    ],
    ["Overview", "Resumen"],
    [
        `The WebPulse API is a REST API served under the \`/api/v1\` prefix. The base URL is \`${API_DOMAIN}\` — replace it with the API domain your deployment uses before pointing production traffic at it.`,
        `La API REST de WebPulse usa el prefijo \`/api/v1\`. La URL base es \`${API_DOMAIN}\`. Sustitúyela por el dominio de la API de tu instalación antes de dirigir allí el tráfico de producción.`,
    ],
    [
        "There is no public WebSocket API at this time. Real-time updates are consumed through the WebPulse console.",
        "Actualmente no hay una API pública de WebSocket. Las actualizaciones en tiempo real se consultan desde la consola de WebPulse.",
    ],
    ["Two access levels exist:", "Hay dos niveles de acceso."],
    [
        "`Public (tracking ID)` — the tracker and public endpoints authenticate with your project's tracking ID. Safe to send from the browser.",
        "`Público (ID de seguimiento)` — El script y los puntos de acceso públicos se autentican con el ID de seguimiento del proyecto. Puedes enviarlo desde el navegador.",
    ],
    [
        "`Console session (protected)` — project and account endpoints require a signed-in console session. These back the dashboard and should not be called from client-side code in your applications.",
        "`Sesión de consola (protegida)` — Las operaciones sobre proyectos y cuentas requieren una sesión iniciada en la consola. Son las que usa el panel. Evita llamarlas desde el código de tus aplicaciones que se ejecuta en el navegador.",
    ],
    ["Endpoints", "Puntos de acceso"],
    ["Public endpoints:", "Puntos de acceso públicos"],
    ["Method", "Método"],
    ["Path", "Ruta"],
    ["Auth", "Autenticación"],
    ["Description", "Descripción"],
    ["Send a page view or custom event", "Enviar una página vista o un evento personalizado"],
    ["Tracking script", "Script de seguimiento"],
    ["path ID (legacy)", "ID en la ruta (versión anterior)"],
    ["Send an event with the ID in the URL", "Enviar un evento con el ID en la URL"],
    ["View count for a project", "Número de páginas vistas del proyecto"],
    ["View count, optionally filtered by URL", "Número de páginas vistas, con filtro opcional por URL"],
    ["Legacy vs standard", "Rutas antiguas y estándar"],
    [
        "New integrations should use the standard endpoints (`POST /track/events`, `GET /analytics/count`). The path-based `/track/:trackingId` endpoints exist for compatibility.",
        "Usa los puntos de acceso estándar (`POST /track/events`, `GET /analytics/count`) en las integraciones nuevas. Las rutas `/track/:trackingId` se mantienen por compatibilidad.",
    ],
    [
        "Authenticated console endpoints (used by the WebPulse dashboard):",
        "Puntos de acceso autenticados de la consola que usa el panel de WebPulse",
    ],
    ["Dashboard overview stats", "Resumen de estadísticas del panel"],
    ["Project overview stats", "Resumen de estadísticas del proyecto"],
    ["Detailed traffic stats", "Estadísticas detalladas de tráfico"],
    ["Top pages", "Páginas más visitadas"],
    ["Recent project activity", "Actividad reciente del proyecto"],
    ["Errors", "Errores"],
    ["Errors use a consistent shape:", "Todos los errores siguen el mismo formato."],
    ["Error response", "Respuesta de error"],
    [
        "`code` is a machine-readable error code when available:",
        "Cuando está disponible, el campo `code` contiene un código de error que puede interpretar tu aplicación.",
    ],
    ["Status", "Estado"],
    ["Code", "Código"],
    ["Meaning", "Significado"],
    ["Malformed request or invalid parameters", "Solicitud mal formada o parámetros no válidos"],
    ["Missing or invalid authentication", "Falta la autenticación o no es válida"],
    ["Tracking ID not recognized", "ID de seguimiento desconocido"],
    ["Project disabled or origin not allowed", "Proyecto deshabilitado u origen no permitido"],
    ["Plan usage limit reached", "Se ha alcanzado el límite de uso del plan"],
    ["Route, project, or resource not found", "No se encontró la ruta, el proyecto o el recurso"],
    ["Too many requests (rate limit)", "Demasiadas solicitudes en un intervalo de tiempo"],
    [
        "Tracking endpoints return `{ \"success\": true }` on success; see the Track Events and Analytics references for their response bodies.",
        "Cuando la operación se completa correctamente, los puntos de acceso de seguimiento devuelven `{ \"success\": true }`. Consulta las referencias de las API de eventos y estadísticas para ver el contenido de sus respuestas.",
    ],

    // Authentication
    ["API Authentication", "Autenticación de la API"],
    [
        "Public tracking IDs versus protected console sessions.",
        "Diferencias entre los ID de seguimiento públicos y las sesiones protegidas de la consola.",
    ],
    ["Tracking ID (public)", "ID de seguimiento (público)"],
    [
        "Public tracking endpoints authenticate with your project tracking ID in the `x-api-key` header:",
        "Para autenticar una solicitud a los puntos de acceso públicos de seguimiento, incluye el ID de seguimiento del proyecto en la cabecera `x-api-key`.",
    ],
    ["Header example", "Ejemplo de cabecera"],
    [
        "The tracking ID is public by design — it identifies your project in the browser. Use the same ID for every public call; the rate limiter and your plan usage limits still apply.",
        "El ID de seguimiento es público por diseño e identifica el proyecto en el navegador. Usa el mismo ID en todas las llamadas públicas. Se siguen aplicando los límites de frecuencia y de uso del plan.",
    ],
    ["Console session (protected)", "Sesión de consola (protegida)"],
    [
        "Endpoints in the `analytics` namespace that return project or account data require a signed-in console session. These are consumed by your WebPulse dashboard and are not meant for client-side browser calls in your applications.",
        "Los puntos de acceso de `analytics` que devuelven datos de proyectos o cuentas requieren una sesión iniciada en la consola. Están pensados para el panel de WebPulse. Evita llamarlos desde el código de tus aplicaciones que se ejecuta en el navegador.",
    ],
    [
        "The session is delivered as an `HttpOnly` cookie by the sign-in endpoint — the token is never returned in a response body and is never readable from page scripts. State-changing calls must also send the `X-Requested-With` header (the CSRF control).",
        "El servicio de inicio de sesión entrega la sesión mediante una cookie `HttpOnly`. El token nunca aparece en el cuerpo de la respuesta y los scripts de la página no pueden leerlo. Las solicitudes que modifican datos también deben incluir la cabecera `X-Requested-With` como protección contra ataques CSRF.",
    ],
    ["Security warning", "Aviso de seguridad"],
    [
        "Never expose console credentials in browser-side JavaScript, public repositories, or client applications. Keep server-side credentials on your server.",
        "Nunca expongas las credenciales de la consola en JavaScript del navegador, repositorios públicos ni aplicaciones cliente. Guarda las credenciales del servidor en el propio servidor.",
    ],
    ["Legacy path-based tracking", "Seguimiento mediante rutas antiguas"],
    [
        "Legacy tracking endpoints accept the tracking ID in the URL path (`/track/:trackingId`). They are maintained for compatibility; new integrations should prefer `POST /track/events` with the `x-api-key` header.",
        "Los puntos de acceso antiguos aceptan el ID de seguimiento en la ruta de la URL (`/track/:trackingId`). Se mantienen por compatibilidad. En las integraciones nuevas, usa `POST /track/events` con la cabecera `x-api-key`.",
    ],

    // Sending events
    ["Track Events API", "API de seguimiento de eventos"],
    ["Send page views and custom events", "Envía páginas vistas y eventos personalizados"],
    ["Send a single tracking event to WebPulse.", "Envía un único evento de seguimiento a WebPulse."],
    ["Endpoint", "Punto de acceso"],
    ["Request body", "Cuerpo de la solicitud"],
    ["Parameters:", "Parámetros"],
    ["Parameter", "Parámetro"],
    ["Type", "Tipo"],
    [
        "Event name, e.g. `page_view`. Accepted on the wire, but not stored today.",
        "Nombre del evento, por ejemplo, `page_view`. La API lo acepta, pero actualmente no lo guarda.",
    ],
    ["Page URL the event occurred on", "URL de la página donde ocurrió el evento"],
    ["Referring URL, if any", "URL de referencia, si la hay"],
    ["Optional page title", "Título opcional de la página"],
    [
        "Optional user agent; defaults to the request header",
        "Agente de usuario opcional. Por defecto se usa la cabecera de la solicitud",
    ],
    [
        "Of the fields in the table above, `url`, `referrer`, and `title` are persisted. The event name and any extra fields in the request body are accepted on the wire but are not stored today.",
        "De los campos de la tabla anterior, se guardan `url`, `referrer` y `title`. La API acepta el nombre del evento y los campos adicionales del cuerpo de la solicitud, pero actualmente no los almacena.",
    ],
    ["Response", "Respuesta"],
    [
        "Server-side processing: known bots are filtered, rapid duplicate hits on the same visitor key are dropped, the hit is credited to the project's monthly usage, and a visitor record plus a page view are stored.",
        "El servidor filtra los bots conocidos y descarta los accesos duplicados que llegan en poco tiempo con la misma clave de visitante. Suma el acceso al consumo mensual del proyecto y guarda un registro de visitante y una página vista.",
    ],
    ["Legacy: POST /track/:trackingId", "Versión anterior de POST /track/:trackingId"],
    [
        "A compatibility endpoint that sends the tracking ID in the URL path instead of the `x-api-key` header.",
        "Esta ruta de compatibilidad recibe el ID de seguimiento en la URL en lugar de la cabecera `x-api-key`.",
    ],

    // Analytics
    ["Analytics API", "API de estadísticas"],
    [
        "Retrieve view counts and project analytics.",
        "Consulta el número de páginas vistas y las estadísticas del proyecto.",
    ],
    ["Get the total view count for a project.", "Obtén el número total de páginas vistas de un proyecto."],
    [
        "Filter by page path with `url`. The value is matched against page URLs, so a path such as `/pricing` counts views for that page:",
        "Usa `url` para filtrar por la ruta de la página. El valor se compara con las URL de las páginas. Por ejemplo, `/pricing` cuenta las visitas a esa página.",
    ],
    ["Filtered endpoint", "Consulta con filtro"],
    [
        "Protected endpoint that returns account-level dashboard statistics: real-time visitors, traffic over time, recent activity, top referrers, unique visitors, device breakdown, and top pages.",
        "Este punto de acceso protegido devuelve las estadísticas de la cuenta que aparecen en el panel. Incluye visitantes en tiempo real, evolución del tráfico, actividad reciente, principales sitios de referencia, visitantes únicos, distribución por dispositivo y páginas más visitadas.",
    ],
    ["Console session required", "Se requiere una sesión de consola"],
    [
        "This endpoint requires a signed-in console session and backs the WebPulse dashboard. Call it from your backend when you need account-level analytics.",
        "El panel de WebPulse usa este punto de acceso, que requiere una sesión iniciada en la consola. Llámalo desde tu servidor cuando necesites estadísticas de la cuenta.",
    ],
    ["Project analytics", "Estadísticas del proyecto"],
    [
        "Protected project endpoints return the same class of analytics scoped to a single project:",
        "Los puntos de acceso protegidos del proyecto devuelven el mismo tipo de estadísticas para un solo proyecto.",
    ],
    ["Returns", "Resultado"],
    ["Project summary", "Resumen del proyecto"],
    ["Recent activity", "Actividad reciente"],

    // JavaScript tracker
    ["JavaScript Tracker", "Script de seguimiento de JavaScript"],
    [
        "Integrate WebPulse into your frontend with a single function.",
        "Integra WebPulse en tu interfaz con una sola función.",
    ],
    ["The tracker function", "La función de seguimiento"],
    [
        `Loading \`${API_DOMAIN}/api/v1/track/script.js\` exposes a global \`window.tracker\` function with two commands:`,
        `Al cargar \`${API_DOMAIN}/api/v1/track/script.js\` se define la función global \`window.tracker\`, que admite dos comandos.`,
    ],
    [
        "`init` sets the tracking ID for subsequent calls; `track` sends an event.",
        "`init` configura el ID de seguimiento para las llamadas posteriores y `track` envía un evento.",
    ],
    ["Configuration", "Configuración"],
    [
        `\`Script URL\` — load the tracker from \`${API_DOMAIN}/api/v1/track/script.js\` (use your deployment's domain).`,
        `\`URL del script\` — Carga el script de seguimiento desde \`${API_DOMAIN}/api/v1/track/script.js\` con el dominio de tu instalación.`,
    ],
    [
        "`Initialization` — call `init` with your tracking ID before tracking events.",
        "`Inicialización` — Antes de registrar eventos, llama a `init` con tu ID de seguimiento.",
    ],
    [
        "`Auto-init` — when the tracking ID is included in the script URL (`/track/:trackingId/script.js`), the tracker initializes itself and sends a `page_view` on load.",
        "`Inicialización automática` — Si la URL del script contiene el ID de seguimiento (`/track/:trackingId/script.js`), el script se inicializa y envía un evento `page_view` al cargarse.",
    ],
    [
        "`Transport` — events are sent with `navigator.sendBeacon` when available, falling back to `fetch` with `keepalive`.",
        "`Transporte` — El script envía los eventos con `navigator.sendBeacon` si está disponible. De lo contrario, usa `fetch` con `keepalive`.",
    ],
    ["Events", "Eventos"],
    [
        "Every event carries `event`, `url` (from `window.location.href`), `referrer` (from `document.referrer`), and your user agent. Pass extra fields as the third argument; they merge into the payload sent to the API.",
        "Cada evento incluye `event`, `url` (de `window.location.href`), `referrer` (de `document.referrer`) y el agente de usuario. Pasa campos adicionales como tercer argumento para incorporarlos al contenido que se envía a la API.",
    ],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and extra fields are accepted but not stored today.",
        "Solo se guardan `url`, `referrer` y `title`. La API acepta el nombre del evento y los campos adicionales, pero actualmente no los guarda.",
    ],

    // Integration guides
    ["Developer Guides", "Guías para desarrolladores"],
    ["Practical guides for integrating WebPulse.", "Guías prácticas para integrar WebPulse."],
    ["Guides", "Guías"],
    [
        "Step-by-step guides for common integration scenarios.",
        "Instrucciones paso a paso para las integraciones más habituales.",
    ],
    ["Add WebPulse to a React application", "Añadir WebPulse a una aplicación de React"],
    [
        "Track route changes and custom interactions in a Single Page App.",
        "Registra los cambios de ruta y las interacciones personalizadas en una aplicación de página única.",
    ],
    ["Add WebPulse to a JavaScript website", "Añadir WebPulse a un sitio web con JavaScript"],
    [
        "Plain-JS setup for page views and interaction events.",
        "Configura el seguimiento de páginas vistas e interacciones con JavaScript sin bibliotecas adicionales.",
    ],
    ["Track custom events end to end", "Seguir un evento personalizado de principio a fin"],
    [
        "From tracker call to your project activity feed.",
        "Desde la llamada al script hasta la lista de actividad del proyecto.",
    ],
    ["Query analytics through the API", "Consultar estadísticas mediante la API"],
    ["Retrieve counts and account-level analytics.", "Obtén recuentos y estadísticas de la cuenta."],
    [
        "Add the tracker and initialize it once, then fire events on user interaction:",
        "Añade el script e inicialízalo una sola vez. Luego envía eventos cuando los usuarios interactúen con la página.",
    ],
    [
        "Custom events start as a tracker call and end in your project activity:",
        "Los eventos personalizados comienzan con una llamada al script y aparecen en la actividad de tu proyecto.",
    ],
    [
        "Custom events count toward your monthly usage the same way page views do, and they appear in your project activity feed.",
        "Los eventos personalizados cuentan para el consumo mensual igual que las páginas vistas y aparecen en la lista de actividad del proyecto.",
    ],
    ["Public endpoints", "Puntos de acceso públicos"],
    [
        "For richer account-level analytics, authenticate with a console session and call `/analytics/overview`, or the project-scoped `/analytics/projects/:id/*` endpoints, from your backend.",
        "Para obtener estadísticas más detalladas de la cuenta, autentícate con una sesión de consola. Desde tu servidor, llama a `/analytics/overview` o a las rutas específicas del proyecto `/analytics/projects/:id/*`.",
    ],

    // React
    [
        "Track route changes and events in a Single Page App.",
        "Registra los cambios de ruta y los eventos en una aplicación de página única.",
    ],
    ["Tracking in an SPA", "Seguimiento en una aplicación de página única"],
    [
        "Single Page Apps don't reload the page on navigation, so a one-time page load doesn't capture every view. The common pattern is to load the tracker once and send `page_view` whenever the route changes.",
        "En las aplicaciones de página única, la navegación no vuelve a cargar la página. Por eso, medir solo la carga inicial deja visitas sin registrar. Lo habitual es cargar el script una vez y enviar `page_view` en cada cambio de ruta.",
    ],
    ["Setup", "Instalación"],
    [
        "Add the tracking script to `index.html`, then send a view on every route change:",
        "Añade el script de seguimiento a `index.html` y envía una página vista en cada cambio de ruta.",
    ],
    [
        "Call `usePageTracking()` once in your root component so every navigation sends a `page_view`.",
        "Llama a `usePageTracking()` una vez en el componente raíz para que cada navegación envíe un evento `page_view`.",
    ],
    ["Custom events from React", "Eventos personalizados desde React"],
    [
        "Fire custom events from handlers. Ensure `init` has been called before tracking events.",
        "Envía eventos personalizados desde los controladores de eventos. Asegúrate de haber llamado a `init` antes de empezar a registrar eventos.",
    ],

    // Security
    ["Security Guide", "Guía de seguridad"],
    ["Integrate analytics without exposing secrets.", "Integra las estadísticas sin exponer secretos."],
    ["API keys & credentials", "Claves de API y credenciales"],
    ["WebPulse has two kinds of credentials:", "WebPulse usa dos tipos de credenciales."],
    [
        "`Tracking ID` — public. Identifies your project for tracking; safe in the browser; sent as `x-api-key`.",
        "`ID de seguimiento` — Es público e identifica el proyecto para el seguimiento. Se puede usar en el navegador y se envía como `x-api-key`.",
    ],
    [
        "`Console credentials` — protected. Authorize account and project endpoints; never ship these to the browser.",
        "`Credenciales de la consola` — Son privadas y autorizan el acceso a los datos de cuentas y proyectos. Nunca las envíes al navegador.",
    ],
    ["Allowed origins", "Orígenes permitidos"],
    [
        "Project settings let you restrict browser-based tracking to approved origins. Tracking requests from origins outside the allow-list are rejected.",
        "En la configuración del proyecto puedes restringir el seguimiento desde el navegador a los orígenes que apruebes. Las solicitudes de seguimiento de otros orígenes se rechazan.",
    ],
    [
        "The allow-list is applied on every tracking endpoint, including `POST /api/v1/track/events`.",
        "La lista de orígenes permitidos se aplica en todos los puntos de acceso de seguimiento, incluido `POST /api/v1/track/events`.",
    ],
    [
        "It is not applied to requests that carry no browser `Origin` header — the check is an abuse control, not authentication.",
        "Si una solicitud no incluye la cabecera `Origin` del navegador, se omite la comprobación. Su función es limitar el abuso y no sustituye a la autenticación.",
    ],
    ["Not authentication", "Límites de la comprobación de origen"],
    [
        "Allowed origins are an abuse-control mechanism, not authentication. The tracking ID itself is public — anyone can read it from your page, and a client that sends no `Origin` header is never origin-checked.",
        "Los orígenes permitidos ayudan a evitar abusos, pero no autentican las solicitudes. El ID de seguimiento es público y cualquiera puede leerlo en tu página. Si un cliente omite la cabecera `Origin`, su origen no se comprueba.",
    ],
    ["Best practices", "Buenas prácticas"],
    ["Serve tracking and API traffic over HTTPS.", "Usa HTTPS para el tráfico de seguimiento y de la API."],
    [
        "Keep console and account credentials server-side, in environment variables or a secret manager.",
        "Guarda las credenciales de la consola y de la cuenta en el servidor, en variables de entorno o en un gestor de secretos.",
    ],
    [
        "Prefer the `x-api-key` header endpoints for client-side integration.",
        "Para integrar WebPulse en el navegador, da preferencia a las rutas que usan la cabecera `x-api-key`.",
    ],
    [
        "Review committed code and public repositories for leaked console credentials (the public tracking ID is fine to commit as a client-side constant).",
        "Revisa el historial de cambios y los repositorios públicos para detectar credenciales de la consola expuestas. Puedes incluir el ID de seguimiento público en el código del cliente como constante.",
    ],
    [
        "Set allowed origins to your site's domains before running heavy browser tracking.",
        "Configura los dominios de tu sitio como orígenes permitidos antes de registrar un gran volumen de tráfico desde el navegador.",
    ],
    [
        "Monitor your monthly usage so integrations never hit `LIMIT_EXCEEDED` unexpectedly.",
        "Supervisa el consumo mensual para evitar que tus integraciones reciban el error `LIMIT_EXCEEDED` de forma inesperada.",
    ],
]);

export default translator(messages);

export const labels = {
    'Documentation': 'Documentación', 'Getting Started': 'Primeros pasos',
    'Cloud or self-hosted?': '¿Nube o alojamiento propio?', 'Introduction': 'Introducción',
    'Quick Start': 'Inicio rápido', 'Concepts': 'Conceptos', 'Tracking': 'Seguimiento',
    'Installation': 'Instalación', 'Tracking ID': 'ID de seguimiento', 'Page Views': 'Páginas vistas',
    'Custom Events': 'Eventos personalizados', 'Sessions': 'Sesiones', 'Overview': 'Resumen',
    'Authentication': 'Autenticación', 'Track Events': 'Registrar eventos', 'Analytics': 'Analítica',
    'Errors': 'Errores', 'Tracker': 'Rastreador', 'Configuration': 'Configuración',
    'Events': 'Eventos', 'Guides': 'Guías', 'JavaScript Website': 'Sitio con JavaScript',
    'Analytics API': 'API de analítica', 'Security': 'Seguridad', 'API Keys': 'Claves de API',
    'Allowed Origins': 'Orígenes permitidos', 'Best Practices': 'Buenas prácticas',
    'Close documentation menu': 'Cerrar menú de documentación', 'Browse documentation': 'Explorar documentación',
    'Search docs': 'Buscar en la documentación', 'Language': 'Idioma', 'Close': 'Cerrar',
    'Suggested topics': 'Temas sugeridos', 'Search results': 'Resultados de búsqueda',
    'No matches. Try a different term.': 'Sin resultados. Prueba con otro término.',
    'Skip to content': 'Saltar al contenido', 'WebPulse Documentation': 'Documentación de WebPulse',
    'Back to documentation home': 'Volver al inicio de la documentación',
    'Copy code': 'Copiar código', 'Copy': 'Copiar', 'Copied': 'Copiado', 'Select code to copy': 'Selecciona el código para copiarlo',
    'API Reference': 'Referencia de la API', 'Security Guide': 'Guía de seguridad',
    'Related guides': 'Guías relacionadas', 'Read the guides': 'Leer las guías',
    'All topics': 'Todos los temas', 'Start tracking in minutes': 'Empieza en minutos',
    'Create project': 'Crear proyecto', 'Get tracking ID': 'Obtener ID', 'Add tracker': 'Añadir rastreador',
    'Send events': 'Enviar eventos', 'View analytics': 'Ver analítica',
    'Follow the quick start': 'Seguir la guía de inicio rápido',
    'JavaScript Tracker': 'Rastreador de JavaScript', 'Developer Guides': 'Guías para desarrolladores',
    'Browse guides': 'Explorar guías', 'View tracker documentation': 'Ver documentación del rastreador',
    'API reference': 'Referencia de la API', 'Ready to build?': '¿Todo listo?',
    'Get Started': 'Empezar', 'View the API': 'Ver la API',
};
