"""Convert the textile editor's rendered SVG into a checked, physical-size DXF.

Only the SVG vocabulary emitted by our renderer is accepted. No external files,
scripts, images, or fonts are loaded.
"""
import argparse
import json
import math
from pathlib import Path
import re
import sys
import tempfile
import xml.etree.ElementTree as ET

import ezdxf
from ezdxf import bbox
from ezdxf.colors import DXF_DEFAULT_COLORS
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Polygon, box
from svgpathtools import parse_path

NUMBER = r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?"
TRANSFORM = re.compile(r"(matrix|translate|scale|rotate)\s*\(([^)]*)\)")
ALLOWED = {'svg', 'g', 'defs', 'pattern', 'rect', 'circle', 'ellipse', 'polygon', 'path'}
IDENTITY = (1., 0., 0., 1., 0., 0.)


def tag(node):
    return node.tag.rsplit('}', 1)[-1]


def num(value, default=0.):
    match = re.match(NUMBER, str(value or ''))
    return float(match.group()) if match else default


def mul(a, b):
    a0, a1, a2, a3, a4, a5 = a
    b0, b1, b2, b3, b4, b5 = b
    return (a0*b0+a2*b1, a1*b0+a3*b1, a0*b2+a2*b3,
            a1*b2+a3*b3, a0*b4+a2*b5+a4, a1*b4+a3*b5+a5)


def transform(value):
    matrix = IDENTITY
    for name, args in TRANSFORM.findall(value or ''):
        v = [float(n) for n in re.findall(NUMBER, args)]
        if name == 'matrix' and len(v) == 6:
            part = tuple(v)
        elif name == 'translate' and v:
            part = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif name == 'scale' and v:
            part = (v[0], 0, 0, v[1] if len(v) > 1 else v[0], 0, 0)
        elif name == 'rotate' and v:
            angle = math.radians(v[0])
            part = (math.cos(angle), math.sin(angle), -math.sin(angle), math.cos(angle), 0, 0)
            if len(v) == 3:
                part = mul(mul((1, 0, 0, 1, v[1], v[2]), part),
                           (1, 0, 0, 1, -v[1], -v[2]))
        else:
            raise ValueError('Unsupported SVG transform')
        matrix = mul(matrix, part)
    return matrix


def colour(value):
    if not value or value == 'none':
        return None
    if value.startswith('url(#') and value.endswith(')'):
        return None
    if value.startswith('url('):
        raise ValueError('Unsupported SVG paint server; raster or gradient artwork requires vectorization')
    value = value.strip()
    if re.fullmatch(r'#[0-9a-fA-F]{3}', value):
        value = '#' + ''.join(c * 2 for c in value[1:])
    if re.fullmatch(r'#[0-9a-fA-F]{6}', value):
        return int(value[1:], 16)
    if (value.startswith('rgb(') or value.startswith('rgba(')) and value.endswith(')'):
        parts = [p.strip() for p in value[value.index('(') + 1:-1].split(',')]
        if len(parts) in (3, 4):
            if len(parts) == 4 and float(parts[3]) <= 0:
                return None
            r, g, b = (max(0, min(255, round(float(c)))) for c in parts[:3])
            return (r << 16) | (g << 8) | b
    raise ValueError('Unsupported SVG colour: ' + value[:40])


_ACI_CACHE = {}


def nearest_aci(rgb24):
    """Map 24-bit RGB to the closest non-BYLAYER/non-BYBLOCK AutoCAD ACI (1..255)."""
    cached = _ACI_CACHE.get(rgb24)
    if cached is not None:
        return cached
    r, g, b = (rgb24 >> 16) & 255, (rgb24 >> 8) & 255, rgb24 & 255
    chroma = max(r, g, b) - min(r, g, b)
    best_index, best_dist = 255, 10**12
    for idx in range(1, 256):
        if idx == 7:
            continue
        c = DXF_DEFAULT_COLORS[idx]
        cr, cg, cb = (c >> 16) & 255, (c >> 8) & 255, c & 255
        dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
        if chroma > 12:
            dist += ((r - g) - (cr - cg)) ** 2 + ((g - b) - (cg - cb)) ** 2 + ((b - r) - (cb - cr)) ** 2
        if dist < best_dist:
            best_dist = dist
            best_index = idx
    _ACI_CACHE[rgb24] = best_index
    return best_index


