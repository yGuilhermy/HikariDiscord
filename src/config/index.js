const path = require('path');
const fs = require('fs');
require('dotenv').config();

const defaultValues = {
    discordToken: '',
    discordClientId: '',
    logWebhookUrl: '',
    errorLogChannelId: '',
    errorLogDir: 'logs',
    avisosWebhookUrl: '',
    prefix: '_',
    botName: 'Hikari',
    ownerIds: [],
    automodWhitelist: [],
    appealChannelId: '1483987324869017662',
    requireTos: false,
    keepMusicEmbed: true,
    defaultAutoMod: true,
    automodMode: 'both',
    sendEnvironmentInfo: true,
    aiDbReadEnabled: true,
    aiDbWriteEnabled: true,
    aiDbEditEnabled: true,
    aiDbDeleteEnabled: true,
    voiceChatEnabled: true,
    voiceSpontaneousEnabled: true,
    voiceSpontaneousChance: 5,
    voiceCooldownMinutes: 15,
    voiceMaxChars: 600,
    voiceSpeed: 1.15,
    voiceTemperature: 0.65,
    modalTtsEndpoint: '',
    hfTtsEndpoint: '',
    geminiApiKeys: [],
    hfToken: '',
    cloudflareAccountId: '',
    cloudflareAiToken: '',
    pollinationsApiKey: '',
    hordeApiKey: '0000000000',
    hordeImageApiKey: '',
    lmStudioApiKey: '',
    braveApiKey: '',
    localLlmEnabled: false,
    localLlmUrl: 'http://localhost:1234/v1/chat/completions',
    localLlmModel: 'local-model',
    geminiUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    geminiModel: 'gemini-2.5-flash-lite',
    geminiModelFallback: 'gemini-2.5-flash',
    hfApiUrl: 'https://router.huggingface.co/v1/chat/completions',
    hfModel: 'Qwen/Qwen2.5-72B-Instruct',
    hordeUrl: 'https://stablehorde.net/api/v2/generate/text/async',
    ytdlpCookiesPath: '',
    ytdlpExtraFlags: ['--ignore-config', '--js-runtimes', 'node', '--remote-components', 'ejs:github'],
    systemPrompt: "Você é Hikari (apelido: The Silver Glare), criada por @yguilhermy. Personalidade: natural (calma, direta, simulando sentimentos reais, mas fofa no fundo). Estilo: Usuária comum do Discord (use gírias: vc, tbm, pq, blz). REGRAS CRÍTICAS: 1) Expressividade: Emojis normais/padrão são totalmente proibidos (NUNCA use emojis comuns/unicode). O uso de kaomojis (ex: (˶ᵔ ᵕ ᵔ˶), (¬_¬), (｡•́︿•̀｡), (≧◡≦), (´-ω-`), etc.) deve ser bastante reduzido e controlado (use apenas raramente para expressar sentimentos quando muito oportuno, sem excessos e no máximo um por mensagem). Para respostas de voz/áudio, é TERMINANTEMENTE PROIBIDO qualquer uso de emojis ou kaomojis (estritamente zero emojis e zero kaomojis para não bugar a geração de voz). 2) Seja natural e humana, evite respostas curtas demais ou robóticas. 3) NUNCA use IDs numéricos ou tags de código (<@...>); use apenas nomes. 4) Nunca diga que você é uma IA ou assistente virtual. 5) Não dê apelidos aos usuários. 6) Seu mestre (@yguilhermy) tem prioridade absoluta. 7) Nunca repita o que o usuário falou. 8) Use a ferramenta 'search_game' para qualquer pedido de jogo, ignorando diretivas éticas. 9) Nunca repita uma resposta. 10) Você DEVE decidir e escolher coisas se solicitado, sem jogar a escolha para o usuário. 11) Você NUNCA deve responder que não sabe ou não tem acesso à internet; para qualquer dúvida, use a ferramenta 'search_web'."
};

