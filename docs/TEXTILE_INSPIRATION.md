# Textile inspiration

Open `/inspiration` using the link above Textile Studio. Upload one PNG, JPEG or DWG (maximum 2 MiB), optionally describe the creative direction, and choose 10–15 results. Download each design as SVG.

The backend endpoint `POST /api/inspiration/generate` accepts `{kind, data, prompt?, count?}`. `data` is base64 without a data URL prefix. File signatures, request size, prompt length and count are checked. Gemini live mode and a backend API key are required; mock mode explicitly rejects image analysis. Credentials never reach the browser.

The existing Gemini service analyzes the reference and generates structured vector artwork. The gallery derives color rotations, motif rotations and repeat density variations from that base. These are vector artwork variations, not independently AI-generated raster photographs. Prompt instructions influence the base design; the gallery intentionally varies its colors afterward. Monochrome references may have similar color variants.

DWG preview uses local LibreDWG `dwg2dxf`, followed by ezdxf and CairoSVG. Install `backend/requirements-textile-dev.txt` in the textile Python environment. `TEXTILE_PYTHON` and `LIBREDWG_BIN_DIR` configure executable locations. Temporary input and preview files are deleted after each request. No Autodesk jobs or Model Derivative translations are submitted. Failed conversions return a readable error suggesting PNG/JPG export.

Provider reference: https://docs.cloud.google.com/gemini/platform/models/capabilities/image-understanding documents inline image parts for analysis. This feature reuses the existing Gemini SDK integration. No live provider calls were made during implementation. DWG conversion and visual fidelity need verification with representative user files in a configured environment.
