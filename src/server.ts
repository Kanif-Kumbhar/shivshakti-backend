import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import { CONFIG, validateEnv } from './config/constants';
import { logger } from './utils/logger.util';

// Validate environment variables
try {
  validateEnv();
} catch (error) {
  logger.error('Environment validation failed', error);
  process.exit(1);
}

const PORT = CONFIG.PORT;

const server = app.listen(PORT, () => {
  logger.info('Server started successfully', {
    port: PORT,
    environment: CONFIG.NODE_ENV,
    nodeVersion: process.version,
  });
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('unhandledRejection', (reason: Error) => {
  logger.error('Unhandled Rejection', reason);
  process.exit(1);
});
