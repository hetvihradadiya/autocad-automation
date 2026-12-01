# AI CAD Studio

Phase 1 foundation for a prompt-to-CAD proof of concept. The planned pipeline is prompt → Gemini → validated geometry JSON → controlled AutoLISP → Autodesk Automation → DWG, DXF, PDF → browser DXF viewer. **CAD generation is not implemented.**

## Requirements

- Node.js 22.12+ or 24+ (Node 24 recommended)
- npm 11
- No Docker

## Start locally

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
npm run dev
```

Open http://localhost:3000. The API listens on http://localhost:5000 and binds to loopback for this local demo. Both providers default to mock mode, so credentials are optional for local startup.

## Checks

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run format:check
```

Run `npm run smoke` while both servers are running to check the local status routes without contacting providers. `samples/prompts.json` contains a non-executable example for later phases.

## Connection endpoints

- `GET /api/health`: process and environment status.
- `GET /api/connections/gemini`: configured mode and credential presence, without a provider call.
- `POST /api/connections/gemini/test`: explicit live model check when `GEMINI_MODE=live`.
- `GET /api/connections/aps`: configured mode and credential presence, without a provider call.
- `POST /api/connections/aps/test`: explicit live OAuth check when `CAD_MODE=live`.
- `GET /api/aps/engines`: available engines when `CAD_MODE=live`; returns a mock status otherwise.

Place actual credentials only in `backend/.env`. Never put provider secrets in the frontend. See [environment setup](docs/ENVIRONMENT_SETUP.md), [architecture](docs/ARCHITECTURE.md), and [development workflow](docs/DEVELOPMENT_WORKFLOW.md).
