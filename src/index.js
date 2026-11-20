import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { db, pool } from './db/index.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

// Base Route
app.get('/', (req, res) => {
  res.json({
    message: 'Welcome to Lendora API',
    version: '1.0.0',
    status: 'online',
  });
});

// Health check endpoint with DB ping
app.get('/api/v1/health', async (req, res) => {
  try {
    const dbRes = await pool.query('SELECT NOW()');
    res.json({
      success: true,
      status: 'healthy',
      database: 'connected',
      serverTime: dbRes.rows[0].now,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      status: 'unhealthy',
      database: error.message,
    });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`Lendora Express server running on http://localhost:${PORT}`);
});
