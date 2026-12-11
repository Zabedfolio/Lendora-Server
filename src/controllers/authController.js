import { asyncHandler } from '../utils/asyncHandler.js';
import { getRefreshCookieOptions } from '../utils/tokens.js';
import * as authService from '../services/authService.js';

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const { user, accessToken, rawRefresh } = await authService.registerUser({ name, email, password });

  res.cookie('refreshToken', rawRefresh, getRefreshCookieOptions());
  res.status(201).json({
    success: true,
    data: { user, accessToken },
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const { user, accessToken, rawRefresh } = await authService.loginUser({ email, password });

  res.cookie('refreshToken', rawRefresh, getRefreshCookieOptions());
  res.json({
    success: true,
    data: { user, accessToken },
  });
});

export const refreshToken = asyncHandler(async (req, res) => {
  const rawRefresh = req.cookies?.refreshToken;
  const { user, accessToken, rawRefresh: nextRefresh } = await authService.rotateRefreshToken(rawRefresh);

  res.cookie('refreshToken', nextRefresh, getRefreshCookieOptions());
  res.json({
    success: true,
    data: { user, accessToken },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const rawRefresh = req.cookies?.refreshToken;
  await authService.revokeRefreshToken(rawRefresh);
  res.clearCookie('refreshToken', { path: '/api/v1/auth' });
  res.json({ success: true, data: { message: 'Logged out successfully' } });
});

export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: req.user } });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await authService.createPasswordReset(req.body.email);
  res.json({
    success: true,
    data: { message: 'If an account with that email exists, a reset link has been generated.' },
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPasswordWithToken({
    token: req.body.token,
    newPassword: req.body.password,
  });
  res.json({ success: true, data: { message: 'Password reset successfully' } });
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changeUserPassword(req.user.id, {
    currentPassword: req.body.currentPassword,
    newPassword: req.body.newPassword,
  });
  res.json({ success: true, data: { message: 'Password updated successfully' } });
});

export const betterAuthExchange = asyncHandler(async (req, res) => {
  const { token } = req.body;
  const { user, accessToken, rawRefresh } = await authService.exchangeBetterAuthToken(token);

  res.cookie('refreshToken', rawRefresh, getRefreshCookieOptions());
  res.json({
    success: true,
    data: { user, accessToken },
  });
});
