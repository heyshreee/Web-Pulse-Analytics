import { translator } from './translate';
import { API_DOMAIN, TRACKER_URL } from '../../../utils/urls';

// Match complete source strings so reordered sections keep their translations.
// Newly added content falls back to English until its translation is available.
const messages = new Map([
    // Deployment
    ["Cloud or self-hosted?", "Cloud ou hospedagem própria?"],
    [
        "Compare WebPulse Cloud and Community, install a private instance with Docker Compose, and verify your first page view.",
        "Compare o WebPulse Cloud e o Community, instale uma instância privada com o Docker Compose e confirme o registro da primeira visualização de página.",
    ],
    ["Choose who runs the service", "Escolha quem administra o serviço"],
    ["Responsibility", "Responsabilidade"],
    ["Self-hosted Community", "Community com hospedagem própria"],
    ["Operations", "Operação"],
    [
        "WebPulse manages updates and infrastructure",
        "O WebPulse gerencia as atualizações e a infraestrutura",
    ],
    [
        "You manage updates, backups and recovery",
        "Você gerencia as atualizações, os backups e a recuperação",
    ],
    ["Data", "Dados"],
    [
        "Managed storage with project access controls",
        "Armazenamento gerenciado com controle de acesso por projeto",
    ],
    ["Your own PostgreSQL volume", "Seu próprio volume do PostgreSQL"],
    ["Accounts", "Contas"],
    ["WebPulse accounts and plan limits", "Contas do WebPulse e limites do plano"],
    ["Local accounts and instance rate limits", "Contas locais e limites de requisições por instância"],
    ["Billing", "Cobrança"],
    ["Features depend on your plan", "Os recursos dependem do seu plano"],
    ["No payment provider required", "Dispensa um provedor de pagamentos"],
    ["Use Cloud", "Usar o Cloud"],
    ["Start with a hosted project.", "Comece com um projeto hospedado."],
    ["Run Community", "Executar o Community"],
    ["Install on a private machine.", "Instale o serviço em uma máquina privada."],
    ["Start with Cloud", "Primeiros passos com o Cloud"],
    [
        "Sign in to the hosted dashboard, create a project and verify your website origin. Copy the project’s installation snippet into your site. Open a page and check the dashboard for a visit. Your plan determines your quotas and Beta access.",
        "Entre no painel hospedado, crie um projeto e verifique a origem do seu site. Copie o trecho de instalação do projeto para o site. Abra uma página e procure a visita no painel. Seu plano determina as cotas e o acesso à versão beta.",
    ],
    ["Install the tracker", "Instalar o rastreador"],
    ["Set up your first project.", "Configure seu primeiro projeto."],
    ["Compare plans", "Comparar planos"],
    ["Review Cloud limits and features.", "Confira os limites e os recursos do Cloud."],
    ["Run Community locally", "Executar o Community localmente"],
    [
        "Install Docker Compose v2. Use the GitHub repository link in the footer to get a WebPulse checkout containing docker-compose.self-host.yml. Reserve local ports 3000, 5173–5175 and 8080. The stack includes PostgreSQL 17, PostgREST and a private gateway.",
        "Instale o Docker Compose v2. Siga o link do GitHub no rodapé para obter uma cópia do repositório do WebPulse com o arquivo docker-compose.self-host.yml. Reserve as portas locais 3000, 5173 a 5175 e 8080. A instalação inclui PostgreSQL 17, PostgREST e um gateway privado.",
    ],
    [
        "Create an owner-only `.env` file at the repository root. Set `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` and `BILLING_HOLD=true`.",
        "Crie um arquivo `.env` na raiz do repositório com acesso exclusivo para o proprietário. Defina `CLOUD_MODE=false`, `WP_MANAGED=false`, `BILLING_ENABLED=false` e `BILLING_HOLD=true`.",
    ],
    [
        "Generate four independent 32-byte hex strings for `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` and `JWT_SECRET`. Store them securely.",
        "Gere quatro sequências hexadecimais independentes de 32 bytes para `POSTGRES_PASSWORD`, `REST_DB_PASSWORD`, `REST_JWT_SECRET` e `JWT_SECRET`. Guarde-as em um local seguro.",
    ],
    [
        "Set `SELF_HOSTED_ADMIN_EMAIL` and `SELF_HOSTED_ADMIN_PASSWORD` for the first start. Use 16–72 printable ASCII characters without spaces, including upper and lowercase letters, digits and punctuation. Single-quote the password in the file.",
        "Defina `SELF_HOSTED_ADMIN_EMAIL` e `SELF_HOSTED_ADMIN_PASSWORD` para a primeira inicialização. Use de 16 a 72 caracteres ASCII imprimíveis sem espaços, incluindo letras maiúsculas e minúsculas, números e pontuação. Coloque a senha entre aspas simples no arquivo.",
    ],
    ["From the repository root", "Na raiz do repositório"],
    [
        "Check that cloudMode and billingEnabled are false. Sign in at `http://localhost:5173` and check database access in Settings. Remove the two administrator variables from the file and shell. Run `wp down` followed by `wp up -d --wait` in the same shell. Keep the volume and verify you can sign in again.",
        "Verifique se cloudMode e billingEnabled têm o valor false. Entre em `http://localhost:5173` e confira o acesso ao banco de dados em Settings. Remova as duas variáveis de administrador do arquivo e do ambiente do terminal. Nesse mesmo terminal, execute `wp down` e depois `wp up -d --wait`. Mantenha o volume e confirme que consegue entrar novamente.",
    ],
    [
        "Create a project and authorize a local HTTP test origin. Replace YOUR_TRACKING_ID below and add the snippet on that origin. Open the page and confirm the browser sends the visit to your local API. Check the dashboard for the new visit.",
        "Crie um projeto e autorize uma origem HTTP local de teste. Substitua YOUR_TRACKING_ID no código abaixo e insira o trecho em uma página dessa origem. Abra a página e confirme que o navegador envia a visita para sua API local. Procure a nova visita no painel.",
    ],
    ["Local HTTP test only", "Apenas para testes HTTP locais"],
    ["Before public access", "Antes de liberar o acesso público"],
    [
        "Keep development servers private. Use static frontend builds, your own HTTPS origins and a trusted proxy. Back up PostgreSQL and uploads separately and rehearse recovery. See docs/self-host-mode.md in your checkout for account management and maintenance. Emailed resets require a mail provider.",
        "Mantenha os servidores de desenvolvimento privados. Use versões estáticas do frontend, suas próprias origens HTTPS e um proxy de confiança. Faça backups separados do PostgreSQL e dos arquivos enviados e teste a recuperação. Para gerenciar contas e fazer a manutenção, consulte docs/self-host-mode.md na sua cópia do repositório. A redefinição por e-mail exige um provedor de e-mail.",
    ],
    ["Test Cloud and Community", "Testar o Cloud e o Community"],
    [
        "Open `/api/v1/meta` on the API you plan to test. Use separate browser profiles and databases for each installation. Changing the dashboard URL alone cannot switch modes.",
        "Abra `/api/v1/meta` na API que deseja testar. Use perfis de navegador e bancos de dados separados para cada instalação. Alterar apenas a URL do painel não muda o modo de operação.",
    ],
    ["Environment", "Ambiente"],
    ["What to check", "O que verificar"],
    ["Cloud on localhost", "Cloud em localhost"],
    [
        "Run the disposable API with EDITION=cloud. Expect cloudMode=true. Sign in with a local account and compare the plan and limits in V1 with Beta access.",
        "Execute a API temporária de teste com EDITION=cloud. Confira se a resposta inclui cloudMode=true. Entre com uma conta local e compare o plano e os limites da V1 com o acesso à versão beta.",
    ],
    ["Community on localhost", "Community em localhost"],
    [
        "Start the private stack above after freeing the local ports. Expect cloudMode=false and billingEnabled=false. Check instance settings and confirm a project survives a restart with the same volume.",
        "Libere as portas locais e inicie os serviços privados descritos acima. Verifique se a resposta inclui cloudMode=false e billingEnabled=false. Confira as configurações da instância e confirme que o projeto continua disponível depois de reiniciar com o mesmo volume.",
    ],
    ["Hosted Cloud", "Cloud hospedado"],
    [
        "Use an existing account. Open a project and compare usage and access with your plan. Leave checkout and project settings unchanged.",
        "Use uma conta existente. Abra um projeto e compare o consumo e os acessos com seu plano. Mantenha o processo de pagamento e as configurações do projeto inalterados.",
    ],
    ["Your Community host", "Seu servidor do Community"],
    [
        "Use your own HTTPS dashboard and API. Verify the tracker sends events only to your API. Check recovery from a backup on an isolated machine.",
        "Use seu próprio painel e sua API via HTTPS. Verifique se o rastreador envia eventos apenas para sua API. Teste a restauração de um backup em uma máquina isolada.",
    ],
    [
        "For a local tracking check, use a fresh project and open one permitted test page. Check the request destination in the Network panel and look for the page in the dashboard. Keep payment tests in a separate Cloud sandbox using Razorpay Test Mode. See docs/manual-testing.md in the repository for the full checklist.",
        "Para conferir o rastreamento local, crie um projeto e abra uma página de teste autorizada. Veja o destino da requisição na aba Rede do navegador e procure a página no painel. Faça testes de pagamento em um ambiente isolado do Cloud com o Razorpay em modo de teste. Consulte a lista completa em docs/manual-testing.md no repositório.",
    ],

    // Getting started
    ["Getting Started", "Primeiros passos"],
    [
        "Set up WebPulse tracking and see your first analytics in minutes.",
        "Configure o rastreamento do WebPulse e veja as primeiras estatísticas em minutos.",
    ],
    ["Introduction", "Introdução"],
    [
        "WebPulse collects website activity — page views and custom events — and makes it available through a real-time dashboard and a small REST API. Everything is tied to a project: a project owns its tracking configuration, its analytics data, and a `tracking ID` used by the tracker and the API.",
        "O WebPulse coleta visualizações de página e eventos personalizados do seu site. Você pode consultar essa atividade em um painel em tempo real e por uma API REST simples. Cada projeto tem suas próprias configurações de rastreamento, estatísticas e um `ID de rastreamento` usado pelo rastreador e pela API.",
    ],
    [
        "This guide covers the core workflow: create a project, add tracking, send events, and view analytics.",
        "Neste guia, você vai criar um projeto, adicionar o rastreamento, enviar eventos e consultar as estatísticas.",
    ],
    ["Quick Start", "Início rápido"],
    ["Create a project", "Crie um projeto"],
    [
        "Sign in to your WebPulse console and create a project. WebPulse generates a tracking ID for that project, which you will use to configure tracking and authenticate public API requests.",
        "Entre no console do WebPulse e crie um projeto. O WebPulse gera um ID de rastreamento para esse projeto. Use o ID para configurar o rastreamento e autenticar as requisições à API pública.",
    ],
    ["Add the tracker to your website", "Adicione o rastreador ao site"],
    [
        "Add the tracking script and initialize it with your tracking ID.",
        "Adicione o script de rastreamento e inicialize-o com seu ID de rastreamento.",
    ],
    ["Open your dashboard", "Abra o painel"],
    [
        "Once events arrive, your project overview in the console shows real-time visitors, page views, referrers, devices, and top pages.",
        "Assim que os eventos começarem a chegar, o resumo do projeto no console mostrará visitantes em tempo real, visualizações de página, sites de referência, dispositivos e páginas mais acessadas.",
    ],
    ["Query analytics by API (optional)", "Consulte as estatísticas pela API (opcional)"],
    [
        "Retrieve view counts directly from your backend.",
        "Obtenha o número de visualizações diretamente do seu backend.",
    ],
    ["Deployed domain", "Domínio da instalação"],
    [
        `Replace ${API_DOMAIN} with the API domain your deployment actually uses before pointing production traffic at it.`,
        `Substitua ${API_DOMAIN} pelo domínio da API da sua instalação antes de direcionar o tráfego de produção para ele.`,
    ],
    ["Concepts", "Conceitos"],
    [
        "`Tracking ID` — a public identifier for your project. The tracking script and the public API use it (as the `x-api-key` header) to attribute events to a project.",
        "`ID de rastreamento` — Identificador público do projeto. O script de rastreamento e a API pública o usam para associar os eventos ao projeto. A API recebe o ID no cabeçalho `x-api-key`.",
    ],
    [
        "`Events` — the unit of tracking. A page view (`page_view`) is the default; you can also send custom events.",
        "`Eventos` — Unidade de rastreamento. O evento padrão é uma visualização de página (`page_view`). Você também pode enviar eventos personalizados.",
    ],
    [
        "`Sessions` — visitors are grouped into sessions so activity can be understood as visits, not an undifferentiated stream of events.",
        "`Sessões` — Agrupam as atividades de cada visitante para que você possa analisá-las por visita.",
    ],
    [
        "`Allowed origins` — restrict browser-based tracking to domains you approve in your project settings.",
        "`Origens permitidas` — Restringem o rastreamento pelo navegador aos domínios aprovados nas configurações do projeto.",
    ],
    [
        "`Console credentials` — protected project and account credentials for authenticated (server-side) requests. Never ship these to the browser.",
        "`Credenciais do console` — Credenciais protegidas do projeto e da conta para requisições autenticadas no servidor. Nunca as envie ao navegador.",
    ],

    // Tracking
    ["Tracking", "Rastreamento"],
    [
        "Collect page views and custom events from your website.",
        "Registre visualizações de página e eventos personalizados do seu site.",
    ],
    ["Installation", "Instalação"],
    [
        "Add the WebPulse tracker to your page with a single script tag and configure it with your tracking ID:",
        "Adicione o rastreador do WebPulse à página com uma única tag de script e configure-o com seu ID de rastreamento.",
    ],
    ["Tracking snippet", "Trecho de rastreamento"],
    [
        "Place the snippet on every page you want to track. The tracker is a small standalone function with no dependencies; it sends events with `navigator.sendBeacon` when available and falls back to `fetch` with `keepalive`.",
        "Insira o trecho em todas as páginas que quiser acompanhar. O rastreador é uma pequena função independente e sem dependências. Ele envia eventos com `navigator.sendBeacon` quando disponível. Caso contrário, usa `fetch` com `keepalive`.",
    ],
    ["Served from your API", "Disponível na sua API"],
    [
        `The tracking script is served at ${TRACKER_URL}. Replace the domain with the one your deployment actually uses.`,
        `O script de rastreamento está disponível em ${TRACKER_URL}. Substitua o domínio pelo da sua instalação.`,
    ],
    ["Tracking ID", "ID de rastreamento"],
    [
        "Every project has a tracking ID shown in the project settings. It identifies the project whenever events are sent.",
        "Cada projeto tem um ID de rastreamento que aparece nas configurações do projeto. Ele identifica o projeto sempre que um evento é enviado.",
    ],
    [
        "The tracking ID is **public**: it travels in the browser and in API request headers. Treat it as an identifier, never a secret. Requests made with it are still subject to your plan usage limits and, for browser tracking, allowed-origin checks.",
        "O ID de rastreamento é **público**. Ele passa pelo navegador e pelos cabeçalhos das requisições à API. Trate-o como identificador e nunca como segredo. As requisições com esse ID estão sujeitas aos limites do plano e, no navegador, à verificação das origens permitidas.",
    ],
    ["Tracker: passed to `tracker('init', ...)`.", "O rastreador recebe o ID em `tracker('init', ...)`."],
    ["REST API: sent as the `x-api-key` header.", "A API REST recebe o ID no cabeçalho `x-api-key`."],
    [
        "Legacy endpoints: embedded in the URL path (`/track/:trackingId`).",
        "Nas rotas antigas, o ID faz parte do caminho da URL (`/track/:trackingId`).",
    ],
    ["Page Views", "Visualizações de página"],
    [
        "`tracker('track', 'page_view')` records a page view. The tracker automatically attaches the page URL, the referring document, and the visitor's user agent.",
        "`tracker('track', 'page_view')` registra uma visualização de página. O rastreador inclui automaticamente a URL da página, o documento de referência e o agente de usuário do visitante.",
    ],
    ["`url` — the page's current URL.", "`url` — URL atual da página."],
    ["`referrer` — the referring document, if any.", "`referrer` — Documento de referência, se houver."],
    [
        "`userAgent` — the visitor's browser user agent.",
        "`userAgent` — Agente de usuário do navegador do visitante.",
    ],
    [
        "The view is counted against your monthly view allowance and appears in your project analytics. WebPulse filters known bots and de-duplicates rapid repeat hits on the same visitor key.",
        "A visualização conta para sua cota mensal e aparece nas estatísticas do projeto. O WebPulse filtra bots conhecidos e remove acessos duplicados em sequência rápida com a mesma chave de visitante.",
    ],
    ["Sessions", "Sessões"],
    [
        "WebPulse groups visitor activity into sessions so you can reason about visits rather than an undifferentiated event stream. Sessions are derived server-side from the visitor key produced for a request (based on the visitor's IP, user agent, and your project).",
        "O WebPulse agrupa a atividade em sessões para facilitar a análise de cada visita. O servidor determina a sessão a partir da chave de visitante gerada para cada requisição com base no endereço IP, no agente de usuário e no projeto.",
    ],
    [
        "Sessions appear throughout the console: live visitors, project activity, and the analytics overview. Repeated activity from the same visitor refreshes their session instead of creating a new one.",
        "As sessões aparecem em várias áreas do console, como visitantes em tempo real, atividade do projeto e resumo de estatísticas. Uma nova atividade do mesmo visitante atualiza a sessão existente sem criar outra.",
    ],

    // Custom events
    ["Custom Events", "Eventos personalizados"],
    ["Send events beyond page views.", "Envie outros eventos além das visualizações de página."],
    [
        "Besides page views, the tracker can send any named event:",
        "Além das visualizações de página, o rastreador pode enviar qualquer evento ao qual você atribua um nome.",
    ],
    [
        "Pass extra data as a third argument; the tracker merges it into the payload sent to the API:",
        "Passe dados adicionais como terceiro argumento. O rastreador os incorpora ao conteúdo enviado à API.",
    ],
    ["Stored fields", "Campos armazenados"],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and any additional fields are accepted on the wire but are not stored today.",
        "Apenas `url`, `referrer` e `title` são armazenados. A API aceita o nome do evento e os campos adicionais, mas atualmente não os salva.",
    ],
    [
        "Custom events follow the same path as page views: they are subject to bot filtering, duplicate protection, and your monthly usage limits.",
        "Os eventos personalizados seguem as mesmas regras das visualizações de página para filtragem de bots, prevenção de duplicidades e limites de uso mensais.",
    ],

    // API reference
    ["API Reference", "Referência da API"],
    [
        "Send events and retrieve analytics programmatically.",
        "Envie eventos e consulte estatísticas a partir da sua aplicação.",
    ],
    ["Overview", "Visão geral"],
    [
        `The WebPulse API is a REST API served under the \`/api/v1\` prefix. The base URL is \`${API_DOMAIN}\` — replace it with the API domain your deployment uses before pointing production traffic at it.`,
        `A API REST do WebPulse usa o prefixo \`/api/v1\`. A URL base é \`${API_DOMAIN}\`. Substitua-a pelo domínio da API da sua instalação antes de direcionar o tráfego de produção para ela.`,
    ],
    [
        "There is no public WebSocket API at this time. Real-time updates are consumed through the WebPulse console.",
        "No momento, não há uma API WebSocket pública. As atualizações em tempo real estão disponíveis no console do WebPulse.",
    ],
    ["Two access levels exist:", "Há dois níveis de acesso."],
    [
        "`Public (tracking ID)` — the tracker and public endpoints authenticate with your project's tracking ID. Safe to send from the browser.",
        "`Público (ID de rastreamento)` — O rastreador e os endpoints públicos usam o ID de rastreamento do projeto para autenticação. Você pode enviá-lo pelo navegador.",
    ],
    [
        "`Console session (protected)` — project and account endpoints require a signed-in console session. These back the dashboard and should not be called from client-side code in your applications.",
        "`Sessão do console (protegida)` — Os endpoints de projetos e contas exigem uma sessão ativa no console. Eles fornecem dados para o painel. Evite chamá-los no código das suas aplicações que roda no navegador.",
    ],
    ["Endpoints", "Endpoints da API"],
    ["Public endpoints:", "Endpoints públicos"],
    ["Method", "Método"],
    ["Path", "Caminho"],
    ["Auth", "Autenticação"],
    ["Description", "Descrição"],
    ["Send a page view or custom event", "Enviar uma visualização de página ou um evento personalizado"],
    ["Tracking script", "Script de rastreamento"],
    ["path ID (legacy)", "ID no caminho (versão antiga)"],
    ["Send an event with the ID in the URL", "Enviar um evento com o ID na URL"],
    ["View count for a project", "Número de visualizações do projeto"],
    ["View count, optionally filtered by URL", "Número de visualizações com filtro opcional por URL"],
    ["Legacy vs standard", "Rotas antigas e padrão"],
    [
        "New integrations should use the standard endpoints (`POST /track/events`, `GET /analytics/count`). The path-based `/track/:trackingId` endpoints exist for compatibility.",
        "Em novas integrações, use os endpoints padrão (`POST /track/events`, `GET /analytics/count`). As rotas `/track/:trackingId` continuam disponíveis por compatibilidade.",
    ],
    [
        "Authenticated console endpoints (used by the WebPulse dashboard):",
        "Endpoints autenticados do console usados pelo painel do WebPulse",
    ],
    ["Dashboard overview stats", "Resumo das estatísticas do painel"],
    ["Project overview stats", "Resumo das estatísticas do projeto"],
    ["Detailed traffic stats", "Estatísticas detalhadas de tráfego"],
    ["Top pages", "Páginas mais acessadas"],
    ["Recent project activity", "Atividade recente do projeto"],
    ["Errors", "Erros"],
    ["Errors use a consistent shape:", "Os erros seguem um formato consistente."],
    ["Error response", "Resposta de erro"],
    [
        "`code` is a machine-readable error code when available:",
        "Quando disponível, o campo `code` contém um código de erro que sua aplicação pode interpretar.",
    ],
    ["Status", "Estado"],
    ["Code", "Código"],
    ["Meaning", "Significado"],
    ["Malformed request or invalid parameters", "Requisição malformada ou parâmetros inválidos"],
    ["Missing or invalid authentication", "Autenticação ausente ou inválida"],
    ["Tracking ID not recognized", "ID de rastreamento não reconhecido"],
    ["Project disabled or origin not allowed", "Projeto desativado ou origem não permitida"],
    ["Plan usage limit reached", "Limite de uso do plano atingido"],
    ["Route, project, or resource not found", "Rota, projeto ou recurso não encontrado"],
    ["Too many requests (rate limit)", "Excesso de requisições em um intervalo de tempo"],
    [
        "Tracking endpoints return `{ \"success\": true }` on success; see the Track Events and Analytics references for their response bodies.",
        "Quando a operação é bem-sucedida, os endpoints de rastreamento retornam `{ \"success\": true }`. Consulte as referências das APIs de eventos e de estatísticas para ver o conteúdo das respostas.",
    ],

    // Authentication
    ["API Authentication", "Autenticação da API"],
    [
        "Public tracking IDs versus protected console sessions.",
        "Diferenças entre IDs de rastreamento públicos e sessões protegidas do console.",
    ],
    ["Tracking ID (public)", "ID de rastreamento (público)"],
    [
        "Public tracking endpoints authenticate with your project tracking ID in the `x-api-key` header:",
        "Para autenticar requisições aos endpoints públicos de rastreamento, informe o ID de rastreamento do projeto no cabeçalho `x-api-key`.",
    ],
    ["Header example", "Exemplo de cabeçalho"],
    [
        "The tracking ID is public by design — it identifies your project in the browser. Use the same ID for every public call; the rate limiter and your plan usage limits still apply.",
        "O ID de rastreamento é público por definição e identifica o projeto no navegador. Use o mesmo ID em todas as chamadas públicas. Os limites de requisições e as cotas do seu plano continuam valendo.",
    ],
    ["Console session (protected)", "Sessão do console (protegida)"],
    [
        "Endpoints in the `analytics` namespace that return project or account data require a signed-in console session. These are consumed by your WebPulse dashboard and are not meant for client-side browser calls in your applications.",
        "Os endpoints de `analytics` que retornam dados da conta ou do projeto exigem uma sessão ativa no console. Eles são usados pelo painel do WebPulse. Evite chamá-los pelo navegador nas suas aplicações.",
    ],
    [
        "The session is delivered as an `HttpOnly` cookie by the sign-in endpoint — the token is never returned in a response body and is never readable from page scripts. State-changing calls must also send the `X-Requested-With` header (the CSRF control).",
        "O endpoint de login entrega a sessão por meio de um cookie `HttpOnly`. O token nunca aparece no corpo da resposta e os scripts da página não conseguem lê-lo. Chamadas que alteram dados também devem enviar o cabeçalho `X-Requested-With` para proteção contra CSRF.",
    ],
    ["Security warning", "Aviso de segurança"],
    [
        "Never expose console credentials in browser-side JavaScript, public repositories, or client applications. Keep server-side credentials on your server.",
        "Nunca exponha credenciais do console no JavaScript do navegador, em repositórios públicos ou em aplicativos cliente. Mantenha as credenciais do servidor no próprio servidor.",
    ],
    ["Legacy path-based tracking", "Rastreamento por rotas antigas"],
    [
        "Legacy tracking endpoints accept the tracking ID in the URL path (`/track/:trackingId`). They are maintained for compatibility; new integrations should prefer `POST /track/events` with the `x-api-key` header.",
        "Os endpoints antigos aceitam o ID de rastreamento no caminho da URL (`/track/:trackingId`). Eles continuam disponíveis por compatibilidade. Em novas integrações, prefira `POST /track/events` com o cabeçalho `x-api-key`.",
    ],

    // Sending events
    ["Track Events API", "API de registro de eventos"],
    ["Send page views and custom events", "Envie visualizações de página e eventos personalizados"],
    ["Send a single tracking event to WebPulse.", "Envie um único evento de rastreamento ao WebPulse."],
    ["Endpoint", "Endpoint da API"],
    ["Request body", "Corpo da requisição"],
    ["Parameters:", "Parâmetros"],
    ["Parameter", "Parâmetro"],
    ["Type", "Tipo"],
    [
        "Event name, e.g. `page_view`. Accepted on the wire, but not stored today.",
        "Nome do evento, por exemplo, `page_view`. A API aceita o valor, mas atualmente não o armazena.",
    ],
    ["Page URL the event occurred on", "URL da página em que ocorreu o evento"],
    ["Referring URL, if any", "URL de referência, se houver"],
    ["Optional page title", "Título opcional da página"],
    [
        "Optional user agent; defaults to the request header",
        "Agente de usuário opcional. Por padrão, usa o valor do cabeçalho da requisição",
    ],
    [
        "Of the fields in the table above, `url`, `referrer`, and `title` are persisted. The event name and any extra fields in the request body are accepted on the wire but are not stored today.",
        "Entre os campos da tabela acima, são armazenados `url`, `referrer` e `title`. A API aceita o nome do evento e campos adicionais no corpo da requisição, mas atualmente não os salva.",
    ],
    ["Response", "Resposta"],
    [
        "Server-side processing: known bots are filtered, rapid duplicate hits on the same visitor key are dropped, the hit is credited to the project's monthly usage, and a visitor record plus a page view are stored.",
        "O servidor filtra bots conhecidos e descarta acessos duplicados em sequência rápida com a mesma chave de visitante. Ele contabiliza o acesso no consumo mensal do projeto e salva um registro de visitante e uma visualização de página.",
    ],
    ["Legacy: POST /track/:trackingId", "Rota antiga POST /track/:trackingId"],
    [
        "A compatibility endpoint that sends the tracking ID in the URL path instead of the `x-api-key` header.",
        "Este endpoint de compatibilidade envia o ID de rastreamento no caminho da URL em vez do cabeçalho `x-api-key`.",
    ],

    // Analytics
    ["Analytics API", "API de estatísticas"],
    [
        "Retrieve view counts and project analytics.",
        "Consulte o número de visualizações e as estatísticas do projeto.",
    ],
    ["Get the total view count for a project.", "Obtenha o número total de visualizações de um projeto."],
    [
        "Filter by page path with `url`. The value is matched against page URLs, so a path such as `/pricing` counts views for that page:",
        "Use `url` para filtrar pelo caminho da página. O valor é comparado às URLs das páginas. Por exemplo, `/pricing` conta as visualizações dessa página.",
    ],
    ["Filtered endpoint", "Consulta com filtro"],
    [
        "Protected endpoint that returns account-level dashboard statistics: real-time visitors, traffic over time, recent activity, top referrers, unique visitors, device breakdown, and top pages.",
        "Este endpoint protegido retorna estatísticas da conta exibidas no painel. Inclui visitantes em tempo real, evolução do tráfego, atividade recente, principais sites de referência, visitantes únicos, distribuição por dispositivo e páginas mais acessadas.",
    ],
    ["Console session required", "Sessão do console obrigatória"],
    [
        "This endpoint requires a signed-in console session and backs the WebPulse dashboard. Call it from your backend when you need account-level analytics.",
        "Este endpoint exige uma sessão ativa no console e fornece dados ao painel do WebPulse. Chame-o pelo backend para obter estatísticas da conta.",
    ],
    ["Project analytics", "Estatísticas do projeto"],
    [
        "Protected project endpoints return the same class of analytics scoped to a single project:",
        "Os endpoints protegidos do projeto retornam o mesmo tipo de estatística para um único projeto.",
    ],
    ["Returns", "Retorno"],
    ["Project summary", "Resumo do projeto"],
    ["Recent activity", "Atividade recente"],

    // JavaScript tracker
    ["JavaScript Tracker", "Rastreador JavaScript"],
    [
        "Integrate WebPulse into your frontend with a single function.",
        "Integre o WebPulse ao seu frontend com uma única função.",
    ],
    ["The tracker function", "A função de rastreamento"],
    [
        `Loading \`${API_DOMAIN}/api/v1/track/script.js\` exposes a global \`window.tracker\` function with two commands:`,
        `Ao carregar \`${API_DOMAIN}/api/v1/track/script.js\`, a função global \`window.tracker\` fica disponível com dois comandos.`,
    ],
    [
        "`init` sets the tracking ID for subsequent calls; `track` sends an event.",
        "`init` define o ID de rastreamento para as próximas chamadas e `track` envia um evento.",
    ],
    ["Configuration", "Configuração"],
    [
        `\`Script URL\` — load the tracker from \`${API_DOMAIN}/api/v1/track/script.js\` (use your deployment's domain).`,
        `\`URL do script\` — Carregue o rastreador de \`${API_DOMAIN}/api/v1/track/script.js\` usando o domínio da sua instalação.`,
    ],
    [
        "`Initialization` — call `init` with your tracking ID before tracking events.",
        "`Inicialização` — Chame `init` com seu ID de rastreamento antes de registrar eventos.",
    ],
    [
        "`Auto-init` — when the tracking ID is included in the script URL (`/track/:trackingId/script.js`), the tracker initializes itself and sends a `page_view` on load.",
        "`Inicialização automática` — Se a URL do script contiver o ID de rastreamento (`/track/:trackingId/script.js`), o rastreador se inicializará e enviará um `page_view` ao carregar.",
    ],
    [
        "`Transport` — events are sent with `navigator.sendBeacon` when available, falling back to `fetch` with `keepalive`.",
        "`Transporte` — Os eventos são enviados por `navigator.sendBeacon` quando disponível. Caso contrário, usa-se `fetch` com `keepalive`.",
    ],
    ["Events", "Eventos"],
    [
        "Every event carries `event`, `url` (from `window.location.href`), `referrer` (from `document.referrer`), and your user agent. Pass extra fields as the third argument; they merge into the payload sent to the API.",
        "Cada evento inclui `event`, `url` (de `window.location.href`), `referrer` (de `document.referrer`) e o agente de usuário. Passe campos adicionais como terceiro argumento para incluí-los no conteúdo enviado à API.",
    ],
    [
        "Only `url`, `referrer`, and `title` are persisted. The event name and extra fields are accepted but not stored today.",
        "Apenas `url`, `referrer` e `title` são armazenados. O nome do evento e os campos adicionais são aceitos, mas atualmente não são salvos.",
    ],

    // Integration guides
    ["Developer Guides", "Guias para desenvolvedores"],
    ["Practical guides for integrating WebPulse.", "Guias práticos para integrar o WebPulse."],
    ["Guides", "Guias"],
    [
        "Step-by-step guides for common integration scenarios.",
        "Instruções passo a passo para integrações comuns.",
    ],
    ["Add WebPulse to a React application", "Adicionar o WebPulse a uma aplicação React"],
    [
        "Track route changes and custom interactions in a Single Page App.",
        "Registre mudanças de rota e interações personalizadas em uma aplicação de página única.",
    ],
    ["Add WebPulse to a JavaScript website", "Adicionar o WebPulse a um site em JavaScript"],
    [
        "Plain-JS setup for page views and interaction events.",
        "Configure o rastreamento de visualizações de página e interações com JavaScript puro.",
    ],
    ["Track custom events end to end", "Acompanhar eventos personalizados de ponta a ponta"],
    [
        "From tracker call to your project activity feed.",
        "Da chamada ao rastreador até a lista de atividades do projeto.",
    ],
    ["Query analytics through the API", "Consultar estatísticas pela API"],
    ["Retrieve counts and account-level analytics.", "Obtenha contagens e estatísticas da conta."],
    [
        "Add the tracker and initialize it once, then fire events on user interaction:",
        "Adicione o rastreador e inicialize-o uma vez. Depois, envie eventos quando os usuários interagirem com a página.",
    ],
    [
        "Custom events start as a tracker call and end in your project activity:",
        "Cada evento personalizado começa com uma chamada ao rastreador e aparece na atividade do projeto.",
    ],
    [
        "Custom events count toward your monthly usage the same way page views do, and they appear in your project activity feed.",
        "Os eventos personalizados contam para o consumo mensal da mesma forma que as visualizações de página e aparecem na lista de atividades do projeto.",
    ],
    ["Public endpoints", "Rotas públicas"],
    [
        "For richer account-level analytics, authenticate with a console session and call `/analytics/overview`, or the project-scoped `/analytics/projects/:id/*` endpoints, from your backend.",
        "Para obter estatísticas mais detalhadas da conta, autentique-se com uma sessão do console e chame `/analytics/overview` ou os endpoints do projeto `/analytics/projects/:id/*` pelo backend.",
    ],

    // React
    [
        "Track route changes and events in a Single Page App.",
        "Registre mudanças de rota e eventos em uma aplicação de página única.",
    ],
    ["Tracking in an SPA", "Rastreamento em uma SPA"],
    [
        "Single Page Apps don't reload the page on navigation, so a one-time page load doesn't capture every view. The common pattern is to load the tracker once and send `page_view` whenever the route changes.",
        "Aplicações de página única não recarregam a página durante a navegação. Por isso, medir apenas o carregamento inicial deixa visualizações de fora. O padrão é carregar o rastreador uma vez e enviar `page_view` a cada mudança de rota.",
    ],
    ["Setup", "Configuração inicial"],
    [
        "Add the tracking script to `index.html`, then send a view on every route change:",
        "Adicione o script de rastreamento ao `index.html` e envie uma visualização a cada mudança de rota.",
    ],
    [
        "Call `usePageTracking()` once in your root component so every navigation sends a `page_view`.",
        "Chame `usePageTracking()` uma vez no componente raiz para enviar um `page_view` a cada navegação.",
    ],
    ["Custom events from React", "Eventos personalizados no React"],
    [
        "Fire custom events from handlers. Ensure `init` has been called before tracking events.",
        "Dispare eventos personalizados nos manipuladores de eventos. Verifique se `init` já foi chamado antes de iniciar o rastreamento.",
    ],

    // Security
    ["Security Guide", "Guia de segurança"],
    ["Integrate analytics without exposing secrets.", "Integre as estatísticas sem expor segredos."],
    ["API keys & credentials", "Chaves de API e credenciais"],
    ["WebPulse has two kinds of credentials:", "O WebPulse usa dois tipos de credenciais."],
    [
        "`Tracking ID` — public. Identifies your project for tracking; safe in the browser; sent as `x-api-key`.",
        "`ID de rastreamento` — É público e identifica o projeto para fins de rastreamento. Pode ser usado no navegador e é enviado como `x-api-key`.",
    ],
    [
        "`Console credentials` — protected. Authorize account and project endpoints; never ship these to the browser.",
        "`Credenciais do console` — São protegidas e autorizam o acesso aos endpoints da conta e do projeto. Nunca as envie ao navegador.",
    ],
    ["Allowed origins", "Origens permitidas"],
    [
        "Project settings let you restrict browser-based tracking to approved origins. Tracking requests from origins outside the allow-list are rejected.",
        "Nas configurações do projeto, você pode restringir o rastreamento pelo navegador às origens aprovadas. As requisições de rastreamento de outras origens são rejeitadas.",
    ],
    [
        "The allow-list is applied on every tracking endpoint, including `POST /api/v1/track/events`.",
        "A lista de origens permitidas vale para todos os endpoints de rastreamento, inclusive `POST /api/v1/track/events`.",
    ],
    [
        "It is not applied to requests that carry no browser `Origin` header — the check is an abuse control, not authentication.",
        "A verificação não se aplica a requisições sem o cabeçalho `Origin` do navegador. Ela ajuda a combater abusos e não substitui a autenticação.",
    ],
    ["Not authentication", "Limites da verificação de origem"],
    [
        "Allowed origins are an abuse-control mechanism, not authentication. The tracking ID itself is public — anyone can read it from your page, and a client that sends no `Origin` header is never origin-checked.",
        "A lista de origens permitidas ajuda a evitar abusos, mas não autentica os clientes. O ID de rastreamento é público e qualquer pessoa pode lê-lo na página. Se o cliente omitir o cabeçalho `Origin`, a origem não será verificada.",
    ],
    ["Best practices", "Boas práticas"],
    ["Serve tracking and API traffic over HTTPS.", "Use HTTPS para o tráfego de rastreamento e da API."],
    [
        "Keep console and account credentials server-side, in environment variables or a secret manager.",
        "Guarde as credenciais do console e da conta no servidor, em variáveis de ambiente ou em um gerenciador de segredos.",
    ],
    [
        "Prefer the `x-api-key` header endpoints for client-side integration.",
        "Para integrações no cliente, prefira endpoints que usem o cabeçalho `x-api-key`.",
    ],
    [
        "Review committed code and public repositories for leaked console credentials (the public tracking ID is fine to commit as a client-side constant).",
        "Revise o histórico de alterações e os repositórios públicos para identificar credenciais do console expostas. Você pode incluir o ID de rastreamento público no código do cliente como constante.",
    ],
    [
        "Set allowed origins to your site's domains before running heavy browser tracking.",
        "Configure os domínios do site como origens permitidas antes de iniciar o rastreamento de grandes volumes de tráfego pelo navegador.",
    ],
    [
        "Monitor your monthly usage so integrations never hit `LIMIT_EXCEEDED` unexpectedly.",
        "Monitore o consumo mensal para evitar erros `LIMIT_EXCEEDED` inesperados nas suas integrações.",
    ],
]);

