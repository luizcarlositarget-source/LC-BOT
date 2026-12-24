-- Personalização por empresa: uma instalação do LC BOT = uma empresa.
-- Campo vazio (NULL) = usa a marca padrão do LC BOT.
CREATE TABLE IF NOT EXISTS branding (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name TEXT,
  primary_color TEXT,
  accent_color TEXT,
  logo TEXT,
  symbol TEXT
);
INSERT INTO branding(id) VALUES (1) ON CONFLICT DO NOTHING;
