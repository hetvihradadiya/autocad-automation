"""Render fixture DXFs for visual comparison with the corresponding source SVGs."""
import pathlib
import sys
import ezdxf
from ezdxf.addons.drawing import Frontend, RenderContext, layout, svg

for filename in sys.argv[1:]:
    path = pathlib.Path(filename)
    doc = ezdxf.readfile(path)
    backend = svg.SVGBackend()
    Frontend(RenderContext(doc), backend).draw_layout(doc.modelspace(), finalize=True)
    extents = ezdxf.bbox.extents(doc.modelspace())
    output = backend.get_string(layout.Page(extents.size.x, extents.size.y))
    path.with_suffix('.cad.svg').write_text(output)
    print(path.with_suffix('.cad.svg'))
