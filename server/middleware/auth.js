import jwt from 'jsonwebtoken';
import { User } from '../models/waste.js';
import { fail } from '../utils/http.js';

export const sessionCookie = 'ecobridge_session';
export const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  path: '/'
});

export function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) fail(503, 'Authentication is unavailable. Configure a JWT secret of at least 32 characters.');
  return secret;
}

export async function authMiddleware(req, res, next) {
  const token = req.cookies[sessionCookie];
  if (!token) fail(401, 'Please sign in to continue.');
  const secret = jwtSecret();
  let session;
  try {
    session = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    fail(401, 'Your session ended. Please sign in again.');
  }
  // Reload the user so deactivation, role changes, and password changes apply immediately.
  const user = await User.findById(session.sub);
  if (!user || (user.passwordChangedAt && (session.startedAt || 0) < user.passwordChangedAt.getTime())) fail(401, 'Please sign in again.');
  if (user.status !== 'active') fail(403, 'This account is inactive.');
  req.user = user;
  next();
}

export function checkRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) fail(403, 'This action is unavailable for your role.');
    next();
  };
}

export function approved(req, res, next) {
  if (req.user.approvalStatus !== 'approved') fail(403, 'Your account needs administrator approval.');
  next();
}
