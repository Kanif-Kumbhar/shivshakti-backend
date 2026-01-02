import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import { CONFIG } from './config/constants';
import { apiLimiter } from './middleware/rateLimiter.middleware';
import { ErrorHandler } from './middleware/errorHandler.middleware';
import { DatabaseConfig } from './config/database.config';
import authRoutes from './routes/auth.routes';
import leaderRoutes from './routes/leader.routes';
import { logger } from './utils/logger.util';

const app: Application = express();

// Initialize database connection
DatabaseConfig.initialize()
  .then(() => logger.info('Database initialized'))
  .catch((error) => {
    logger.error('Database initialization failed', error);
    process.exit(1);
  });

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

app.use(
  cors({
    origin: CONFIG.ALLOWED_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Body parsing with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// Logging
if (CONFIG.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined'));
}

// Rate limiting
app.use('/api/', apiLimiter);

// Health check with database status
app.get('/health', async (_req, res) => {
  const dbHealthy = await DatabaseConfig.healthCheck();
  res.json({
    status: dbHealthy ? 'ok' : 'degraded',
    database: dbHealthy ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
    environment: CONFIG.NODE_ENV,
    uptime: process.uptime(),
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api', leaderRoutes); // Changed from /api/leader to /api (makes /api/profile available)

// 404 handler for undefined routes
app.use((req, res, next) => {
  logger.warn('Route not found', {
    method: req.method,
    path: req.path,
    ip: req.ip,
  });
  next();
});

// Error handling
app.use(ErrorHandler.notFound);
app.use(ErrorHandler.handle);

export default app;