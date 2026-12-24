import bcrypt from 'bcryptjs';
import { migrate, one, pool, query } from './lib/db';
import { applyPack, readPackFile } from './services/company';

/** Cria o primeiro administrador e aplica a personalização de empresas/<EMPRESA>.json. Sem EMPRESA, usa o modelo neutro do LC BOT. */
async function seed() {
  const company = process.env.EMPRESA || 'modelo';
  const pack = readPackFile(company);
  await migrate();
  // Só na primeira instalação, para não desfazer o que foi editado nas telas
  const firstRun = !(await one('SELECT id FROM users LIMIT 1'));
  if (firstRun) {
    await applyPack(pack);
    console.log(`personalização aplicada: ${company}`);
  }
  const email = process.env.ADMIN_EMAIL || 'admin@lcbot.local';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  if (!(await one('SELECT id FROM users WHERE email=$1', [email]))) {
    await query(`INSERT INTO users(name, email, password_hash, role) VALUES ('Administrador', $1, $2, 'admin')`, [email, await bcrypt.hash(password, 10)]);
    console.log(`admin criado: ${email} / ${password} (troque a senha depois)`);
  }
  if (!(await one('SELECT id FROM whatsapps LIMIT 1'))) {
    await query(`INSERT INTO whatsapps(name, is_default) VALUES ('WhatsApp principal', true)`);
  }
  await pool.end();
}

seed();
