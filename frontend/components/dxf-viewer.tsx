'use client';
import { useEffect, useRef, useState } from 'react';
import type { LayerInfo } from 'dxf-viewer';
import { Color } from 'three';
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';
export function DxfCanvas({
  designId,
  version,
  sourceUrl,
}: {
  designId?: string;
  version: number;
  sourceUrl?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<import('dxf-viewer').DxfViewer | null>(null);
  const [layers, setLayers] = useState<LayerInfo[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true,
      blobUrl = '';
    const node = host.current;
    if (!node) return;
    (async () => {
      try {
        const { DxfViewer } = await import('dxf-viewer');
        if (!active) return;
        if (sourceUrl) blobUrl = sourceUrl;
        else {
          const r = await fetch(`${api}/designs/${designId}/download/dxf`);
          if (!r.ok) throw new Error('DXF download is unavailable.');
          blobUrl = URL.createObjectURL(await r.blob());
        }
        const v = new DxfViewer(node, {
          autoResize: true,
          clearColor: new Color(0x17232b),
          antialias: true,
        });
        viewer.current = v;
        await v.Load({ url: blobUrl, fonts: ['/fonts/DejaVuSansMono.ttf'] });
        if (!active) return;
        setLayers([...v.GetLayers()]);
        fit(v);
        setLoading(false);
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : 'Could not open DXF.');
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
      viewer.current?.Destroy();
      viewer.current = null;
      if (blobUrl && !sourceUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [designId, sourceUrl, version]);
  function fit(v = viewer.current) {
    if (!v) return;
    const b = v.GetBounds();
    if (b) v.FitView(b.minX, b.maxX, b.minY, b.maxY, 0.12);
  }
  function zoom(scale: number) {
    const v = viewer.current;
    if (!v) return;
    const c = v.GetCamera();
    v.SetView(c.position.clone(), (c.right - c.left) * scale);
  }
  return (
    <div className="flex h-full min-h-[400px] flex-col bg-[#17232b] text-slate-100">
      <div className="flex flex-wrap gap-2 border-b border-slate-600 px-3 py-2 text-xs">
        <button onClick={() => zoom(0.8)} className="border border-slate-500 px-2 py-1">
          Zoom +
        </button>
        <button onClick={() => zoom(1.25)} className="border border-slate-500 px-2 py-1">
          Zoom −
        </button>
        <button onClick={() => fit()} className="border border-slate-500 px-2 py-1">
          Fit
        </button>
        <button
          onClick={() => host.current?.requestFullscreen()}
          className="border border-slate-500 px-2 py-1"
        >
          Fullscreen
        </button>
        <span className="ml-auto text-slate-400">Wheel to zoom · drag to pan</span>
      </div>
      <div
        ref={host}
        className="relative min-h-[350px] flex-1"
        aria-label="Interactive DXF drawing viewer"
      />
      {(loading || error) && (
        <p className="p-3 text-sm" role={error ? 'alert' : 'status'}>
          {error || 'Loading DXF…'}
        </p>
      )}
      {layers.length > 0 && (
        <div className="flex flex-wrap gap-3 border-t border-slate-600 px-3 py-2 text-xs">
          {layers.map((l) => (
            <label key={l.name} className="flex items-center gap-1">
              <input
                type="checkbox"
                defaultChecked={l.visible}
                onChange={(e) => viewer.current?.ShowLayer(l.name, e.target.checked)}
              />
              {l.displayName}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
