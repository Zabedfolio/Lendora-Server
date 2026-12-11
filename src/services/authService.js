import crypto from 'node:crypto';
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

async function verifyBetterAuthJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new ApiError(401, 'INVALID_TOKEN', 'Malformed Better Auth JWT');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

  if (payload.exp && Date.now() >= payload.exp * 1000) {
    throw new ApiError(401, 'TOKEN_EXPIRED', 'Better Auth JWT has expired');
  }

  const jwksRes = await fetch(`${env.betterAuthUrl}/api/auth/jwks`);
  if (!jwksRes.ok) {
    throw new ApiError(502, 'AUTH_BRIDGE_ERROR', 'Unable to fetch Better Auth JWKS');
  }
  const { keys } = await jwksRes.json();
  const jwk = keys?.find((k) => !header.kid || k.kid === header.kid) || keys?.[0];
  if (!jwk) {
    throw new ApiError(401, 'INVALID_TOKEN', 'No matching JWK found');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`);
  const signature = Buffer.from(sigB64, 'base64url');
  const alg = header.alg === 'EdDSA' ? null : 'sha256';

  const valid = crypto.verify(alg, signingInput, publicKey, signature);
  if (!valid) {
    throw new ApiError(401, 'INVALID_TOKEN', 'Invalid Better Auth JWT signature');
  }

  return payload;
}

export async function exchangeBetterAuthToken(betterAuthJwt) {
  const payload = await verifyBetterAuthJwt(betterAuthJwt);
  const email = payload.email?.toLowerCase()?.trim();
  if (!email) {
    throw new ApiError(400, 'INVALID_TOKEN', 'Better Auth token missing email claim');
  }

  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!user) {
    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), env.bcryptRounds);
    const [created] = await db
      .insert(users)
      .values({
        name: (payload.name || email.split('@')[0]).trim(),
        email,
        passwordHash: randomHash,
        role: 'renter',
      })
      .returning();
    user = created;
  }

  if (!user.isActive) {
    throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'Your account has been deactivated');
  }

  const { accessToken, rawRefresh } = await issueSessionTokens(user);
  return { user: sanitizeUser(user), accessToken, rawRefresh };
}
