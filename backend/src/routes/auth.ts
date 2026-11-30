import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one } from '../lib/db';
import { requireAuth, signToken } from '../lib/auth';
import { HttpError, wrap } from '../lib/http';

const r = Router();

r.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const u = await one('SELECT * FROM users WHERE lower(email)=lower($1)', [email || '']);
  if (!u || !(await bcrypt.compare(password || '', u.password_hash))) throw new HttpError(401, 'E-mail ou senha incorretos');
  const user = { id: u.id, name: u.name, role: u.role };
  res.json({ token: signToken(user), user: { ...user, email: u.email } });
}));

r.get('/me', requireAuth, wrap(async (req, res) => {
  const u = await one('SELECT id, name, email, role FROM users WHERE id=$1', [req.user!.id]);
  if (!u) throw new HttpError(401, 'Usuário removido');
  res.json(u);
}));

export default r;
