'use client';
import Link from 'next/link';
import { useState } from 'react';
import { validateTextile, type TextileDesign } from '@ai-cad/shared';
import { TextilePreview } from '@/components/textile-preview';
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';
export default function InspirationPage() {
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState(12);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [designs, setDesigns] = useState<TextileDesign[]>([]);
  async function generate() {
    if (!file) return;
    setBusy(true);
    setError('');
    setDesigns([]);
    setAnalysis('');
    try {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (!['png', 'jpg', 'jpeg', 'dwg'].includes(extension || '') || file.size > 2 * 1024 * 1024)
        throw new Error('Choose a PNG, JPG or DWG file up to 2 MB.');
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]!);
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const response = await fetch(`${api}/inspiration/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: extension === 'jpg' ? 'jpeg' : extension,
          data,
          prompt,
          count,
        }),
        signal: AbortSignal.timeout(100000),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success)
        throw new Error(payload.error?.message || 'Generation failed.');
      setDesigns(payload.data.designs.map(validateTextile));
      setAnalysis(payload.data.analysis);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed.');
    } finally {
      setBusy(false);
    }
  }
  function download(index: number) {
    const svg = document.getElementById(`variation-${index}`)?.querySelector('svg');
    if (!svg) return;
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `textile-variation-${index + 1}.svg`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <div className="mx-auto max-w-7xl space-y-6">
        <nav className="flex gap-6">
          <Link href="/">CAD Studio</Link>
          <Link href="/textiles">Textile Studio</Link>
        </nav>
        <header>
          <h1 className="text-3xl font-semibold">Textile inspiration</h1>
          <p className="mt-2 text-slate-600">
            Turn a reference into 10–15 coordinated textile designs with fresh colors and pattern
            variations.
          </p>
        </header>
        <form
          className="space-y-4 rounded-xl border bg-white p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          <label className="block">
            Reference image or drawing{' '}
            <input
              className="mt-2 block"
              type="file"
              accept=".jpg,.jpeg,.png,.dwg"
              disabled={busy}
              required
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setDesigns([]);
                setAnalysis('');
                setError('');
              }}
            />
          </label>
          <p className="text-sm text-slate-600">
            PNG, JPG or DWG · up to 2 MB. Upload a saved Pinterest or other inspiration image. DWG
            drawings are converted locally for analysis.
          </p>
          <label className="block">
            Creative direction (optional)
            <textarea
              className="mt-2 block w-full rounded border p-3"
              value={prompt}
              maxLength={2000}
              disabled={busy}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="For example: softer florals, earthy tones, suitable for a bedsheet"
            />
          </label>
          <label className="block">
            Number of designs{' '}
            <select
              className="ml-3 rounded border p-2"
              value={count}
              disabled={busy}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {[10, 11, 12, 13, 14, 15].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <p className="text-sm text-slate-600">
            Leave the prompt blank to follow the reference’s theme. Results are vector textile
            artwork with color and layout variations.
          </p>
          <button
            type="submit"
            className="rounded bg-slate-900 px-5 py-3 text-white disabled:opacity-50"
            disabled={busy || !file}
          >
            {busy ? 'Analyzing reference…' : `Create ${count} designs`}
          </button>
        </form>
        {error && (
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-4 text-red-800">
            {error}
          </p>
        )}
        <p role="status">
          {busy ? 'Analyzing and preparing your collection. This may take a minute.' : analysis}
        </p>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {designs.map((design, i) => (
            <article key={i} className="rounded-xl border bg-white p-4">
              <div id={`variation-${i}`}>
                <TextilePreview design={design} product={design.products[0]!} index={i} />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <h2>Design {i + 1}</h2>
                <button className="rounded border px-3 py-2" onClick={() => download(i)}>
                  Download SVG
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
