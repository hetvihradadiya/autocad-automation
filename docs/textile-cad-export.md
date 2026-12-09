# Textile CAD export

The textile editor serializes the selected product's rendered SVG. The backend validates the design JSON and converts that same SVG to a physical-size DXF with ezdxf. LibreDWG converts this validated DXF to native DWG locally. Gemini and Autodesk are not called for file conversion.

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

Install LibreDWG's `dxf2dwg` and `dwg2dxf` executables and make both available on `PATH` (or in `~/.local/bin`, `/usr/local/bin`, `/usr/bin`, or `/opt/libredwg/bin`). If they are installed elsewhere, set `LIBREDWG_BIN_DIR` to the directory containing both. The backend runs `dxf2dwg --as r2018 -o artwork.dwg source.dxf`, then converts the DWG back to DXF with `dwg2dxf` for validation. It rejects output that lacks a native `AC10` header, has too few vector entities, loses all HATCH or INSERT entities, or changes the drawing bounds materially. A failed conversion returns an error instead of an empty file. No APS credentials or paid job are needed for textile DWG export. The existing APS integration for other CAD workflows remains separate.

The download request runs conversion synchronously and returns the verified DWG bytes. Large designs can take longer to convert; the conversion command has a 90-second timeout.

## Verification

```sh
./.venv/bin/pip install -r backend/requirements-textile-dev.txt
./node_modules/.bin/tsx --tsconfig frontend/tsconfig.json backend/scripts/verify-textile-cad.tsx
./.venv/bin/python backend/scripts/render-textile-dxf.py /tmp/textile-cad-1-1.dxf
./.venv/bin/python backend/scripts/compare-textile-cad.py /tmp/textile-cad-1-1.svg
```

The fixture script renders mandala, concentric, checkerboard, patchwork, illustration, floral, and cushion examples; it exports DXF and reopens each file with ezdxf. `render-textile-dxf.py` renders CAD entities to SVG for comparison. When LibreDWG is installed, run `./node_modules/.bin/tsx backend/scripts/verify-textile-dwg.ts /tmp/textile-cad-3-1.dxf` to test local DWG conversion and round-trip checks. Generated CAD fixtures remain in `/tmp` and must not be committed.
