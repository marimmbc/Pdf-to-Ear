# Pdf-to-Ear

**Pdf-to-Ear** é uma aplicação web e bot para WhatsApp que transforma PDFs e textos de estudo em **um único arquivo de áudio contínuo em MP3**, narrado com voz natural, respeitando pontuação, pausas, entonação e ênfase — com suporte a múltiplos narradores e sotaques, incluindo **Português do Brasil** (Neutro, Paulista, Carioca e Nordestino).

---

## Principais Recursos

- **Leitura integral do PDF**: extrai 100% do conteúdo sem resumir, preservando definições, listas e capítulos (suporta PDFs digitais instantaneamente e PDFs escaneados via OCR com Gemini).
- **Áudio único em MP3**: todas as seções são sintetizadas e unidas em **um único arquivo `.mp3`** contínuo com pausas naturais entre capítulos (cerca de 6x mais leve que `.wav`).
- **Narradores, sotaques e cadências**:
  - 5 perfis de voz com IA (**Clara**, **Arthur**, **Maya**, **Julian** e **Leo**) com prévia de áudio.
  - 12 opções de idioma e sotaque, incluindo **Português (Brasil — Neutro)**, **Paulista**, **Carioca** e **Nordestino**, além de inglês, espanhol e francês.
  - 3 cadências de estudo (*Palestra Didática*, *Audiolivro Fluido* e *Revisão Ágil*).
- **Exportação completa**: baixe o áudio único (`.mp3`), roteiro limpo (`.txt`), notas formatadas (`.md`) ou legendas sincronizadas (`.srt`).
- **Bot de WhatsApp integrado**: menu de configuração persistente no servidor e webhook pronto para **Twilio WhatsApp Sandbox** ou **Meta WhatsApp Cloud API**.
- **Interface bilíngue**: alterne entre **Português (Brasil)** e **English** a qualquer momento.

---

## O que Você Precisa Baixar e Ter Pronto

1. **Node.js 22 ou superior** (inclui `npm`)
   - Baixe em: https://nodejs.org/
   - *Observação*: o script de produção (`node server.ts`) usa suporte nativo a TypeScript do Node 22+.
2. **Git** (para clonar o repositório e gerenciar versões)
   - Baixe em: https://git-scm.com/
3. **Chave da API do Gemini (`GEMINI_API_KEY`)**
   - Gere gratuitamente no Google AI Studio: https://aistudio.google.com/apikey
   - *Nota sobre cota*: chaves gratuitas (Free Tier) possuem limite baixo de requisições de voz por minuto/dia (erro `429`). Para PDFs longos sem pausas, recomenda-se habilitar faturamento (Pay-as-you-go) na conta Google Cloud vinculada à chave.
4. **FFmpeg *(opcional, recomendado)***
   - Baixe em: https://ffmpeg.org/download.html
   - Quando presente no sistema, acelera a conversão para MP3 (`libmp3lame`). Se não estiver instalado, o app usa automaticamente o codificador em JavaScript puro (`@breezystack/lamejs`) já incluso nas dependências.

---

## Como Instalar e Rodar Localmente

### 1. Clone o repositório e instale as dependências

```bash
git clone https://github.com/SEU-USUARIO/Pdf-to-Ear.git
cd Pdf-to-Ear
npm install
```

### 2. Configure as variáveis de ambiente

Crie um arquivo `.env` na raiz do projeto a partir do `.env.example`:

```bash
cp .env.example .env
```

Edite o arquivo `.env` e informe sua chave:

```env
GEMINI_API_KEY="SUA_CHAVE_DO_GEMINI_AQUI"
APP_URL="http://localhost:3000"
```

> **Importante**: nunca envie o arquivo `.env` para o GitHub. O `.gitignore` do projeto já está configurado para ignorá-lo.

### 3. Execute a aplicação

**Modo Desenvolvimento** (interface React + servidor Express na porta `3000`):

```bash
npm run dev
```

Acesse no navegador: `http://localhost:3000`

**Modo Produção**:

```bash
npm run build
NODE_ENV=production npm start
```

*(No Windows PowerShell, use `$env:NODE_ENV="production"; npm start` ou apenas `npm start` após o build).*

---

## Variáveis de Ambiente

