# Known limitations

- No live Gemini analysis, APS setup, or APS WorkItem was executed in Phase 2. Configured credentials indicate presence only, not verified access.
- A valid licensed A3 blank DWG seed must be supplied at `backend/templates/seed.dwg`. Core Console script loading, 2018 DWG/DXF SaveAs, and PDF plotting require a controlled Phase 3 test. If plotting fails, the job becomes partial or failed and PDF is withheld.
- Mock prompt extraction recognizes constrained wording and may ask for clarification. It is a deterministic fixture, not a substitute for Gemini. Complex assemblies, arbitrary plans, manufacturing-ready and construction-ready outputs are unsupported.
- The SVG is a preliminary geometry preview. Mock DXF contains editable vector entities but was not produced by Autodesk. It is labelled as a fixture. Mock DWG/PDF downloads do not exist.
- Local JSON persistence assumes one backend process. It has no multi-process locking, user accounts, scheduled cleanup, or cloud backup. The APS bucket uses temporary retention. Input objects are deleted after a polled terminal job; outputs remain until bucket retention expires or an operator deletes them.
- The fallback `dxf-viewer` package uses MPL-2.0 and WebGL; it does not load DWG. MLightCAD's MIT DXF core was evaluated but omitted because its required `lodash-es` peer had a high-severity npm advisory without a compatible fix at implementation time.
- The demo does not support arbitrary CAD operations, 3D geometry, paper-space layout control, or engineering sign-off.
