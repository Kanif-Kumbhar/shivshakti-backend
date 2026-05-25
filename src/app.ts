import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import { CONFIG } from './config/constants';
import { apiLimiter } from './middleware/rateLimiter.middleware';
import { ErrorHandler } from './middleware/errorHandler.middleware';
import { DatabaseConfig } from './config/database.config';
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/v1/user.routes';
import vibhagRoutes from './routes/vibhag.routes';
import workLocationRoutes from './routes/v1/workLocation.routes';
import shiftRoutes from './routes/v1/shift.routes';
import attendanceRoutes from './routes/v1/attendance.routes';
import { logger } from './utils/logger.util';
import enquiryRoutes from './routes/v1/enquiry.routes';
import grievanceRoutes from './routes/v1/grievance.routes';
import hierarchyRoutes from './routes/v1/hierarchy.routes';
import notificationRoutes from './routes/v1/notification.routes';
import taskRoutes from './routes/v1/task.routes';
import partnerRoutes from './routes/v1/partner.routes';

const app: Application = express();

// Initialize database connection
DatabaseConfig.initialize()
  .then(() => logger.info('Database initialized'))
  .catch((error) => {
    logger.error('Database initialization failed', error);
    process.exit(1);
  });
// Trust proxy for rate limiting behind ngrok/load balancer
app.set('trust proxy', 1);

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

// Request logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  logger.info('Incoming request', {
    method: req.method,
    path: req.path,
    ip: req.ip,
  });
  next();
});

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

// ✅ API Routes
app.use('/api/auth', authRoutes);
app.use('/api/v1/user', userRoutes);
app.use('/api/vibhag', vibhagRoutes);
app.use('/api/v1/work-location', workLocationRoutes);
app.use('/api/v1/shifts', shiftRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/enquiries', enquiryRoutes);
app.use('/api/v1/grievances', grievanceRoutes);
app.use('/api/v1/hierarchy', hierarchyRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/tasks', taskRoutes);
app.use('/api/v1/partners', partnerRoutes);

// ✅ Development route logging
if (CONFIG.NODE_ENV === 'development') {
  console.log('\n📍 Registered API Routes:');
  console.log('='.repeat(50));

  // Helper function to extract routes
  const printRoutes = (path: string, stack: any[]) => {
    stack.forEach((middleware) => {
      if (middleware.route) {
        // Route registered directly
        const methods = Object.keys(middleware.route.methods)
          .map((m) => m.toUpperCase())
          .join(', ');
        console.log(`  ${methods.padEnd(7)} ${path}${middleware.route.path}`);
      } else if (middleware.name === 'router' && middleware.handle.stack) {
        // Router middleware - recursively print
        const routePath = middleware.regexp
          .toString()
          .replace('/^', '')
          .replace('\\/?(?=\\/|$)/i', '')
          .replace(/\\\//g, '/')
          .replace(/\?/g, '')
          .replace(/\^/g, '')
          .replace(/\$/g, '')
          .replace(/\\/g, '');

        printRoutes(routePath, middleware.handle.stack);
      }
    });
  };

  // Print auth routes
  console.log('\n🔐 Auth Routes (/api/auth):');
  console.log('-'.repeat(50));
  printRoutes('/api/auth', authRoutes.stack);

  // Print user routes
  console.log('\n👥 User Routes (/api/v1/user):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/user', userRoutes.stack);

  // Print vibhag routes
  console.log('\n🏘️  Vibhag Routes (/api/vibhag):');
  console.log('-'.repeat(50));
  printRoutes('/api/vibhag', vibhagRoutes.stack);

  // Print work location routes
  console.log('\n📍 Work Location Routes (/api/v1/work-location):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/work-location', workLocationRoutes.stack);

  // Print shift routes
  console.log('\n⏰ Shift Routes (/api/v1/shifts):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/shifts', shiftRoutes.stack);

  // ✅ Print attendance routes
  console.log('\n✅ Attendance Routes (/api/v1/attendance):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/attendance', attendanceRoutes.stack);

  console.log('\n📋 Enquiry Routes (/api/v1/enquiries):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/enquiries', enquiryRoutes.stack);

  console.log('\n📋 Grievance Routes (/api/v1/grievances):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/grievances', grievanceRoutes.stack);

  console.log('\n🤝 Partner Routes (/api/v1/partners):');
  console.log('-'.repeat(50));
  printRoutes('/api/v1/partners', partnerRoutes.stack);

  console.log('\n' + '='.repeat(50) + '\n');
}

// 404 Handler
app.use((req: Request, res: Response, next: NextFunction) => {
  logger.warn('Route not found', {
    method: req.method,
    path: req.path,
    ip: req.ip,
  });

  res.status(404).json({
    success: false,
    message: 'Resource not found',
    path: req.path,
    method: req.method,
  });
});

// Global error handler
app.use(ErrorHandler.handle);

export default app;
