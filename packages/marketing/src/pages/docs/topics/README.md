# Documentation topics

Each module exports one article with a title, description and ordered sections.
The folders follow the documentation sidebar.

| Topic | Articles |
| --- | --- |
| `getting-started/` | Deployment options and introduction |
| `tracking/` | Installation, page views, sessions and custom events |
| `api/` | Overview, authentication, events and analytics |
| `javascript/` | Tracker configuration and events |
| `guides/` | Integration examples and React |
| `security/` | API keys, allowed origins and best practices |

## Adding an article

1. Place the module in its topic folder. Follow the block formats in [DocPage](../DocPage.jsx).
2. Register its slug in [docsContent](../docsContent.js) and its route in [App](../../../App.jsx).
3. Add the article and relevant section links to [docsNav](../docsNav.js). Keep existing slugs and section IDs stable so bookmarks work across languages.
4. Use `documentationUrl` for links to other articles. Use the configured API and tracker URLs for integration examples. Check that copied snippets retain their whitespace.
5. Update translations, then run `npm --workspace=webpulse-marketing test` from the repository root. Check search, the sidebar and direct links on desktop and mobile.
