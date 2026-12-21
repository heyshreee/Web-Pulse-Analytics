import { translator } from './translate';
import { API_DOMAIN, TRACKER_URL } from '../../../utils/urls';

// Match complete source strings so reordered sections keep their translations.
// Newly added content falls back to English until its translation is available.
const messages = new Map([
    // Deployment
    ["Cloud or self-hosted?", "Cloud ou auto-hébergement ?"],
    [
        "Compare WebPulse Cloud and Community, install a private instance with Docker Compose, and verify your first page view.",
        "Comparez WebPulse Cloud et Community, installez une instance privée avec Docker Compose et vérifiez que votre première page vue est enregistrée.",
    ],
    ["Choose who runs the service", "Qui gère le service ?"],
    ["Responsibility", "Responsabilité"],
    ["Self-hosted Community", "Community en auto-hébergement"],
    ["Operations", "Exploitation"],
    ["WebPulse manages updates and infrastructure", "WebPulse gère les mises à jour et l’infrastructure"],
    [
        "You manage updates, backups and recovery",
        "Vous gérez les mises à jour, les sauvegardes et la restauration",
    ],
    ["Data", "Données"],
    ["Managed storage with project access controls", "Stockage géré avec contrôle d’accès par projet"],
    ["Your own PostgreSQL volume", "Votre propre volume PostgreSQL"],
    ["Accounts", "Comptes"],
    ["WebPulse accounts and plan limits", "Comptes WebPulse et limites du forfait"],
    ["Local accounts and instance rate limits", "Comptes locaux et limites de requêtes par instance"],
    ["Billing", "Facturation"],
    ["Features depend on your plan", "Les fonctionnalités dépendent du forfait"],
    ["No payment provider required", "Aucun prestataire de paiement requis"],
    ["Use Cloud", "Utiliser Cloud"],
    ["Start with a hosted project.", "Commencez par un projet hébergé."],
    ["Run Community", "Exécuter Community"],
    ["Install on a private machine.", "Installez le service sur une machine privée."],
    ["Start with Cloud", "Démarrer avec Cloud"],
    [
        "Sign in to the hosted dashboard, create a project and verify your website origin. Copy the project’s installation snippet into your site. Open a page and check the dashboard for a visit. Your plan determines your quotas and Beta access.",
        "Connectez-vous au tableau de bord hébergé, créez un projet et vérifiez l’origine de votre site. Copiez l’extrait de code d’installation du projet sur le site. Ouvrez une page et vérifiez que la visite apparaît dans le tableau de bord. Votre forfait détermine vos quotas et votre accès à la version bêta.",
    ],
    ["Install the tracker", "Installer le script de suivi"],
    ["Set up your first project.", "Configurez votre premier projet."],
    ["Compare plans", "Comparer les forfaits"],
    ["Review Cloud limits and features.", "Consultez les limites et les fonctionnalités de Cloud."],
    ["Run Community locally", "Exécuter Community en local"],
    [
        "Install Docker Compose v2. Use the GitHub repository link in the footer to get a WebPulse checkout containing docker-compose.self-host.yml. Reserve local ports 3000, 5173–5175 and 8080. The stack includes PostgreSQL 17, PostgREST and a private gateway.",
        "Installez Docker Compose v2. Suivez le lien GitHub en pied de page pour récupérer une copie du dépôt WebPulse contenant docker-compose.self-host.yml. Réservez les ports locaux 3000, 5173 à 5175 et 8080. L’installation comprend PostgreSQL 17, PostgREST et une passerelle privée.",
    ],
    [
        "Create an owner-only `.env` file at the repository root. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.",
        "Créez à la racine du dépôt un fichier `.env` accessible uniquement à son propriétaire. Définissez `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` et `BILLING_HOLD=true`.",
    ],
    [
        "Generate four independent 32-byte hex strings for `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET`. Store them securely.",
        "Générez quatre chaînes hexadécimales indépendantes de 32 octets pour `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` et `JWT_SECRET`. Conservez-les en lieu sûr.",
    ],
    [
        "Set `SELF_HOSTED_ADMIN_EMAIL` and `SELF_HOSTED_ADMIN_PASSWORD` for the first start. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote the password in the file.",
        "Définissez `SELF_HOSTED_ADMIN_EMAIL` et `SELF_HOSTED_ADMIN_PASSWORD` pour le premier démarrage. Utilisez de 16 à 72 caractères ASCII imprimables sans espaces, dont des majuscules, des minuscules, des chiffres et des signes de ponctuation. Entourez le mot de passe d’apostrophes dans le fichier.",
    ],
    ["From the repository root", "Depuis la racine du dépôt"],
    [
        "Check that cloudMode and billingEnabled are false. Sign in at `http://localhost:5173` and check database access in Settings. Remove the two administrator variables from the file and shell. Run `wp down` followed by `wp up -d --wait` in the same shell. Keep the volume and verify you can sign in again.",
        "Vérifiez que cloudMode et billingEnabled valent false. Connectez-vous à `http://localhost:5173` et vérifiez l’accès à la base de données dans Settings. Supprimez les deux variables d’administration du fichier et de l’environnement du terminal. Dans ce même terminal, exécutez `wp down` puis `wp up -d --wait`. Gardez le volume et vérifiez que vous pouvez vous reconnecter.",
    ],
    [
        "Create a project and authorize a local HTTP test origin. Replace YOUR_TRACKING_ID below and add the snippet on that origin. Open the page and confirm the browser sends the visit to your local API. Check the dashboard for the new visit.",
        "Créez un projet et autorisez une origine HTTP locale de test. Remplacez YOUR_TRACKING_ID dans le code ci-dessous et insérez-le sur une page de cette origine. Ouvrez la page et vérifiez que le navigateur envoie la visite à votre API locale. Retrouvez la visite dans le tableau de bord.",
    ],
    ["Local HTTP test only", "Test HTTP local uniquement"],
    ["Before public access", "Avant l’ouverture au public"],
    [
        "Keep development servers private. Use static frontend builds, your own HTTPS origins and a trusted proxy. Back up PostgreSQL and uploads separately and rehearse recovery. See docs/self-host-mode.md in your checkout for account management and maintenance. Emailed resets require a mail provider.",
        "Gardez les serveurs de développement privés. Utilisez des versions statiques de l’interface, vos propres origines HTTPS et un proxy de confiance. Sauvegardez séparément PostgreSQL et les fichiers envoyés, puis testez la restauration. Consultez docs/self-host-mode.md dans votre copie du dépôt pour la gestion des comptes et la maintenance. La réinitialisation par courriel nécessite un service de messagerie.",
    ],
    ["Test Cloud and Community", "Tester Cloud et Community"],
    [
        "Open `/api/v1/meta` on the API you plan to test. Use separate browser profiles and databases for each installation. Changing the dashboard URL alone cannot switch modes.",
        "Ouvrez `/api/v1/meta` sur l’API à tester. Utilisez des profils de navigateur et des bases de données distincts pour chaque installation. Modifier uniquement l’URL du tableau de bord ne change pas le mode de fonctionnement.",
    ],
    ["Environment", "Environnement"],
    ["What to check", "Points à vérifier"],
    ["Cloud on localhost", "Cloud sur localhost"],
    [
        "Run the disposable API with EDITION=cloud. Expect cloudMode=true. Sign in with a local account and compare the plan and limits in V1 with Beta access.",
        "Exécutez l’API temporaire de test avec EDITION=cloud. Vérifiez que vous obtenez cloudMode=true. Connectez-vous avec un compte local et comparez le forfait et les limites de la V1 avec l’accès à la bêta.",
    ],
    ["Community on localhost", "Community sur localhost"],
    [
        "Start the private stack above after freeing the local ports. Expect cloudMode=false and billingEnabled=false. Check instance settings and confirm a project survives a restart with the same volume.",
        "Libérez les ports locaux, puis démarrez les services privés décrits ci-dessus. Vérifiez que vous obtenez cloudMode=false et billingEnabled=false. Contrôlez les paramètres de l’instance et vérifiez que le projet reste accessible après un redémarrage avec le même volume.",
    ],
    ["Hosted Cloud", "Cloud hébergé"],
    [
        "Use an existing account. Open a project and compare usage and access with your plan. Leave checkout and project settings unchanged.",
        "Utilisez un compte existant. Ouvrez un projet et comparez la consommation et les droits d’accès à votre forfait. Laissez le paiement et les paramètres du projet inchangés.",
    ],
    ["Your Community host", "Votre serveur Community"],
    [
        "Use your own HTTPS dashboard and API. Verify the tracker sends events only to your API. Check recovery from a backup on an isolated machine.",
        "Utilisez votre propre tableau de bord et votre API en HTTPS. Vérifiez que le script envoie les événements uniquement à votre API. Testez la restauration d’une sauvegarde sur une machine isolée.",
    ],
    [
        "For a local tracking check, use a fresh project and open one permitted test page. Check the request destination in the Network panel and look for the page in the dashboard. Keep payment tests in a separate Cloud sandbox using Razorpay Test Mode. See docs/manual-testing.md in the repository for the full checklist.",
        "Pour tester le suivi local, créez un projet et ouvrez une page de test autorisée. Vérifiez la destination de la requête dans l’onglet Réseau du navigateur et cherchez la page dans le tableau de bord. Testez les paiements dans un environnement Cloud isolé avec Razorpay en mode test. La liste complète des contrôles figure dans docs/manual-testing.md dans le dépôt.",
    ],

    // Getting started
    ["Getting Started", "Premiers pas"],
    [
        "Set up WebPulse tracking and see your first analytics in minutes.",
        "Configurez le suivi WebPulse et consultez vos premières statistiques en quelques minutes.",
    ],
    ["Introduction", "Présentation"],
    [
        "WebPulse collects website activity — page views and custom events — and makes it available through a real-time dashboard and a small REST API. Everything is tied to a project: a project owns its tracking configuration, its analytics data, and a `tracking ID` used by the tracker and the API.",
        "WebPulse enregistre les pages vues et les événements personnalisés sur votre site. Vous pouvez consulter cette activité via un tableau de bord en temps réel et une API REST simple. Chaque projet dispose de sa propre configuration de suivi, de ses données statistiques et d’un `identifiant de suivi` utilisé par le script et l’API.",
    ],
    [
        "This guide covers the core workflow: create a project, add tracking, send events, and view analytics.",
        "Ce guide présente les principales étapes pour créer un projet, installer le suivi, envoyer des événements et consulter les statistiques.",
    ],
    ["Quick Start", "Démarrage rapide"],
    ["Create a project", "Créez un projet"],
    [
        "Sign in to your WebPulse console and create a project. WebPulse generates a tracking ID for that project, which you will use to configure tracking and authenticate public API requests.",
        "Connectez-vous à la console WebPulse et créez un projet. WebPulse génère pour ce projet un identifiant de suivi qui sert à configurer le suivi et à authentifier les requêtes à l’API publique.",
    ],
    ["Add the tracker to your website", "Ajoutez le script de suivi à votre site"],
    [
        "Add the tracking script and initialize it with your tracking ID.",
        "Insérez le script et initialisez-le avec votre identifiant de suivi.",
    ],
    ["Open your dashboard", "Ouvrez le tableau de bord"],
    [
        "Once events arrive, your project overview in the console shows real-time visitors, page views, referrers, devices, and top pages.",
        "Dès que les événements arrivent, la vue d’ensemble du projet affiche les visiteurs en temps réel, les pages vues, les sites référents, les appareils et les pages les plus consultées.",
    ],
    ["Query analytics by API (optional)", "Interrogez l’API de statistiques (facultatif)"],
    [
        "Retrieve view counts directly from your backend.",
        "Récupérez le nombre de vues directement depuis votre serveur.",
    ],
    ["Deployed domain", "Domaine de l’installation"],
    [
        `Replace ${API_DOMAIN} with the API domain your deployment actually uses before pointing production traffic at it.`,
        `Remplacez ${API_DOMAIN} par le domaine de l’API de votre installation avant d’y diriger le trafic de production.`,
    ],
    ["Concepts", "Notions clés"],
    [
        "`Tracking ID` — a public identifier for your project. The tracking script and the public API use it (as the `x-api-key` header) to attribute events to a project.",
        "`Identifiant de suivi` — Identifiant public de votre projet. Le script et l’API publique l’utilisent pour attribuer les événements à un projet. L’API le reçoit dans l’en-tête `x-api-key`.",
    ],
    [
        "`Events` — the unit of tracking. A page view (`page_view`) is the default; you can also send custom events.",
        "`Événements` — Unité de base du suivi. La page vue (`page_view`) est l’événement par défaut. Vous pouvez aussi envoyer des événements personnalisés.",
    ],
    [
        "`Sessions` — visitors are grouped into sessions so activity can be understood as visits, not an undifferentiated stream of events.",
        "`Sessions` — Elles regroupent l’activité des visiteurs pour permettre une analyse par visite.",
    ],
    [
        "`Allowed origins` — restrict browser-based tracking to domains you approve in your project settings.",
        "`Origines autorisées` — Elles limitent le suivi dans le navigateur aux domaines que vous approuvez dans les paramètres du projet.",
    ],
    [
        "`Console credentials` — protected project and account credentials for authenticated (server-side) requests. Never ship these to the browser.",
        "`Identifiants de la console` — Identifiants protégés du projet et du compte pour les requêtes authentifiées côté serveur. Ne les envoyez jamais au navigateur.",
    ],

    // Tracking
    ["Tracking", "Suivi"],
    [
        "Collect page views and custom events from your website.",
        "Enregistrez les pages vues et les événements personnalisés sur votre site.",
    ],
    ["Installation", "Mise en place"],
    [
        "Add the WebPulse tracker to your page with a single script tag and configure it with your tracking ID:",
        "Ajoutez le script de suivi WebPulse à votre page avec une seule balise script et configurez-le avec votre identifiant de suivi.",
    ],
    ["Tracking snippet", "Extrait de code de suivi"],
    [
        "Place the snippet on every page you want to track. The tracker is a small standalone function with no dependencies; it sends events with `navigator.sendBeacon` when available and falls back to `fetch` with `keepalive`.",
        "Insérez ce code dans chaque page à suivre. Le script est une petite fonction autonome sans dépendances. Il envoie les événements avec `navigator.sendBeacon` si possible, sinon avec `fetch` et l’option `keepalive`.",
    ],
    ["Served from your API", "Depuis votre API"],
    [
        `The tracking script is served at ${TRACKER_URL}. Replace the domain with the one your deployment actually uses.`,
        `Le script de suivi est disponible à l’adresse ${TRACKER_URL}. Remplacez le domaine par celui de votre installation.`,
    ],
    ["Tracking ID", "Identifiant de suivi"],
    [
        "Every project has a tracking ID shown in the project settings. It identifies the project whenever events are sent.",
        "Chaque projet possède un identifiant de suivi visible dans ses paramètres. Il identifie le projet à chaque envoi d’événements.",
    ],
    [
        "The tracking ID is **public**: it travels in the browser and in API request headers. Treat it as an identifier, never a secret. Requests made with it are still subject to your plan usage limits and, for browser tracking, allowed-origin checks.",
        "L’identifiant de suivi est **public**. Il circule dans le navigateur et dans les en-têtes des requêtes à l’API. Ne le traitez jamais comme un secret. Les limites de votre forfait s’appliquent aux requêtes qui l’utilisent, ainsi que le contrôle des origines autorisées pour le suivi dans le navigateur.",
    ],
    ["Tracker: passed to `tracker('init', ...)`.", "Le script le reçoit via `tracker('init', ...)`."],
    ["REST API: sent as the `x-api-key` header.", "L’API REST le reçoit dans l’en-tête `x-api-key`."],
    [
        "Legacy endpoints: embedded in the URL path (`/track/:trackingId`).",
        "Les anciennes routes l’intègrent au chemin de l’URL (`/track/:trackingId`).",
    ],
    ["Page Views", "Pages vues"],
    [
        "`tracker('track', 'page_view')` records a page view. The tracker automatically attaches the page URL, the referring document, and the visitor's user agent.",
        "`tracker('track', 'page_view')` enregistre une page vue. Le script ajoute automatiquement l’URL de la page, le document référent et l’agent utilisateur du visiteur.",
    ],
    ["`url` — the page's current URL.", "`url` — URL actuelle de la page."],
    ["`referrer` — the referring document, if any.", "`referrer` — Document référent, le cas échéant."],
    [
        "`userAgent` — the visitor's browser user agent.",
        "`userAgent` — Agent utilisateur du navigateur du visiteur.",
    ],
    [
        "The view is counted against your monthly view allowance and appears in your project analytics. WebPulse filters known bots and de-duplicates rapid repeat hits on the same visitor key.",
        "La page vue est comptabilisée dans votre quota mensuel et apparaît dans les statistiques du projet. WebPulse filtre les robots connus et élimine les accès répétés à très court intervalle pour une même clé de visiteur.",
    ],
    ["Sessions", "Sessions de visite"],
    [
        "WebPulse groups visitor activity into sessions so you can reason about visits rather than an undifferentiated event stream. Sessions are derived server-side from the visitor key produced for a request (based on the visitor's IP, user agent, and your project).",
        "WebPulse regroupe l’activité en sessions pour analyser les visites. Le serveur détermine la session à partir de la clé de visiteur générée pour la requête selon l’adresse IP du visiteur, son agent utilisateur et votre projet.",
    ],
    [
        "Sessions appear throughout the console: live visitors, project activity, and the analytics overview. Repeated activity from the same visitor refreshes their session instead of creating a new one.",
        "Les sessions apparaissent dans plusieurs vues de la console, dont les visiteurs en direct, l’activité du projet et la synthèse des statistiques. Une nouvelle activité du même visiteur actualise sa session au lieu d’en créer une autre.",
    ],

    // Custom events
    ["Custom Events", "Événements personnalisés"],
    ["Send events beyond page views.", "Envoyez des événements autres que des pages vues."],
    [
        "Besides page views, the tracker can send any named event:",
        "En plus des pages vues, le script peut envoyer tout événement auquel vous donnez un nom.",
    ],
    [
        "Pass extra data as a third argument; the tracker merges it into the payload sent to the API:",
        "Passez les données supplémentaires en troisième argument. Le script les intègre aux données envoyées à l’API.",
    ],
    ["Stored fields", "Champs enregistrés"],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and any additional fields are accepted on the wire but are not stored today.",
        "Seuls `url`, `referrer` et `title` sont conservés. L’API accepte le nom de l’événement et les champs supplémentaires, mais ne les enregistre pas actuellement.",
    ],
    [
        "Custom events follow the same path as page views: they are subject to bot filtering, duplicate protection, and your monthly usage limits.",
        "Les événements personnalisés sont soumis aux mêmes règles que les pages vues pour le filtrage des robots, la détection des doublons et les limites mensuelles.",
    ],

    // API reference
    ["API Reference", "Référence de l’API"],
    [
        "Send events and retrieve analytics programmatically.",
        "Envoyez des événements et consultez les statistiques depuis votre application.",
    ],
    ["Overview", "Vue d’ensemble"],
    [
        `The WebPulse API is a REST API served under the \`/api/v1\` prefix. The base URL is \`${API_DOMAIN}\` — replace it with the API domain your deployment uses before pointing production traffic at it.`,
        `L’API REST de WebPulse utilise le préfixe \`/api/v1\`. L’URL de base est \`${API_DOMAIN}\`. Remplacez-la par le domaine de votre API avant d’y diriger le trafic de production.`,
    ],
    [
        "There is no public WebSocket API at this time. Real-time updates are consumed through the WebPulse console.",
        "Il n’existe pas encore d’API WebSocket publique. Les mises à jour en temps réel sont accessibles dans la console WebPulse.",
    ],
    ["Two access levels exist:", "Il existe deux niveaux d’accès."],
    [
        "`Public (tracking ID)` — the tracker and public endpoints authenticate with your project's tracking ID. Safe to send from the browser.",
        "`Public (identifiant de suivi)` — Le script et les points d’accès publics utilisent l’identifiant de suivi du projet pour l’authentification. Vous pouvez l’envoyer depuis le navigateur.",
    ],
    [
        "`Console session (protected)` — project and account endpoints require a signed-in console session. These back the dashboard and should not be called from client-side code in your applications.",
        "`Session de console (protégée)` — Les opérations sur les projets et les comptes nécessitent une session ouverte dans la console. Elles alimentent le tableau de bord. Ne les appelez pas depuis le code de vos applications exécuté dans le navigateur.",
    ],
    ["Endpoints", "Points d’accès"],
    ["Public endpoints:", "Points d’accès publics"],
    ["Method", "Méthode"],
    ["Path", "Chemin"],
    ["Auth", "Authentification"],
    ["Description", "Description de l’opération"],
    ["Send a page view or custom event", "Envoyer une page vue ou un événement personnalisé"],
    ["Tracking script", "Script de suivi"],
    ["path ID (legacy)", "Identifiant dans le chemin (ancienne version)"],
    ["Send an event with the ID in the URL", "Envoyer un événement avec l’identifiant dans l’URL"],
    ["View count for a project", "Nombre de vues d’un projet"],
    ["View count, optionally filtered by URL", "Nombre de vues avec filtre facultatif par URL"],
    ["Legacy vs standard", "Routes anciennes et standard"],
    [
        "New integrations should use the standard endpoints (`POST /track/events`, `GET /analytics/count`). The path-based `/track/:trackingId` endpoints exist for compatibility.",
        "Pour toute nouvelle intégration, utilisez les routes standard (`POST /track/events`, `GET /analytics/count`). Les routes `/track/:trackingId` sont conservées pour assurer la compatibilité.",
    ],
    [
        "Authenticated console endpoints (used by the WebPulse dashboard):",
        "Points d’accès authentifiés de la console utilisés par le tableau de bord WebPulse",
    ],
    ["Dashboard overview stats", "Synthèse des statistiques du tableau de bord"],
    ["Project overview stats", "Synthèse des statistiques du projet"],
    ["Detailed traffic stats", "Statistiques de trafic détaillées"],
    ["Top pages", "Pages les plus vues"],
    ["Recent project activity", "Activité récente du projet"],
    ["Errors", "Erreurs"],
    ["Errors use a consistent shape:", "Toutes les erreurs suivent le même format."],
    ["Error response", "Réponse d’erreur"],
    [
        "`code` is a machine-readable error code when available:",
        "Lorsqu’il est présent, le champ `code` contient un code d’erreur interprétable par votre application.",
    ],
    ["Status", "Statut"],
    ["Code", "Code d’erreur"],
    ["Meaning", "Signification"],
    ["Malformed request or invalid parameters", "Requête mal formée ou paramètres invalides"],
    ["Missing or invalid authentication", "Authentification manquante ou invalide"],
    ["Tracking ID not recognized", "Identifiant de suivi inconnu"],
    ["Project disabled or origin not allowed", "Projet désactivé ou origine non autorisée"],
    ["Plan usage limit reached", "Limite d’utilisation du forfait atteinte"],
    ["Route, project, or resource not found", "Route, projet ou ressource introuvable"],
    ["Too many requests (rate limit)", "Trop de requêtes dans un intervalle donné"],
    [
        "Tracking endpoints return `{ \"success\": true }` on success; see the Track Events and Analytics references for their response bodies.",
        "En cas de succès, les routes de suivi renvoient `{ \"success\": true }`. Consultez les références des API de suivi des événements et de statistiques pour connaître le contenu de leurs réponses.",
    ],

    // Authentication
    ["API Authentication", "Authentification à l’API"],
    [
        "Public tracking IDs versus protected console sessions.",
        "Identifiants de suivi publics et sessions protégées de la console.",
    ],
    ["Tracking ID (public)", "Identifiant de suivi (public)"],
    [
        "Public tracking endpoints authenticate with your project tracking ID in the `x-api-key` header:",
        "Pour authentifier une requête de suivi publique, transmettez l’identifiant de suivi du projet dans l’en-tête `x-api-key`.",
    ],
    ["Header example", "Exemple d’en-tête"],
    [
        "The tracking ID is public by design — it identifies your project in the browser. Use the same ID for every public call; the rate limiter and your plan usage limits still apply.",
        "L’identifiant de suivi est public par conception. Il identifie le projet dans le navigateur. Utilisez le même identifiant pour chaque appel public. Les limites de fréquence et les quotas de votre forfait restent applicables.",
    ],
    ["Console session (protected)", "Session de console (protégée)"],
    [
        "Endpoints in the `analytics` namespace that return project or account data require a signed-in console session. These are consumed by your WebPulse dashboard and are not meant for client-side browser calls in your applications.",
        "Les routes de l’espace `analytics` qui renvoient des données de projet ou de compte exigent une session ouverte dans la console. Elles sont destinées au tableau de bord WebPulse. Évitez de les appeler depuis le navigateur dans vos applications.",
    ],
    [
        "The session is delivered as an `HttpOnly` cookie by the sign-in endpoint — the token is never returned in a response body and is never readable from page scripts. State-changing calls must also send the `X-Requested-With` header (the CSRF control).",
        "À la connexion, le serveur fournit la session sous forme de cookie `HttpOnly`. Le jeton ne figure jamais dans le corps de la réponse et les scripts de la page ne peuvent pas le lire. Toute requête qui modifie des données doit également envoyer l’en-tête `X-Requested-With` pour la protection CSRF.",
    ],
    ["Security warning", "Avertissement de sécurité"],
    [
        "Never expose console credentials in browser-side JavaScript, public repositories, or client applications. Keep server-side credentials on your server.",
        "N’exposez jamais les identifiants de la console dans le JavaScript du navigateur, les dépôts publics ou les applications clientes. Gardez les identifiants du serveur sur le serveur.",
    ],
    ["Legacy path-based tracking", "Suivi par les anciennes routes"],
    [
        "Legacy tracking endpoints accept the tracking ID in the URL path (`/track/:trackingId`). They are maintained for compatibility; new integrations should prefer `POST /track/events` with the `x-api-key` header.",
        "Les anciennes routes de suivi acceptent l’identifiant dans le chemin de l’URL (`/track/:trackingId`). Elles restent disponibles pour assurer la compatibilité. Pour les nouvelles intégrations, privilégiez `POST /track/events` avec l’en-tête `x-api-key`.",
    ],

    // Sending events
    ["Track Events API", "API de suivi des événements"],
    ["Send page views and custom events", "Envoyez des pages vues et des événements personnalisés"],
    ["Send a single tracking event to WebPulse.", "Envoyez un seul événement de suivi à WebPulse."],
    ["Endpoint", "Point d’accès"],
    ["Request body", "Corps de la requête"],
    ["Parameters:", "Paramètres"],
    ["Parameter", "Paramètre"],
    ["Type", "Type de donnée"],
    [
        "Event name, e.g. `page_view`. Accepted on the wire, but not stored today.",
        "Nom de l’événement, par exemple `page_view`. L’API l’accepte sans l’enregistrer actuellement.",
    ],
    ["Page URL the event occurred on", "URL de la page où l’événement a eu lieu"],
    ["Referring URL, if any", "URL de référence, le cas échéant"],
    ["Optional page title", "Titre facultatif de la page"],
    [
        "Optional user agent; defaults to the request header",
        "Agent utilisateur facultatif. Par défaut, la valeur de l’en-tête de la requête est utilisée",
    ],
    [
        "Of the fields in the table above, `url`, `referrer`, and `title` are persisted. The event name and any extra fields in the request body are accepted on the wire but are not stored today.",
        "Parmi les champs ci-dessus, `url`, `referrer` et `title` sont conservés. L’API accepte le nom de l’événement et les champs supplémentaires du corps de la requête, mais ne les enregistre pas actuellement.",
    ],
    ["Response", "Réponse"],
    [
        "Server-side processing: known bots are filtered, rapid duplicate hits on the same visitor key are dropped, the hit is credited to the project's monthly usage, and a visitor record plus a page view are stored.",
        "Le serveur filtre les robots connus et élimine les doublons rapprochés pour une même clé de visiteur. Il comptabilise l’accès dans le quota mensuel du projet et enregistre une fiche visiteur et une page vue.",
    ],
    ["Legacy: POST /track/:trackingId", "Ancienne route POST /track/:trackingId"],
    [
        "A compatibility endpoint that sends the tracking ID in the URL path instead of the `x-api-key` header.",
        "Cette route de compatibilité reçoit l’identifiant de suivi dans le chemin de l’URL plutôt que dans l’en-tête `x-api-key`.",
    ],

    // Analytics
    ["Analytics API", "API de statistiques"],
    [
        "Retrieve view counts and project analytics.",
        "Consultez le nombre de vues et les statistiques du projet.",
    ],
    ["Get the total view count for a project.", "Obtenez le nombre total de vues d’un projet."],
    [
        "Filter by page path with `url`. The value is matched against page URLs, so a path such as `/pricing` counts views for that page:",
        "Filtrez les résultats par chemin de page avec `url`. La valeur est comparée aux URL des pages. Par exemple, `/pricing` compte les vues de cette page.",
    ],
    ["Filtered endpoint", "Requête avec filtre"],
    [
        "Protected endpoint that returns account-level dashboard statistics: real-time visitors, traffic over time, recent activity, top referrers, unique visitors, device breakdown, and top pages.",
        "Cette route protégée renvoie les statistiques du compte affichées dans le tableau de bord. Elles incluent les visiteurs en temps réel, l’évolution du trafic, l’activité récente, les principaux sites référents, les visiteurs uniques, la répartition par appareil et les pages les plus vues.",
    ],
    ["Console session required", "Session de console requise"],
    [
        "This endpoint requires a signed-in console session and backs the WebPulse dashboard. Call it from your backend when you need account-level analytics.",
        "Cette route nécessite une session ouverte dans la console et alimente le tableau de bord WebPulse. Appelez-la depuis votre serveur pour obtenir les statistiques du compte.",
    ],
    ["Project analytics", "Statistiques du projet"],
    [
        "Protected project endpoints return the same class of analytics scoped to a single project:",
        "Les routes protégées d’un projet renvoient le même type de statistiques pour ce seul projet.",
    ],
    ["Returns", "Résultat"],
    ["Project summary", "Résumé du projet"],
    ["Recent activity", "Activité récente"],

    // JavaScript tracker
    ["JavaScript Tracker", "Script de suivi JavaScript"],
    [
        "Integrate WebPulse into your frontend with a single function.",
        "Intégrez WebPulse à votre interface avec une seule fonction.",
    ],
    ["The tracker function", "La fonction de suivi"],
    [
        `Loading \`${API_DOMAIN}/api/v1/track/script.js\` exposes a global \`window.tracker\` function with two commands:`,
        `Le chargement de \`${API_DOMAIN}/api/v1/track/script.js\` rend disponible la fonction globale \`window.tracker\`, qui accepte deux commandes.`,
    ],
    [
        "`init` sets the tracking ID for subsequent calls; `track` sends an event.",
        "`init` définit l’identifiant de suivi pour les appels suivants et `track` envoie un événement.",
    ],
    ["Configuration", "Paramétrage"],
    [
        `\`Script URL\` — load the tracker from \`${API_DOMAIN}/api/v1/track/script.js\` (use your deployment's domain).`,
        `\`URL du script\` — Chargez le script depuis \`${API_DOMAIN}/api/v1/track/script.js\` en utilisant le domaine de votre installation.`,
    ],
    [
        "`Initialization` — call `init` with your tracking ID before tracking events.",
        "`Initialisation` — Appelez `init` avec votre identifiant de suivi avant de suivre des événements.",
    ],
    [
        "`Auto-init` — when the tracking ID is included in the script URL (`/track/:trackingId/script.js`), the tracker initializes itself and sends a `page_view` on load.",
        "`Initialisation automatique` — Si l’URL du script contient l’identifiant de suivi (`/track/:trackingId/script.js`), le script s’initialise et envoie un événement `page_view` au chargement.",
    ],
    [
        "`Transport` — events are sent with `navigator.sendBeacon` when available, falling back to `fetch` with `keepalive`.",
        "`Envoi` — Les événements sont envoyés avec `navigator.sendBeacon` si possible, sinon avec `fetch` et l’option `keepalive`.",
    ],
    ["Events", "Événements"],
    [
        "Every event carries `event`, `url` (from `window.location.href`), `referrer` (from `document.referrer`), and your user agent. Pass extra fields as the third argument; they merge into the payload sent to the API.",
        "Chaque événement inclut `event`, `url` (issu de `window.location.href`), `referrer` (issu de `document.referrer`) et votre agent utilisateur. Passez les champs supplémentaires en troisième argument pour les intégrer aux données envoyées à l’API.",
    ],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and extra fields are accepted but not stored today.",
        "Seuls `url`, `referrer` et `title` sont conservés. Le nom de l’événement et les champs supplémentaires sont acceptés sans être enregistrés actuellement.",
    ],

    // Integration guides
    ["Developer Guides", "Guides de développement"],
    ["Practical guides for integrating WebPulse.", "Guides pratiques pour intégrer WebPulse."],
    ["Guides", "Guides pratiques"],
    [
        "Step-by-step guides for common integration scenarios.",
        "Procédures détaillées pour les intégrations courantes.",
    ],
    ["Add WebPulse to a React application", "Ajouter WebPulse à une application React"],
    [
        "Track route changes and custom interactions in a Single Page App.",
        "Suivez les changements de route et les interactions personnalisées dans une application monopage.",
    ],
    ["Add WebPulse to a JavaScript website", "Ajouter WebPulse à un site JavaScript"],
    [
        "Plain-JS setup for page views and interaction events.",
        "Configurez le suivi des pages vues et des interactions en JavaScript sans bibliothèque supplémentaire.",
    ],
    ["Track custom events end to end", "Suivre un événement personnalisé de bout en bout"],
    [
        "From tracker call to your project activity feed.",
        "De l’appel du script au fil d’activité du projet.",
    ],
    ["Query analytics through the API", "Interroger l’API de statistiques"],
    [
        "Retrieve counts and account-level analytics.",
        "Récupérez les décomptes et les statistiques du compte.",
    ],
    [
        "Add the tracker and initialize it once, then fire events on user interaction:",
        "Ajoutez le script et initialisez-le une seule fois, puis envoyez des événements lors des interactions des visiteurs.",
    ],
    [
        "Custom events start as a tracker call and end in your project activity:",
        "Le suivi d’un événement personnalisé commence par un appel du script et se termine dans le fil d’activité du projet.",
    ],
    [
        "Custom events count toward your monthly usage the same way page views do, and they appear in your project activity feed.",
        "Les événements personnalisés comptent dans le quota mensuel au même titre que les pages vues et figurent dans le fil d’activité du projet.",
    ],
    ["Public endpoints", "Routes publiques"],
    [
        "For richer account-level analytics, authenticate with a console session and call `/analytics/overview`, or the project-scoped `/analytics/projects/:id/*` endpoints, from your backend.",
        "Pour obtenir des statistiques plus détaillées sur le compte, authentifiez-vous avec une session de console. Depuis votre serveur, appelez `/analytics/overview` ou les routes du projet `/analytics/projects/:id/*`.",
    ],

    // React
    [
        "Track route changes and events in a Single Page App.",
        "Suivez les changements de route et les événements dans une application monopage.",
    ],
    ["Tracking in an SPA", "Suivi dans une application monopage"],
    [
        "Single Page Apps don't reload the page on navigation, so a one-time page load doesn't capture every view. The common pattern is to load the tracker once and send `page_view` whenever the route changes.",
        "La navigation dans une application monopage ne recharge pas la page. Le seul chargement initial ne suffit donc pas à comptabiliser toutes les vues. En général, on charge le script une fois et on envoie `page_view` à chaque changement de route.",
    ],
    ["Setup", "Mise en service"],
    [
        "Add the tracking script to `index.html`, then send a view on every route change:",
        "Ajoutez le script de suivi à `index.html`, puis envoyez une vue à chaque changement de route.",
    ],
    [
        "Call `usePageTracking()` once in your root component so every navigation sends a `page_view`.",
        "Appelez `usePageTracking()` une fois dans le composant racine pour envoyer un événement `page_view` à chaque navigation.",
    ],
    ["Custom events from React", "Événements personnalisés depuis React"],
    [
        "Fire custom events from handlers. Ensure `init` has been called before tracking events.",
        "Déclenchez les événements personnalisés dans les gestionnaires d’événements. Assurez-vous d’avoir appelé `init` avant de commencer le suivi.",
    ],

    // Security
    ["Security Guide", "Guide de sécurité"],
    ["Integrate analytics without exposing secrets.", "Intégrez les statistiques sans exposer de secrets."],
    ["API keys & credentials", "Clés d’API et identifiants"],
    ["WebPulse has two kinds of credentials:", "WebPulse utilise deux types d’identifiants."],
    [
        "`Tracking ID` — public. Identifies your project for tracking; safe in the browser; sent as `x-api-key`.",
        "`Identifiant de suivi` — Public, il identifie votre projet pour le suivi. Utilisable dans le navigateur, il est transmis dans l’en-tête `x-api-key`.",
    ],
    [
        "`Console credentials` — protected. Authorize account and project endpoints; never ship these to the browser.",
        "`Identifiants de la console` — Protégés, ils autorisent l’accès aux routes du compte et du projet. Ne les envoyez jamais au navigateur.",
    ],
    ["Allowed origins", "Origines autorisées"],
    [
        "Project settings let you restrict browser-based tracking to approved origins. Tracking requests from origins outside the allow-list are rejected.",
        "Les paramètres du projet permettent de limiter le suivi depuis le navigateur aux origines approuvées. Les requêtes de suivi provenant d’autres origines sont rejetées.",
    ],
    [
        "The allow-list is applied on every tracking endpoint, including `POST /api/v1/track/events`.",
        "La liste des origines autorisées s’applique à toutes les routes de suivi, y compris `POST /api/v1/track/events`.",
    ],
    [
        "It is not applied to requests that carry no browser `Origin` header — the check is an abuse control, not authentication.",
        "Les requêtes sans en-tête `Origin` du navigateur échappent à cette vérification. Ce contrôle vise à limiter les abus et ne remplace pas l’authentification.",
    ],
    ["Not authentication", "Limites du contrôle d’origine"],
    [
        "Allowed origins are an abuse-control mechanism, not authentication. The tracking ID itself is public — anyone can read it from your page, and a client that sends no `Origin` header is never origin-checked.",
        "La liste des origines autorisées aide à prévenir les abus sans authentifier les clients. L’identifiant de suivi est public et visible dans la page. Un client qui omet l’en-tête `Origin` ne fait l’objet d’aucun contrôle d’origine.",
    ],
    ["Best practices", "Bonnes pratiques"],
    [
        "Serve tracking and API traffic over HTTPS.",
        "Utilisez HTTPS pour le trafic de suivi et les échanges avec l’API.",
    ],
    [
        "Keep console and account credentials server-side, in environment variables or a secret manager.",
        "Conservez les identifiants de la console et du compte côté serveur dans des variables d’environnement ou un gestionnaire de secrets.",
    ],
    [
        "Prefer the `x-api-key` header endpoints for client-side integration.",
        "Pour une intégration côté client, privilégiez les routes utilisant l’en-tête `x-api-key`.",
    ],
    [
        "Review committed code and public repositories for leaked console credentials (the public tracking ID is fine to commit as a client-side constant).",
        "Vérifiez le code enregistré et les dépôts publics pour détecter toute fuite d’identifiants de la console. Vous pouvez inclure l’identifiant de suivi public comme constante côté client.",
    ],
    [
        "Set allowed origins to your site's domains before running heavy browser tracking.",
        "Configurez les domaines de votre site comme origines autorisées avant de traiter un volume important d’événements dans le navigateur.",
    ],
    [
        "Monitor your monthly usage so integrations never hit `LIMIT_EXCEEDED` unexpectedly.",
        "Surveillez votre consommation mensuelle pour éviter que vos intégrations ne rencontrent l’erreur `LIMIT_EXCEEDED` de façon inattendue.",
    ],
]);

