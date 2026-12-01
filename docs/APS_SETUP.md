# APS setup and live boundary

Phase 2 includes code for [OAuth v2](https://aps.autodesk.com/en/docs/oauth/v2/), [Automation Activities](https://aps.autodesk.com/en/docs/design-automation/v3/reference/http/activities-POST/), [WorkItems](https://aps.autodesk.com/en/docs/design-automation/v3/reference/http/workitems-POST), and [direct S3 OSS uploads](https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-%3AbucketKey-objects-%3AobjectKey-signeds3upload-GET/). None was called during Phase 2 verification.

1. Set `APS_CLIENT_ID`, `APS_CLIENT_SECRET`, and `CAD_MODE=live` in `backend/.env`. Leave `APS_BUCKET_KEY`, `APS_ENGINE_ID`, `APS_ACTIVITY_ID`, and `APS_INPUT_TEMPLATE_PATH` blank for initial setup. Set `APS_NICKNAME` only for a new APS app with no Automation data.
2. Run `npm run setup:aps`. It verifies OAuth, discovers an AutoCAD engine, resolves the owner nickname, creates a temporary OSS bucket and script-only Activity, and creates the `prod` alias. It does not submit a WorkItem.
3. Copy the reported `bucket`, `engine`, and `activityId` into `APS_BUCKET_KEY`, `APS_ENGINE_ID`, and `APS_ACTIVITY_ID` in `backend/.env`. Keep the bucket key for future setup runs so the same bucket can be reused. An engine can also be selected from `GET /api/aps/engines` before setup; leaving it blank selects the newest discovered AutoCAD engine. A compiled AppBundle is not used because the Activity executes a fixed Core Console script.
4. Before any live generation, provide a **real, legally obtained blank AutoCAD DWG** at `backend/templates/seed.dwg` and set `APS_INPUT_TEMPLATE_PATH=backend/templates/seed.dwg`. It must have a model-space A3 page setup and work with `DWG To PDF.pc3`. No seed DWG is bundled or fabricated. The seed path is required when submitting a live job, not when provisioning APS resources.

The Activity downloads `seed.dwg`, `design.lsp`, and `bootstrap.scr`, then uploads `design.dwg`, `design.dxf`, and optionally `design.pdf` in one WorkItem. Source `.scr` and `.lsp` are compiled from validated geometry.

### AutoCAD Core Console rules and PDF isolation

- `accoreconsole.exe` runs headless without an ActiveX/COM `AcadApplication` host (`(vlax-get-acad-object)` returns `nil`), so `bootstrap.scr` must use native Core Console commands (`_.SAVEAS`, `_.DXFOUT`) prefixed with `(getvar "DWGPREFIX")` instead of `vlax-get-acad-object` / `vla-*`.
- PDF plotting is isolated behind `APS_ENABLE_PDF_PLOT=false` by default so DWG and DXF generation can run and be verified independently of `seed.dwg` page setup and `DWG To PDF.pc3` configuration.
- `adskDebug` (`uploadJobFolder: true`) is off by default (`APS_ENABLE_ADSK_DEBUG=false`). Enable it only temporarily when troubleshooting a failing WorkItem, because it uploads the entire job working directory (including input files and AutoCAD logs) to temporary APS storage.

Keep `APS_ALLOW_LIVE_GENERATION=false` until explicit Phase 3 approval. Setup does not submit a WorkItem or purchase tokens. A live request also requires a UI confirmation, matching design version, and available persistent job allowance. Inspect ambiguous WorkItems in APS before any retry.
