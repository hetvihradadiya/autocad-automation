import type { ConnectionStatus } from '@ai-cad/shared';
import type { SystemStatus } from '@/lib/api';
import { Badge } from './ui/badge';

function description(connection: ConnectionStatus | null, api: SystemStatus['api']): string {
  if (!connection)
    return api === 'online' ? 'Connection status unavailable' : 'Backend unavailable';
  return connection.message;
}

function tone(connection: ConnectionStatus | null): 'neutral' | 'success' | 'warning' {
  if (connection?.status === 'connected') return 'success';
  if (connection?.status === 'unconfigured' || connection?.status === 'error') return 'warning';
  return 'neutral';
}

export function ConnectionPanel({ status }: { status: SystemStatus }) {
  const rows = [
    {
      name: 'Backend API',
      state: status.api,
      detail:
        status.api === 'online' ? 'Local service responding' : 'Start the backend on port 5000',
      tone: status.api === 'online' ? ('success' as const) : ('warning' as const),
    },
    {
      name: 'Gemini',
      state: status.gemini?.status ?? 'unknown',
      detail: description(status.gemini, status.api),
      tone: tone(status.gemini),
    },
    {
      name: 'Autodesk APS',
      state: status.aps?.status ?? 'unknown',
      detail: description(status.aps, status.api),
      tone: tone(status.aps),
    },
  ];

  return (
    <section
      id="connections"
      className="mt-8 border-t border-slate-200 pt-6"
      aria-labelledby="connections-heading"
    >
      <div className="mb-4 flex items-baseline justify-between">
        <h2 id="connections-heading" className="text-sm font-semibold text-slate-900">
          System connections
        </h2>
        <span className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
          Configuration status only
        </span>
      </div>
      <div className="grid gap-px border border-slate-200 bg-slate-200 md:grid-cols-3">
        {rows.map((row) => (
          <div key={row.name} className="min-w-0 bg-white p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800">{row.name}</span>
              <Badge tone={row.tone}>{row.state}</Badge>
            </div>
            <p className="text-xs leading-5 text-slate-500">{row.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
