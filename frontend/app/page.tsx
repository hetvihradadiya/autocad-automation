import { ConnectionPanel } from '@/components/connection-panel';
import { PromptPanel } from '@/components/prompt-panel';
import { SiteHeader } from '@/components/site-header';
import { Workspace } from '@/components/workspace';
import { getSystemStatus } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const status = await getSystemStatus();

  return (
    <div id="top" className="min-h-screen bg-[#f5f6f7] text-slate-900">
      <SiteHeader />
      <main className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 sm:px-8 sm:pt-10">
        <div className="mb-7 flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              Engineering workspace / Foundation
            </p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">AI CAD Studio</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              A controlled path from natural language to validated CAD files. This phase verifies
              the application foundation and connections.
            </p>
          </div>
          <p className="max-w-xs text-xs leading-5 text-slate-500 md:text-right">
            CAD generation is not implemented yet. No design or billable job can be submitted.
          </p>
        </div>
        <div className="grid items-stretch gap-5 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
          <PromptPanel />
          <Workspace />
        </div>
        <ConnectionPanel status={status} />
      </main>
    </div>
  );
}
