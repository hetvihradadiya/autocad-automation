import { connectionStatusSchema, type ConnectionStatus } from '@ai-cad/shared';

export type SystemStatus = {
  api: 'online' | 'offline';
  gemini: ConnectionStatus | null;
  aps: ConnectionStatus | null;
};

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api';

async function readEndpoint(path: string): Promise<unknown> {
  const response = await fetch(`${apiBase}${path}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error('Backend unavailable');
  return response.json();
}

export async function getSystemStatus(): Promise<SystemStatus> {
  try {
    const health = await readEndpoint('/health');
    if (!health || typeof health !== 'object' || !('success' in health) || !health.success) {
      throw new Error('Invalid health response');
    }
    const [gemini, aps] = await Promise.all([
      readEndpoint('/connections/gemini').catch(() => null),
      readEndpoint('/connections/aps').catch(() => null),
    ]);
    const parseConnection = (value: unknown): ConnectionStatus | null => {
      if (!value || typeof value !== 'object' || !('data' in value)) return null;
      const result = connectionStatusSchema.safeParse(value.data);
      return result.success ? result.data : null;
    };
    return { api: 'online', gemini: parseConnection(gemini), aps: parseConnection(aps) };
  } catch {
    return { api: 'offline', gemini: null, aps: null };
  }
}
