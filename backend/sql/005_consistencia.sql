-- Garantias no banco para muita gente atendendo ao mesmo tempo.

-- Um contato só pode ter um atendimento em aberto (encerra repetidos antigos antes de exigir)
UPDATE tickets t SET status='closed', closed_at=now(), waiting_since=NULL, snooze_until=NULL
  WHERE status <> 'closed' AND EXISTS (SELECT 1 FROM tickets n WHERE n.contact_id=t.contact_id AND n.status <> 'closed' AND n.id > t.id);
CREATE UNIQUE INDEX tickets_um_aberto_idx ON tickets(contact_id) WHERE status <> 'closed';

-- A mesma mensagem do WhatsApp pode chegar de novo depois de uma reconexão: grava uma vez só
UPDATE messages m SET wa_id=NULL WHERE wa_id IS NOT NULL AND EXISTS (SELECT 1 FROM messages x WHERE x.wa_id=m.wa_id AND x.id < m.id);
CREATE UNIQUE INDEX messages_wa_id_idx ON messages(wa_id) WHERE wa_id IS NOT NULL;

-- Identificador do envio feito no navegador: repetir após queda de internet não duplica
ALTER TABLE messages ADD COLUMN client_id TEXT;
CREATE UNIQUE INDEX messages_client_id_idx ON messages(client_id) WHERE client_id IS NOT NULL;
-- ack = -1: mensagem automática que espera o WhatsApp voltar
CREATE INDEX messages_espera_idx ON messages(id) WHERE ack = -1;

-- O WhatsApp às vezes identifica a pessoa por um código (LID) em vez do telefone
ALTER TABLE contacts ADD COLUMN lid TEXT;
CREATE UNIQUE INDEX contacts_lid_idx ON contacts(lid) WHERE lid IS NOT NULL;
