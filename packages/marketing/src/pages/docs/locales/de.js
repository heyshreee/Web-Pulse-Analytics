import { translator } from './translate';
import { API_DOMAIN, TRACKER_URL } from '../../../utils/urls';

// Match complete source strings so reordered sections keep their translations.
// Newly added content falls back to English until its translation is available.
const messages = new Map([
    // Deployment
    ["Cloud or self-hosted?", "Cloud oder selbst hosten?"],
    [
        "Compare WebPulse Cloud and Community, install a private instance with Docker Compose, and verify your first page view.",
        "Vergleichen Sie WebPulse Cloud und Community, installieren Sie eine private Instanz mit Docker Compose und prüfen Sie Ihren ersten Seitenaufruf.",
    ],
    ["Choose who runs the service", "Wer betreibt den Dienst?"],
    ["Responsibility", "Aufgabe"],
    ["Self-hosted Community", "Selbst gehostete Community-Version"],
    ["Operations", "Betrieb"],
    ["WebPulse manages updates and infrastructure", "WebPulse verwaltet Updates und Infrastruktur"],
    [
        "You manage updates, backups and recovery",
        "Sie kümmern sich um Updates, Sicherungen und Wiederherstellung",
    ],
    ["Data", "Daten"],
    [
        "Managed storage with project access controls",
        "Verwalteter Speicher mit Zugriffskontrolle pro Projekt",
    ],
    ["Your own PostgreSQL volume", "Eigenes PostgreSQL-Volume"],
    ["Accounts", "Konten"],
    ["WebPulse accounts and plan limits", "WebPulse-Konten und Tarifgrenzen"],
    ["Local accounts and instance rate limits", "Lokale Konten und Anfragelimits pro Instanz"],
    ["Billing", "Abrechnung"],
    ["Features depend on your plan", "Der Funktionsumfang hängt vom Tarif ab"],
    ["No payment provider required", "Kein Zahlungsanbieter erforderlich"],
    ["Use Cloud", "Cloud nutzen"],
    ["Start with a hosted project.", "Starten Sie mit einem gehosteten Projekt."],
    ["Run Community", "Community betreiben"],
    ["Install on a private machine.", "Installieren Sie WebPulse auf einem privaten Rechner."],
    ["Start with Cloud", "Einstieg in Cloud"],
    [
        "Sign in to the hosted dashboard, create a project and verify your website origin. Copy the project’s installation snippet into your site. Open a page and check the dashboard for a visit. Your plan determines your quotas and Beta access.",
        "Melden Sie sich im gehosteten Dashboard an, erstellen Sie ein Projekt und bestätigen Sie den Ursprung Ihrer Website. Kopieren Sie den Einbindungscode aus dem Projekt in Ihre Website. Öffnen Sie eine Seite und prüfen Sie, ob der Besuch im Dashboard erscheint. Ihr Tarif bestimmt Ihre Kontingente und den Beta-Zugang.",
    ],
    ["Install the tracker", "Tracker einbinden"],
    ["Set up your first project.", "Richten Sie Ihr erstes Projekt ein."],
    ["Compare plans", "Tarife vergleichen"],
    ["Review Cloud limits and features.", "Prüfen Sie die Grenzen und Funktionen von Cloud."],
    ["Run Community locally", "Community lokal betreiben"],
    [
        "Install Docker Compose v2. Use the GitHub repository link in the footer to get a WebPulse checkout containing docker-compose.self-host.yml. Reserve local ports 3000, 5173–5175 and 8080. The stack includes PostgreSQL 17, PostgREST and a private gateway.",
        "Installieren Sie Docker Compose v2. Folgen Sie dem GitHub-Link in der Fußzeile und laden Sie eine Kopie des WebPulse-Repositorys mit docker-compose.self-host.yml herunter. Reservieren Sie die lokalen Ports 3000, 5173–5175 und 8080. Enthalten sind PostgreSQL 17, PostgREST und ein privates Gateway.",
    ],
    [
        "Create an owner-only `.env` file at the repository root. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.",
        "Erstellen Sie im Stammverzeichnis eine `.env`-Datei, auf die nur der Eigentümer zugreifen kann. Setzen Sie `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` und `BILLING_HOLD=true`.",
    ],
    [
        "Generate four independent 32-byte hex strings for `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET`. Store them securely.",
        "Erzeugen Sie vier unabhängige Hexadezimalzeichenfolgen mit je 32 Byte für `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` und `JWT_SECRET`. Bewahren Sie sie sicher auf.",
    ],
    [
        "Set `SELF_HOSTED_ADMIN_EMAIL` and `SELF_HOSTED_ADMIN_PASSWORD` for the first start. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote the password in the file.",
        "Legen Sie für den ersten Start `SELF_HOSTED_ADMIN_EMAIL` und `SELF_HOSTED_ADMIN_PASSWORD` fest. Verwenden Sie 16–72 druckbare ASCII-Zeichen ohne Leerzeichen, darunter Groß- und Kleinbuchstaben, Ziffern und Satzzeichen. Setzen Sie das Passwort in der Datei in einfache Anführungszeichen.",
    ],
    ["From the repository root", "Im Stammverzeichnis des Repositorys"],
    [
        "Check that cloudMode and billingEnabled are false. Sign in at `http://localhost:5173` and check database access in Settings. Remove the two administrator variables from the file and shell. Run `wp down` followed by `wp up -d --wait` in the same shell. Keep the volume and verify you can sign in again.",
        "Prüfen Sie, ob cloudMode und billingEnabled jeweils false sind. Melden Sie sich unter `http://localhost:5173` an und prüfen Sie unter Settings den Datenbankzugriff. Entfernen Sie die beiden Administratorvariablen aus Datei und Shell. Führen Sie in derselben Shell `wp down` und anschließend `wp up -d --wait` aus. Behalten Sie das Volume und prüfen Sie, ob Sie sich erneut anmelden können.",
    ],
    [
        "Create a project and authorize a local HTTP test origin. Replace YOUR_TRACKING_ID below and add the snippet on that origin. Open the page and confirm the browser sends the visit to your local API. Check the dashboard for the new visit.",
        "Erstellen Sie ein Projekt und erlauben Sie einen lokalen HTTP-Testursprung. Ersetzen Sie YOUR_TRACKING_ID im folgenden Code und binden Sie ihn auf einer Seite dieses Ursprungs ein. Öffnen Sie die Seite und prüfen Sie, ob der Browser den Besuch an Ihre lokale API sendet. Suchen Sie den Besuch im Dashboard.",
    ],
    ["Local HTTP test only", "Nur für lokale HTTP-Tests"],
    ["Before public access", "Vor der öffentlichen Freigabe"],
    [
        "Keep development servers private. Use static frontend builds, your own HTTPS origins and a trusted proxy. Back up PostgreSQL and uploads separately and rehearse recovery. See docs/self-host-mode.md in your checkout for account management and maintenance. Emailed resets require a mail provider.",
        "Halten Sie Entwicklungsserver privat. Verwenden Sie statische Frontend-Builds, eigene HTTPS-Ursprünge und einen vertrauenswürdigen Proxy. Sichern Sie PostgreSQL und Uploads getrennt und testen Sie die Wiederherstellung. Hinweise zur Kontoverwaltung und Wartung finden Sie unter docs/self-host-mode.md im Repository. Für das Zurücksetzen per E-Mail ist ein E-Mail-Anbieter erforderlich.",
    ],
    ["Test Cloud and Community", "Cloud und Community testen"],
    [
        "Open `/api/v1/meta` on the API you plan to test. Use separate browser profiles and databases for each installation. Changing the dashboard URL alone cannot switch modes.",
        "Öffnen Sie `/api/v1/meta` auf der zu testenden API. Verwenden Sie für jede Installation ein eigenes Browserprofil und eine eigene Datenbank. Allein durch Ändern der Dashboard-URL lässt sich der Modus nicht wechseln.",
    ],
    ["Environment", "Umgebung"],
    ["What to check", "Prüfpunkte"],
    ["Cloud on localhost", "Cloud auf localhost"],
    [
        "Run the disposable API with EDITION=cloud. Expect cloudMode=true. Sign in with a local account and compare the plan and limits in V1 with Beta access.",
        "Starten Sie die temporäre Test-API mit EDITION=cloud. Erwarten Sie cloudMode=true. Melden Sie sich mit einem lokalen Konto an und vergleichen Sie Tarif und Limits in V1 mit dem Beta-Zugang.",
    ],
    ["Community on localhost", "Community auf localhost"],
    [
        "Start the private stack above after freeing the local ports. Expect cloudMode=false and billingEnabled=false. Check instance settings and confirm a project survives a restart with the same volume.",
        "Geben Sie die lokalen Ports frei und starten Sie die oben beschriebenen privaten Dienste. Prüfen Sie cloudMode=false und billingEnabled=false. Kontrollieren Sie die Instanzeinstellungen und vergewissern Sie sich, dass das Projekt nach einem Neustart mit demselben Volume erhalten bleibt.",
    ],
    ["Hosted Cloud", "Gehostete Cloud"],
    [
        "Use an existing account. Open a project and compare usage and access with your plan. Leave checkout and project settings unchanged.",
        "Verwenden Sie ein vorhandenes Konto. Öffnen Sie ein Projekt und vergleichen Sie Nutzung und Zugriffsrechte mit Ihrem Tarif. Lassen Sie Bezahlvorgang und Projekteinstellungen unverändert.",
    ],
    ["Your Community host", "Eigener Community-Server"],
    [
        "Use your own HTTPS dashboard and API. Verify the tracker sends events only to your API. Check recovery from a backup on an isolated machine.",
        "Verwenden Sie Ihr eigenes Dashboard und Ihre API über HTTPS. Prüfen Sie, ob der Tracker Ereignisse ausschließlich an Ihre API sendet. Testen Sie die Wiederherstellung aus einer Sicherung auf einem isolierten Rechner.",
    ],
    [
        "For a local tracking check, use a fresh project and open one permitted test page. Check the request destination in the Network panel and look for the page in the dashboard. Keep payment tests in a separate Cloud sandbox using Razorpay Test Mode. See docs/manual-testing.md in the repository for the full checklist.",
        "Erstellen Sie für einen lokalen Tracking-Test ein neues Projekt und öffnen Sie eine zugelassene Testseite. Prüfen Sie in den Netzwerktools des Browsers das Anfrageziel und suchen Sie die Seite im Dashboard. Testen Sie Zahlungen in einer separaten Cloud-Testumgebung mit Razorpay im Testmodus. Die vollständige Checkliste steht unter docs/manual-testing.md im Repository.",
    ],

    // Getting started
    ["Getting Started", "Erste Schritte"],
    [
        "Set up WebPulse tracking and see your first analytics in minutes.",
        "Richten Sie WebPulse ein und sehen Sie Ihre ersten Statistiken in wenigen Minuten.",
    ],
    ["Introduction", "Einführung"],
    [
        "WebPulse collects website activity — page views and custom events — and makes it available through a real-time dashboard and a small REST API. Everything is tied to a project: a project owns its tracking configuration, its analytics data, and a `tracking ID` used by the tracker and the API.",
        "WebPulse erfasst Seitenaufrufe und eigene Ereignisse auf Ihrer Website. Diese Daten stehen in einem Echtzeit-Dashboard und über eine schlanke REST-API bereit. Jedes Projekt hat eigene Tracking-Einstellungen, Analysedaten und eine `Tracking-ID` für Tracker und API.",
    ],
    [
        "This guide covers the core workflow: create a project, add tracking, send events, and view analytics.",
        "Diese Anleitung zeigt, wie Sie ein Projekt erstellen, den Tracker einbinden, Ereignisse senden und Statistiken abrufen.",
    ],
    ["Quick Start", "Schnellstart"],
    ["Create a project", "Projekt erstellen"],
    [
        "Sign in to your WebPulse console and create a project. WebPulse generates a tracking ID for that project, which you will use to configure tracking and authenticate public API requests.",
        "Melden Sie sich in der WebPulse-Konsole an und erstellen Sie ein Projekt. WebPulse erzeugt für das Projekt eine Tracking-ID, mit der Sie das Tracking konfigurieren und öffentliche API-Anfragen authentifizieren.",
    ],
    ["Add the tracker to your website", "Tracker in die Website einbinden"],
    [
        "Add the tracking script and initialize it with your tracking ID.",
        "Fügen Sie das Tracking-Skript ein und initialisieren Sie es mit Ihrer Tracking-ID.",
    ],
    ["Open your dashboard", "Dashboard öffnen"],
    [
        "Once events arrive, your project overview in the console shows real-time visitors, page views, referrers, devices, and top pages.",
        "Sobald Ereignisse eingehen, zeigt die Projektübersicht in der Konsole aktuelle Besucher, Seitenaufrufe, verweisende Seiten, Geräte und die meistbesuchten Seiten an.",
    ],
    ["Query analytics by API (optional)", "Statistiken per API abrufen (optional)"],
    [
        "Retrieve view counts directly from your backend.",
        "Rufen Sie die Anzahl der Aufrufe direkt aus Ihrem Backend ab.",
    ],
    ["Deployed domain", "Domain der Installation"],
    [
        `Replace ${API_DOMAIN} with the API domain your deployment actually uses before pointing production traffic at it.`,
        `Ersetzen Sie ${API_DOMAIN} durch die API-Domain Ihrer Installation, bevor Sie produktiven Datenverkehr dorthin leiten.`,
    ],
    ["Concepts", "Grundlagen"],
    [
        "`Tracking ID` — a public identifier for your project. The tracking script and the public API use it (as the `x-api-key` header) to attribute events to a project.",
        "`Tracking-ID` — Öffentliche Kennung für Ihr Projekt. Das Tracking-Skript und die öffentliche API ordnen Ereignisse damit einem Projekt zu. Bei API-Anfragen steht die ID im Header `x-api-key`.",
    ],
    [
        "`Events` — the unit of tracking. A page view (`page_view`) is the default; you can also send custom events.",
        "`Ereignisse` — Grundeinheit des Trackings. Standardmäßig wird ein Seitenaufruf (`page_view`) erfasst. Sie können auch eigene Ereignisse senden.",
    ],
    [
        "`Sessions` — visitors are grouped into sessions so activity can be understood as visits, not an undifferentiated stream of events.",
        "`Sitzungen` — Sie fassen die Aktivitäten der Besucher zusammen, damit sich einzelne Besuche analysieren lassen.",
    ],
    [
        "`Allowed origins` — restrict browser-based tracking to domains you approve in your project settings.",
        "`Zulässige Ursprünge` — Begrenzen das Browser-Tracking auf Domains, die Sie in den Projekteinstellungen freigeben.",
    ],
    [
        "`Console credentials` — protected project and account credentials for authenticated (server-side) requests. Never ship these to the browser.",
        "`Zugangsdaten der Konsole` — Geschützte Projekt- und Kontodaten für authentifizierte Anfragen vom Server. Senden Sie diese Daten niemals an den Browser.",
    ],

    // Tracking
    ["Tracking", "Besuchertracking"],
    [
        "Collect page views and custom events from your website.",
        "Erfassen Sie Seitenaufrufe und eigene Ereignisse auf Ihrer Website.",
    ],
    ["Installation", "Einrichtung"],
    [
        "Add the WebPulse tracker to your page with a single script tag and configure it with your tracking ID:",
        "Binden Sie den WebPulse-Tracker mit einem einzigen Skript-Tag ein und konfigurieren Sie ihn mit Ihrer Tracking-ID.",
    ],
    ["Tracking snippet", "Einbindungscode"],
    [
        "Place the snippet on every page you want to track. The tracker is a small standalone function with no dependencies; it sends events with `navigator.sendBeacon` when available and falls back to `fetch` with `keepalive`.",
        "Fügen Sie den Code auf jeder zu erfassenden Seite ein. Der Tracker ist eine kleine eigenständige Funktion ohne Abhängigkeiten. Er sendet Ereignisse nach Möglichkeit mit `navigator.sendBeacon`, andernfalls mit `fetch` und `keepalive`.",
    ],
    ["Served from your API", "Über Ihre API bereitgestellt"],
    [
        `The tracking script is served at ${TRACKER_URL}. Replace the domain with the one your deployment actually uses.`,
        `Das Tracking-Skript ist unter ${TRACKER_URL} verfügbar. Ersetzen Sie die Domain durch die Ihrer Installation.`,
    ],
    ["Tracking ID", "Tracking-ID"],
    [
        "Every project has a tracking ID shown in the project settings. It identifies the project whenever events are sent.",
        "Die Tracking-ID eines Projekts finden Sie in den Projekteinstellungen. Sie kennzeichnet das Projekt bei jeder Ereignisübermittlung.",
    ],
    [
        "The tracking ID is **public**: it travels in the browser and in API request headers. Treat it as an identifier, never a secret. Requests made with it are still subject to your plan usage limits and, for browser tracking, allowed-origin checks.",
        "Die Tracking-ID ist **öffentlich**. Sie wird im Browser und in den Headern von API-Anfragen übertragen. Behandeln Sie sie als Kennung und niemals als Geheimnis. Auch für diese Anfragen gelten die Tarifgrenzen und beim Browser-Tracking die Prüfung zulässiger Ursprünge.",
    ],
    [
        "Tracker: passed to `tracker('init', ...)`.",
        "Der Tracker erhält die ID über `tracker('init', ...)`.",
    ],
    ["REST API: sent as the `x-api-key` header.", "Die REST-API erhält sie im Header `x-api-key`."],
    [
        "Legacy endpoints: embedded in the URL path (`/track/:trackingId`).",
        "Bei älteren Endpunkten steht sie im URL-Pfad (`/track/:trackingId`).",
    ],
    ["Page Views", "Seitenaufrufe"],
    [
        "`tracker('track', 'page_view')` records a page view. The tracker automatically attaches the page URL, the referring document, and the visitor's user agent.",
        "`tracker('track', 'page_view')` erfasst einen Seitenaufruf. Der Tracker fügt die Seiten-URL, das verweisende Dokument und den User-Agent des Besuchers automatisch hinzu.",
    ],
    ["`url` — the page's current URL.", "`url` — Aktuelle URL der Seite."],
    [
        "`referrer` — the referring document, if any.",
        "`referrer` — Verweisendes Dokument, sofern vorhanden.",
    ],
    ["`userAgent` — the visitor's browser user agent.", "`userAgent` — User-Agent des Besucherbrowsers."],
    [
        "The view is counted against your monthly view allowance and appears in your project analytics. WebPulse filters known bots and de-duplicates rapid repeat hits on the same visitor key.",
        "Der Aufruf zählt zum monatlichen Kontingent und erscheint in der Projektstatistik. WebPulse filtert bekannte Bots und entfernt kurz aufeinanderfolgende Duplikate mit demselben Besucherschlüssel.",
    ],
    ["Sessions", "Sitzungen"],
    [
        "WebPulse groups visitor activity into sessions so you can reason about visits rather than an undifferentiated event stream. Sessions are derived server-side from the visitor key produced for a request (based on the visitor's IP, user agent, and your project).",
        "WebPulse fasst Aktivitäten in Sitzungen zusammen, um einzelne Besuche auszuwerten. Der Server leitet die Sitzung aus dem Besucherschlüssel der Anfrage ab. Dieser basiert auf der IP-Adresse, dem User-Agent und Ihrem Projekt.",
    ],
    [
        "Sessions appear throughout the console: live visitors, project activity, and the analytics overview. Repeated activity from the same visitor refreshes their session instead of creating a new one.",
        "Sitzungen erscheinen in der Konsole bei aktuellen Besuchern, Projektaktivitäten und in der Statistikübersicht. Weitere Aktivitäten desselben Besuchers aktualisieren die bestehende Sitzung, ohne eine neue zu erstellen.",
    ],

    // Custom events
    ["Custom Events", "Eigene Ereignisse"],
    ["Send events beyond page views.", "Senden Sie weitere Ereignisse neben Seitenaufrufen."],
    [
        "Besides page views, the tracker can send any named event:",
        "Der Tracker kann neben Seitenaufrufen beliebige benannte Ereignisse senden.",
    ],
    [
        "Pass extra data as a third argument; the tracker merges it into the payload sent to the API:",
        "Übergeben Sie zusätzliche Daten als drittes Argument. Der Tracker fügt sie den an die API gesendeten Daten hinzu.",
    ],
    ["Stored fields", "Gespeicherte Felder"],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and any additional fields are accepted on the wire but are not stored today.",
        "Nur `url`, `referrer` und `title` werden gespeichert. Die API nimmt den Ereignisnamen und zusätzliche Felder entgegen, speichert sie aber derzeit nicht.",
    ],
    [
        "Custom events follow the same path as page views: they are subject to bot filtering, duplicate protection, and your monthly usage limits.",
        "Eigene Ereignisse unterliegen denselben Botfiltern, Duplikatprüfungen und monatlichen Nutzungslimits wie Seitenaufrufe.",
    ],

    // API reference
    ["API Reference", "API-Referenz"],
    [
        "Send events and retrieve analytics programmatically.",
        "Senden Sie Ereignisse und rufen Sie Statistiken aus Ihrer Anwendung ab.",
    ],
    ["Overview", "Überblick"],
    [
        `The WebPulse API is a REST API served under the \`/api/v1\` prefix. The base URL is \`${API_DOMAIN}\` — replace it with the API domain your deployment uses before pointing production traffic at it.`,
        `Die WebPulse-REST-API verwendet das Präfix \`/api/v1\`. Die Basis-URL lautet \`${API_DOMAIN}\`. Ersetzen Sie sie durch Ihre API-Domain, bevor Sie produktiven Datenverkehr dorthin leiten.`,
    ],
    [
        "There is no public WebSocket API at this time. Real-time updates are consumed through the WebPulse console.",
        "Es gibt derzeit keine öffentliche WebSocket-API. Echtzeitaktualisierungen sind über die WebPulse-Konsole verfügbar.",
    ],
    ["Two access levels exist:", "Es gibt zwei Zugriffsebenen."],
    [
        "`Public (tracking ID)` — the tracker and public endpoints authenticate with your project's tracking ID. Safe to send from the browser.",
        "`Öffentlich (Tracking-ID)` — Tracker und öffentliche Endpunkte verwenden die Tracking-ID des Projekts zur Authentifizierung. Sie können die ID aus dem Browser senden.",
    ],
    [
        "`Console session (protected)` — project and account endpoints require a signed-in console session. These back the dashboard and should not be called from client-side code in your applications.",
        "`Konsolensitzung (geschützt)` — Projekt- und Kontoendpunkte erfordern eine Anmeldung in der Konsole. Sie dienen dem Dashboard. Rufen Sie sie nicht aus dem Browsercode Ihrer Anwendungen auf.",
    ],
    ["Endpoints", "Endpunkte"],
    ["Public endpoints:", "Öffentliche Endpunkte"],
    ["Method", "Methode"],
    ["Path", "Pfad"],
    ["Auth", "Authentifizierung"],
    ["Description", "Beschreibung"],
    ["Send a page view or custom event", "Seitenaufruf oder eigenes Ereignis senden"],
    ["Tracking script", "Tracking-Skript"],
    ["path ID (legacy)", "ID im Pfad (ältere Version)"],
    ["Send an event with the ID in the URL", "Ereignis mit der ID in der URL senden"],
    ["View count for a project", "Aufrufzahl eines Projekts"],
    ["View count, optionally filtered by URL", "Aufrufzahl, optional nach URL gefiltert"],
    ["Legacy vs standard", "Ältere und aktuelle Endpunkte"],
    [
        "New integrations should use the standard endpoints (`POST /track/events`, `GET /analytics/count`). The path-based `/track/:trackingId` endpoints exist for compatibility.",
        "Verwenden Sie für neue Integrationen die Standardendpunkte (`POST /track/events`, `GET /analytics/count`). Die pfadbasierten Endpunkte `/track/:trackingId` bleiben aus Kompatibilitätsgründen verfügbar.",
    ],
    [
        "Authenticated console endpoints (used by the WebPulse dashboard):",
        "Authentifizierte Konsolenendpunkte für das WebPulse-Dashboard",
    ],
    ["Dashboard overview stats", "Statistikübersicht des Dashboards"],
    ["Project overview stats", "Statistikübersicht des Projekts"],
    ["Detailed traffic stats", "Detaillierte Besucherstatistiken"],
    ["Top pages", "Meistbesuchte Seiten"],
    ["Recent project activity", "Letzte Projektaktivitäten"],
    ["Errors", "Fehler"],
    ["Errors use a consistent shape:", "Fehler haben ein einheitliches Format."],
    ["Error response", "Fehlerantwort"],
    [
        "`code` is a machine-readable error code when available:",
        "Das optionale Feld `code` enthält einen maschinenlesbaren Fehlercode.",
    ],
    ["Status", "Statuscode"],
    ["Code", "Fehlercode"],
    ["Meaning", "Bedeutung"],
    ["Malformed request or invalid parameters", "Fehlerhafte Anfrage oder ungültige Parameter"],
    ["Missing or invalid authentication", "Fehlende oder ungültige Authentifizierung"],
    ["Tracking ID not recognized", "Unbekannte Tracking-ID"],
    ["Project disabled or origin not allowed", "Projekt deaktiviert oder Ursprung nicht zulässig"],
    ["Plan usage limit reached", "Tarifgrenze erreicht"],
    ["Route, project, or resource not found", "Route, Projekt oder Ressource nicht gefunden"],
    ["Too many requests (rate limit)", "Zu viele Anfragen in kurzer Zeit"],
    [
        "Tracking endpoints return `{ \"success\": true }` on success; see the Track Events and Analytics references for their response bodies.",
        "Bei Erfolg geben Tracking-Endpunkte `{ \"success\": true }` zurück. Die Antwortinhalte finden Sie in den Referenzen zur Ereignis- und Statistik-API.",
    ],

    // Authentication
    ["API Authentication", "API-Authentifizierung"],
    [
        "Public tracking IDs versus protected console sessions.",
        "Öffentliche Tracking-IDs und geschützte Konsolensitzungen.",
    ],
    ["Tracking ID (public)", "Tracking-ID (öffentlich)"],
    [
        "Public tracking endpoints authenticate with your project tracking ID in the `x-api-key` header:",
        "Öffentliche Tracking-Endpunkte authentifizieren Anfragen anhand der Tracking-ID des Projekts im Header `x-api-key`.",
    ],
    ["Header example", "Beispiel für den Header"],
    [
        "The tracking ID is public by design — it identifies your project in the browser. Use the same ID for every public call; the rate limiter and your plan usage limits still apply.",
        "Die Tracking-ID ist bewusst öffentlich und kennzeichnet das Projekt im Browser. Verwenden Sie dieselbe ID für alle öffentlichen Aufrufe. Anfragelimits und Tarifgrenzen gelten weiterhin.",
    ],
    ["Console session (protected)", "Konsolensitzung (geschützt)"],
    [
        "Endpoints in the `analytics` namespace that return project or account data require a signed-in console session. These are consumed by your WebPulse dashboard and are not meant for client-side browser calls in your applications.",
        "Endpunkte im Bereich `analytics`, die Projekt- oder Kontodaten zurückgeben, erfordern eine aktive Konsolensitzung. Sie werden vom WebPulse-Dashboard verwendet und sind nicht für Browseraufrufe aus Ihren Anwendungen vorgesehen.",
    ],
    [
        "The session is delivered as an `HttpOnly` cookie by the sign-in endpoint — the token is never returned in a response body and is never readable from page scripts. State-changing calls must also send the `X-Requested-With` header (the CSRF control).",
        "Bei der Anmeldung übermittelt der Server die Sitzung als `HttpOnly`-Cookie. Das Token erscheint nie im Antworttext und ist für Seitenskripte nicht lesbar. Anfragen, die Daten ändern, benötigen außerdem den Header `X-Requested-With` zum Schutz vor CSRF.",
    ],
    ["Security warning", "Sicherheitswarnung"],
    [
        "Never expose console credentials in browser-side JavaScript, public repositories, or client applications. Keep server-side credentials on your server.",
        "Veröffentlichen Sie niemals Zugangsdaten der Konsole in Browser-JavaScript, öffentlichen Repositorys oder Clientanwendungen. Serverzugangsdaten gehören ausschließlich auf Ihren Server.",
    ],
    ["Legacy path-based tracking", "Ältere pfadbasierte Erfassung"],
    [
        "Legacy tracking endpoints accept the tracking ID in the URL path (`/track/:trackingId`). They are maintained for compatibility; new integrations should prefer `POST /track/events` with the `x-api-key` header.",
        "Ältere Tracking-Endpunkte akzeptieren die Tracking-ID im URL-Pfad (`/track/:trackingId`). Sie bleiben aus Kompatibilitätsgründen verfügbar. Nutzen Sie für neue Integrationen bevorzugt `POST /track/events` mit dem Header `x-api-key`.",
    ],

    // Sending events
    ["Track Events API", "API zur Ereigniserfassung"],
    ["Send page views and custom events", "Seitenaufrufe und eigene Ereignisse senden"],
    ["Send a single tracking event to WebPulse.", "Senden Sie ein einzelnes Ereignis an WebPulse."],
    ["Endpoint", "Endpunkt"],
    ["Request body", "Anfragetext"],
    ["Parameters:", "Parameter der Anfrage"],
    ["Parameter", "Parametername"],
    ["Type", "Datentyp"],
    [
        "Event name, e.g. `page_view`. Accepted on the wire, but not stored today.",
        "Ereignisname, zum Beispiel `page_view`. Die API akzeptiert den Namen, speichert ihn derzeit aber nicht.",
    ],
    ["Page URL the event occurred on", "URL der Seite, auf der das Ereignis auftrat"],
    ["Referring URL, if any", "Verweisende URL, sofern vorhanden"],
    ["Optional page title", "Optionaler Seitentitel"],
    [
        "Optional user agent; defaults to the request header",
        "Optionaler User-Agent. Standardwert aus dem Anfrageheader",
    ],
    [
        "Of the fields in the table above, `url`, `referrer`, and `title` are persisted. The event name and any extra fields in the request body are accepted on the wire but are not stored today.",
        "Von den obigen Feldern werden `url`, `referrer` und `title` gespeichert. Die API akzeptiert den Ereignisnamen und zusätzliche Felder im Anfragetext, speichert sie derzeit aber nicht.",
    ],
    ["Response", "Antwort"],
    [
        "Server-side processing: known bots are filtered, rapid duplicate hits on the same visitor key are dropped, the hit is credited to the project's monthly usage, and a visitor record plus a page view are stored.",
        "Der Server filtert bekannte Bots und verwirft kurz aufeinanderfolgende Duplikate mit demselben Besucherschlüssel. Der Zugriff zählt zur monatlichen Projektnutzung. Gespeichert werden ein Besucherdatensatz und ein Seitenaufruf.",
    ],
    ["Legacy: POST /track/:trackingId", "Ältere Route POST /track/:trackingId"],
    [
        "A compatibility endpoint that sends the tracking ID in the URL path instead of the `x-api-key` header.",
        "Dieser Kompatibilitätsendpunkt überträgt die Tracking-ID im URL-Pfad anstelle des Headers `x-api-key`.",
    ],

    // Analytics
    ["Analytics API", "Statistik-API"],
    ["Retrieve view counts and project analytics.", "Rufen Sie Aufrufzahlen und Projektstatistiken ab."],
    [
        "Get the total view count for a project.",
        "Ermitteln Sie die Gesamtzahl der Seitenaufrufe eines Projekts.",
    ],
    [
        "Filter by page path with `url`. The value is matched against page URLs, so a path such as `/pricing` counts views for that page:",
        "Filtern Sie mit `url` nach Seitenpfad. Der Wert wird mit den Seiten-URLs abgeglichen. Mit `/pricing` zählen Sie beispielsweise die Aufrufe dieser Seite.",
    ],
    ["Filtered endpoint", "Gefilterte Anfrage"],
    [
        "Protected endpoint that returns account-level dashboard statistics: real-time visitors, traffic over time, recent activity, top referrers, unique visitors, device breakdown, and top pages.",
        "Dieser geschützte Endpunkt liefert Dashboard-Statistiken zum Konto. Dazu zählen aktuelle Besucher, zeitlicher Verlauf des Datenverkehrs, letzte Aktivitäten, wichtigste Verweisquellen, eindeutige Besucher, Geräteverteilung und meistbesuchte Seiten.",
    ],
    ["Console session required", "Konsolensitzung erforderlich"],
    [
        "This endpoint requires a signed-in console session and backs the WebPulse dashboard. Call it from your backend when you need account-level analytics.",
        "Dieser Endpunkt erfordert eine aktive Konsolensitzung und versorgt das WebPulse-Dashboard mit Daten. Rufen Sie ihn aus Ihrem Backend auf, wenn Sie Kontostatistiken benötigen.",
    ],
    ["Project analytics", "Projektstatistiken"],
    [
        "Protected project endpoints return the same class of analytics scoped to a single project:",
        "Geschützte Projektendpunkte liefern dieselben Statistikarten für ein einzelnes Projekt.",
    ],
    ["Returns", "Rückgabewert"],
    ["Project summary", "Projektübersicht"],
    ["Recent activity", "Letzte Aktivitäten"],

    // JavaScript tracker
    ["JavaScript Tracker", "JavaScript-Tracker"],
    [
        "Integrate WebPulse into your frontend with a single function.",
        "Integrieren Sie WebPulse mit einer einzigen Funktion in Ihr Frontend.",
    ],
    ["The tracker function", "Die Tracking-Funktion"],
    [
        `Loading \`${API_DOMAIN}/api/v1/track/script.js\` exposes a global \`window.tracker\` function with two commands:`,
        `Beim Laden von \`${API_DOMAIN}/api/v1/track/script.js\` wird die globale Funktion \`window.tracker\` mit zwei Befehlen verfügbar.`,
    ],
    [
        "`init` sets the tracking ID for subsequent calls; `track` sends an event.",
        "`init` legt die Tracking-ID für spätere Aufrufe fest. `track` sendet ein Ereignis.",
    ],
    ["Configuration", "Konfiguration"],
    [
        `\`Script URL\` — load the tracker from \`${API_DOMAIN}/api/v1/track/script.js\` (use your deployment's domain).`,
        `\`Skript-URL\` — Laden Sie den Tracker von \`${API_DOMAIN}/api/v1/track/script.js\` und verwenden Sie die Domain Ihrer Installation.`,
    ],
    [
        "`Initialization` — call `init` with your tracking ID before tracking events.",
        "`Initialisierung` — Rufen Sie vor der Erfassung von Ereignissen `init` mit Ihrer Tracking-ID auf.",
    ],
    [
        "`Auto-init` — when the tracking ID is included in the script URL (`/track/:trackingId/script.js`), the tracker initializes itself and sends a `page_view` on load.",
        "`Automatische Initialisierung` — Enthält die Skript-URL die Tracking-ID (`/track/:trackingId/script.js`), initialisiert sich der Tracker selbst und sendet beim Laden ein Ereignis vom Typ `page_view`.",
    ],
    [
        "`Transport` — events are sent with `navigator.sendBeacon` when available, falling back to `fetch` with `keepalive`.",
        "`Übertragung` — Ereignisse werden nach Möglichkeit mit `navigator.sendBeacon` gesendet. Andernfalls wird `fetch` mit `keepalive` verwendet.",
    ],
    ["Events", "Ereignisse"],
    [
        "Every event carries `event`, `url` (from `window.location.href`), `referrer` (from `document.referrer`), and your user agent. Pass extra fields as the third argument; they merge into the payload sent to the API.",
        "Jedes Ereignis enthält `event`, `url` aus `window.location.href`, `referrer` aus `document.referrer` und den User-Agent. Zusätzliche Felder können Sie als drittes Argument übergeben. Sie werden in die an die API gesendeten Daten aufgenommen.",
    ],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and extra fields are accepted but not stored today.",
        "Nur `url`, `referrer` und `title` werden gespeichert. Die API nimmt den Ereignisnamen und weitere Felder an, speichert sie derzeit aber nicht.",
    ],

    // Integration guides
    ["Developer Guides", "Anleitungen für Entwickler"],
    ["Practical guides for integrating WebPulse.", "Praktische Anleitungen zur Integration von WebPulse."],
    ["Guides", "Anleitungen"],
    [
        "Step-by-step guides for common integration scenarios.",
        "Schrittweise Anleitungen für gängige Integrationen.",
    ],
    ["Add WebPulse to a React application", "WebPulse in eine React-Anwendung einbinden"],
    [
        "Track route changes and custom interactions in a Single Page App.",
        "Erfassen Sie Routenwechsel und eigene Interaktionen in einer Single-Page-Anwendung.",
    ],
    ["Add WebPulse to a JavaScript website", "WebPulse in eine JavaScript-Website einbinden"],
    [
        "Plain-JS setup for page views and interaction events.",
        "Seitenaufrufe und Interaktionen mit reinem JavaScript erfassen.",
    ],
    ["Track custom events end to end", "Eigene Ereignisse durchgängig verfolgen"],
    [
        "From tracker call to your project activity feed.",
        "Vom Aufruf des Trackers bis zur Aktivitätsanzeige im Projekt.",
    ],
    ["Query analytics through the API", "Statistiken über die API abfragen"],
    ["Retrieve counts and account-level analytics.", "Rufen Sie Zählerstände und Kontostatistiken ab."],
    [
        "Add the tracker and initialize it once, then fire events on user interaction:",
        "Binden Sie den Tracker ein und initialisieren Sie ihn einmal. Lösen Sie anschließend Ereignisse bei Benutzerinteraktionen aus.",
    ],
    [
        "Custom events start as a tracker call and end in your project activity:",
        "Eigene Ereignisse beginnen mit einem Aufruf des Trackers und erscheinen in der Aktivitätsanzeige Ihres Projekts.",
    ],
    [
        "Custom events count toward your monthly usage the same way page views do, and they appear in your project activity feed.",
        "Eigene Ereignisse zählen wie Seitenaufrufe zur monatlichen Nutzung und erscheinen im Aktivitätsverlauf des Projekts.",
    ],
    ["Public endpoints", "Öffentliche API-Endpunkte"],
    [
        "For richer account-level analytics, authenticate with a console session and call `/analytics/overview`, or the project-scoped `/analytics/projects/:id/*` endpoints, from your backend.",
        "Für detailliertere Kontostatistiken authentifizieren Sie sich über eine Konsolensitzung. Rufen Sie im Backend `/analytics/overview` oder die projektspezifischen Endpunkte `/analytics/projects/:id/*` auf.",
    ],

    // React
    [
        "Track route changes and events in a Single Page App.",
        "Erfassen Sie Routenwechsel und Ereignisse in einer Single-Page-Anwendung.",
    ],
    ["Tracking in an SPA", "Tracking in einer SPA"],
    [
        "Single Page Apps don't reload the page on navigation, so a one-time page load doesn't capture every view. The common pattern is to load the tracker once and send `page_view` whenever the route changes.",
        "Single-Page-Anwendungen laden beim Navigieren die Seite nicht neu. Eine einmalige Messung beim Laden erfasst daher nicht alle Aufrufe. Laden Sie den Tracker einmal und senden Sie bei jedem Routenwechsel `page_view`.",
    ],
    ["Setup", "Einrichtung des Trackings"],
    [
        "Add the tracking script to `index.html`, then send a view on every route change:",
        "Fügen Sie das Tracking-Skript zu `index.html` hinzu und senden Sie bei jedem Routenwechsel einen Seitenaufruf.",
    ],
    [
        "Call `usePageTracking()` once in your root component so every navigation sends a `page_view`.",
        "Rufen Sie `usePageTracking()` einmal in der Stammkomponente auf, damit bei jeder Navigation ein `page_view` gesendet wird.",
    ],
    ["Custom events from React", "Eigene Ereignisse aus React"],
    [
        "Fire custom events from handlers. Ensure `init` has been called before tracking events.",
        "Lösen Sie eigene Ereignisse in den Ereignishandlern aus. Vergewissern Sie sich, dass vor der Erfassung `init` aufgerufen wurde.",
    ],

    // Security
    ["Security Guide", "Sicherheitsleitfaden"],
    [
        "Integrate analytics without exposing secrets.",
        "Integrieren Sie Statistiken, ohne Geheimnisse offenzulegen.",
    ],
    ["API keys & credentials", "API-Schlüssel und Zugangsdaten"],
    ["WebPulse has two kinds of credentials:", "WebPulse verwendet zwei Arten von Zugangsdaten."],
    [
        "`Tracking ID` — public. Identifies your project for tracking; safe in the browser; sent as `x-api-key`.",
        "`Tracking-ID` — Öffentliche Projektkennung für das Tracking. Sie darf im Browser verwendet werden und wird als `x-api-key` gesendet.",
    ],
    [
        "`Console credentials` — protected. Authorize account and project endpoints; never ship these to the browser.",
        "`Zugangsdaten der Konsole` — Geschützte Daten für den Zugriff auf Konto- und Projektendpunkte. Senden Sie sie niemals an den Browser.",
    ],
    ["Allowed origins", "Zulässige Ursprünge"],
    [
        "Project settings let you restrict browser-based tracking to approved origins. Tracking requests from origins outside the allow-list are rejected.",
        "In den Projekteinstellungen können Sie das Browser-Tracking auf freigegebene Ursprünge beschränken. Tracking-Anfragen von anderen Ursprüngen werden abgelehnt.",
    ],
    [
        "The allow-list is applied on every tracking endpoint, including `POST /api/v1/track/events`.",
        "Die Liste zulässiger Ursprünge gilt für alle Tracking-Endpunkte, einschließlich `POST /api/v1/track/events`.",
    ],
    [
        "It is not applied to requests that carry no browser `Origin` header — the check is an abuse control, not authentication.",
        "Bei Anfragen ohne `Origin`-Header des Browsers entfällt diese Prüfung. Sie dient der Missbrauchsprävention und ersetzt keine Authentifizierung.",
    ],
    ["Not authentication", "Kein Identitätsnachweis"],
    [
        "Allowed origins are an abuse-control mechanism, not authentication. The tracking ID itself is public — anyone can read it from your page, and a client that sends no `Origin` header is never origin-checked.",
        "Die Prüfung zulässiger Ursprünge schützt vor Missbrauch, kann aber Clients nicht authentifizieren. Die Tracking-ID ist auf Ihrer Seite öffentlich einsehbar. Sendet ein Client keinen `Origin`-Header, wird sein Ursprung nicht geprüft.",
    ],
    ["Best practices", "Empfehlungen"],
    ["Serve tracking and API traffic over HTTPS.", "Übertragen Sie Tracking- und API-Daten über HTTPS."],
    [
        "Keep console and account credentials server-side, in environment variables or a secret manager.",
        "Speichern Sie Konsolen- und Kontozugangsdaten auf dem Server in Umgebungsvariablen oder einer Geheimnisverwaltung.",
    ],
    [
        "Prefer the `x-api-key` header endpoints for client-side integration.",
        "Verwenden Sie für clientseitige Integrationen bevorzugt Endpunkte mit dem Header `x-api-key`.",
    ],
    [
        "Review committed code and public repositories for leaked console credentials (the public tracking ID is fine to commit as a client-side constant).",
        "Prüfen Sie eingecheckten Code und öffentliche Repositorys auf offengelegte Konsolenzugangsdaten. Die öffentliche Tracking-ID dürfen Sie als Konstante im Clientcode ablegen.",
    ],
    [
        "Set allowed origins to your site's domains before running heavy browser tracking.",
        "Legen Sie vor umfangreichem Browser-Tracking die Domains Ihrer Website als zulässige Ursprünge fest.",
    ],
    [
        "Monitor your monthly usage so integrations never hit `LIMIT_EXCEEDED` unexpectedly.",
        "Behalten Sie die monatliche Nutzung im Blick, um unerwartete `LIMIT_EXCEEDED`-Fehler in Ihren Integrationen zu vermeiden.",
    ],
]);