| Variável | Obrigatória | Descrição |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | **Sim** | Chave da API do Google Gemini para extração OCR e síntese de voz (TTS). |
| `APP_URL` | Recomendada | URL pública do servidor (ex.: `https://seu-app.onrender.com`), usada para gerar o link do MP3 enviado pelo bot do WhatsApp. |
| `PORT` | Não | Porta HTTP do servidor Express (padrão: `3000`). |
| `TWILIO_ACCOUNT_SID` | Só WhatsApp (Twilio) | SID da conta Twilio, usado caso o download do PDF enviado exija autenticação Basic Auth. |
| `TWILIO_AUTH_TOKEN` | Só WhatsApp (Twilio) | Token de autenticação da Twilio correspondente ao SID. |
| `WHATSAPP_VERIFY_TOKEN` | Só WhatsApp (Meta) | Token secreto definido por você para validar o webhook `GET /api/whatsapp/webhook` na Meta Cloud API. |

---

## Como Utilizar no Navegador

1. **Envie seu material**: na aba **Estúdio**, arraste um arquivo `.pdf` (até 35 MB) ou clique em **Escolher Arquivo PDF**. Se preferir, mude para **Colar Texto de Estudo** e cole suas anotações.
2. **Revise o roteiro**: o app divide o conteúdo em seções na ordem original do documento. Você pode editar qualquer trecho clicando em **Editar** antes de gerar o áudio.
3. **Escolha voz, sotaque e qualidade**:
   - Selecione o **Narrador**, o **Sotaque e Idioma** (ex.: *Português (Brasil — Neutro)*, *Paulista*, *Carioca*, *Nordestino*) e a **Cadência**.
   - Em **Motor de Síntese de Voz**, use **Estudo Rápido** (`gemini-3.8-flash-lite-tts`, maior cota e mais ágil para PDFs grandes) ou **Estúdio Expressivo** (`gemini-3.8-flash-tts`, prosódia máxima).
   - Clique em **Ouvir Prévia** para testar a voz antes de gerar o arquivo completo.
4. **Gere e ouça**: clique em **Gerar Áudio Completo**. Você já pode ouvir a Seção 1 assim que ela fica pronta, e ao término todas as partes são unidas em **um único MP3**.
5. **Exporte ou compartilhe**:
   - **Exportar Áudio Único (.mp3)**: baixa o MP3 completo.
   - **Enviar no WhatsApp**: compartilha o `.mp3` nativamente (ou baixa o arquivo para anexar na conversa).
   - **Exportar** (menu suspenso): permite baixar `.mp3`, roteiro `.txt`, notas `.md` ou legendas `.srt`.

---

## Como Configurar o Bot do WhatsApp

1. Abra a aba **Configurar Bot** no aplicativo e defina a voz padrão, o sotaque, o motor TTS e o idioma das respostas (`Português (Brasil)` ou `English`), clicando em **Salvar Configuração do Bot**.
2. Exponha seu servidor com uma URL pública HTTPS (ex.: Deploy no Render/Railway/Cloud Run, ou `ngrok` / Cloudflare Tunnel para testes locais) e configure `APP_URL` no `.env` com essa URL.
3. Copie a URL do endpoint exibida na tela (`https://sua-url/api/whatsapp/webhook`) e cole:
   - No **Twilio WhatsApp Sandbox** em *"When a message comes in"* (método `POST`); ou
   - Na configuração de **Webhook da Meta WhatsApp Business Cloud API** (defina também `WHATSAPP_VERIFY_TOKEN` no `.env`).
4. Envie qualquer PDF para o número do bot no WhatsApp. Você pode mandar só o PDF (usará o perfil salvo) ou escrever um comando na legenda, como `"Clara Paulista"` ou `"Arthur Britânico"`, para sobrescrever a voz naquela mensagem. O bot responderá com um único `.mp3` pronto para ouvir.

---

## Scripts Disponíveis

| Comando | O que faz |
| :--- | :--- |
| `npm run dev` | Sobe o servidor backend Express + frontend Vite em modo de desenvolvimento (`localhost:3000`). |
| `npm run build` | Compila o frontend estático para a pasta `dist/`. |
| `npm start` | Inicia o servidor em produção (`node server.ts`). |
| `npm run lint` | Executa verificação de tipos TypeScript (`tsc --noEmit`). |

---

## Solução de Problemas Comuns

- **Erro `429` (*Rate limit reached*) durante a geração**: a cota gratuita da `GEMINI_API_KEY` atingiu o limite temporário por minuto ou por dia. Aguarde alguns instantes e clique em **Continuar Seções Restantes** (o app retoma de onde parou sem refazer as seções prontas), ou utilize uma chave com faturamento ativo no Google AI Studio.
- **PDF sem texto selecionável (escaneado)**: o servidor identifica automaticamente e envia o arquivo para leitura óptica (OCR) via Gemini em segundo plano antes de montar o roteiro.
