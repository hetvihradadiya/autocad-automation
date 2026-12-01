# Architecture

Phase 1 has three npm workspaces. `frontend/` renders the landing page with Next.js App Router server components. `backend/` exposes Express 5 health and connection routes. `packages/shared/` holds the response and connection contracts consumed by both.

The backend loads and validates environment variables before listening. Request IDs, structured logs, consistent response envelopes, error handling, and graceful shutdown are application-wide. Gemini and APS services are isolated behind connection routes. GET status routes do not contact providers; explicit live test routes are the only Phase 1 provider operations. The APS engines route is read-only and is live only in `CAD_MODE=live`.

Future CAD work must add prompt interpretation, a strict geometry schema, geometry validation, deterministic AutoLISP generation, Automation WorkItem submission, output storage, and a browser DXF viewer. This phase implements none of those steps. No Model Derivative API or SVF/SVF2 translation is planned.

Official references: [Gemini SDK](https://ai.google.dev/gemini-api/docs/quickstart), [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output), [APS OAuth v2](https://aps.autodesk.com/en/docs/oauth/v2/reference/http/gettoken-POST), [APS engines](https://aps.autodesk.com/en/docs/design-automation/v3/reference/http/engines-GET).
