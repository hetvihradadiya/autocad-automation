'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Analysis, Geometry, Parameters } from '@ai-cad/shared';
import type { SystemStatus } from '@/lib/api';
import { GeometryPreview } from './geometry-preview';
import { DxfCanvas } from './dxf-viewer';
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';
type Design = {
  id: string;
  version: number;
  prompt: string;
  analysis: Analysis;
  original: Analysis;
  lastJobId: string | null;
};
type Job = {
  id: string;
  mode: 'mock' | 'live';
  status: string;
  workItemId?: string | null;
  apsStatus?: string | null;
  durationSeconds: number | null;
  error: string | null;
  failedInstruction?: string | null;
  suggestedAction?: string | null;
  hasReport?: boolean;
  designVersion: number;
  outputs: Record<string, string>;
};
type Usage = {
  liveJobsSubmitted: number;
  geminiInputTokens: number;
  geminiOutputTokens: number;
  flexTokenPriceInr: number;
  minutesPerToken: number;
  freeMonthlyMinutesReference: number;
  accountRemainingFreeMinutes: null;
  mode: 'mock' | 'live';
};
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`${api}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const value = await r.json();
  if (!r.ok || !value.success)
    throw new Error(value.error?.message ?? `Request failed (${r.status}).`);
  return value.data as T;
}
const examples = [
  'Create a rectangular mechanical plate of width 200 mm and height 100 mm with four mounting holes of diameter 10 mm. Place each hole centre 15 mm from its nearest two edges. Add a central hole of diameter 40 mm.',
  'Create a flange outer diameter 200 mm inner diameter 60 mm bolt circle diameter 140 mm with 6 bolt holes of diameter 12 mm.',
  'Create a room width 5000 mm length 4000 mm wall thickness 200 mm door width 900 mm door position 1000 mm window width 1200 mm window position 2200 mm.',
];
const labels: Record<keyof Parameters, string> = {
  width: 'Width',
  height: 'Height',
  holeDiameter: 'Mounting hole diameter',
  edgeOffset: 'Hole centre edge offset',
  centralHoleDiameter: 'Central hole diameter',
  outerDiameter: 'Outer diameter',
  innerDiameter: 'Inner diameter',
  boltCircleDiameter: 'Bolt circle diameter',
  boltHoleCount: 'Bolt hole count',
  boltHoleDiameter: 'Bolt hole diameter',
  length: 'Room length',
  wallThickness: 'Wall thickness',
  doorWidth: 'Door width',
  doorPosition: 'Door position (south wall)',
  windowWidth: 'Window width',
  windowPosition: 'Window position (north wall)',
};
const fields: Record<NonNullable<Analysis['designType']>, Array<keyof Parameters>> = {
  rectangular_plate: ['width', 'height', 'holeDiameter', 'edgeOffset', 'centralHoleDiameter'],
  circular_flange: [
    'outerDiameter',
    'innerDiameter',
    'boltCircleDiameter',
    'boltHoleCount',
    'boltHoleDiameter',
  ],
  architectural_room: [
    'width',
    'length',
    'wallThickness',
    'doorWidth',
    'doorPosition',
    'windowWidth',
    'windowPosition',
  ],
};
export function Studio({ system }: { system: SystemStatus }) {
  const [prompt, setPrompt] = useState(''),
    [followup, setFollowup] = useState(''),
    [design, setDesign] = useState<Design | null>(null),
    [geometry, setGeometry] = useState<Geometry | null>(null),
    [draft, setDraft] = useState<Parameters | null>(null),
    [job, setJob] = useState<Job | null>(null),
    [usage, setUsage] = useState<Usage | null>(null),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [tab, setTab] = useState<'preview' | 'dxf'>('preview');
  const editCount = useRef(0);
  useEffect(() => {
    call<Usage>('/usage')
      .then(setUsage)
      .catch(() => {});
  }, []);
  async function geometryFor(d: Design) {
    if (d.analysis.status !== 'ready') {
      setGeometry(null);
      return;
    }
    const data = await call<{ geometry: Geometry }>(`/designs/${d.id}/geometry`);
    setGeometry(data.geometry);
  }
  async function analyze() {
    setBusy('Analyzing');
    setError('');
    try {
      const d = await call<Design>('/designs/analyze', 'POST', { prompt });
      setDesign(d);
      setDraft(d.analysis.parameters);
      setJob(null);
      setTab('preview');
      await geometryFor(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function modify() {
    if (!design) return;
    setBusy('Modifying');
    setError('');
    try {
      const d = await call<Design>(`/designs/${design.id}/modify`, 'POST', { prompt: followup });
      setDesign(d);
      setDraft(d.analysis.parameters);
      setJob(null);
      setTab('preview');
      await geometryFor(d);
      setFollowup('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    if (!design || !draft || JSON.stringify(draft) === JSON.stringify(design.analysis.parameters))
      return;
    let cancelled = false;
    const version = ++editCount.current;
    const t = setTimeout(async () => {
      try {
        const d = await call<Design>(`/designs/${design.id}/parameters`, 'PATCH', {
          parameters: draft,
        });
        if (cancelled || version !== editCount.current) return;
        setDesign(d);
        setJob(null);
        setError('');
        await geometryFor(d);
      } catch (e) {
        if (!cancelled && version === editCount.current) setError((e as Error).message);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [design, draft]);
  async function reset() {
    if (!design) return;
    setBusy('Resetting');
    try {
      const d = await call<Design>(`/designs/${design.id}/parameters`, 'PATCH', {
        parameters: {},
        reset: true,
      });
      setDesign(d);
      setDraft(d.analysis.parameters);
      setJob(null);
      await geometryFor(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function generate() {
    if (!design) return;
    const live = system.aps?.mode === 'live';
    if (
      live &&
      !window.confirm('Submit one live Autodesk WorkItem? This may consume APS processing minutes.')
    )
      return;
    setBusy('Generating');
    setError('');
    try {
      const result = await call<{ job: Job }>(`/designs/${design.id}/generate`, 'POST', {
        version: design.version,
        ...(live ? { confirmLive: true } : {}),
      });
      setJob(result.job);
      setTab('dxf');
      call<Usage>('/usage')
        .then(setUsage)
        .catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    if (!job || !['submitted', 'processing'].includes(job.status)) return;
    const t = setInterval(
      () =>
        call<Job>(`/jobs/${job.id}`)
          .then(setJob)
          .catch((e) => setError((e as Error).message)),
      3000,
    );
    return () => clearInterval(t);
  }, [job]);
  const download = (format: string) =>
    design ? `${api}/designs/${design.id}/download/${format}` : '#';
  const canDxf =
    !!job &&
    ['mock_complete', 'success', 'partial'].includes(job.status) &&
    job.designVersion === design?.version;
  const live = system.aps?.mode === 'live';
  const mins = (job?.durationSeconds ?? 0) / 60;
  const tokens = usage ? mins / usage.minutesPerToken : 0;
  return (
    <div className="min-h-screen bg-[#f5f6f7] text-slate-900">
      <header className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-white px-5 py-3 sm:px-8">
        <strong className="text-base tracking-tight">AI CAD Studio</strong>
        <nav className="ml-auto flex items-center gap-3 text-xs">
          <Link href="/textiles" className="border border-slate-300 px-3 py-2 font-semibold">
            Textile atelier ↗
          </Link>
          <button
            onClick={() => {
              setDesign(null);
              setGeometry(null);
              setDraft(null);
              setJob(null);
              setPrompt('');
              setError('');
            }}
            className="border border-slate-300 px-3 py-2 font-semibold"
          >
            New design
          </button>
          <span className="text-slate-600">API {system.api}</span>
          <span className="border border-slate-300 px-2 py-1 font-semibold uppercase">
            {live ? 'Live' : 'Mock'} mode
          </span>
        </nav>
      </header>
      <main className="mx-auto max-w-[1600px] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">Engineering workspace</h1>
            <p className="text-xs text-slate-600">
              Supported: rectangular plate, circular flange, simple room. Preliminary geometry is
              not a verified Autodesk drawing.
            </p>
          </div>
          <p className="text-xs text-slate-500">
            Gemini: {system.gemini?.status ?? 'unavailable'} · APS:{' '}
            {system.aps?.status ?? 'unavailable'}
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-[310px_minmax(0,1fr)_220px] xl:grid-cols-[350px_minmax(0,1fr)_240px]">
          <aside className="space-y-4 border border-slate-200 bg-white p-4">
            <section>
              <h2 className="mb-2 text-sm font-semibold">Design request</h2>
              <label className="mb-1 block text-xs" htmlFor="prompt">
                Prompt
              </label>
              <textarea
                id="prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={2000}
                className="min-h-32 w-full border border-slate-300 p-2 text-sm"
                placeholder="Describe a supported 2D drawing with dimensions…"
              />
              <button
                onClick={analyze}
                disabled={!!busy || prompt.trim().length < 8}
                className="mt-2 w-full bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy === 'Analyzing' ? 'Analyzing…' : 'Analyze prompt'}
              </button>
              <div className="mt-3 space-y-1">
                <p className="text-xs font-semibold text-slate-600">Examples</p>
                {examples.map((x, i) => (
                  <button
                    key={i}
                    onClick={() => setPrompt(x)}
                    className="block text-left text-xs text-blue-700 underline"
                  >
                    {['Mechanical plate', 'Circular flange', 'Simple room'][i]}
                  </button>
                ))}
              </div>
            </section>
            {design && (
              <section className="border-t border-slate-200 pt-4">
                <h2 className="mb-2 text-sm font-semibold">
                  {design.analysis.designType?.replaceAll('_', ' ') ?? 'Unsupported request'}
                </h2>
                <p className="mb-2 text-xs text-slate-600">
                  Version {design.version} · Units: mm ·{' '}
                  {design.analysis.status.replaceAll('_', ' ')}
                </p>
                {design.analysis.clarificationQuestion && (
                  <p className="mb-2 border-l-2 border-amber-500 pl-2 text-xs" role="status">
                    {design.analysis.clarificationQuestion}
                  </p>
                )}
                {design.analysis.warnings.map((w, i) => (
                  <p key={i} className="mb-2 text-xs text-amber-700">
                    {w}
                  </p>
                ))}
                {design.analysis.designType &&
                  draft &&
                  fields[design.analysis.designType].map((k) => (
                    <label key={k} className="mb-2 block text-xs">
                      <span className="mb-1 block font-medium">
                        {labels[k]} {k === 'boltHoleCount' ? '' : '(mm)'}
                      </span>
                      <input
                        type="number"
                        name={k}
                        step={k === 'boltHoleCount' ? 1 : 'any'}
                        value={draft[k] ?? ''}
                        onChange={(e) =>
                          setDraft((v) =>
                            v
                              ? { ...v, [k]: e.target.value === '' ? null : Number(e.target.value) }
                              : v,
                          )
                        }
                        className="w-full border border-slate-300 px-2 py-1.5"
                      />
                    </label>
                  ))}
                <button
                  onClick={reset}
                  disabled={!!busy}
                  className="mb-3 text-xs text-blue-700 underline"
                >
                  Reset original parameters
                </button>
                <label className="mb-1 block text-xs font-medium" htmlFor="followup">
                  Modify with a follow-up prompt
                </label>
                <input
                  id="followup"
                  value={followup}
                  onChange={(e) => setFollowup(e.target.value)}
                  className="w-full border border-slate-300 px-2 py-1.5 text-xs"
                  placeholder="Change plate width to 250 mm"
                />
                <button
                  onClick={modify}
                  disabled={!!busy || followup.length < 8}
                  className="mt-2 w-full border border-slate-400 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                >
                  Apply prompt
                </button>
                <button
                  onClick={generate}
                  disabled={!!busy || design.analysis.status !== 'ready' || !geometry}
                  className="mt-4 w-full bg-blue-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {busy === 'Generating'
                    ? 'Submitting…'
                    : live
                      ? 'Generate CAD with APS'
                      : 'Generate mock DXF'}
                </button>
              </section>
            )}
            {error && (
              <p role="alert" className="border border-red-300 bg-red-50 p-2 text-xs text-red-700">
                {error}
              </p>
            )}
          </aside>
          <section className="min-w-0 border border-slate-200 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 text-xs font-semibold uppercase tracking-wide">
              <button
                onClick={() => setTab('preview')}
                className={tab === 'preview' ? 'text-blue-800' : 'text-slate-500'}
              >
                Preliminary preview
              </button>
              <button
                onClick={() => setTab('dxf')}
                disabled={!canDxf}
                className={tab === 'dxf' ? 'text-blue-800' : 'text-slate-500 disabled:opacity-40'}
              >
                DXF viewer
              </button>
            </div>
            {tab === 'dxf' && canDxf && design ? (
              <DxfCanvas designId={design.id} version={design.version} />
            ) : geometry ? (
              <GeometryPreview key={design?.version} geometry={geometry} />
            ) : (
              <div className="cad-grid flex min-h-[480px] items-center justify-center text-sm text-slate-300">
                Analyze a supported prompt to preview geometry.
              </div>
            )}
            <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-600">
              {tab === 'preview'
                ? 'Local preliminary geometry; editing does not call Autodesk.'
                : job?.mode === 'mock'
                  ? 'Fixture-based DXF; no Autodesk drawing was created.'
                  : 'DXF generated by Autodesk Automation.'}
            </p>
          </section>
          <aside className="border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold">Outputs & usage</h2>
            <p className="mb-2 text-xs text-slate-600">
              {job ? `Job: ${job.status.replaceAll('_', ' ')}` : 'No job generated'}
            </p>
            {job?.workItemId && (
              <p className="mb-1 break-all font-mono text-[11px] text-slate-600">
                WorkItem ID: {job.workItemId}
              </p>
            )}
            {job?.apsStatus && (
              <p className="mb-2 text-xs text-slate-600">
                Autodesk status: <span className="font-mono">{job.apsStatus}</span>
              </p>
            )}
            {job?.error && (
              <div
                role={job.status === 'failed' || job.status === 'ambiguous' ? 'alert' : 'status'}
                className={`mb-3 space-y-1.5 border p-2.5 text-xs ${
                  job.status === 'failed' || job.status === 'ambiguous'
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
                }`}
              >
                <p className="font-medium">{job.error}</p>
                {job.failedInstruction && (
                  <p className="break-words font-mono text-[11px]">
                    Failed instruction: {job.failedInstruction}
                  </p>
                )}
                {job.suggestedAction && <p>Next step: {job.suggestedAction}</p>}
                {job.durationSeconds != null && <p>Duration: {job.durationSeconds.toFixed(2)} s</p>}
              </div>
            )}
            <div className="space-y-2 text-xs">
              {job?.hasReport && (
                <a
                  href={`${api}/jobs/${job.id}/report`}
                  className="block border border-slate-300 px-3 py-2"
                >
                  Download execution report
                </a>
              )}
              {design && (
                <>
                  <a href={download('json')} className="block border border-slate-300 px-3 py-2">
                    Download JSON
                  </a>
                  {geometry && (
                    <a href={download('lsp')} className="block border border-slate-300 px-3 py-2">
                      Download AutoLISP
                    </a>
                  )}
                  {canDxf && (
                    <a href={download('dxf')} className="block border border-slate-300 px-3 py-2">
                      Download DXF {job?.mode === 'mock' ? '(mock fixture)' : ''}
                    </a>
                  )}
                  {job?.mode === 'live' &&
                    ['success', 'partial'].includes(job.status) &&
                    job.outputs.dwg && (
                      <a href={download('dwg')} className="block border border-slate-300 px-3 py-2">
                        Download DWG
                      </a>
                    )}
                  {job?.mode === 'live' && job.status === 'success' && job.outputs.pdf && (
                    <a href={download('pdf')} className="block border border-slate-300 px-3 py-2">
                      Download PDF
                    </a>
                  )}
                </>
              )}
            </div>
            <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-600">
              <p>
                Processing:{' '}
                {job?.durationSeconds == null
                  ? 'Not reported'
                  : `${job.durationSeconds.toFixed(1)} s`}
              </p>
              <p>Estimated Flex tokens: {tokens.toFixed(3)}</p>
              <p>
                Paid-tier equivalent: ₹{usage ? (tokens * usage.flexTokenPriceInr).toFixed(2) : '—'}
              </p>
              <p>Gemini free-tier estimate: ₹0 in mock mode</p>
              <p>Viewer translation: ₹0</p>
              <p>Live jobs submitted or reserved: {usage?.liveJobsSubmitted ?? '—'}</p>
              <p>
                Reference free processing: {usage?.freeMonthlyMinutesReference ?? '—'} min/month.
                Account balance unknown.
              </p>
              <p className="text-slate-500">Reference estimates, not an Autodesk invoice.</p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
