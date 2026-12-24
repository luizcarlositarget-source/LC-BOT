# LC BOT

Central de atendimento por WhatsApp em que o robô recolhe as informações, a fila mostra quem atender primeiro e cada empresa tem a sua marca.

## Funcionalidades

- **Conversas**: uma fila única, em ordem de espera. "Atender o próximo" entrega uma conversa diferente para cada pessoa. O que não pede ação (com o robô, esperando o cliente, para lembrar depois, grupos) fica à parte.
- **O que já sabemos**: ao lado da conversa, as respostas que o cliente deu ao robô, tags, notas da equipe e conversas anteriores.
- **Robô**: monte as falas em cartões, com perguntas por setor, e teste antes de publicar. O cliente escolhe pelo número ou pelo nome do setor.
- **Sugestões de resposta**: escolhidas entre as respostas rápidas pelas palavras do cliente. Não usa IA nem serviço pago. Digite `/` para ver todas.
- **Lembrar depois**: a conversa sai da fila e volta na hora marcada ou quando o cliente escrever.
- **Ao vivo**: quem está esperando, tempo até a primeira resposta por setor, carga de cada pessoa e sugestão para redistribuir. Em **Relatório**, os números por período.
- **Ctrl K**: buscar pessoas e conversas ou ir para qualquer função.
- **Ajustes**: respostas rápidas, tags, WhatsApp por QR code, equipe e permissões, marca da empresa, horário, avaliação de 1 a 5 e encerramento quando o cliente para de responder.
- **Setores e acesso**: consultor vê e recebe avisos só do próprio setor; quem não tem setor marcado, administrador e supervisor veem todos.
- **Quedas**: mensagens recebidas com o sistema fora do ar entram quando ele volta (até 3 dias), sem repetir. As falas do robô esperam a conexão e o texto que alguém estava escrevendo continua na tela.
- Tema claro e escuro; funciona no computador e no celular.

## Uma versão para cada empresa

O produto é o LC BOT; cada cliente tem a sua instalação, com nome da empresa, logo, cores, textos do bot, setores, tags e respostas rápidas próprios. O código é o mesmo para todos.

- **Pela tela**: entre como administrador em **Ajustes > Marca da empresa**, mude nome, logo e cores e clique em **Salvar**. As falas e os setores ficam em **Robô**.
- **Por arquivo**: **Baixar personalização** gera um `.json` com tudo isso (sem conversas, contatos nem usuários). **Carregar arquivo** aplica em outra instalação.
- **Já na instalação**: guarde o arquivo em `backend/empresas/nome.json` e defina `EMPRESA=nome` no `.env` antes de rodar o seed pela primeira vez. Sem `EMPRESA`, a instalação usa `modelo.json`, com a marca LC BOT e textos neutros; copie esse arquivo para começar o de uma empresa nova.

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

O sistema fica na porta 3001. Coloque um proxy com HTTPS na frente (Caddy ou Nginx) apontando o domínio para essa porta. Depois, em **Ajustes > WhatsApp**, crie a conexão e leia o QR code com o WhatsApp do celular.

As sessões do WhatsApp e os arquivos recebidos ficam no volume `appdata`; o banco fica em `pgdata`.

## Aviso sobre o WhatsApp

A conexão por QR code usa a biblioteca [Baileys](https://github.com/WhiskeySockets/Baileys), que não é a API oficial da Meta. Ela funciona como o WhatsApp Web, mas números que enviam muitas mensagens em massa ou recebem denúncias podem ser bloqueados. Para volumes altos, o caminho seguro é a API oficial (WhatsApp Business Platform).

## Estrutura

```
backend/   Node + TypeScript, Express, Socket.IO, PostgreSQL (SQL puro em backend/sql)
frontend/  React + Vite + TypeScript
```