export default translator(messages);

export const labels = {
    "Documentation": "Documentação",
    "Getting Started": "Primeiros passos",
    "Cloud or self-hosted?": "Cloud ou hospedagem própria?",
    "Introduction": "Introdução",
    "Quick Start": "Início rápido",
    "Concepts": "Conceitos",
    "Tracking": "Rastreamento",
    "Installation": "Instalação",
    "Tracking ID": "ID de rastreamento",
    "Page Views": "Visualizações de página",
    "Custom Events": "Eventos personalizados",
    "Sessions": "Sessões",
    "Overview": "Visão geral",
    "Authentication": "Autenticação",
    "Track Events": "Registrar eventos",
    "Analytics": "Estatísticas",
    "Errors": "Erros",
    "Tracker": "Rastreador",
    "Configuration": "Configuração",
    "Events": "Eventos",
    "Guides": "Guias",
    "JavaScript Website": "Site em JavaScript",
    "Analytics API": "API de estatísticas",
    "Security": "Segurança",
    "API Keys": "Chaves de API",
    "Allowed Origins": "Origens permitidas",
    "Best Practices": "Boas práticas",
    "Close documentation menu": "Fechar menu da documentação",
    "Browse documentation": "Explorar documentação",
    "Search docs": "Pesquisar na documentação",
    "Language": "Idioma",
    "Close": "Fechar",
    "Suggested topics": "Tópicos sugeridos",
    "Search results": "Resultados da pesquisa",
    "No matches. Try a different term.": "Nenhum resultado. Tente outro termo.",
    "Skip to content": "Ir para o conteúdo",
    "WebPulse Documentation": "Documentação do WebPulse",
    "Back to documentation home": "Voltar ao início da documentação",
    "Copy code": "Copiar código",
    "Copy": "Copiar",
    "Copied": "Copiado",
    "Select code to copy": "Selecione o código para copiar",
    "API Reference": "Referência da API",
    "Security Guide": "Guia de segurança",
    "Related guides": "Guias relacionados",
    "Read the guides": "Ler os guias",
    "All topics": "Todos os tópicos",
    "Start tracking in minutes": "Configure o rastreamento em minutos",
    "Create project": "Criar projeto",
    "Get tracking ID": "Obter ID de rastreamento",
    "Add tracker": "Adicionar rastreador",
    "Send events": "Enviar eventos",
    "View analytics": "Ver estatísticas",
    "Follow the quick start": "Seguir o guia de início rápido",
    "JavaScript Tracker": "Rastreador JavaScript",
    "Developer Guides": "Guias para desenvolvedores",
    "Browse guides": "Explorar guias",
    "View tracker documentation": "Ver documentação do rastreador",
    "API reference": "Referência da API",
    "Ready to build?": "Vamos começar?",
    "Get Started": "Começar",
    "View the API": "Ver API"
};
