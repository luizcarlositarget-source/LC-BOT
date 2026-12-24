import bcrypt from 'bcryptjs';
import { migrate, one, pool, query } from './lib/db';
import { applyPack, readPackFile } from './services/company';

/** Cria o primeiro administrador e alguns dados iniciais. Com EMPRESA=nome, já instala com a personalização de empresas/nome.json. */
async function seed() {
  const pack = process.env.EMPRESA ? readPackFile(process.env.EMPRESA) : null;
  await migrate();
  // Só na primeira instalação, para não desfazer o que foi editado nas telas
  const firstRun = !(await one('SELECT id FROM users LIMIT 1'));
  if (pack && firstRun) {
    await applyPack(pack);
    console.log(`personalização aplicada: ${process.env.EMPRESA}`);
  }
  const email = process.env.ADMIN_EMAIL || 'admin@lcbot.local';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  if (!(await one('SELECT id FROM users WHERE email=$1', [email]))) {
    await query(`INSERT INTO users(name, email, password_hash, role) VALUES ('Administrador', $1, $2, 'admin')`, [email, await bcrypt.hash(password, 10)]);
    console.log(`admin criado: ${email} / ${password} (troque a senha depois)`);
  }
  if (!(await one('SELECT id FROM queues LIMIT 1'))) {
const q = (text: string) => JSON.stringify([{ label: 'Assunto', text }]);
    await query(`INSERT INTO queues(name, color, bot_order, questions) VALUES
      ('Suporte', '#0e7490', 1, $1), ('Financeiro', '#b45309', 2, $1), ('Comercial', '#3b1fa3', 3, $2)`,
    [q('Conte em poucas palavras o que aconteceu.'), q('O que você gostaria de saber?')]);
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
