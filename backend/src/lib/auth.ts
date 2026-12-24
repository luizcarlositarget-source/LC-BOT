import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { one } from './db';

export type Role = 'admin' | 'supervisor' | 'agent';
export interface AuthUser { id: number; name: string; role: Role }

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: AuthUser } }
}

export function signToken(u: AuthUser) {
  return jwt.sign(u, config.jwtSecret, { expiresIn: '12h' });
}

export function verifyToken(token: string): AuthUser {
  const p = jwt.verify(token, config.jwtSecret) as AuthUser;
  return { id: p.id, name: p.name, role: p.role };
}

/** Confere no banco a cada uso: remover alguém ou mudar o papel vale na hora. */
export async function currentUser(token: string): Promise<AuthUser | undefined> {
  return one<AuthUser>('SELECT id, name, role FROM users WHERE id=$1', [verifyToken(token).id]);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token as string | undefined);
  if (!token) return res.status(401).json({ error: 'Não autenticado' });
  try {
    verifyToken(token);
  } catch {
    return res.status(401).json({ error: 'Sessão expirada' });
  }
  try {
    req.user = await currentUser(token);
  } catch (e) {
    return next(e); // banco fora do ar não é sessão expirada
  }
  if (!req.user) return res.status(401).json({ error: 'Usuário removido' });
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'Sem permissão' });
    next();
  };
}