def geometry(node):
    kind = tag(node)
    if kind == 'rect':
        x, y = num(node.get('x')), num(node.get('y'))
        w, h = num(node.get('width')), num(node.get('height'))
        return [box(x, y, x+w, y+h)] if w > 0 and h > 0 else []
    if kind in ('circle', 'ellipse'):
        cx, cy = num(node.get('cx')), num(node.get('cy'))
        rx = num(node.get('r')) if kind == 'circle' else num(node.get('rx'))
        ry = rx if kind == 'circle' else num(node.get('ry'))
        return [Polygon([(cx+rx*math.cos(i*2*math.pi/96),
                          cy+ry*math.sin(i*2*math.pi/96)) for i in range(96)])] if rx > 0 and ry > 0 else []
    if kind == 'polygon':
        points = [float(v) for v in re.findall(NUMBER, node.get('points', ''))]
        return [Polygon(list(zip(points[::2], points[1::2])))] if len(points) >= 6 else []
    if kind == 'path':
        path = parse_path(node.get('d', ''))
        paths = []
        for sub in path.continuous_subpaths():
            points = []
            for segment in sub:
                steps = max(4, min(48, math.ceil(segment.length(error=1e-3) / 3)))
                points.extend((segment.point(i/steps).real,
                               segment.point(i/steps).imag) for i in range(steps))
            if sub:
                points.append((sub[-1].end.real, sub[-1].end.imag))
            if len(points) > 1:
                paths.append(Polygon(points) if abs(points[0][0]-points[-1][0]) < 1e-6 and abs(points[0][1]-points[-1][1]) < 1e-6 and len(points) >= 4 else LineString(points))
        return paths
    return []


