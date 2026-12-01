export function PromptPanel() {
  return (
    <section
      className="flex flex-col border border-slate-200 bg-white p-5"
      aria-labelledby="prompt-heading"
    >
      <div className="mb-5">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          Input / 01
        </p>
        <h2 id="prompt-heading" className="text-base font-semibold text-slate-900">
          Design prompt
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Describe a drawing in plain language. Prompt processing arrives in a later phase.
        </p>
      </div>
      <label htmlFor="cad-prompt" className="mb-2 text-xs font-semibold text-slate-700">
        CAD request
      </label>
      <textarea
        id="cad-prompt"
        disabled
        placeholder="Example: Draw a 10 m × 8 m floor plan with two rooms…"
        className="min-h-44 w-full resize-none rounded-sm border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-500 placeholder:text-slate-400"
      />
      <p className="mt-2 text-xs leading-5 text-slate-500">
        Input is disabled while generation is in development.
      </p>
      <button
        type="button"
        disabled
        className="mt-6 w-full rounded-sm bg-slate-300 px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-slate-600"
      >
        Generate drawing — unavailable
      </button>
    </section>
  );
}
