# Architecture

`frontend/` is a Next.js App Router workspace. Its client Studio component handles prompt entry, parameter edits, SVG preview, and the independent DXF viewer. `backend/` is Express 5. `packages/shared/` defines the Zod analysis contract and canonical CAD entities. `backend/data/state.json` is an ignored local record store; it is written atomically. This demo assumes one backend process.

The backend flow is `POST /designs/analyze` → Gemini structured JSON or deterministic mock extraction → Zod validation → geometry validation → persisted design. Edits revalidate and increment a design version. The same canonical geometry powers SVG output, AutoLISP compilation, and mock DXF generation. Gemini never writes executable CAD instructions.

Live generation is guarded by `CAD_MODE=live`, `APS_ALLOW_LIVE_GENERATION=true`, a version match, a persistent submission counter, and explicit request confirmation. A reserved job is stored before the WorkItem POST. Unknown submission outcomes remain ambiguous and cannot be retried automatically. WorkItem success is accepted only after required DWG and DXF objects exist. PDF may be partial if plotting or upload fails.

APS OAuth, OSS, and Automation are backend-only. OSS uploads use signed S3 upload plus completion; WorkItem arguments use OSS object URNs. Downloads are proxied through the backend with short-lived signed S3 URLs. No Model Derivative, SVF, SVF2, Autodesk Viewer, or browser APS token is used.
