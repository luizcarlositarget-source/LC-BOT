import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { requireAuth } from './lib/auth';
import { config } from './lib/config';
import { migrate, pool, query } from './lib/db';
import { HttpError } from './lib/http';
import { idle } from './lib/serial';
import { initSocket } from './lib/socket';
import authRoutes from './routes/auth';
import botRoutes from './routes/bot';
import companyRoutes from './routes/company';
import crudRoutes from './routes/crud';
import dashboardRoutes from './routes/dashboard';
import devRoutes from './routes/dev';
import liveRoutes from './routes/live';
import ticketRoutes from './routes/tickets';
import whatsappRoutes from './routes/whatsapps';
import { startJobs } from './services/jobs';
import { restoreSessions, stopSessions } from './services/whatsapp';

export function buildApp() {
  const app = express();
  app.use(cors({ origin: config.frontendUrl }));
  app.use(express.json({ limit: '2mb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/uploads', requireAuth, express.static(config.uploadsDir));
  app.use('/api/auth', authRoutes);
  app.use('/api/company', companyRoutes);
  app.use('/api/bot', requireAuth, botRoutes);
  app.use('/api/live', requireAuth, liveRoutes);
  app.use('/api/tickets', requireAuth, ticketRoutes);
  app.use('/api/whatsapps', requireAuth, whatsappRoutes);
  app.use('/api/dashboard', requireAuth, dashboardRoutes);
  if (config.enableSimulator) app.use('/api/dev', requireAuth, devRoutes);
  app.use('/api', requireAuth, crudRoutes);

  // Em produção o backend também serve o frontend compilado
  const web = path.resolve(__dirname, '..', '..', 'frontend', 'dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web));
    app.get(/^\/(?!api|uploads|socket\.io).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Erro interno' });
  });
  return app;
}

async function main() {
  // Um erro isolado não pode derrubar o atendimento de todos
  process.on('unhandledRejection', e => console.error('erro não tratado', e));
  await migrate();
  await query('UPDATE users SET online=false'); // quem estiver com a tela aberta reconecta sozinho
  const server = http.createServer(buildApp());
  initSocket(server);
  server.listen(config.port, () => console.log(`LC BOT backend em http://localhost:${config.port}`));
  startJobs();
  restoreSessions().catch(e => console.error('restaurar sessões', e));

  // Ao desligar ou atualizar, termina de gravar o que já chegou
  const stop = async () => {
    stopSessions();
    server.close();
    await Promise.race([idle(), new Promise(r => setTimeout(r, 7000))]);
    await pool.end().catch(() => undefined);
    process.exit(0);
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

if (require.main === module) main();
