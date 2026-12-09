"""Render a local DWG-converted DXF to a bounded raster reference."""
import sys
import ezdxf
import cairosvg
from ezdxf.addons.drawing import Frontend, RenderContext, layout, svg

doc = ezdxf.readfile(sys.argv[1])
backend = svg.SVGBackend()
Frontend(RenderContext(doc), backend).draw_layout(doc.modelspace(), finalize=True)
art = backend.get_string(layout.Page(200, 200))
cairosvg.svg2png(bytestring=art.encode(), write_to=sys.argv[2], output_width=1024, output_height=1024)
