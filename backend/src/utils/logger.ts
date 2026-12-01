import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: ['apiKey', 'clientSecret', 'authorization', 'headers.authorization'],
    censor: '[redacted]',
  },
});