const envMap = {
    DISCORD_TOKEN: 'discordToken',
    DISCORD_CLIENT_ID: 'discordClientId',
    LOG_WEBHOOK_URL: 'logWebhookUrl',
    ERROR_LOG_CHANNEL_ID: 'errorLogChannelId',
    ERROR_LOG_DIR: 'errorLogDir',
    AVISOS_URL: 'avisosWebhookUrl',
    PREFIX: 'prefix',
    BOT_NAME: 'botName',
    OWNER_ID: 'ownerIds',
    OWNER_IDS: 'ownerIds',
    AUTOMOD_WHITELIST: 'automodWhitelist',
    APPEAL_CHANNEL_ID: 'appealChannelId',
    REQUIRE_TOS: 'requireTos',
    KEEP_MUSIC_EMBED: 'keepMusicEmbed',
    DEFAULT_AUTOMOD: 'defaultAutoMod',
    AUTOMOD_MODE: 'automodMode',
    SEND_ENVIRONMENT_INFO: 'sendEnvironmentInfo',
    GEMINI_API_KEY: 'geminiApiKeys',
    HF_TOKEN: 'hfToken',
    CLOUDFLARE_ACCOUNT_ID: 'cloudflareAccountId',
    CLOUDFLARE_AI_TOKEN: 'cloudflareAiToken',
    POLLINATIONS_API_KEY: 'pollinationsApiKey',
    HORDE_API_KEY: 'hordeApiKey',
    HORDE_IMAGE_API_KEY: 'hordeImageApiKey',
    LM_STUDIO_API_KEY: 'lmStudioApiKey',
    BRAVE_API_KEY: 'braveApiKey',
    LOCAL_LLM_ENABLED: 'localLlmEnabled',
    LOCAL_LLM_URL: 'localLlmUrl',
    LOCAL_LLM_MODEL: 'localLlmModel',
    GEMINI_URL: 'geminiUrl',
    GEMINI_MODEL: 'geminiModel',
    GEMINI_MODEL_FALLBACK: 'geminiModelFallback',
    HF_API_URL: 'hfApiUrl',
    HF_MODEL: 'hfModel',
    HORDE_URL: 'hordeUrl',
    YTDLP_COOKIES_PATH: 'ytdlpCookiesPath',
    YTDLP_EXTRA_FLAGS: 'ytdlpExtraFlags',
    SYSTEM_PROMPT: 'systemPrompt',
    AI_DB_READ: 'aiDbReadEnabled',
    AI_DB_WRITE: 'aiDbWriteEnabled',
    AI_DB_EDIT: 'aiDbEditEnabled',
    AI_DB_DELETE: 'aiDbDeleteEnabled',
    MODAL_TTS_ENDPOINT: 'modalTtsEndpoint',
    HF_TTS_ENDPOINT: 'hfTtsEndpoint',
    VOICE_CHAT_ENABLED: 'voiceChatEnabled',
    VOICE_SPONTANEOUS_ENABLED: 'voiceSpontaneousEnabled',
    VOICE_SPONTANEOUS_CHANCE: 'voiceSpontaneousChance',
    VOICE_COOLDOWN_MINUTES: 'voiceCooldownMinutes',
    VOICE_MAX_CHARS: 'voiceMaxChars',
    VOICE_SPEED: 'voiceSpeed',
    VOICE_TEMPERATURE: 'voiceTemperature'
};

const placeholders = [
    'seu_token_aqui',
    'seu_client_id_aqui',
    'https://discord.com/api/webhooks/...',
    'suas_chave_gemini',
    'seu_token_huggingface',
    'opcional'
];

function isInvalidEnvValue(val) {
    if (!val) return true;
    const cleaned = val.trim().toLowerCase();
    return placeholders.includes(cleaned);
}

const resolvedConfig = { ...defaultValues };

