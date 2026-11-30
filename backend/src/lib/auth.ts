import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';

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

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (req.query.token as string | undefined);
  if (!token) return res.status(401).json({ error: 'Não autenticado' });
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Sessão expirada' });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'Sem permissão' });
    next();
  };
}
