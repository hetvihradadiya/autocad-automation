'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { validateTextile, type TextileDesign } from '@ai-cad/shared';
import { TextilePreview } from './textile-preview';
import { DxfCanvas } from './dxf-viewer';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';
const example =
  'Create a premium floral bedsheet measuring 90 × 108 inches with two matching 16 × 16-inch cushions. Use an ivory background, sage green leaves, dusty pink flowers and subtle golden accents. Apply a seamless half-drop floral pattern with an elegant decorative border. Give the cushions a coordinated central floral motif.';
export function TextileStudio() {
  const [prompt, setPrompt] = useState(example);
  const [revision, setRevision] = useState('');
  const [design, setDesign] = useState<TextileDesign | null>(null);
  const [mode, setMode] = useState<'mock' | 'live' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [referenceName, setReferenceName] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [view, setView] = useState<'flat' | 'mockup'>('flat');
  const [dxfUrl, setDxfUrl] = useState('');
  useEffect(
    () => () => {
      if (dxfUrl) URL.revokeObjectURL(dxfUrl);
    },
    [dxfUrl],
  );
  const selected = design?.products[selectedIndex];
  async function generate(isRevision = false) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${api}/textiles/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: isRevision ? revision : prompt,
          ...(isRevision && design ? { previous: design } : {}),
          ...(isRevision && selected ? { targetProduct: selected.type } : {}),
          ...(!isRevision && referenceImage ? { referenceImage } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success)
        throw new Error(payload.error?.message ?? 'Design request failed.');
      const next = validateTextile(payload.data.design);
      setDesign(next);
      setDxfUrl('');
      setSelectedIndex(Math.min(selectedIndex, Math.max(0, next.products.length - 1)));
      setMode(payload.data.mode);
      if (isRevision) setRevision('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(next: TextileDesign) {
    try {
      setDesign(validateTextile(next));
      setDxfUrl('');
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function downloadJson() {
    if (!design) return;
    download('textile-design.json', JSON.stringify(design, null, 2), 'application/json');
  }
  function downloadSvg() {
    const svg = document.querySelectorAll<SVGSVGElement>('.textile-art-inner > svg')[selectedIndex];
    if (svg)
      download(
        `${selected?.type ?? 'textile'}-artwork.svg`,
        new XMLSerializer().serializeToString(svg),
        'image/svg+xml',
      );
  }
  async function exportDxf() {
    if (!design || !selected) return;
    const svg = document.querySelectorAll<SVGSVGElement>('.textile-art-inner > svg')[selectedIndex];
    if (!svg) {
      setError('Flat vector artwork is unavailable.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${api}/textiles/export/dxf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          design,
          productIndex: selectedIndex,
          svg: new XMLSerializer().serializeToString(svg),
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message ?? 'DXF export failed.');
      }
      const blob = await response.blob();
      if (blob.size < 1024) throw new Error('DXF export was empty.');
      const url = URL.createObjectURL(blob);
      setDxfUrl(url);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selected.type}-artwork.dxf`;
      a.click();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function exportDwg() {
    if (!design || !selected) return;
    if (
      !window.confirm(
        'Submit this DXF to Autodesk Automation to create a native DWG? This may consume Autodesk usage.',
      )
    )
      return;
    const svg = document.querySelectorAll<SVGSVGElement>('.textile-art-inner > svg')[selectedIndex];
    if (!svg) {
      setError('Flat vector artwork is unavailable.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${api}/textiles/export/dwg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          design,
          productIndex: selectedIndex,
          svg: new XMLSerializer().serializeToString(svg),
          approved: true,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success)
        throw new Error(payload.error?.message ?? 'DWG conversion failed.');
      const id = payload.data.jobId as string;
      let status = 'pending';
      for (let i = 0; i < 90; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const check = await fetch(`${api}/textiles/export/dwg/${encodeURIComponent(id)}`);
        const result = await check.json();
        if (!check.ok || !result.success)
          throw new Error(result.error?.message ?? 'DWG job status failed.');
        status = result.data.status;
        if (status === 'success' || status.startsWith('failed')) break;
      }
      if (status !== 'success')
        throw new Error(`Autodesk conversion did not complete successfully (${status}).`);
      const result = await fetch(`${api}/textiles/export/dwg/${encodeURIComponent(id)}/download`);
      if (!result.ok) {
        const payload = await result.json().catch(() => null);
        throw new Error(payload?.error?.message ?? 'DWG download failed.');
      }
      const blob = await result.blob();
      if (blob.size < 1024) throw new Error('DWG download was empty.');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selected.type}-artwork.dwg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function downloadPng() {
    const svg = document.querySelectorAll<SVGSVGElement>('.textile-art-inner > svg')[selectedIndex];
    if (!svg) return;
    const source = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 1800;
      canvas.height = Math.round(1800 * (image.height / image.width));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = png;
      a.download = `${selected?.type ?? 'textile'}-preview.png`;
      a.click();
    } catch {
      setError('Could not export this SVG as PNG.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function loadReference(file?: File) {
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    try {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 640 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const data = canvas.toDataURL('image/jpeg', 0.75);
      if (data.length > 700000) throw new Error('Reference image is too large.');
      setReferenceImage(data);
      setReferenceName(file.name);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function editProductColor(slot: 'background' | 'border' | 'artwork', hex: string) {
    if (!design || !selected) return;
    const next = structuredClone(design);
    let index = next.palette.indexOf(hex);
    if (index < 0) {
      if (next.palette.length >= 8) {
        setError('The palette supports up to eight colours.');
        return;
      }
      index = next.palette.length;
      next.palette.push(hex);
    }
    const p = next.products[selectedIndex]!;
    if (slot === 'background') p.background = index;
    else if (slot === 'border') p.border.color = index;
    else if (p.composition) {
      for (const layer of p.composition.layers) layer.colors[0] = index;
    } else {
      const clones = new Map<string, string>();
      for (const id of p.motifIds) {
        const m = next.motifs.find((v) => v.id === id);
        if (!m) continue;
        const shared = next.products.some(
          (item, j) => j !== selectedIndex && item.motifIds.includes(id),
        );
        if (shared) {
          if (next.motifs.length >= 24) {
            setError('The design has reached the motif limit.');
            return;
          }
          const newId = `${id}-product-${next.motifs.length}`;
          next.motifs.push({ ...m, id: newId, colors: [index, ...m.colors.slice(1)] });
          clones.set(id, newId);
        } else m.colors[0] = index;
      }
      p.motifIds = p.motifIds.map((id) => clones.get(id) ?? id);
    }
    edit(next);
  }
  function editSelectedMotifSize(id: string, size: number) {
    if (!design) return;
    const next = structuredClone(design);
    const product = next.products[selectedIndex];
    const motif = next.motifs.find((item) => item.id === id);
    if (!product || !motif) return;
    const shared = next.products.some(
      (item, i) => i !== selectedIndex && item.motifIds.includes(id),
    );
    if (shared) {
      if (next.motifs.length >= 24) {
        setError('The design has reached the motif limit.');
        return;
      }
      const cloneId = `${id}-scale-${next.motifs.length}`;
      next.motifs.push({ ...motif, id: cloneId, size });
      product.motifIds = product.motifIds.map((item) => (item === id ? cloneId : item));
    } else motif.size = size;
    edit(next);
  }
  function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <main className="textile-page">
      <header className="textile-header">
        <Link href="/" className="textile-brand">
          AI CAD Studio
        </Link>
        <span className="textile-divider" />
        <span>Textile atelier</span>
        <Link className="textile-header-link" href="/">
          CAD workspace ↗
        </Link>
      </header>
      <div className="textile-shell">
        <div className="textile-intro">
          <span className="textile-eyebrow">SURFACE DESIGN STUDIO / 01</span>
          <h1>
            Patterns with
            <br />
            <em>a point of view.</em>
          </h1>
          <p>
            Turn a simple brief into a coordinated bedding collection. Refine colour, scale, and
            repeat in the live vector preview.
          </p>
        </div>
        <div className="textile-layout">
          <section className="textile-panel textile-brief">
            <div className="textile-section-heading">
              <span>01</span>
              <h2>Design brief</h2>
            </div>
            <label htmlFor="textile-prompt">Describe your collection</label>
            <textarea
              id="textile-prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={8}
            />
            <div className="textile-helper">
              Include products, sizes, colours and motifs. Aesthetic details are optional.
            </div>
            <label className="textile-upload">
              Reference image (optional)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => loadReference(e.target.files?.[0])}
              />
              <span>{referenceName || 'Choose an image'}</span>
            </label>
            {referenceImage && (
              <button
                className="textile-clear"
                onClick={() => {
                  setReferenceImage(null);
                  setReferenceName('');
                }}
              >
                Remove reference
              </button>
            )}
            <p className="textile-helper">
              Reference analysis uses live Gemini mode. Mock mode reports it as unavailable.
            </p>
            <button
              className="textile-button"
              disabled={busy || prompt.trim().length < 3}
              onClick={() => generate()}
            >
              {busy ? 'Creating design…' : 'Generate collection'} <span>↗</span>
            </button>
            {design?.status === 'ready' && (
              <>
                <div className="textile-section-heading textile-section-spaced">
                  <span>02</span>
                  <h2>Refine the design</h2>
                </div>
                <label htmlFor="textile-revision">Revision prompt</label>
                <div className="textile-inline">
                  <input
                    id="textile-revision"
                    placeholder="e.g. Make the flowers larger"
                    value={revision}
                    onChange={(e) => setRevision(e.target.value)}
                  />
                  <button
                    disabled={busy || revision.trim().length < 3}
                    onClick={() => generate(true)}
                  >
                    Apply
                  </button>
                </div>
                <p className="textile-helper">
                  The current design is included so unmentioned details can be preserved.
                </p>
                <div className="textile-control-title">Edit one product</div>
                <select
                  aria-label="Product to edit"
                  value={selectedIndex}
                  onChange={(e) => {
                    setSelectedIndex(Number(e.target.value));
                    setDxfUrl('');
                    setPan({ x: 0, y: 0 });
                    setZoom(1);
                  }}
                >
                  {design.products.map((p, i) => (
                    <option key={i} value={i}>
                      {p.type.replace('_', ' ')} · {p.width} × {p.height} {design.units}
                    </option>
                  ))}
                </select>
                {selected && (
                  <div className="textile-product-colors">
                    {(['background', 'border', 'artwork'] as const).map((slot) => (
                      <label key={slot}>
                        {slot}
                        <input
                          type="color"
                          value={
                            design.palette[
                              slot === 'background'
                                ? selected.background
                                : slot === 'border'
                                  ? selected.border.color
                                  : (selected.composition?.layers[0]?.colors[0] ??
                                    design.motifs[0]?.colors[0] ??
                                    0)
                            ]
                          }
                          onChange={(e) => editProductColor(slot, e.target.value)}
                        />
                      </label>
                    ))}
                  </div>
                )}
                <div className="textile-control-title">Colour palette</div>
                <div className="textile-palette">
                  {design.palette.map((hex, i) => (
                    <label key={i} title={`Colour ${i + 1}: ${hex}`}>
                      <input
                        aria-label={`Colour ${i + 1}`}
                        type="color"
                        value={hex}
                        onChange={(e) =>
                          edit({
                            ...design,
                            palette: design.palette.map((c, j) => (j === i ? e.target.value : c)),
                          })
                        }
                      />
                      <small>{hex}</small>
                    </label>
                  ))}
                </div>
                <div className="textile-control-title">
                  {selected?.composition ? 'Layer scale' : 'Motif scale'}
                </div>
                <div className="textile-motif-sliders">
                  {selected?.composition
                    ? selected.composition.layers.map((layer) => (
                        <label key={layer.id}>
                          <span>{layer.operation}</span>
                          <input
                            type="range"
                            min="100"
                            max="1200"
                            step="25"
                            value={layer.width}
                            onChange={(e) => {
                              const next = structuredClone(design);
                              const target = next.products[selectedIndex]?.composition?.layers.find(
                                (item) => item.id === layer.id,
                              );
                              if (target) {
                                target.height =
                                  (target.height * Number(e.target.value)) / target.width;
                                target.width = Number(e.target.value);
                                edit(next);
                              }
                            }}
                          />
                          <small>{Math.round(layer.width / 10)}%</small>
                        </label>
                      ))
                    : selected?.motifIds
                        .map((id) => design.motifs.find((item) => item.id === id))
                        .filter((motif): motif is TextileDesign['motifs'][number] => Boolean(motif))
                        .map((motif) => (
                          <label key={motif.id}>
                            <span>{motif.type}</span>
                            <input
                              type="range"
                              min="0.5"
                              max="8"
                              step="0.25"
                              value={motif.size}
                              onChange={(e) =>
                                editSelectedMotifSize(motif.id, Number(e.target.value))
                              }
                            />
                            <small>
                              {motif.size} {design.units}
                            </small>
                          </label>
                        ))}
                </div>
                <div className="textile-control-title">Pattern settings</div>
                {design.products.map((p, i) => (
                  <div className="textile-controls" key={i}>
                    <strong>{p.type.replace('_', ' ')}</strong>
                    {p.repeat.type !== 'none' && (
                      <>
                        <label>
                          Repeat
                          <select
                            value={p.repeat.type}
                            onChange={(e) =>
                              edit({
                                ...design,
                                products: design.products.map((item, j) =>
                                  j === i
                                    ? {
                                        ...item,
                                        repeat: {
                                          ...item.repeat,
                                          type: e.target.value as typeof item.repeat.type,
                                        },
                                      }
                                    : item,
                                ),
                              })
                            }
                          >
                            {['straight', 'half_drop', 'brick', 'mirror', 'radial'].map((v) => (
                              <option value={v} key={v}>
                                {v.replace('_', ' ')}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Density
                          <select
                            value={p.repeat.density}
                            onChange={(e) =>
                              edit({
                                ...design,
                                products: design.products.map((item, j) =>
                                  j === i
                                    ? {
                                        ...item,
                                        repeat: {
                                          ...item.repeat,
                                          density: e.target.value as typeof item.repeat.density,
                                        },
                                      }
                                    : item,
                                ),
                              })
                            }
                          >
                            {['low', 'medium', 'high'].map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                ))}
              </>
            )}
            {error && (
              <p className="textile-error" role="alert">
                {error}
              </p>
            )}
          </section>
          <section className="textile-panel textile-result">
            <div className="textile-section-heading">
              <span>03</span>
              <h2>Collection preview</h2>
              <span className="textile-mode">{mode ? `${mode} design` : 'Awaiting brief'}</span>
            </div>
            {design?.status === 'ready' ? (
              <>
                <div className="textile-result-top">
                  <div>
                    <span className="textile-eyebrow">THE COLLECTION</span>
                    <h3>{design.theme}</h3>
                    <p>
                      {design.style} · {design.units} · {design.motifs.length} reusable motifs
                    </p>
                  </div>
                  <div className="textile-actions">
                    <button onClick={downloadJson}>↓ JSON</button>
                    <button onClick={downloadSvg}>↓ SVG</button>
                    <button onClick={downloadPng}>↓ PNG</button>
                    <button onClick={exportDxf} disabled={busy}>
                      ↓ DXF
                    </button>
                    <button onClick={exportDwg} disabled={busy}>
                      ↓ DWG
                    </button>
                    <button onClick={() => window.print()}>Print / PDF</button>
                  </div>
                </div>
                {dxfUrl && (
                  <div className="textile-cad-preview">
                    <DxfCanvas sourceUrl={dxfUrl} version={selectedIndex} />
                  </div>
                )}
                <div className="textile-viewbar">
                  <div>
                    <button
                      className={view === 'flat' ? 'active' : ''}
                      onClick={() => setView('flat')}
                    >
                      Flat artwork
                    </button>
                    <button
                      className={view === 'mockup' ? 'active' : ''}
                      onClick={() => setView('mockup')}
                    >
                      Room mockup
                    </button>
                  </div>
                  <label>
                    Zoom{' '}
                    <input
                      type="range"
                      min="1"
                      max="3"
                      step="0.1"
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                    />
                  </label>
                  <button
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                  >
                    Reset view
                  </button>
                </div>
                <div
                  id="textile-preview"
                  className={`textile-products ${view === 'mockup' ? 'textile-mockup' : ''}`}
                >
                  {design.products.map((product, i) => (
                    <div
                      key={i}
                      className={
                        product.type === 'bedsheet' || product.type === 'duvet_cover'
                          ? `textile-product textile-bed ${i === selectedIndex ? 'selected' : ''}`
                          : `textile-product textile-cushion ${i === selectedIndex ? 'selected' : ''}`
                      }
                    >
                      <div
                        className="textile-art"
                        onClick={() => {
                          setSelectedIndex(i);
                          setDxfUrl('');
                        }}
                        onPointerDown={(e) => {
                          if (i !== selectedIndex) return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDrag({ x: e.clientX - pan.x, y: e.clientY - pan.y });
                        }}
                        onPointerMove={(e) => {
                          if (drag && i === selectedIndex)
                            setPan({ x: e.clientX - drag.x, y: e.clientY - drag.y });
                        }}
                        onPointerUp={() => setDrag(null)}
                      >
                        <div
                          className="textile-art-inner"
                          style={
                            i === selectedIndex
                              ? { transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})` }
                              : undefined
                          }
                        >
                          <TextilePreview design={design} product={product} index={i} />
                        </div>
                      </div>
                      <div className="textile-product-caption">
                        <strong>{product.type.replace('_', ' ')}</strong>
                        <span>
                          {product.width} × {product.height} {design.units} · Qty {product.quantity}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="textile-spec">
                  <span>REPEAT</span>
                  <strong>{design.products[0]?.repeat.type.replace('_', ' ')}</strong>
                  <span>PALETTE</span>
                  <strong>{design.palette.length} colours</strong>
                  <span>GEOMETRY</span>
                  <strong>Editable SVG</strong>
                </div>
              </>
            ) : design ? (
              <div className="textile-empty">
                <strong>{design.status.replace('_', ' ')}</strong>
                <p>{design.message}</p>
              </div>
            ) : (
              <div className="textile-empty">
                <span className="textile-empty-mark">✳</span>
                <strong>Your collection starts here</strong>
                <p>Generate a design to see the bedsheet and matching cushions together.</p>
              </div>
            )}
          </section>
        </div>
        <footer className="textile-footer">
          Original vector motifs · Seamless pattern previews · No CAD jobs submitted
        </footer>
      </div>
    </main>
  );
}