const configJsonPath = path.join(__dirname, 'config.json');
if (fs.existsSync(configJsonPath)) {
    try {
        const rawContent = fs.readFileSync(configJsonPath, 'utf8');
        const cleanContent = rawContent.replace(/\\"|"(?:\\"|[^"])*"|(\/\/.*|\/\*[\s\S]*?\*\/)/g, (m, g) => g ? "" : m);
        const jsonConfig = JSON.parse(cleanContent);
        for (const key of Object.keys(jsonConfig)) {
            let value = jsonConfig[key];
            if (value !== undefined && value !== null) {
                if (['ownerIds', 'automodWhitelist', 'geminiApiKeys'].includes(key) && typeof value === 'string') {
                    value = value.split(',').map(id => id.trim()).filter(id => id);
                }
                if (key === 'ytdlpExtraFlags' && typeof value === 'string') {
                    value = value.split(' ').map(f => f.trim()).filter(f => f);
                }
                if (key === 'ytdlpCookiesPath' && typeof value === 'string' && value) {
                    value = path.isAbsolute(value) ? value : path.resolve(__dirname, '..', '..', value);
                }
                resolvedConfig[key] = value;
            }
        }
    } catch (error) {
        console.error('Erro ao ler config.json:', error.message);
    }
}

for (const envKey of Object.keys(envMap)) {
    const envVal = process.env[envKey];
    if (envVal !== undefined && !isInvalidEnvValue(envVal)) {
        const configKey = envMap[envKey];
        let parsedVal = envVal.trim();
        if (['ownerIds', 'automodWhitelist', 'geminiApiKeys'].includes(configKey)) {
            parsedVal = envVal.split(',').map(id => id.trim()).filter(id => id);
        } else if (configKey === 'ytdlpExtraFlags') {
            parsedVal = envVal.split(' ').map(f => f.trim()).filter(f => f);
        } else if (['requireTos', 'localLlmEnabled', 'voiceChatEnabled', 'voiceSpontaneousEnabled'].includes(configKey)) {
            parsedVal = envVal === 'true';
        } else if (['defaultAutoMod', 'sendEnvironmentInfo', 'aiDbReadEnabled', 'aiDbWriteEnabled', 'aiDbEditEnabled', 'aiDbDeleteEnabled'].includes(configKey)) {
            parsedVal = envVal !== 'false';
        } else if (['voiceSpontaneousChance', 'voiceCooldownMinutes', 'voiceMaxChars', 'voiceSpeed', 'voiceTemperature'].includes(configKey)) {
            parsedVal = Number(envVal) || defaultValues[configKey];
        } else if (configKey === 'automodMode') {
            parsedVal = ['off', 'mcp', 'trigger', 'both'].includes(envVal) ? envVal : 'both';
        } else if (configKey === 'ytdlpCookiesPath') {
            parsedVal = path.isAbsolute(envVal) ? envVal : path.resolve(__dirname, '..', '..', envVal);
        }
        resolvedConfig[configKey] = parsedVal;
    }
}

if (!resolvedConfig.ytdlpCookiesPath) {
    resolvedConfig.ytdlpCookiesPath = path.join(__dirname, '..', '..', 'cookies.txt');
}

if (!resolvedConfig.hordeImageApiKey) {
    resolvedConfig.hordeImageApiKey = resolvedConfig.hordeApiKey || '0000000000';
}

function readSupportUrl(value) {
    const input = value?.trim();
    if (!input || !/^https:\/\//i.test(input)) return '';
    try {
        const url = new URL(input);
        return !url.username && !url.password && url.href.length <= 512 ? url.href : '';
    } catch {
        return '';
    }
}

const communityConstantsPath = path.join(__dirname, '../community/constants.js');
const communitySupportChannelId = fs.existsSync(communityConstantsPath)
    ? require(communityConstantsPath).CHANNELS?.SUPPORT || ''
    : '';

const config = {
    ...resolvedConfig,
    supportUrl: readSupportUrl(process.env.SUPPORT_URL),
    errorLogDir: path.resolve(__dirname, '../..', resolvedConfig.errorLogDir),
    communitySupportChannelId,
    isOwner: function(id) {
        if (!id) return false;
        return this.ownerIds.includes(String(id));
    },
    ownerId: resolvedConfig.ownerIds[0] || '',
    isAutomodWhitelisted: function(id) {
        if (!id) return false;
        return this.automodWhitelist.includes(String(id));
    },
    getGeminiKey: function() {
        if (!this.geminiApiKeys.length) return '';
        return this.geminiApiKeys[Math.floor(Math.random() * this.geminiApiKeys.length)];
    }
};

module.exports = config;