# Repository Guidelines

## Scope and structure

This repository contains the Phase 1 foundation for AI CAD Studio. The npm workspaces are `frontend/` (Next.js App Router), `backend/` (Express 5), and `packages/shared/` (shared TypeScript and Zod contracts). Keep provider code in backend services and HTTP routes in backend modules. Put architecture and setup notes in `docs/`.

## Commands

Use npm only. Run `npm install`, then `npm run dev` for both servers. Use `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, and `npm run format:check` before a pull request. Do not add Docker.

## Security and CAD rules

Never commit secrets, actual `.env` files, credentials, logs, or generated CAD files. Keep Gemini and APS credentials on the backend. Never execute arbitrary AI-generated AutoLISP. Validate structured geometry before any future Autodesk execution. Do not add the Model Derivative API or SVF/SVF2 translation. Never automatically submit billable CAD jobs. Live provider tests require an explicit request and valid credentials; mock status must never be described as a successful external connection.

## Git and verification

Create feature branches from `main` and use conventional commits, for example `feat: add connection status panel`. Preserve unrelated work. Verify external API behavior against current official documentation and record what was actually tested. Do not push or merge without an explicit request.
