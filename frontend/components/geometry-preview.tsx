'use client';
import { useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import type { Entity, Geometry } from '@ai-cad/shared';
type View = { x: number; y: number; w: number; h: number };
function initial(g: Geometry): View {
  const w = g.bounds.maxX - g.bounds.minX,
    h = g.bounds.maxY - g.bounds.minY,
    p = Math.max(w, h) * 0.15;
  return { x: -p, y: -p, w: w + 2 * p, h: h + 2 * p };
}
export function GeometryPreview({ geometry }: { geometry: Geometry }) {
  const [view, setView] = useState<View>(() => initial(geometry)),
    [hidden, setHidden] = useState<string[]>([]),
    [dims, setDims] = useState(true);
  const drag = useRef<{ x: number; y: number; v: View } | null>(null);
  const H = geometry.bounds.maxY;
  const y = (v: number) => H - v;
  function draw(e: Entity, i: number) {
    if (hidden.includes(e.layer) || (e.layer === 'DIMENSIONS' && !dims)) return null;
    const common = {
      fill: 'none',
      stroke:
        e.layer === 'CENTER'
          ? '#7ca2ad'
          : e.layer === 'DIMENSIONS'
            ? '#cba86c'
            : e.layer === 'HOLES'
              ? '#a7d4dc'
              : '#e2edf0',
      strokeWidth: Math.max(1, (geometry.bounds.maxX - geometry.bounds.minX) / 400),
      vectorEffect: 'non-scaling-stroke' as const,
    };
    switch (e.kind) {
      case 'line':
        return (
          <line
            key={i}
            {...common}
            x1={e.start.x}
            y1={y(e.start.y)}
            x2={e.end.x}
            y2={y(e.end.y)}
            strokeDasharray={e.layer === 'CENTER' ? '6 4' : undefined}
          />
        );
      case 'circle':
        return <circle key={i} {...common} cx={e.center.x} cy={y(e.center.y)} r={e.radius} />;
      case 'polyline':
        return (
          <polyline
            key={i}
            {...common}
            points={
              e.points.map((p) => `${p.x},${y(p.y)}`).join(' ') +
              (e.closed ? ` ${e.points[0]!.x},${y(e.points[0]!.y)}` : '')
            }
          />
        );
      case 'arc': {
        const rad = Math.PI / 180,
          a = e.startAngle * rad,
          b = e.endAngle * rad;
        return (
          <path
            key={i}
            {...common}
            d={`M ${e.center.x + e.radius * Math.cos(a)} ${y(e.center.y + e.radius * Math.sin(a))} A ${e.radius} ${e.radius} 0 ${e.endAngle - e.startAngle > 180 ? 1 : 0} 0 ${e.center.x + e.radius * Math.cos(b)} ${y(e.center.y + e.radius * Math.sin(b))}`}
          />
        );
      }
      case 'text':
        return (
          <text
            key={i}
            x={e.position.x}
            y={y(e.position.y)}
            fill="#e2edf0"
            textAnchor="middle"
            fontSize={e.height}
          >
            {e.value}
          </text>
        );
      case 'dimension': {
        const vertical = Math.abs(e.end.y - e.start.y) > Math.abs(e.end.x - e.start.x);
        const a = vertical
            ? { x: e.start.x + e.offset, y: e.start.y }
            : { x: e.start.x, y: e.start.y + e.offset },
          b = vertical
            ? { x: e.end.x + e.offset, y: e.end.y }
            : { x: e.end.x, y: e.end.y + e.offset };
        return (
          <g key={i} stroke="#cba86c" fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke">
            <line x1={e.start.x} y1={y(e.start.y)} x2={a.x} y2={y(a.y)} />
            <line x1={e.end.x} y1={y(e.end.y)} x2={b.x} y2={y(b.y)} />
            <line x1={a.x} y1={y(a.y)} x2={b.x} y2={y(b.y)} />
            <text
              x={(a.x + b.x) / 2}
              y={y((a.y + b.y) / 2) - 3}
              textAnchor="middle"
              fill="#cba86c"
              stroke="none"
              fontSize={Math.max(4, Math.max(geometry.bounds.maxX, geometry.bounds.maxY) / 35)}
            >
              {e.label}
            </text>
          </g>
        );
      }
    }
  }
  function wheel(e: WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const scale = e.deltaY > 0 ? 1.12 : 0.89;
    setView((v) => ({
      x: v.x + (v.w * (1 - scale)) / 2,
      y: v.y + (v.h * (1 - scale)) / 2,
      w: v.w * scale,
      h: v.h * scale,
    }));
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      d = drag.current;
    setView({
      ...d.v,
      x: d.v.x - ((e.clientX - d.x) * d.v.w) / rect.width,
      y: d.v.y - ((e.clientY - d.y) * d.v.h) / rect.height,
    });
  }
  return (
    <div className="flex h-full min-h-[400px] flex-col bg-[#17232b] text-slate-100">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-600 px-3 py-2 text-xs">
        <button
          className="border border-slate-500 px-2 py-1"
          onClick={() =>
            setView((v) => ({
              ...v,
              x: v.x + v.w * 0.1,
              y: v.y + v.h * 0.1,
              w: v.w * 0.8,
              h: v.h * 0.8,
            }))
          }
        >
          Zoom +
        </button>
        <button
          className="border border-slate-500 px-2 py-1"
          onClick={() =>
            setView((v) => ({
              ...v,
              x: v.x - v.w * 0.125,
              y: v.y - v.h * 0.125,
              w: v.w * 1.25,
              h: v.h * 1.25,
            }))
          }
        >
          Zoom −
        </button>
        <button
          className="border border-slate-500 px-2 py-1"
          onClick={() => setView(initial(geometry))}
        >
          Fit
        </button>
        <label className="ml-auto flex items-center gap-1">
          <input type="checkbox" checked={dims} onChange={(e) => setDims(e.target.checked)} />
          Dimensions
        </label>
      </div>
      <svg
        className="min-h-[350px] w-full flex-1 touch-none cursor-grab"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        onWheel={wheel}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, v: view };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        aria-label="Preliminary CAD geometry preview"
      >
        <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#17232b" />
        {geometry.entities.map(draw)}
      </svg>
      <div className="flex flex-wrap gap-3 border-t border-slate-600 px-3 py-2 text-xs">
        {geometry.layers.map((l) => (
          <label key={l} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={!hidden.includes(l)}
              onChange={(e) =>
                setHidden((old) => (e.target.checked ? old.filter((x) => x !== l) : [...old, l]))
              }
            />
            {l}
          </label>
        ))}
      </div>
    </div>
  );
}
