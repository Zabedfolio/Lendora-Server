import bcrypt from 'bcrypt';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users, refreshTokens, passwordResetTokens } from '../db/schema.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';

function sanitizeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

async function issueSessionTokens(user) {
  const accessToken = signAccessToken(user);
  const rawRefresh = signRefreshToken(user);
  const expiresAt = new Date(Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000);

  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: hashToken(rawRefresh),
    expiresAt,
  });

  return { accessToken, rawRefresh };
}

export async function registerUser({ name, email, password }) {
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);

  if (existing.length > 0) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const [created] = await db
    .insert(users)
    .values({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      role: 'renter',
    })
    .returning();

  const { accessToken, rawRefresh } = await issueSessionTokens(created);
  return { user: sanitizeUser(created), accessToken, rawRefresh };
}

export async function loginUser({ email, password }) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);

  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'Your account has been deactivated');
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const { accessToken, rawRefresh } = await issueSessionTokens(user);
  return { user: sanitizeUser(user), accessToken, rawRefresh };
}

export async function rotateRefreshToken(rawRefresh) {
  if (!rawRefresh) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token missing');
  }

  try {
    verifyRefreshToken(rawRefresh);
  } catch {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token signature is invalid or expired');
  }

  const tokenHash = hashToken(rawRefresh);
  const [stored] = await db
    .select()
    .from(refreshTokens)
    .where(
      and(
        eq(refreshTokens.tokenHash, tokenHash),
        eq(refreshTokens.revoked, false),
        gt(refreshTokens.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!stored) {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, stored.userId))
    .limit(1);

  if (!user || !user.isActive) {
    throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'Account is inactive or unavailable');
  }

  // Revoke old token & issue new pair
  await db
    .update(refreshTokens)
    .set({ revoked: true })
    .where(eq(refreshTokens.id, stored.id));

  const { accessToken, rawRefresh: nextRefresh } = await issueSessionTokens(user);
  return { user: sanitizeUser(user), accessToken, rawRefresh: nextRefresh };
}

export async function revokeRefreshToken(rawRefresh) {
  if (!rawRefresh) return;
  await db
    .update(refreshTokens)
    .set({ revoked: true })
    .where(eq(refreshTokens.tokenHash, hashToken(rawRefresh)));
}

export async function createPasswordReset(email) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);

  if (!user) return; // Do not leak account existence

  const rawToken = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await db.insert(passwordResetTokens).values({
    userId: user.id,
    tokenHash: hashToken(rawToken),
    expiresAt,
  });

  if (env.nodeEnv !== 'production') {
    console.log(`🔑 Password Reset Link: ${env.clientOrigin}/reset-password/${rawToken}`);
  }
}

export async function resetPasswordWithToken({ token, newPassword }) {
  const [record] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, hashToken(token)),
        eq(passwordResetTokens.used, false),
        gt(passwordResetTokens.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!record) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Reset link is invalid or has expired');
  }

  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, record.userId));
    await tx.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.id, record.id));
    await tx.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.userId, record.userId));
  });
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
  }

  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, userId));
}
