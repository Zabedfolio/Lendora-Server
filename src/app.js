import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { env, uploadsPath } from './config/env.js';
import { pool } from './db/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import itemRoutes from './routes/itemRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import listerRoutes from './routes/listerRoutes.js';
import disputeRoutes from './routes/disputeRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import savedRoutes from './routes/savedRoutes.js';

const app = express();

// Ensure uploads directory exists (use /tmp on serverless platforms like Vercel)
try {
  if (!fs.existsSync(uploadsPath)) {
    fs.mkdirSync(uploadsPath, { recursive: true });
  }
} catch {
  // Ignore if filesystem is read-only
}

// Security & core middleware
app.disable('x-powered-by');
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin: env.clientOrigin,
    credentials: true,
  })
);
app.use(compression());
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Static uploaded images
app.use('/uploads', express.static(uploadsPath));

// Base & Health Routes
app.get('/', (req, res) => {
  res.json({
    success: true,
    data: {
      message: 'Welcome to Lendora API',
      version: '1.0.0',
      status: 'online',
    },
  });
});

app.get('/api/v1/health', async (req, res, next) => {
  try {
    const dbRes = await pool.query('SELECT NOW()');
    res.json({
      success: true,
      data: {
        status: 'healthy',
        database: 'connected',
        serverTime: dbRes.rows[0].now,
      },
    });
  } catch (err) {
    next(err);
  }
});

// API v1 routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/items', itemRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/lister', listerRoutes);
app.use('/api/v1/disputes', disputeRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/saved', savedRoutes);

// 404 & Central Error Handler
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
