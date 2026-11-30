-- LC BOT: esquema inicial

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'agent' CHECK (role IN ('admin','supervisor','agent')),
  online BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS queues (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#0f766e',
  bot_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_queues (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  queue_id INT NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, queue_id)
);

CREATE TABLE IF NOT EXISTS whatsapps (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected',
  qrcode TEXT,
  number TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contacts (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  number TEXT NOT NULL UNIQUE,
  email TEXT,
  avatar_url TEXT,
  is_group BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tags (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6366f1'
);

CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id INT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, tag_id)
);

-- status: bot (no menu), pending (aguardando), open (em atendimento), paused, closed
CREATE TABLE IF NOT EXISTS tickets (
  id SERIAL PRIMARY KEY,
  contact_id INT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  whatsapp_id INT REFERENCES whatsapps(id) ON DELETE SET NULL,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  queue_id INT REFERENCES queues(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('bot','pending','open','paused','closed')),
  unread_count INT NOT NULL DEFAULT 0,
  last_message TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_customer_message_at TIMESTAMPTZ,
  last_from_me BOOLEAN NOT NULL DEFAULT false,
  first_response_at TIMESTAMPTZ,
  awaiting_rating BOOLEAN NOT NULL DEFAULT false,
  rating INT CHECK (rating BETWEEN 1 AND 5),
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_status_idx ON tickets(status);
CREATE INDEX IF NOT EXISTS tickets_contact_idx ON tickets(contact_id);

CREATE TABLE IF NOT EXISTS ticket_tags (
  ticket_id INT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (ticket_id, tag_id)
);

-- sender: contact, agent, bot, system; is_note = nota interna (não vai para o cliente)
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  ticket_id INT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  wa_id TEXT,
  from_me BOOLEAN NOT NULL DEFAULT false,
  sender TEXT NOT NULL DEFAULT 'contact' CHECK (sender IN ('contact','agent','bot','system')),
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  media_type TEXT,
  is_note BOOLEAN NOT NULL DEFAULT false,
  ack INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_ticket_idx ON messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS quick_replies (
  id SERIAL PRIMARY KEY,
  shortcut TEXT NOT NULL,
  content TEXT NOT NULL,
  queue_id INT REFERENCES queues(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS internal_messages (
  id SERIAL PRIMARY KEY,
  from_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id INT REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO settings(key, value) VALUES
  ('greeting', 'Olá! Seja bem-vindo(a). Digite o número da opção desejada:'),
  ('transferMessage', 'Certo! Estamos encaminhando você para o setor.'),
  ('inactivityMinutes', '60'),
  ('inactivityMessage', 'Este atendimento foi finalizado por falta de atividade. Se precisar, é só chamar!'),
  ('ratingEnabled', 'true'),
  ('ratingMessage', 'Seu atendimento foi finalizado. Como você avalia? Responda com uma nota de 1 a 5.'),
  ('ratingThanks', 'Obrigado pela avaliação!'),
  ('autoAssign', 'false'),
  ('businessHoursEnabled', 'false'),
  ('businessHoursStart', '08:00'),
  ('businessHoursEnd', '18:00'),
  ('businessDays', '1,2,3,4,5'),
  ('outOfHoursMessage', 'Estamos fora do horário de atendimento. Responderemos assim que possível.'),
  ('slaMinutes', '15'),
  ('signMessages', 'true'),
  ('invalidOption', 'Opção inválida. Por favor, digite apenas o número da opção.')
ON CONFLICT (key) DO NOTHING;
