export function Workspace() {
  return (
    <section
      id="workspace"
      className="min-w-0 border border-slate-200 bg-white"
      aria-labelledby="workspace-heading"
    >
      <div className="flex h-12 items-center justify-between border-b border-slate-200 px-4 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
          <h2
            id="workspace-heading"
            className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-700"
          >
            Design workspace
          </h2>
        </div>
        <span className="text-[11px] font-mono text-slate-500">NO DRAWING LOADED</span>
      </div>
      <div className="cad-grid relative flex min-h-[420px] items-center justify-center overflow-hidden sm:min-h-[540px]">
        <div className="relative z-10 flex max-w-xs flex-col items-center px-6 text-center">
          <div
            className="mb-5 flex h-12 w-12 items-center justify-center border border-slate-500/70 text-slate-300"
            aria-hidden="true"
          >
            <span className="text-2xl font-light">+</span>
          </div>
          <p className="text-sm font-medium text-slate-100">Workspace is empty</p>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            Validated geometry and DXF previews will appear here in a future phase.
          </p>
        </div>
        <span className="absolute bottom-4 left-4 z-10 font-mono text-[10px] text-slate-400">
          X 0.000 &nbsp; Y 0.000
        </span>
        <span className="absolute bottom-4 right-4 z-10 font-mono text-[10px] text-slate-400">
          MODEL SPACE
        </span>
      </div>
    </section>
  );
}
