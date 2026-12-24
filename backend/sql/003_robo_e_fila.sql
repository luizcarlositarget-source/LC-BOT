-- Robô que faz perguntas por setor: [{"label": "Evento", "text": "Qual é o evento?"}]
ALTER TABLE queues ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]';
-- Respostas dadas ao robô: [{"label": "Evento", "value": "Congresso"}]
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS collected JSONB NOT NULL DEFAULT '[]';
-- Desde quando o cliente espera a equipe (NULL = não está esperando). Define a ordem da fila.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS waiting_since TIMESTAMPTZ;
-- Quando a conversa saiu do robô e entrou na fila da equipe: o tempo de 1ª resposta conta daqui
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS queued_at TIMESTAMPTZ;
-- "Lembrar depois": quando a conversa volta para a fila (NULL com status paused = sem data)
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS snooze_until TIMESTAMPTZ;

UPDATE tickets SET waiting_since = COALESCE(last_customer_message_at, created_at)
  WHERE status = 'pending' OR (status = 'open' AND last_from_me = false);
CREATE INDEX IF NOT EXISTS tickets_waiting_idx ON tickets(waiting_since) WHERE waiting_since IS NOT NULL;

INSERT INTO settings(key, value) VALUES ('agentCapacity', '8') ON CONFLICT (key) DO NOTHING;
