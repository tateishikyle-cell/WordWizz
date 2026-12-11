import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { getOrCreateSessionSecret } from './db.ts';
import type { AuthUser } from './types.ts';

const TOKEN_SECRET = getOrCreateSessionSecret();

const TEACHER_CODE_SALT = 'lex-t-salt-91';
const TEACHER_CODE_DIGEST =
  'c64013c4f22f969928725f0515fcb0d3b0200533273542e45960195ce1d1f62659334b7df16df784d95f0b357c7cdedbdbbb73eb1f54b77c90536160aa1544ad';

const ADMIN_CODE_SALT = 'lex-a-salt-44';
const ADMIN_CODE_DIGEST =
  '8b473caae45843dae259e6c00e3be11b9b4f5227c10ec34010fa9da63991c4d3f7325e1f06f8a3297f696468e894d0147cc66f3566acf3ae7fd82d70a9c7c6df';

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function verifyTeacherAccessCode(inputCode: string): boolean {
  const clean = inputCode.trim();
  const envCode = process.env.TEACHER_ACCESS_CODE;
  if (envCode) {
    const a = Buffer.from(clean);
    const b = Buffer.from(envCode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(clean, TEACHER_CODE_SALT, 64);
  const stored = Buffer.from(TEACHER_CODE_DIGEST, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

export function verifyAdminAccessCode(inputCode: string): boolean {
  const clean = inputCode.trim();
  const envCode = process.env.ADMIN_ACCESS_CODE;
  if (envCode) {
    const a = Buffer.from(clean);
    const b = Buffer.from(envCode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(clean, ADMIN_CODE_SALT, 64);
  const stored = Buffer.from(ADMIN_CODE_DIGEST, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

export function signAuthToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAuthToken(token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AuthUser & {
      exp: number;
    };
    if (!decoded.id || !decoded.role || decoded.exp < Date.now()) {
      return null;
    }
    return { id: decoded.id, name: decoded.name, email: decoded.email, role: decoded.role };
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser | null;
}

export function extractAuthUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    req.authUser = verifyAuthToken(token);
  } else {
    req.authUser = null;
  }
  next();
}

export function requireTeacher(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || (req.authUser.role !== 'teacher' && req.authUser.role !== 'admin')) {
    res.status(401).json({ error: 'Teacher or admin sign-in required for this action.' });
    return;
  }
  next();
}

export function requireStudent(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'student') {
    res.status(401).json({ error: 'Student account sign-in required for this action.' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
