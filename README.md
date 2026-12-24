# LC BOT

Central de atendimento por WhatsApp com vários atendentes: tickets, setores, bot de entrada, respostas rápidas, tags, notas internas, avaliação do atendimento e painel de métricas.

## Funcionalidades

- **Atendimentos**: abas Entrada (Atendendo, Aguardando, No bot, Grupos), Pausados, Resolvidos e Busca. Aceitar, transferir (setor e/ou atendente), pausar, resolver e reabrir.
- **Chat em tempo real** com texto, imagem, vídeo, áudio e documentos, confirmação de entrega e histórico completo do contato.
- **Notas internas** dentro da conversa, que o cliente não vê.
- **Respostas rápidas**: digite `/` no chat. Importar e exportar.
- **Bot de entrada** com menu numerado pelos setores, configurável em Configurações.
- **Filtros** por setor, atendente, tag, conexão, período, não lidas e não respondidas.
- **Alerta de SLA** quando o cliente fica sem resposta além do limite.
- **Distribuição automática** para o atendente online com menos atendimentos (opcional).
- **Avaliação de 1 a 5** ao resolver e **encerramento por inatividade**.
- **Horário de atendimento** com mensagem automática fora do expediente.
- **Painel** com volume, tempo de 1ª resposta, duração média, nota média e ranking por atendente.
- **Contatos** com tags e exportação CSV, **Tags**, **Setores**, **Usuários** (administrador, supervisor, atendente), **Conexões** por QR code e **Chat interno** da equipe.
- Tema claro e escuro, layout adaptado para celular.

## Uma versão para cada empresa

O produto é o LC BOT; cada cliente tem a sua instalação, com nome da empresa, logo, cores, textos do bot, setores, tags e respostas rápidas próprios. O código é o mesmo para todos.

- **Pela tela**: entre como administrador em **Personalização**, mude nome, logo e cores e clique em **Salvar**. Textos, setores e respostas ficam nas telas de sempre.
- **Por arquivo**: **Baixar personalização** gera um `.json` com tudo isso (sem conversas, contatos nem usuários). **Carregar arquivo** aplica em outra instalação.
- **Já na instalação**: guarde o arquivo em `backend/empresas/nome.json` e defina `EMPRESA=nome` no `.env` antes de rodar o seed pela primeira vez. Exemplo pronto: `EMPRESA=itarget`.

## Rodar em desenvolvimento

Requisitos: Node 22 e PostgreSQL.

```bash
# backend
cd backend
cp .env.example .env        # ajuste DATABASE_URL
npm install
npm run seed                # cria tabelas, admin@lcbot.local / admin123 e dados iniciais
npm run dev                 # http://localhost:3001

# frontend (outro terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

Com `ENABLE_SIMULATOR=true` é possível simular um cliente sem WhatsApp:

```bash
curl -X POST localhost:3001/api/dev/simulate -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"number":"5585999990000","name":"Cliente","body":"Oi","whatsappId":1}'
```

## Máquina dedicada (PC antigo, notebook ou Raspberry Pi), sem custo

Instale Ubuntu Server (ou Raspberry Pi OS 64 bits), coloque esta pasta na máquina e rode:

```bash
sudo bash scripts/instalar-linux.sh
```

O script instala o Docker, gera senhas, impede a máquina de dormir e sobe o sistema em `http://IP-DA-MAQUINA:3001`.

## Colocar no servidor (VPS)

```bash
cp .env.example .env        # defina JWT_SECRET, DB_PASSWORD e PUBLIC_URL
docker compose up -d --build
docker compose exec app node dist/seed.js   # só na primeira vez; troque a senha do admin depois
```

O sistema fica na porta 3001. Coloque um proxy com HTTPS na frente (Caddy ou Nginx) apontando o domínio para essa porta. Depois, em **Conexões**, crie a conexão e leia o QR code com o WhatsApp do celular.

As sessões do WhatsApp e os arquivos recebidos ficam no volume `appdata`; o banco fica em `pgdata`.

## Aviso sobre o WhatsApp

A conexão por QR code usa a biblioteca [Baileys](https://github.com/WhiskeySockets/Baileys), que não é a API oficial da Meta. Ela funciona como o WhatsApp Web, mas números que enviam muitas mensagens em massa ou recebem denúncias podem ser bloqueados. Para volumes altos, o caminho seguro é a API oficial (WhatsApp Business Platform).

## Estrutura

```
backend/   Node + TypeScript, Express, Socket.IO, PostgreSQL (SQL puro em backend/sql)
frontend/  React + Vite + TypeScript
```
