import 'dotenv/config';
import path from 'path';

export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl: process.env.DATABASE_URL || 'postgres://lcbot:lcbot@localhost:5432/lcbot',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  sessionsDir: path.resolve(process.env.SESSIONS_DIR || './data/sessions'),
  uploadsDir: path.resolve(process.env.UPLOADS_DIR || './data/uploads'),
  enableSimulator: process.env.ENABLE_SIMULATOR === 'true',
};
