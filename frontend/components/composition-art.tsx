import type { Composition, CompositionLayer, VectorShape } from '@ai-cad/shared';

function seeded(seed: number, n: number) {
  let x = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return (x >>> 0) / 4294967296;
}
function Shape({ shape, palette }: { shape: VectorShape; palette: string[] }) {
  const fill = shape.fill === undefined ? 'none' : palette[shape.fill];
  const stroke = shape.stroke === undefined ? 'none' : palette[shape.stroke];
  const common = {
    fill,
    stroke,
    strokeWidth: shape.strokeWidth ?? 2,
    strokeLinejoin: 'round' as const,
  };
  const transform = shape.rotation
    ? `rotate(${shape.rotation} ${shape.cx ?? shape.x ?? 500} ${shape.cy ?? shape.y ?? 500})`
    : undefined;
  if (shape.kind === 'circle')
    return <circle {...common} cx={shape.cx} cy={shape.cy} r={shape.r} transform={transform} />;
  if (shape.kind === 'ellipse')
    return (
      <ellipse
        {...common}
        cx={shape.cx}
        cy={shape.cy}
        rx={shape.rx}
        ry={shape.ry}
        transform={transform}
      />
    );
  if (shape.kind === 'rect')
    return (
      <rect
        {...common}
        x={shape.x}
        y={shape.y}
        width={shape.width}
        height={shape.height}
        transform={transform}
      />
    );
  if (shape.kind === 'polygon')
    return (
      <polygon
        {...common}
        points={shape.points?.map((p) => p.join(',')).join(' ')}
        transform={transform}
      />
    );
  if (shape.kind === 'path') return <path {...common} d={shape.d} transform={transform} />;
  const r = shape.r ?? 0,
    a = ((shape.startAngle ?? 0) * Math.PI) / 180,
    b = ((shape.endAngle ?? 0) * Math.PI) / 180;
  const x1 = (shape.cx ?? 0) + r * Math.cos(a),
    y1 = (shape.cy ?? 0) + r * Math.sin(a),
    x2 = (shape.cx ?? 0) + r * Math.cos(b),
    y2 = (shape.cy ?? 0) + r * Math.sin(b);
  return (
    <path
      d={`M${x1} ${y1} A${r} ${r} 0 ${Math.abs((shape.endAngle ?? 0) - (shape.startAngle ?? 0)) > 180 ? 1 : 0} 1 ${x2} ${y2}`}
      fill="none"
      stroke={stroke === 'none' ? palette[shape.fill ?? 0] : stroke}
      strokeWidth={shape.strokeWidth ?? 3}
    />
  );
}
function Radial({ layer, palette }: { layer: CompositionLayer; palette: string[] }) {
  const rings = layer.rings ?? 6,
    petals = layer.petals ?? 20,
    radius = Math.min(layer.width, layer.height) / 2;
  return (
    <g transform={`rotate(${layer.rotation} ${layer.x} ${layer.y})`}>
      {Array.from({ length: rings }, (_, ring) => {
        const outer = (radius * (ring + 1)) / rings;
        const length = Math.max(15, (radius / rings) * 0.7);
        return (
          <g key={ring}>
            {Array.from({ length: petals + ring * 2 }, (_, i) => {
              const angle =
                (i * 360) / (petals + ring * 2) + (ring % 2 ? 180 / (petals + ring * 2) : 0);
              return (
                <ellipse
                  key={i}
                  cx={layer.x}
                  cy={layer.y - outer + length / 2}
                  rx={Math.max(4, ((Math.PI * outer) / (petals + ring * 2)) * 0.65)}
                  ry={length}
                  transform={`rotate(${angle} ${layer.x} ${layer.y})`}
                  fill={palette[layer.colors[ring % layer.colors.length]!]}
                  stroke={palette[layer.colors[(ring + 1) % layer.colors.length]!]}
                  strokeWidth="1.4"
                />
              );
            })}
            <circle
              cx={layer.x}
              cy={layer.y}
              r={outer}
              fill="none"
              stroke={palette[layer.colors[(ring + 1) % layer.colors.length]!]}
              strokeWidth="2"
            />
          </g>
        );
      })}
      <circle
        cx={layer.x}
        cy={layer.y}
        r={(radius / rings) * 0.45}
        fill={palette[layer.colors[0]!]}
      />
    </g>
  );
}
function Concentric({ layer, palette }: { layer: CompositionLayer; palette: string[] }) {
  const count = layer.count ?? 12,
    r = Math.min(layer.width, layer.height) / 2;
  return (
    <g transform={`rotate(${layer.rotation} ${layer.x} ${layer.y})`}>
      {Array.from({ length: count }, (_, i) => {
        const n = count - i;
        return (
          <circle
            key={i}
            cx={layer.x}
            cy={layer.y}
            r={(r * n) / count}
            fill={palette[layer.colors[i % layer.colors.length]!]}
            stroke={palette[layer.colors[(i + 1) % layer.colors.length]!]}
            strokeWidth="2"
          />
        );
      })}
    </g>
  );
}
function Grid({
  layer,
  palette,
  seed,
}: {
  layer: CompositionLayer;
  palette: string[];
  seed: number;
}) {
  const cols = layer.columns ?? 8,
    rows = layer.rows ?? 8,
    gap = layer.spacing ?? 0,
    cw = layer.width / cols,
    ch = layer.height / rows,
    left = layer.x - layer.width / 2,
    top = layer.y - layer.height / 2;
  return (
    <g transform={`rotate(${layer.rotation} ${layer.x} ${layer.y})`}>
      {Array.from({ length: rows * cols }, (_, i) => {
        const col = i % cols,
          row = Math.floor(i / cols),
          x = left + col * cw + gap / 2,
          y = top + row * ch + gap / 2,
          w = Math.max(1, cw - gap),
          h = Math.max(1, ch - gap);
        const color =
          layer.pattern === 'checkerboard'
            ? (col + row) % layer.colors.length
            : layer.pattern === 'mosaic'
              ? Math.floor(seeded(seed, i) * layer.colors.length)
              : i % layer.colors.length;
        return layer.pattern === 'diamonds' ? (
          <polygon
            key={i}
            points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`}
            fill={palette[layer.colors[color]!]}
          />
        ) : (
          <rect key={i} x={x} y={y} width={w} height={h} fill={palette[layer.colors[color]!]} />
        );
      })}
    </g>
  );
}
function Patchwork({
  layer,
  palette,
  seed,
}: {
  layer: CompositionLayer;
  palette: string[];
  seed: number;
}) {
  const cols = layer.columns ?? 4,
    rows = layer.rows ?? 5,
    gap = layer.spacing ?? 2,
    w = layer.width / cols,
    h = layer.height / rows,
    left = layer.x - layer.width / 2,
    top = layer.y - layer.height / 2;
  const patterns = ['circles', 'arcs', 'waves', 'stripes'];
  return (
    <g transform={`rotate(${layer.rotation} ${layer.x} ${layer.y})`}>
      {Array.from({ length: cols * rows }, (_, i) => {
        const x = left + (i % cols) * w,
          y = top + Math.floor(i / cols) * h,
          kind =
            layer.pattern === 'mixed'
              ? patterns[Math.floor(seeded(seed, i) * 4)]!
              : (layer.pattern ?? 'circles'),
          color = palette[layer.colors[i % layer.colors.length]!],
          ink = palette[layer.colors[(i + 1) % layer.colors.length]!];
        return (
          <svg
            key={i}
            x={x + gap / 2}
            y={y + gap / 2}
            width={w - gap}
            height={h - gap}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <rect width="100" height="100" fill={color} />
            {kind === 'circles'
              ? Array.from({ length: 5 }, (_, j) => (
                  <circle
                    key={j}
                    cx="50"
                    cy="50"
                    r={8 + j * 11}
                    fill="none"
                    stroke={ink}
                    strokeWidth="3"
                  />
                ))
              : kind === 'arcs'
                ? Array.from({ length: 5 }, (_, j) => (
                    <path
                      key={j}
                      d={`M${-25 + j * 20} 110 A${45 + j * 10} ${45 + j * 10} 0 0 1 ${95 + j * 20} -10`}
                      fill="none"
                      stroke={ink}
                      strokeWidth="4"
                    />
                  ))
                : kind === 'waves'
                  ? Array.from({ length: 6 }, (_, j) => (
                      <path
                        key={j}
                        d={`M-10 ${10 + j * 18} Q15 ${-5 + j * 18} 40 ${10 + j * 18} T90 ${10 + j * 18} T140 ${10 + j * 18}`}
                        fill="none"
                        stroke={ink}
                        strokeWidth="4"
                      />
                    ))
                  : Array.from({ length: 7 }, (_, j) => (
                      <rect key={j} x={j * 17} width="7" height="100" fill={ink} />
                    ))}
          </svg>
        );
      })}
    </g>
  );
}
function GeometryContent({ layer, palette }: { layer: CompositionLayer; palette: string[] }) {
  return (
    <>
      {layer.shapes?.map((item, j) => (
        <Shape key={`shape-${j}`} shape={item} palette={palette} />
      ))}
      {layer.groups?.map((group) => (
        <g
          key={group.id}
          transform={`translate(${group.x} ${group.y}) rotate(${group.rotation}) scale(${group.scaleX} ${group.scaleY})`}
        >
          {group.shapes.map((item, j) => (
            <Shape key={j} shape={item} palette={palette} />
          ))}
        </g>
      ))}
    </>
  );
}
function RepeatArt({
  layer,
  palette,
  id,
}: {
  layer: CompositionLayer;
  palette: string[];
  id: string;
}) {
  const mode = layer.repeat ?? 'straight',
    horizontal = mode === 'half_drop' || mode === 'mirror',
    vertical = mode === 'brick';
  const tileW = Math.max(40, layer.width / 4),
    tileH = Math.max(40, layer.height / 4);
  const unit = (x: number, y: number, flip = false) => (
    <g
      transform={`translate(${x} ${y}) ${flip ? `translate(${tileW} 0) scale(-1 1)` : ''} scale(${tileW / 1000} ${tileH / 1000})`}
    >
      <GeometryContent layer={layer} palette={palette} />
    </g>
  );
  return (
    <>
      <defs>
        <pattern
          id={id}
          width={tileW * (horizontal ? 2 : 1)}
          height={tileH * (vertical ? 2 : 1)}
          patternUnits="userSpaceOnUse"
        >
          {unit(0, 0)}
          {mode === 'half_drop' && (
            <>
              {unit(tileW, -tileH / 2)}
              {unit(tileW, tileH / 2)}
            </>
          )}
          {mode === 'brick' && (
            <>
              {unit(-tileW / 2, tileH)}
              {unit(tileW / 2, tileH)}
            </>
          )}
          {mode === 'mirror' && unit(tileW, 0, true)}
        </pattern>
      </defs>
      <rect width="1000" height="1000" fill={`url(#${id})`} />
    </>
  );
}
export function CompositionArt({
  composition,
  palette,
  id,
}: {
  composition: Composition;
  palette: string[];
  id: string;
}) {
  return (
    <svg
      x="0"
      y="0"
      width="100%"
      height="100%"
      viewBox="0 0 1000 1000"
      preserveAspectRatio={
        composition.layers[0]?.operation === 'radial' ||
        composition.layers[0]?.operation === 'concentric'
          ? 'xMidYMid meet'
          : 'none'
      }
      overflow="hidden"
    >
      {composition.layers.map((layer, i) => (
        <g key={layer.id} opacity={layer.opacity} data-layer={layer.operation}>
          {layer.operation === 'radial' ? (
            <Radial layer={layer} palette={palette} />
          ) : layer.operation === 'concentric' ? (
            <Concentric layer={layer} palette={palette} />
          ) : layer.operation === 'grid' ? (
            <Grid layer={layer} palette={palette} seed={composition.seed + i} />
          ) : layer.operation === 'patchwork' ? (
            <Patchwork layer={layer} palette={palette} seed={composition.seed + i} />
          ) : layer.operation === 'geometry' ? (
            <g transform={`rotate(${layer.rotation} ${layer.x} ${layer.y})`}>
              <GeometryContent layer={layer} palette={palette} />
            </g>
          ) : (
            <RepeatArt layer={layer} palette={palette} id={`${id}-${i}`} />
          )}
        </g>
      ))}
    </svg>
  );
}
