import { Badge } from './ui/badge';

export function SiteHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 sm:px-8">
        <a
          href="#top"
          className="flex items-center gap-3 text-slate-900"
          aria-label="AI CAD Studio home"
        >
          <span className="flex h-8 w-8 items-center justify-center border border-slate-900 text-sm font-bold">
            A
          </span>
          <span className="text-sm font-semibold tracking-tight">AI CAD Studio</span>
        </a>
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-5 text-xs font-medium text-slate-600"
        >
          <a className="hover:text-slate-900" href="#workspace">
            Workspace
          </a>
          <a className="hover:text-slate-900" href="#connections">
            Connections
          </a>
          <Badge>Phase 01</Badge>
        </nav>
      </div>
    </header>
  );
}
