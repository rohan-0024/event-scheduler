// ============================================
// ChronoQ — Structured Logger (Winston)
// ============================================

import winston from 'winston';

const { combine, timestamp, printf, colorize, errors } = winston.format;

const devFormat = printf(({ level, message, timestamp, stack, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${timestamp} [${level}] ${stack || message}${metaStr}`;
});

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(
    errors({ stack: true }),
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  ),
  transports: [
    new winston.transports.Console({
      format: combine(colorize(), devFormat),
    }),
  ],
  // Don't exit on uncaught exceptions — let the error handler deal with them
  exitOnError: false,
});

export default logger;
