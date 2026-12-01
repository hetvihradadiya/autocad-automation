# API reference

Responses use `{ success: true, data, requestId }` or `{ success: false, error: { code, message, details? }, requestId }`. Request IDs also appear in server logs. Requests are JSON unless downloading a file. Design IDs and job IDs are UUIDs.

| Method | Route                                                       | Purpose                                                                            |
| ------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| GET    | `/api/health`                                               | Process status                                                                     |
| GET    | `/api/connections/gemini`, `/api/connections/aps`           | Configuration status; no provider call                                             |
| POST   | `/api/connections/gemini/test`, `/api/connections/aps/test` | Explicit provider test in live mode                                                |
| GET    | `/api/aps/engines`                                          | Discover AutoCAD engines in live mode                                              |
| POST   | `/api/designs/analyze`                                      | `{ "prompt": "..." }`; creates analysis and design                                 |
| GET    | `/api/designs/:id`                                          | Design record and current version                                                  |
| PATCH  | `/api/designs/:id/parameters`                               | `{ "parameters": { "width": 250 } }`; `{ "reset": true, "parameters": {} }` resets |
| POST   | `/api/designs/:id/modify`                                   | `{ "prompt": "Change width to 250 mm" }`                                           |
| GET    | `/api/designs/:id/geometry`                                 | Validated canonical geometry                                                       |
| GET    | `/api/designs/:id/autolisp`                                 | Deterministic source in response JSON                                              |
| POST   | `/api/designs/:id/generate`                                 | `{ "version": 2 }`; live also requires `"confirmLive": true`                       |
| GET    | `/api/jobs/:id`                                             | Persisted job; polls APS only for an active live job                               |
| GET    | `/api/designs/:id/download/:format`                         | `json`, `lsp`, `dxf`, `dwg`, `pdf`; missing real outputs return 404                |
| GET    | `/api/usage`                                                | Local usage and reference estimates                                                |

Invalid input returns 400, invalid geometry 422, stale or duplicate jobs 409, unavailable outputs 404, and disabled live execution 403. A mock job returns `mock_complete` and offers only fixture DXF. The API never returns APS credentials.
