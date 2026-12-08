# Textile CAD export

The textile editor serializes the selected product's rendered SVG. The backend validates the design JSON and converts that same SVG to a physical-size DXF with ezdxf. A second export sends the validated DXF to a dedicated Autodesk Automation Activity, which opens it in AutoCAD and saves native DWG. Gemini is not called for either export.

## Local setup

From the repository root:

```sh
python3 -m venv .venv
./.venv/bin/pip install -r backend/requirements-textile.txt
npm install
npm run dev
```

Set `TEXTILE_PYTHON` to another Python executable if the virtual environment is elsewhere. Raster images, external SVG resources, gradients, scripts, and unknown SVG elements are rejected instead of being silently dropped. The converter handles the vector elements emitted by the current textile renderer, including paths, curves, circles, ellipses, polygons, nested viewports, transforms, pattern fills, and clipped panels. Curves are sampled into editable polylines; solid areas become HATCH entities. Complete repeated pattern tiles are BLOCK/INSERT pairs. DXF uses millimetres and the product dimensions from validated textile JSON.

## Native DWG

Set the existing APS credentials, `APS_BUCKET_KEY`, `CAD_MODE=live`, and `APS_ALLOW_LIVE_GENERATION=true`. On first use, the backend creates a script-only `TextileDxfToDwg` Activity, or uses `APS_TEXTILE_ACTIVITY_ID` if provided. The dedicated Activity accepts `InputDxf` and `Script` and writes `OutputDwg` as `textile.dwg`. The user must confirm the billable conversion in the browser. The backend only returns a DWG after APS reports success and the downloaded file has a native `AC10` header and at least 1024 bytes. No Model Derivative translation or Gemini call is involved.

Job state is held in memory for up to one hour. Keep the server running while the browser polls and downloads the DWG.

## Verification

```sh
./.venv/bin/pip install -r backend/requirements-textile-dev.txt
./node_modules/.bin/tsx --tsconfig frontend/tsconfig.json backend/scripts/verify-textile-cad.tsx
./.venv/bin/python backend/scripts/render-textile-dxf.py /tmp/textile-cad-1-1.dxf
./.venv/bin/python backend/scripts/compare-textile-cad.py /tmp/textile-cad-1-1.svg
```

The fixture script renders mandala, concentric, checkerboard, patchwork, illustration, floral, and cushion examples; it exports DXF and reopens each file with ezdxf. `render-textile-dxf.py` renders CAD entities to SVG for comparison. To test one live Autodesk conversion with valid credentials and explicit approval, run `./node_modules/.bin/tsx backend/scripts/verify-textile-dwg.ts /tmp/textile-cad-3-1.dxf`. Generated CAD fixtures remain in `/tmp` and must not be committed.
