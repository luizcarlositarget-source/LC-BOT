-- Contato identificado por canal + identificador no canal ("number": telefone no WhatsApp).
-- Hoje só existe o WhatsApp; assim outro canal entra sem refazer os contatos.
ALTER TABLE contacts ADD COLUMN channel TEXT NOT NULL DEFAULT 'whatsapp';
ALTER TABLE contacts DROP CONSTRAINT contacts_number_key;
ALTER TABLE contacts ADD CONSTRAINT contacts_channel_number_key UNIQUE (channel, number);

-- Linha do tempo de cada atendimento. Gravada por gatilho: nenhuma mudança escapa, venha de onde vier.
-- old_value/new_value: status, id do atendente, id do setor ou nota, conforme o tipo.
CREATE TABLE ticket_events (
  id BIGSERIAL PRIMARY KEY,
  ticket_id INT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('created','status','user','queue','rating')),
  old_value TEXT,
  new_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ticket_events_ticket_idx ON ticket_events(ticket_id, id);

CREATE FUNCTION log_ticket_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO ticket_events(ticket_id, type, new_value) VALUES (NEW.id, 'created', NEW.status);
    RETURN NULL;
  END IF;
  INSERT INTO ticket_events(ticket_id, type, old_value, new_value)
  SELECT NEW.id, v.type, v.o, v.n FROM (VALUES
    ('queue', OLD.queue_id::text, NEW.queue_id::text),
    ('user', OLD.user_id::text, NEW.user_id::text),
    ('status', OLD.status, NEW.status),
    ('rating', OLD.rating::text, NEW.rating::text)
  ) AS v(type, o, n) WHERE v.o IS DISTINCT FROM v.n;
  RETURN NULL;
END $$;
CREATE TRIGGER ticket_events_log AFTER INSERT OR UPDATE OF status, user_id, queue_id, rating ON tickets
  FOR EACH ROW EXECUTE FUNCTION log_ticket_event();
