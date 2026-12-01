# Environment setup

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`. Both actual files are ignored. Keep Gemini and APS secrets in the backend file only. The frontend needs `NEXT_PUBLIC_API_URL=http://localhost:5000/api`.

Use `GEMINI_MODE=mock` and `CAD_MODE=mock` for the credential-free demonstration. Mock analysis uses constrained patterns; review its extracted parameters. `GEMINI_MODE=live` permits prompt analysis with the configured `GEMINI_MODEL` and `GEMINI_API_KEY`. The model is never switched silently. Explicit connection tests remain separate POST routes.

For APS preparation, set `APS_CLIENT_ID` and `APS_CLIENT_SECRET`. Leave `APS_BUCKET_KEY`, `APS_ENGINE_ID`, `APS_ACTIVITY_ID`, and `APS_INPUT_TEMPLATE_PATH` blank for initial setup. Optionally set `APS_NICKNAME` before creating Automation data. `npm run setup:aps` reports the bucket, engine, and Activity ID to copy into the matching `.env` fields. It creates no WorkItem. Before live generation, set `APS_INPUT_TEMPLATE_PATH` to the path of an existing licensed blank DWG; a word such as `licensed` is not a file path.

Live generation additionally requires `CAD_MODE=live` and `APS_ALLOW_LIVE_GENERATION=true`; each request must include a user confirmation. Leave the latter false until Phase 3 approval. `APS_MAX_LIVE_JOBS` is a persistent cap, including ambiguous attempts. Prices and exchange rates in `.env` are editable planning references, not verified account prices.
