import { Router } from 'express';
import { requireAuth, requireRole } from '../lib/auth';
import { wrap } from '../lib/http';
import { applyPack, brandingSchema, exportPack, getBranding, packSchema, parseOrFail, saveBranding } from '../services/company';

const r = Router();
const admin = [requireAuth, requireRole('admin')];

// Pública: a tela de login já mostra a marca da empresa
r.get('/branding', wrap(async (_req, res) => res.json(await getBranding())));
r.put('/branding', admin, wrap(async (req, res) => {
  await saveBranding(parseOrFail(brandingSchema, req.body));
  res.json(await getBranding());
}));
r.get('/pack', admin, wrap(async (_req, res) => res.json(await exportPack())));
r.post('/pack', admin, wrap(async (req, res) => {
  await applyPack(parseOrFail(packSchema, req.body, 'Arquivo de personalização inválido: '));
  res.json(await getBranding());
}));

export default r;