export default translator(messages);

export const labels = {
    "Documentation": "Dokumentation",
    "Getting Started": "Erste Schritte",
    "Cloud or self-hosted?": "Cloud oder selbst hosten?",
    "Introduction": "Einführung",
    "Quick Start": "Schnellstart",
    "Concepts": "Grundlagen",
    "Tracking": "Tracking",
    "Installation": "Installation",
    "Tracking ID": "Tracking-ID",
    "Page Views": "Seitenaufrufe",
    "Custom Events": "Eigene Ereignisse",
    "Sessions": "Sitzungen",
    "Overview": "Überblick",
    "Authentication": "Authentifizierung",
    "Track Events": "Ereignisse erfassen",
    "Analytics": "Statistiken",
    "Errors": "Fehler",
    "Tracker": "Tracker",
    "Configuration": "Konfiguration",
    "Events": "Ereignisse",
    "Guides": "Anleitungen",
    "JavaScript Website": "JavaScript-Website",
    "Analytics API": "Statistik-API",
    "Security": "Sicherheit",
    "API Keys": "API-Schlüssel",
    "Allowed Origins": "Zulässige Ursprünge",
    "Best Practices": "Empfehlungen",
    "Close documentation menu": "Dokumentationsmenü schließen",
    "Browse documentation": "Dokumentation durchsuchen",
    "Search docs": "In der Dokumentation suchen",
    "Language": "Sprache",
    "Close": "Schließen",
    "Suggested topics": "Themenvorschläge",
    "Search results": "Suchergebnisse",
    "No matches. Try a different term.": "Keine Treffer. Versuchen Sie einen anderen Suchbegriff.",
    "Skip to content": "Zum Inhalt",
    "WebPulse Documentation": "WebPulse-Dokumentation",
    "Back to documentation home": "Zur Startseite der Dokumentation",
    "Copy code": "Code kopieren",
    "Copy": "Kopieren",
    "Copied": "Kopiert",
    "Select code to copy": "Code zum Kopieren auswählen",
    "API Reference": "API-Referenz",
    "Security Guide": "Sicherheitsleitfaden",
    "Related guides": "Verwandte Anleitungen",
    "Read the guides": "Anleitungen lesen",
    "All topics": "Alle Themen",
    "Start tracking in minutes": "Tracking in wenigen Minuten einrichten",
    "Create project": "Projekt erstellen",
    "Get tracking ID": "Tracking-ID abrufen",
    "Add tracker": "Tracker einbinden",
    "Send events": "Ereignisse senden",
    "View analytics": "Statistiken ansehen",
    "Follow the quick start": "Zur Schnellstartanleitung",
    "JavaScript Tracker": "JavaScript-Tracker",
    "Developer Guides": "Anleitungen für Entwickler",
    "Browse guides": "Anleitungen durchsuchen",
    "View tracker documentation": "Tracker-Dokumentation ansehen",
    "API reference": "API-Referenz",
    "Ready to build?": "Bereit für den Start?",
    "Get Started": "Loslegen",
    "View the API": "Zur API"
};