export default translator(messages);

export const labels = {
    "Documentation": "Documentation",
    "Getting Started": "Premiers pas",
    "Cloud or self-hosted?": "Cloud ou auto-hébergement ?",
    "Introduction": "Présentation",
    "Quick Start": "Démarrage rapide",
    "Concepts": "Notions clés",
    "Tracking": "Suivi",
    "Installation": "Mise en place",
    "Tracking ID": "Identifiant de suivi",
    "Page Views": "Pages vues",
    "Custom Events": "Événements personnalisés",
    "Sessions": "Sessions",
    "Overview": "Vue d’ensemble",
    "Authentication": "Authentification",
    "Track Events": "Suivi des événements",
    "Analytics": "Statistiques",
    "Errors": "Erreurs",
    "Tracker": "Script de suivi",
    "Configuration": "Paramétrage",
    "Events": "Événements",
    "Guides": "Guides",
    "JavaScript Website": "Site JavaScript",
    "Analytics API": "API de statistiques",
    "Security": "Sécurité",
    "API Keys": "Clés d’API",
    "Allowed Origins": "Origines autorisées",
    "Best Practices": "Bonnes pratiques",
    "Close documentation menu": "Fermer le menu de la documentation",
    "Browse documentation": "Parcourir la documentation",
    "Search docs": "Rechercher dans la documentation",
    "Language": "Langue",
    "Close": "Fermer",
    "Suggested topics": "Sujets suggérés",
    "Search results": "Résultats de recherche",
    "No matches. Try a different term.": "Aucun résultat. Essayez un autre terme.",
    "Skip to content": "Aller au contenu",
    "WebPulse Documentation": "Documentation WebPulse",
    "Back to documentation home": "Retour à l’accueil de la documentation",
    "Copy code": "Copier le code",
    "Copy": "Copier",
    "Copied": "Copié",
    "Select code to copy": "Sélectionnez le code à copier",
    "API Reference": "Référence de l’API",
    "Security Guide": "Guide de sécurité",
    "Related guides": "Guides associés",
    "Read the guides": "Lire les guides",
    "All topics": "Tous les sujets",
    "Start tracking in minutes": "Configurez le suivi en quelques minutes",
    "Create project": "Créer un projet",
    "Get tracking ID": "Obtenir l’identifiant",
    "Add tracker": "Ajouter le script",
    "Send events": "Envoyer des événements",
    "View analytics": "Voir les statistiques",
    "Follow the quick start": "Suivre le guide de démarrage rapide",
    "JavaScript Tracker": "Script de suivi JavaScript",
    "Developer Guides": "Guides de développement",
    "Browse guides": "Parcourir les guides",
    "View tracker documentation": "Consulter la documentation du script",
    "API reference": "Référence de l’API",
    "Ready to build?": "Prêt à commencer ?",
    "Get Started": "Commencer",
    "View the API": "Consulter l’API"
};