def components(shape):
    if shape.is_empty:
        return
    if hasattr(shape, 'geoms'):
        for child in shape.geoms:
            yield from components(child)
    elif isinstance(shape, (Polygon, LineString)):
        yield shape


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('input')
    parser.add_argument('output')
    parser.add_argument('--width', type=float, required=True)
    parser.add_argument('--height', type=float, required=True)
    parser.add_argument('--unit', choices=['in', 'cm', 'mm'], required=True)
    args = parser.parse_args()
    if args.width <= 0 or args.height <= 0:
        raise ValueError('Invalid product dimensions')
    workspace = Path(args.input).parent.resolve()
    temporary_root = Path(tempfile.gettempdir()).resolve()
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    if (workspace.parent != temporary_root or not workspace.name.startswith('textile-cad-')
            or input_path != workspace / 'artwork.svg'
            or output_path != workspace / 'artwork.dxf'):
        raise ValueError('SVG conversion paths must use the textile CAD temporary workspace')
    data = input_path.read_bytes()
    if len(data) > 3_000_000 or b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper():
        raise ValueError('Unsafe or oversized SVG')
    root = ET.fromstring(data)
    if tag(root) != 'svg':
        raise ValueError('Expected SVG root')
    nodes = list(root.iter())
    if len(nodes) > 60000 or any(tag(n) not in ALLOWED for n in nodes):
        raise ValueError('SVG contains unsupported elements; raster artwork requires vectorization')
    for node in nodes:
        if any('href' in key.lower() or key.lower().startswith('on') for key in node.attrib):
            raise ValueError('External resources and event handlers are not allowed')
    view = [float(v) for v in re.findall(NUMBER, root.get('viewBox', ''))]
    if len(view) != 4 or view[2] <= 0 or view[3] <= 0:
        raise ValueError('SVG viewBox is required')
    factor = {'in': 25.4, 'cm': 10, 'mm': 1}[args.unit]
    width, height = args.width * factor, args.height * factor
    page = box(0, 0, width, height)
    base = (width/view[2], 0, 0, -height/view[3],
            -view[0]*width/view[2], height+view[1]*height/view[3])
    patterns = {n.get('id'): n for n in nodes if tag(n) == 'pattern' and n.get('id')}
    doc = ezdxf.new('R2013', setup=True)
    doc.units = ezdxf.units.MM
    doc.header['$INSUNITS'] = 4
    doc.header['$MEASUREMENT'] = 1
    doc.header['$LUNITS'] = 2
    doc.header['$LUPREC'] = 4
    doc.header['$FILLMODE'] = 1
    doc.header['$LWDISPLAY'] = 1
    model = doc.modelspace()
    stats = {'fills': 0, 'strokes': 0, 'blocks': 0}
    layer_names = {}

    def layer(name):
        key = re.sub('[^A-Za-z0-9_-]', '_', name or 'Artwork')[:45] or 'Artwork'
        if key not in layer_names:
            doc.layers.new(key)
            layer_names[key] = True
        return key

    def emit(shape, fill, stroke, layer_name, stroke_width=0, target=model, clip=page):
        if shape.is_empty:
            return
        shape = shape.intersection(clip) if clip is not None else shape
        for part in components(shape):
            if fill is not None and isinstance(part, Polygon) and part.area > 1e-5:
                hatch = target.add_hatch(color=nearest_aci(fill), dxfattribs={'layer': layer_name, 'true_color': fill})
                hatch.paths.add_polyline_path(
                    list(part.exterior.coords)[:-1],
                    is_closed=True,
                    flags=ezdxf.const.BOUNDARY_PATH_EXTERNAL,
                )
                for ring in part.interiors:
                    hatch.paths.add_polyline_path(
                        list(ring.coords)[:-1],
                        is_closed=True,
                        flags=ezdxf.const.BOUNDARY_PATH_DEFAULT,
                    )
                stats['fills'] += 1
            if stroke is not None:
                coords = list(part.exterior.coords) if isinstance(part, Polygon) else list(part.coords)
                if len(coords) > 1:
                    target.add_lwpolyline(coords, close=isinstance(part, Polygon),
                                          dxfattribs={'layer': layer_name,
                                                      'color': nearest_aci(stroke),
                                                      'true_color': stroke,
                                                      'const_width': max(0.05, stroke_width)})
                    stats['strokes'] += 1

    def viewport(node):
        if tag(node) != 'svg' or node is root:
            return IDENTITY
        values = [float(v) for v in re.findall(NUMBER, node.get('viewBox', ''))]
        if len(values) != 4:
            return IDENTITY
        x, y = num(node.get('x')), num(node.get('y'))
        w, h = num(node.get('width'), values[2]), num(node.get('height'), values[3])
        if node.get('width', '').endswith('%'):
            w = view[2] * w / 100
        if node.get('height', '').endswith('%'):
            h = view[3] * h / 100
        sx, sy = w/values[2], h/values[3]
        if node.get('preserveAspectRatio', 'xMidYMid meet') != 'none':
            size = min(sx, sy)
            x += (w-values[2]*size)/2
            y += (h-values[3]*size)/2
            sx = sy = size
        return (sx, 0, 0, sy, x-values[0]*sx, y-values[1]*sy)

    def walk(node, matrix, inherited_fill=None, inherited_stroke=None, current_layer='Artwork', clip=page, depth=0, inherited_width=1, target=model):
        if depth > 45:
            raise ValueError('SVG nesting limit exceeded')
        kind = tag(node)
        if kind in ('defs', 'pattern'):
            return
        parent_matrix = mul(matrix, transform(node.get('transform')))
        if kind == 'svg' and node is not root:
            x, y = num(node.get('x')), num(node.get('y'))
            w, h = num(node.get('width')), num(node.get('height'))
            if node.get('width', '').endswith('%'):
                w = view[2] * w / 100
            if node.get('height', '').endswith('%'):
                h = view[3] * h / 100
            if w > 0 and h > 0:
                viewport_clip = affine_transform(box(x, y, x+w, y+h), [parent_matrix[0], parent_matrix[2], parent_matrix[1], parent_matrix[3], parent_matrix[4], parent_matrix[5]])
                clip = clip.intersection(viewport_clip)
        matrix = mul(parent_matrix, viewport(node))
        current_layer = node.get('data-layer') or current_layer
        fill_raw = node.get('fill', inherited_fill)
        stroke_raw = node.get('stroke', inherited_stroke)
        fill = colour(fill_raw) if fill_raw else None
        stroke = colour(stroke_raw) if stroke_raw else None
        stroke_width = num(node.get('stroke-width', node.get('strokeWidth')), inherited_width)
        stroke_width *= (math.hypot(matrix[0], matrix[1]) + math.hypot(matrix[2], matrix[3])) / 2
        if kind in ('svg', 'g'):
            for child in node:
                walk(child, matrix, fill_raw, stroke_raw, current_layer, clip, depth+1, num(node.get('stroke-width', node.get('strokeWidth')), inherited_width), target)
            return
        shapes = [affine_transform(s, [matrix[0], matrix[2], matrix[1], matrix[3], matrix[4], matrix[5]]) for s in geometry(node)]
        if fill_raw and fill_raw.startswith('url(#'):
            pattern_id = fill_raw[5:-1]
            pattern = patterns.get(pattern_id)
            if pattern is None:
                raise ValueError('Missing SVG pattern')
            for shape in shapes:
                filled = shape.intersection(clip)
                if filled.is_empty:
                    continue
                tile_w, tile_h = num(pattern.get('width')), num(pattern.get('height'))
                if tile_w <= 0 or tile_h <= 0:
                    raise ValueError('Invalid SVG pattern dimensions')
                # Pattern coordinates are in the filled element's local space.
                bounds = shape.bounds
                origin = affine_transform(box(0, 0, tile_w, tile_h), [matrix[0], matrix[2], matrix[1], matrix[3], matrix[4], matrix[5]])
                dx, dy = origin.bounds[2]-origin.bounds[0], origin.bounds[3]-origin.bounds[1]
                if dx <= 0 or dy <= 0:
                    raise ValueError('Invalid pattern transform')
                count_x = min(250, math.ceil((bounds[2]-bounds[0])/dx)+2)
                count_y = min(250, math.ceil((bounds[3]-bounds[1])/dy)+2)
                if count_x*count_y > 15000:
                    raise ValueError('Pattern expansion exceeds CAD limit')
                block = None
                for iy in range(-1, count_y):
                    for ix in range(-1, count_x):
                        tile_matrix = mul(matrix, (1, 0, 0, 1, ix*tile_w, iy*tile_h))
                        tile = affine_transform(box(0, 0, tile_w, tile_h), [tile_matrix[0], tile_matrix[2], tile_matrix[1], tile_matrix[3], tile_matrix[4], tile_matrix[5]])
                        tile_clip = filled.intersection(tile)
                        if tile_clip.is_empty:
                            continue
                        if tile_clip.area >= tile.area - 1e-6 and target is model:
                            if block is None:
                                block = doc.blocks.new_anonymous_block('U')
                                reference_tile = affine_transform(box(0, 0, tile_w, tile_h), [matrix[0], matrix[2], matrix[1], matrix[3], matrix[4], matrix[5]])
                                for child in pattern:
                                    walk(child, matrix, None, None, current_layer, reference_tile, depth+1, target=block)
                            delta_x = tile_matrix[4] - matrix[4]
                            delta_y = tile_matrix[5] - matrix[5]
                            target.add_blockref(block.name, (delta_x, delta_y), dxfattribs={'layer': layer(current_layer)})
                            stats['blocks'] += 1
                            continue
                        for child in pattern:
                            walk(child, tile_matrix, None, None, current_layer, tile_clip, depth+1, target=target)
                if stroke is not None:
                    emit(shape, None, stroke, layer(current_layer), stroke_width, target=target, clip=clip)
            return
        for shape in shapes:
            if isinstance(shape, LineString) and fill is not None and len(shape.coords) >= 3:
                emit(Polygon(shape.coords), fill, None, layer(current_layer), target=target, clip=clip)
                emit(shape, None, stroke, layer(current_layer), stroke_width, target=target, clip=clip)
            else:
                emit(shape, fill, stroke, layer(current_layer), stroke_width, target=target, clip=clip)

    walk(root, base)
    if stats['fills'] + stats['strokes'] == 0:
        raise ValueError('Artwork contains no exportable vector geometry')
    model.dxf.limmin = (0, 0)
    model.dxf.limmax = (width, height)
    model.dxf.extmin = (0, 0, 0)
    model.dxf.extmax = (width, height, 0)
    doc.header['$LIMMIN'] = (0, 0)
    doc.header['$LIMMAX'] = (width, height)
    doc.header['$EXTMIN'] = (0, 0, 0)
    doc.header['$EXTMAX'] = (width, height, 0)
    if '*Active' in doc.viewports:
        vp = doc.viewports.get('*Active')[0]
        vp.dxf.center = (width / 2, height / 2)
        vp.dxf.height = height * 1.05
        vp.dxf.aspect_ratio = width / height
    doc.saveas(output_path)
    check = ezdxf.readfile(output_path)
    audit = check.audit()
    if audit.has_errors or len(check.modelspace()) == 0:
        raise ValueError('DXF audit failed or drawing is empty')
    extent = bbox.extents(check.modelspace())
    if not extent.has_data or extent.size.x <= 0 or extent.size.y <= 0:
        raise ValueError('DXF bounds are empty')
    print(json.dumps({'entities': len(check.modelspace()), 'bounds': [list(extent.extmin)[:2], list(extent.extmax)[:2]], **stats}))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
