'use client';
import type { TextileDesign } from '@ai-cad/shared';
import { CompositionArt } from './composition-art';

type Motif = TextileDesign['motifs'][number];
type Product = TextileDesign['products'][number];
function Shape({ motif, palette }: { motif: Motif; palette: string[] }) {
  const fill = palette[motif.colors[0] ?? 0] ?? '#C98D9E';
  const accent = palette[motif.colors[1] ?? motif.colors[0] ?? 0] ?? fill;
  const size = motif.size * 8;
  const petals =
    motif.type === 'daisy' ? 10 : motif.type === 'mandala' || motif.type === 'medallion' ? 12 : 6;
  const flower = [
    'flower',
    'rose',
    'lotus',
    'tulip',
    'daisy',
    'mandala',
    'medallion',
    'damask',
  ].includes(motif.type);
  return (
    <g transform={`rotate(${motif.rotation}) scale(${size / 50})`} strokeLinejoin="round">
      {flower ? (
        <>
          {Array.from({ length: petals }, (_, i) => (
            <ellipse
              key={i}
              cx="0"
              cy="-18"
              rx={motif.type === 'rose' ? 10 : 8}
              ry="17"
              transform={`rotate(${(i * 360) / petals})`}
              fill={fill}
              stroke={accent}
              strokeWidth="1.5"
              opacity=".94"
            />
          ))}
          <circle r="9" fill={accent} />
          <circle r="3" fill={fill} />
          {motif.type === 'rose' && (
            <path
              d="M-7 3 C-11-8 7-13 9-2 C10 7-6 12-8 2"
              fill="none"
              stroke={accent}
              strokeWidth="2"
            />
          )}
        </>
      ) : ['leaf', 'vine', 'branch', 'paisley'].includes(motif.type) ? (
        <>
          {motif.type === 'vine' || motif.type === 'branch' ? (
            <>
              <path d="M-28 26 Q-3 4 27-25" fill="none" stroke={fill} strokeWidth="3" />
              {[-18, 0, 17].map((x, i) => (
                <path
                  key={i}
                  d={`M${x} ${14 - x * 0.7} q-12 -21 1 -23 q13 5 -1 23`}
                  fill={fill}
                  stroke={accent}
                  strokeWidth="1.5"
                />
              ))}
            </>
          ) : (
            <>
              <path
                d="M-24 24 Q-29-22 17-27 Q28 15-24 24Z"
                fill={fill}
                stroke={accent}
                strokeWidth="2"
              />
              <path d="M-25 26 Q-3 -2 18 -26" fill="none" stroke={accent} strokeWidth="2" />
            </>
          )}
        </>
      ) : motif.type === 'stripe' || motif.type === 'grid' ? (
        <path
          d="M-25-20H25M-25-5H25M-25 10H25M-20-25V25M5-25V25"
          fill="none"
          stroke={fill}
          strokeWidth="4"
        />
      ) : motif.type === 'wave' || motif.type === 'chevron' ? (
        <path
          d={motif.type === 'wave' ? 'M-25 5 Q-12-15 0 5 T25 5' : 'M-25-10L0 12L25-10'}
          fill="none"
          stroke={fill}
          strokeWidth="5"
        />
      ) : motif.type === 'triangle' ? (
        <path d="M0-24L23 18H-23Z" fill={fill} />
      ) : motif.type === 'diamond' ? (
        <path d="M0-25L25 0 0 25-25 0Z" fill={fill} />
      ) : motif.type === 'hexagon' ? (
        <path d="M-20-12L0-24 20-12 20 12 0 24-20 12Z" fill={fill} />
      ) : motif.type === 'star' ? (
        <path d="M0-25L6-7 24-7 9 5 15 23 0 12-15 23-9 5-24-7-6-7Z" fill={fill} />
      ) : motif.type === 'heart' ? (
        <path d="M0 22C-35-2-18-28 0-11 18-28 35-2 0 22Z" fill={fill} />
      ) : motif.type === 'moon' ? (
        <path d="M7-23A24 24 0 1 0 20 18 23 23 0 1 1 7-23Z" fill={fill} />
      ) : motif.type === 'cloud' ? (
        <path
          d="M-25 12Q-29-2-16-7Q-10-25 7-17Q23-18 23-2Q35 11 20 17H-15Q-24 17-25 12Z"
          fill={fill}
        />
      ) : motif.type === 'butterfly' ? (
        <>
          <ellipse cx="-12" cy="-8" rx="12" ry="18" fill={fill} />
          <ellipse cx="12" cy="-8" rx="12" ry="18" fill={fill} />
          <ellipse cx="-11" cy="13" rx="10" ry="11" fill={accent} />
          <ellipse cx="11" cy="13" rx="10" ry="11" fill={accent} />
          <path d="M0-19V22" stroke={accent} strokeWidth="3" />
        </>
      ) : motif.type === 'rainbow' ? (
        <path
          d="M-23 17A23 23 0 0 1 23 17M-15 17A15 15 0 0 1 15 17"
          fill="none"
          stroke={fill}
          strokeWidth="5"
        />
      ) : (
        <circle
          r={motif.type === 'polka_dot' ? 12 : 20}
          fill={fill}
          stroke={accent}
          strokeWidth="2"
        />
      )}
    </g>
  );
}
function Cluster({
  design,
  product,
  x,
  y,
  scale = 1,
}: {
  design: TextileDesign;
  product: Product;
  x: number;
  y: number;
  scale?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {product.motifIds.map((id, i) => {
        const motif = design.motifs.find((m) => m.id === id);
        if (!motif) return null;
        const offsets = [
          [0, 0],
          [31, 22],
          [-30, -18],
          [18, -33],
        ];
        return (
          <g key={id} transform={`translate(${offsets[i % 4]![0]} ${offsets[i % 4]![1]})`}>
            <Shape motif={motif} palette={design.palette} />
          </g>
        );
      })}
    </g>
  );
}
export function TextilePreview({
  design,
  product,
  index = 0,
}: {
  design: TextileDesign;
  product: Product;
  index?: number;
}) {
  const width = product.type === 'bedsheet' || product.type === 'duvet_cover' ? 360 : 240;
  const height = product.type === 'bedsheet' || product.type === 'duvet_cover' ? 430 : 240;
  const border = product.border.enabled ? Math.max(8, product.border.width * 3) : 0;
  const patternId = `textile-${index}`;
  const densityFactor = { low: 1.3, medium: 0.9, high: 0.65 }[product.repeat.density];
  const tileW = Math.max(64, product.repeat.tileWidth * 9 * densityFactor);
  const tileH = Math.max(64, product.repeat.tileHeight * 9 * densityFactor);
  const repeat = product.repeat.type;
  const doubleWidth = repeat === 'half_drop' || repeat === 'mirror';
  const doubleHeight = repeat === 'brick';
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${product.type.replace('_', ' ')} vector preview`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern
          id={patternId}
          patternUnits="userSpaceOnUse"
          width={doubleWidth ? tileW * 2 : tileW}
          height={doubleHeight ? tileH * 2 : tileH}
        >
          {repeat === 'radial' ? (
            <>
              {[0, 90, 180, 270].map((angle) => (
                <g key={angle} transform={`translate(${tileW / 2} ${tileH / 2}) rotate(${angle})`}>
                  <Cluster design={design} product={product} x={0} y={-tileH / 4} scale={0.42} />
                </g>
              ))}
            </>
          ) : (
            <Cluster design={design} product={product} x={tileW / 2} y={tileH / 2} scale={0.95} />
          )}
          {repeat === 'half_drop' && (
            <>
              <Cluster design={design} product={product} x={tileW * 1.5} y={0} scale={0.95} />
              <Cluster design={design} product={product} x={tileW * 1.5} y={tileH} scale={0.95} />
            </>
          )}
          {repeat === 'brick' && (
            <>
              <Cluster design={design} product={product} x={0} y={tileH * 1.5} scale={0.95} />
              <Cluster design={design} product={product} x={tileW} y={tileH * 1.5} scale={0.95} />
            </>
          )}
          {repeat === 'mirror' && (
            <g transform={`translate(${tileW * 2} 0) scale(-1 1)`}>
              <Cluster design={design} product={product} x={tileW / 2} y={tileH / 2} scale={0.95} />
            </g>
          )}
        </pattern>
      </defs>
      <rect width={width} height={height} rx="3" fill={design.palette[product.background]} />
      {product.composition && product.composition.type !== 'hybrid' ? (
        <CompositionArt composition={product.composition} palette={design.palette} id={patternId} />
      ) : product.layout === 'all_over' ||
        product.layout === 'border' ||
        product.layout === 'panel' ? (
        <rect
          x={border}
          y={border}
          width={width - border * 2}
          height={height - border * 2}
          fill={`url(#${patternId})`}
        />
      ) : (
        <Cluster design={design} product={product} x={width / 2} y={height / 2} scale={1.45} />
      )}
      {product.composition?.type === 'hybrid' && (
        <CompositionArt composition={product.composition} palette={design.palette} id={patternId} />
      )}
      {product.border.enabled && (
        <>
          <rect
            x={border / 2}
            y={border / 2}
            width={width - border}
            height={height - border}
            fill="none"
            stroke={design.palette[product.border.color]}
            strokeWidth={Math.max(4, border / 2)}
          />
          <rect
            x={border + 4}
            y={border + 4}
            width={width - border * 2 - 8}
            height={height - border * 2 - 8}
            fill="none"
            stroke={design.palette[Math.min(3, design.palette.length - 1)]}
            strokeWidth="1.5"
          />
        </>
      )}
    </svg>
  );
}
