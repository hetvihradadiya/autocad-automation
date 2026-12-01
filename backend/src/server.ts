import { createApp } from './app.js';
import { readEnv } from './config/env.js';
import { logger } from './utils/logger.js';

const env = readEnv();
const app = createApp(env);
const server = app.listen(env.PORT, '127.0.0.1', () => {
  logger.info({ port: env.PORT, mode: env.NODE_ENV }, 'backend listening');
});

server.on('error', (error) => {
  logger.error({ errorName: error.name }, 'backend failed to listen');
  process.exitCode = 1;
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const timeout = setTimeout(() => {
    logger.error('shutdown timed out');
    server.closeAllConnections();
    process.exitCode = 1;
  }, 10000);
  timeout.unref();
  server.close((error) => {
    clearTimeout(timeout);
    if (error) {
      logger.error({ errorName: error.name }, 'shutdown failed');
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
