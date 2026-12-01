# Environment setup

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`. Both actual files are ignored by Git. The frontend needs only `NEXT_PUBLIC_API_URL`; never put Gemini or APS secrets there.

Mock mode is the default. To prepare a Gemini live test, set `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_MODE=live` in `backend/.env`. The model remains exactly the configured model; the service never falls back to a paid model. Google lists `gemini-3.5-flash-lite` with free-tier input and output, subject to account-specific availability and limits. Only an explicit POST to `/api/connections/gemini/test` contacts Gemini.

To prepare APS, set `APS_CLIENT_ID`, `APS_CLIENT_SECRET`, and `CAD_MODE=live` in `backend/.env`. APS uses a two-legged OAuth token with `code:all` for the read-only engines endpoint. An explicit POST to `/api/connections/aps/test` requests a token. `GET /api/aps/engines` also contacts APS in live mode. No WorkItems exist in Phase 1, and `APS_ALLOW_LIVE_GENERATION=false` remains the default.

The APS pricing and currency variables are placeholders for future planning, not a billing guarantee. Check current provider pricing and account quotas before any later live CAD work.
