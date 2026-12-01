# AI CAD Studio

A constrained prompt-to-CAD proof of concept. Phase 2 supports rectangular plates, circular flanges, and simple rooms. Prompts become structured JSON, deterministic geometry, a local SVG preview, and an AutoLISP script. Mock mode produces a real ASCII DXF fixture. Autodesk-generated DWG, DXF, and PDF require a later live WorkItem verification; no live WorkItem was submitted in Phase 2.

## Start

Requirements: Node.js 22.12+ or 24+, npm 11. Use npm only.

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
npm run dev
```

Open http://localhost:3000. Backend: http://localhost:5000. Set `GEMINI_MODE=mock` and `CAD_MODE=mock` in `backend/.env` for a credential-free demo. The backend binds to loopback.

Try the plate example in the app, select **Analyze prompt**, edit width or hole diameter, then select **Generate mock DXF**. The DXF viewer opens the fixture directly. JSON and AutoLISP downloads are available after analysis; mock mode never offers fake DWG or PDF files.

## Checks

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run format:check
npm run smoke  # while both servers run
```

## Live preparation

Place credentials only in `backend/.env`. `frontend/.env.local` contains only `NEXT_PUBLIC_API_URL`. `npm run setup:aps` prepares a script-only Activity and OSS bucket after you provide a valid licensed blank DWG template and a discovered AutoCAD engine. It does not submit a WorkItem. See [environment setup](docs/ENVIRONMENT_SETUP.md), [APS setup](docs/APS_SETUP.md), and [known limitations](docs/KNOWN_LIMITATIONS.md). Live provider requests and CAD jobs were not executed in Phase 2.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API reference](docs/API_REFERENCE.md)
- [CAD generation](docs/CAD_GENERATION.md)
- [Cost estimation](docs/COST_ESTIMATION.md)
- [Development workflow](docs/DEVELOPMENT_WORKFLOW.md)
