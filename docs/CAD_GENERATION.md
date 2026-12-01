# CAD generation

Supported design families are rectangular plates, circular flanges, and simple single rooms. Measurements are canonical millimetres. Required fields are never inferred: missing values produce `clarification_required`; other design families produce `unsupported`.

A plate uses a closed outline, four offset mounting holes, optional central hole, centre marks, and horizontal/vertical dimensions. A flange uses outer/inner circles, a bolt circle, evenly spaced holes, centre marks, and diameter annotation. A room has south-wall door and north-wall window openings, door swing, window lines, label, and dimensions. Layers separate these entity classes. Geometry validation rejects non-finite, negative, oversized, overlapping, or out-of-bound features before any APS call. Maximum entity count: 500.

The compiler emits only fixed entity constructors (`entmake`) and supported commands from canonical geometry. Text is escaped. The AI never supplies code. The SVG preview and mock DXF both derive from the same geometry, while the actual DWG/DXF/PDF path requires Autodesk execution. The preliminary SVG is not a manufacturing or construction drawing.

Example files: `samples/prompts.json`, `samples/plate.analysis.json`, `samples/plate.lsp`. In mock mode, analyze the plate prompt, change width to 250 mm, generate, and download the labelled fixture DXF. Mock mode supplies no DWG or PDF.
