import bcrypt from 'bcryptjs';
import { migrate, one, pool, query } from './lib/db';

/** Cria o primeiro administrador e alguns dados iniciais. */
async function seed() {
  await migrate();
  const email = process.env.ADMIN_EMAIL || 'admin@lcbot.local';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  if (!(await one('SELECT id FROM users WHERE email=$1', [email]))) {
    await query(`INSERT INTO users(name, email, password_hash, role) VALUES ('Administrador', $1, $2, 'admin')`, [email, await bcrypt.hash(password, 10)]);
    console.log(`admin criado: ${email} / ${password} (troque a senha depois)`);
  }
  if (!(await one('SELECT id FROM queues LIMIT 1'))) {
    await query(`INSERT INTO queues(name, color, bot_order) VALUES ('Suporte', '#0f766e', 1), ('Financeiro', '#b45309', 2), ('Comercial', '#4f46e5', 3)`);
  }
  if (!(await one('SELECT id FROM tags LIMIT 1'))) {
    await query(`INSERT INTO tags(name, color) VALUES ('Cliente novo', '#f59e0b'), ('Urgente', '#dc2626'), ('VIP', '#16a34a')`);
  }
  if (!(await one('SELECT id FROM quick_replies LIMIT 1'))) {
    await query(`INSERT INTO quick_replies(shortcut, content) VALUES ('ola', 'Olá! Tudo bem? Como posso ajudar?'), ('aguarde', 'Um momento, por favor, estou verificando.')`);
  }
  if (!(await one('SELECT id FROM whatsapps LIMIT 1'))) {
    await query(`INSERT INTO whatsapps(name, is_default) VALUES ('WhatsApp principal', true)`);
  }
  await pool.end();
}

seed();
