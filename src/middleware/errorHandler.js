import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export const notFoundHandler = (req, res, next) => {
  next(new ApiError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details || [];

  // PostgreSQL unique constraint violation
  if (err?.code === '23505') {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'A record with this unique value already exists.';
  }

  // PostgreSQL foreign key violation
  if (err?.code === '23503') {
    statusCode = 409;
    code = 'REFERENCE_CONFLICT';
    message = 'Operation violates a relational reference constraint.';
  }

  // Multer file upload errors
  if (err?.name === 'MulterError') {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE'
      ? `File too large. Maximum size is ${env.maxUploadMb}MB.`
      : err.message;
  }

  if (statusCode === 500 && env.nodeEnv === 'production') {
    message = 'Internal server error';
    details = [];
  }

  if (env.nodeEnv !== 'production' && statusCode === 500) {
    console.error('[ErrorHandler]', err);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details.length > 0 ? { details } : {}),
    },
  });
};
