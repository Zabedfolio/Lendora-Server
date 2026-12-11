import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const requiredVars = ['DATABASE_URL'];
for (const key of requiredVars) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

function deriveSecret(purpose) {
  return crypto.createHmac('sha256', process.env.DATABASE_URL).update(purpose).digest('hex');
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  databaseUrl: process.env.DATABASE_URL,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  betterAuthUrl: process.env.BETTER_AUTH_URL || process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || deriveSecret('lendora-jwt-access-v1'),
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || deriveSecret('lendora-jwt-refresh-v1'),
  jwtAccessExpires: process.env.JWT_ACCESS_EXPIRES || '15m',
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS) || 7,
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 12,
  serviceFeePercent: Number(process.env.SERVICE_FEE_PERCENT) || 5,
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 5,
};

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
export const uploadsPath = isServerless
  ? path.join('/tmp', env.uploadDir)
  : path.resolve(process.cwd(), env.uploadDir);
