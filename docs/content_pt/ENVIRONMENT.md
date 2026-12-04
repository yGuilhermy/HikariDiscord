# 🔑 Guia de Variáveis de Ambiente e Configuração / Environment & Config Guide

[Referência no site](https://projetohikari.com/docs/referencia/variaveis-ambiente/)

Este guia explica cada entrada do arquivo `.env` e as configurações internas da Hikari, com os links necessários para obter as chaves de API.

---

## 📂 Sumário

1. [🌐 Configurações Obrigatórias](#-configurações-obrigatórias)
2. [🤖 Chaves de API de IA](#-chaves-de-api-de-ia)
3. [🌍 Provedores e URLs](#-provedores-e-urls)
4. [👑 Governança e Preferências](#-governança-e-preferências)

---

## 🌐 Configurações Obrigatórias

| Variável            | Descrição                              | Onde Obter                                                              |
| :------------------ | :------------------------------------- | :---------------------------------------------------------------------- |
| `DISCORD_TOKEN`     | Token de acesso do seu bot no Discord. | [Discord Developer Portal](https://discord.com/developers/applications) |
| `DISCORD_CLIENT_ID` | ID da aplicação do seu bot.            | [Discord Developer Portal](https://discord.com/developers/applications) |

---

## 🤖 Chaves de API de IA

### 🧠 Modelos de Linguagem (LLM)

- **`GEMINI_API_KEY`**: Chave principal para o motor da Hikari. Suporta rotação (ex: `key1,key2`).
  - 🔗 **Obter em:** [Google AI Studio](https://aistudio.google.com/app/apikey)
- **`HF_TOKEN`**: Token para modelos do HuggingFace (como o FLUX para imagens ou modelos de chat).
  - 🔗 **Obter em:** [Hugging Face Settings](https://huggingface.co/settings/tokens)
- **`LM_STUDIO_API_KEY`**: Opcional. Use se estiver rodando um modelo local via [LM Studio](https://lmstudio.ai/).

### 🎨 Geração de Imagens

- **`HORDE_API_KEY`**: Chave para a rede AI Horde (descentralizada). Use `0000000000` para uso anônimo com menor prioridade.
  - 🔗 **Obter em:** [AI Horde Register](https://aihorde.net/register)

### 🔍 Pesquisa e Outros

- **`BRAVE_API_KEY`**: Utilizada para que a IA possa pesquisar na internet em tempo real.
  - 🔗 **Obter em:** [Brave Search API](https://api.search.brave.com/app/dashboard)

- **`DEEZER_ARL`** (ou `DEEMIX_ARL`): Token de autenticação ARL da sua conta Deezer para permitir o download de músicas em alta qualidade via `deemix`.
  - 🔗 **Obter em:** Cookie `arl` nas ferramentas de desenvolvedor do navegador em [Deezer.com](https://www.deezer.com).

### 🎙️ Transcrição de Voz & Áudio (Whisper)

- **`WIT_AI_KEY`**: Chave de acesso do aplicativo na Wit.ai para transcrição de voz gratuita e em alta velocidade via Whisper no chat.
  - 🔗 **Obter em:** [Wit.ai Console](https://wit.ai/)
- **`GROQ_API_KEY`**: Chave da plataforma Groq, utilizada como fallback para transcrições em lote via Whisper (`whisper-large-v3-turbo`).
  - 🔗 **Obter em:** [Groq Cloud Console](https://console.groq.com/)

---

## 🌍 Provedores e URLs

- **`LOCAL_LLM_URL`**: Endpoint do seu servidor local (LM Studio / Ollama). Padrão: `http://localhost:1234/v1/chat/completions`.
- **`GEMINI_URL`**: URL da API do Gemini (OpenAI compatible).
- **`HF_API_URL`**: Endpoint para inferência do HuggingFace.
- **`LOG_WEBHOOK_URL`**: Webhook privado opcional para resumos de operação nos níveis 1 e 2.
- **`ERROR_LOG_CHANNEL_ID`**: ID opcional de um canal privado com permissão para enviar mensagens e inserir links. Erros geram embeds com dados técnicos e menção ao dono principal configurado.
- **`ERROR_LOG_DIR`**: Diretório local de erros. O padrão é `logs/`. O arquivo atual é `log-err-00.log`, com até cinco arquivos de 1 MiB no rodízio. A gravação e os alertas funcionam em qualquer nível de `LOG_EFFORT`.

---

## 👑 Governança e Preferências

- **`OWNER_ID`**: Seu ID de usuário do Discord (ou vários separados por vírgula). Esse ID é o dono do bot, e só ele poderá usar comandos com flag Dono.
- **`PREFIX`**: Prefixo para comandos legados (se houver). Padrão no código: `_`.
- **`BOT_NAME`**: O nome que a Hikari reconhecerá como sendo dela.
- **`SUPPORT_URL`**: URL HTTPS absoluta e opcional da página de apoio exibida na Ajuda e no Rádio. Deixe em branco para ocultar os links de apoio.
- **`BOT_ALIASES`**: Apelidos para chamar no chat, separados por vírgulas. O padrão é hik. Use um valor vazio para desativá-los. O apelido precisa aparecer separado de outras palavras.
- **`REQUIRE_TOS`**: Se `true`, novos servidores precisam aceitar os termos de uso antes de usar o bot. O arquivo de configuração distribuído e o exemplo de ambiente habilitam essa opção.
- **`LOG_EFFORT`**: `0` inicialização e eventos essenciais, `1` operações sem dados da conversa (padrão), `2` diagnóstico detalhado com credenciais mascaradas.
- **`AI_DB_READ`**: Habilita a leitura/consulta no banco de dados autônomo permanente (`true`/`false`).
- **`AI_DB_WRITE`**: Habilita a gravação de novos dados no banco permanente (`true`/`false`).
- **`AI_DB_EDIT`**: Habilita a edição de anotações no banco permanente (`true`/`false`).
- **`AI_DB_DELETE`**: Habilita a exclusão de anotações no banco permanente (`true`/`false`).

---

## 💡 Dicas de Especialista

- 💡 **Rotação de Chaves:** No campo `GEMINI_API_KEY`, você pode colocar várias chaves separadas por vírgula. Isso evita que o bot pare de responder caso uma das chaves atinja o limite de uso gratuito.
- 💡 **Economia de Créditos:** Utilize o `LOCAL_LLM_URL` com LM Studio ou Ollama para processar conversas sem custo de tokens, ideal para servidores privados ou de teste.
- 💡 **Segurança de Webhooks:** Nunca compartilhe a `LOG_WEBHOOK_URL`. Ela contém logs de sistema que podem expor detalhes da sua infraestrutura. Mantenha-a em um canal trancado.
- 💡 **ID do Dono:** Certifique-se de que o primeiro ID em `OWNER_ID` seja o seu. Alguns comandos de sistema priorizam o "Dono Primário" para ações críticas.

---

[🏠 Voltar ao Menu Principal](../../README.md)
