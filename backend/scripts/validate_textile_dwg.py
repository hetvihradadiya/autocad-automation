"""Reject DWG round-trips that lose textile geometry, sheet bounds, units, or colors."""
import math
import sys
from collections import Counter

import ezdxf
from ezdxf import bbox

VISUAL = {'HATCH', 'INSERT', 'LWPOLYLINE', 'POLYLINE', 'SPLINE', 'CIRCLE', 'ARC', 'ELLIPSE'}


def inspect(path):
    doc = ezdxf.readfile(path)
    if doc.audit().has_errors:
        raise ValueError(f'{path}: CAD audit failed')
    model = doc.modelspace()
    bounds = bbox.extents(model)
    if not bounds.has_data or bounds.size.x <= 0 or bounds.size.y <= 0:
        raise ValueError(f'{path}: drawing has no area')
    entities = Counter()
    true_colors = set()
    colored_visual = 0
    for entity in list(model) + [item for block in doc.blocks for item in block]:
        kind = entity.dxftype()
        entities[kind] += 1
        if kind in VISUAL and kind != 'INSERT':
            if entity.dxf.hasattr('true_color'):
                true_colors.add(entity.dxf.true_color & 0xFFFFFF)
            if 1 <= entity.dxf.color <= 255:
                colored_visual += 1
    return doc, entities, bounds, true_colors, colored_visual


def main():
    orig_doc, before, original, orig_colors, orig_colored = inspect(sys.argv[1])
    conv_doc, after, converted, conv_colors, conv_colored = inspect(sys.argv[2])
    original_count = sum(before[k] for k in VISUAL)
    converted_count = sum(after[k] for k in VISUAL)
    if original_count < 1 or converted_count < original_count * 0.9:
        raise ValueError(f'DWG lost textile entities: {original_count} -> {converted_count}')
    for kind in ('HATCH', 'INSERT'):
        if before[kind] and not after[kind]:
            raise ValueError(f'DWG lost all {kind} entities')
    if orig_doc.header.get('$INSUNITS') != conv_doc.header.get('$INSUNITS'):
        raise ValueError('DWG lost drawing units ($INSUNITS)')
    if orig_doc.header.get('$MEASUREMENT') != conv_doc.header.get('$MEASUREMENT'):
        raise ValueError('DWG lost measurement system ($MEASUREMENT)')
    if orig_colors - conv_colors:
        missing = ', '.join(f'#{c:06x}' for c in sorted(orig_colors - conv_colors))
        raise ValueError(f'DWG lost true_color palette entries: {missing}')
    if orig_colored and conv_colored < orig_colored * 0.9:
        raise ValueError(f'DWG lost ACI entity colors: {orig_colored} -> {conv_colored}')
    old_bounds = [original.extmin.x, original.extmin.y, original.extmax.x, original.extmax.y]
    new_bounds = [converted.extmin.x, converted.extmin.y, converted.extmax.x, converted.extmax.y]
    for old, new in zip(old_bounds, new_bounds):
        tolerance = max(original.size.x, original.size.y) * 0.01
        if not math.isfinite(new) or abs(old - new) > tolerance:
            raise ValueError('DWG drawing bounds do not match the textile DXF')


if __name__ == '__main__':
    main()
