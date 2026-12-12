const axios = require('axios');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const SAFETY_NEGATIVE_BASE = 'nsfw, nude, explicit, gore, violence, blood, adult content, 18+, pornographic, sexual, disturbing, hentai, r18, genitals, suggestive, semi-nude';
const QUALITY_NEGATIVE_BASE = 'lowres, bad anatomy, bad hands, missing fingers, extra digits, fewer digits, cropped, worst quality, low quality, jpeg artifacts, signature, watermark, blurry';

const ANIMAGINE_PRESETS = {
    '1024x1024': '1024 x 1024',
    '1152x896': '1152 x 896',
    '896x1152': '896 x 1152',
    '1216x832': '1216 x 832',
    '832x1216': '832 x 1216',
    '1344x768': '1344 x 768',
    '768x1344': '768 x 1344',
    '1536x640': '1536 x 640',
    '640x1536': '640 x 1536'
};

const ILLUSTRIOUS_PRESETS = [
    { ratio: 1, label: '1024x1024 ( 1:1 )' },
    { ratio: 1152 / 896, label: '1152x896 ( 9:7 )' },
    { ratio: 896 / 1152, label: '896x1152 ( 7:9 )' },
    { ratio: 1216 / 832, label: '1216x832 ( 3:2 )' },
    { ratio: 832 / 1216, label: '832x1216 ( 2:3 )' },
    { ratio: 1344 / 768, label: '1344x768 ( 16:9 )' },
    { ratio: 768 / 1344, label: '768x1344 ( 9:16 )' },
    { ratio: 1536 / 640, label: '1536x640 ( 21:9 )' },
    { ratio: 640 / 1536, label: '640x1536 ( 9:21 )' }
];

const ANIME_CHAR_REGEX = /\b(anime|manga|mangá|chibi|waifu|husbando|vtuber|vocaloid|hatsune miku|miku|furina|hu tao|raiden|nahida|zhongli|clorinde|arlecchino|columbina|sandrone|dottore|capitano|pantalone|pulcinella|pierro|tartaglia|childe|scaramouche|wanderer|lyney|lynette|navia|neuvillette|wriothesley|mavuika|xilonen|citlali|kinich|mualani|chasca|ororon|shenhe|yelan|nilou|alhaitham|kaeya|diluc|venti|xiao|ganyu|keqing|ayaka|kazuha|yoimiya|yae miko|klee|dehya|cyno|tighnari|firefly|kafka|acheron|sparkle|robin|sunday|blade|jingliu|dan heng|march 7th|seele|bronya|ellen|miyabi|zhu yuan|anby|nicole|burnice|genshin|honkai|star rail|zenless|naruto|sasuke|sakura|kakashi|itachi|madara|obito|goku|vegeta|gohan|gojo|sukuna|yuji|megumi|jujutsu|kaisen|luffy|zoro|nami|sanji|rem|ram|emilia|subaru|asuka|rei|shinji|power|makima|denji|frieren|fern|violet evergarden|nezuko|tanjiro|zenitsu|shinobu|rengoku|giyu|mitsuri|yor|anya|saber|artoria|zero two|ichigo|rias|gremory|akeno|koneko|high school dxd|levi|mikasa|eren|albedo|ainz|rimuru|saitama|genos|2b|nier|pikachu|eevee|sonic|mario|luigi|zelda|link|kirby|hololive|nijisanji|gawr gura|touhou|reimu|marisa|bocchi|neko girl|catgirl|kitsune|cel shading|danbooru|pixiv|illustrious|animagine|personagem|desenho animado|estilo anime|fanart)\b/i;

const geminiKeyCooldowns = new Map();

function clampDimension(value, fallback = 1024) {
    const num = Number(value) || fallback;
    const clamped = Math.max(512, Math.min(1280, num));
    return Math.round(clamped / 64) * 64;
}

function buildFinalNegative(negativePrompt, bypassSafety = false) {
    const parts = [];
    const userNeg = String(negativePrompt || '').trim();
    if (userNeg) parts.push(userNeg);
    const tokens = new Set(userNeg.toLowerCase().split(',').map(t => t.trim()).filter(Boolean));
    const extras = bypassSafety ? QUALITY_NEGATIVE_BASE : `${SAFETY_NEGATIVE_BASE}, ${QUALITY_NEGATIVE_BASE}`;
    for (const token of extras.split(',').map(t => t.trim()).filter(Boolean)) {
        if (!tokens.has(token)) {
            parts.push(token);
            tokens.add(token);
        }
    }
    return parts.join(', ');
}

function detectImageExtension(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 2048) return null;
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
    return null;
}

function getTempImagePath(ext = 'png') {
    const tempDir = path.join(__dirname, '..', 'data', 'temp_images');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    return path.join(tempDir, `gen_${Date.now()}_${Math.floor(Math.random() * 10000)}.${ext}`);
}

function saveImageBuffer(buffer) {
    const ext = detectImageExtension(buffer);
    if (!ext) throw new Error('Resposta recebida não é uma imagem válida');
    const localFilePath = getTempImagePath(ext);
    fs.writeFileSync(localFilePath, buffer);
    return localFilePath;
}

function pickAspectPreset(width, height, presets) {
    const targetRatio = width / height;
    let best = presets[0];
    let bestDiff = Infinity;
    for (const preset of presets) {
        const diff = Math.abs(preset.ratio - targetRatio);
        if (diff < bestDiff) {
            bestDiff = diff;
            best = preset;
        }
    }
    return best.label;
}

function isAnimeCharacterHeuristic(prompt) {
    return ANIME_CHAR_REGEX.test(String(prompt || ''));
}

function parseGeminiPromptJson(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const cleaned = rawText.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
        const parsed = JSON.parse(match[0]);
        const mode = parsed.mode === 'character_anime' ? 'character_anime' : 'general';
        const animePrompt = String(parsed.animePrompt || '').trim();
        const generalPrompt = String(parsed.generalPrompt || '').trim();
        if (!animePrompt && !generalPrompt) return null;
        return {
            mode,
            animePrompt: animePrompt || generalPrompt,
            generalPrompt: generalPrompt || animePrompt
        };
    } catch {
        return null;
    }
}

async function preparePromptAndMode(prompt) {
    const original = String(prompt || '').trim();
    const fallbackMode = isAnimeCharacterHeuristic(original) ? 'character_anime' : 'general';
    const keys = (config.geminiApiKeys || []).filter(Boolean);
    if (!keys.length) {
        return { mode: fallbackMode, animePrompt: original, generalPrompt: original };
    }
    const primaryModel = config.geminiModel || 'gemini-2.5-flash-lite';
    const models = [...new Set([primaryModel, config.geminiModelFallback].filter(m => m && m !== 'gemini-2.5-flash'))];
    const endpoint = config.geminiUrl || 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
    const systemInstruction = [
        'You are an AI image prompt engineer. Convert any user request into a compact valid JSON object with keys: mode, animePrompt, generalPrompt.',
        'mode must be "character_anime" if the user asks for an anime, manga, game, cartoon, VTuber character, cosplay art, or anime/illustration style; otherwise "general".',
        'Remove conversational verbs ("gera uma imagem da", "draw", "create"). Keep everything safe for work if user prompt is safe.',
        'If a specific character is requested, include their canonical name and series PLUS unmistakable visual traits (exact hair colors/style, exact eye colors separately if heterochromia, never write just "mismatched eyes", exact signature outfit, headgear, accessories).',
        'animePrompt: English Danbooru tags + scene tags (e.g. "1girl, solo, character (series), specific visual traits, scene, anime illustration, masterpiece, best quality").',
        'generalPrompt: Natural descriptive English prompt keeping the full style, subject details, lighting and camera mood.',
        'Respond ONLY with raw JSON, no markdown or explanation.'
    ].join(' ');

    const now = Date.now();
    const healthyKeys = keys.filter(k => (geminiKeyCooldowns.get(k) || 0) <= now);
    const orderedKeys = healthyKeys.length ? healthyKeys : keys;

    for (const model of models) {
        for (const apiKey of orderedKeys.slice(0, 8)) {
            try {
                const response = await axios.post(endpoint, {
                    model,
                    messages: [
                        { role: 'system', content: systemInstruction },
                        { role: 'user', content: original }
                    ],
                    temperature: 0.2,
                    max_tokens: 450
                }, {
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 5500
                });
                const content = response.data?.choices?.[0]?.message?.content;
                const parsed = parseGeminiPromptJson(content);
                if (parsed) {
                    console.log(`[ImageHandler] Prompt otimizado (${parsed.mode}): "${parsed.generalPrompt.slice(0, 120)}"`);
                    return parsed;
                }
            } catch (err) {
                const status = err.response?.status;
                if (status === 403 || status === 404) {
                    geminiKeyCooldowns.set(apiKey, Date.now() + 15 * 60000);
                } else if (status === 429) {
                    geminiKeyCooldowns.set(apiKey, Date.now() + 2 * 60000);
                } else {
                    geminiKeyCooldowns.set(apiKey, Date.now() + 60000);
                }
                console.warn(`[ImageHandler] Gemini prompt prep falhou (${model}: ${status || err.message})`);
            }
        }
    }
    return { mode: fallbackMode, animePrompt: original, generalPrompt: original };
}

function extractGradioImageUrl(result) {
    const data = result?.data;
    if (!Array.isArray(data) || !data.length) return null;
    const first = data[0];
    if (Array.isArray(first)) {
        return first[0]?.image?.url || first[0]?.url || null;
    }
    return first?.image?.url || first?.url || null;
}

async function callGradioSpace(spaceId, invokeFn) {
    const { Client } = await import('@gradio/client');
    const attempts = config.hfToken ? [{ hf_token: config.hfToken }, {}] : [{}];
    let lastError;
    for (let i = 0; i < attempts.length; i++) {
        try {
            const client = await Client.connect(spaceId, attempts[i]);
            const result = await invokeFn(client);
            const url = extractGradioImageUrl(result);
            if (!url) {
                const spaceErr = Array.isArray(result?.data)
                    ? result.data.find(item => typeof item === 'string' && /error|quota|limit/i.test(item))
                    : null;
                throw new Error(spaceErr || `${spaceId} não retornou URL de imagem`);
            }
            const imgRes = await axios.get(url, { responseType: 'arraybuffer', timeout: 45000 });
            const buffer = Buffer.from(imgRes.data);
            return { localFilePath: saveImageBuffer(buffer) };
        } catch (err) {
            lastError = err;
            const isQuota = /ZeroGPU|quota|runs limit/i.test(String(err?.message || ''));
            if (!isQuota || i === attempts.length - 1) throw err;
            console.warn(`[ImageHandler] ${spaceId} atingiu quota autenticada ZeroGPU, tentando pool anônimo...`);
        }
    }
    throw lastError;
}

async function tryAnimagine(prompts, negativePrompt, width, height, seed) {
    const aspectLabel = ANIMAGINE_PRESETS[`${width}x${height}`] || 'Custom';
    const { localFilePath } = await callGradioSpace('Asahina2K/animagine-xl-4.0', client => client.predict('/generate', {
        prompt: prompts.animePrompt,
        negative_prompt: negativePrompt,
        seed,
        custom_width: width,
        custom_height: height,
        guidance_scale: 5,
        num_inference_steps: 25,
        sampler: 'Euler a',
        aspect_ratio_selector: aspectLabel,
        style_selector: '(None)',
        use_upscaler: false,
        add_quality_tags: true
    }));
    return {
        imageUrl: null,
        localFilePath,
        actualSeed: seed,
        modelName: 'Animagine XL 4.0 (Anime/Personagens)'
    };
}

async function tryIllustrious(prompts, negativePrompt, width, height, seed) {
    const resolution = pickAspectPreset(width, height, ILLUSTRIOUS_PRESETS);
    const { localFilePath } = await callGradioSpace('Xeldia/illustrious-xl', client => client.predict('/generate', {
        prompt: prompts.animePrompt,
        negative_prompt: negativePrompt,
        resolution,
        seed,
        steps: 26,
        cfg: 5.5,
        random_seed: true,
        model_id: 'v2.0',
        sampler: 'euler_a'
    }));
    return {
        imageUrl: null,
        localFilePath,
        actualSeed: seed,
        modelName: 'Illustrious XL v2.0 (Anime/Personagens)'
    };
}

async function tryNoobAI(prompts, negativePrompt, width, height, seed) {
    const { localFilePath } = await callGradioSpace('gokaygokay/NoobAI-Animagine-T-ponynai3', client => client.predict('/generate_image', {
        model_choice: 'NoobAI-XL-v1.1',
        additional_positive_prompt: prompts.animePrompt,
        additional_negative_prompt: negativePrompt,
        height,
        width,
        num_inference_steps: 25,
        guidance_scale: 6,
        num_images_per_prompt: 1,
        use_random_seed: true,
        seed,
        sampler: 'Euler a',
        clip_skip: 2,
        use_florence2: false,
        use_medium_enhancer: false,
        use_long_enhancer: false,
        use_positive_prefix: true,
        use_positive_suffix: true,
        use_negative_prefix: true,
        use_negative_suffix: true
    }));
    return {
        imageUrl: null,
        localFilePath,
        actualSeed: seed,
        modelName: 'NoobAI-XL v1.1 (Anime)'
    };
}

async function tryZImage(prompts, _negativePrompt, width, height, seed) {
    const { localFilePath } = await callGradioSpace('mrfakename/Z-Image-Turbo', client => client.predict('/generate_image', {
        prompt: prompts.generalPrompt,
        height,
        width,
        num_inference_steps: 9,
        seed,
        randomize_seed: true
    }));
    return {
        imageUrl: null,
        localFilePath,
        actualSeed: seed,
        modelName: 'Z-Image-Turbo (HuggingFace)'
    };
}

async function tryFluxSpace(prompts, _negativePrompt, width, height, seed) {
    const { localFilePath } = await callGradioSpace('black-forest-labs/FLUX.1-schnell', client => client.predict('/infer', {
        prompt: prompts.generalPrompt,
        seed,
        randomize_seed: true,
        width,
        height,
        num_inference_steps: 4
    }));
    return {
        imageUrl: null,
        localFilePath,
        actualSeed: seed,
        modelName: 'FLUX.1-schnell (HuggingFace)'
    };
}

async function invokeCloudflareModel(accountId, token, model, prompt, width, height, seed) {
    const headers = { Authorization: `Bearer ${token}` };
    let body;
    if (model.includes('flux-2')) {
        const fd = new FormData();
        fd.append('prompt', prompt);
        fd.append('width', String(width));
        fd.append('height', String(height));
        body = fd;
    } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify({ prompt: prompt.slice(0, 2048), steps: 6 });
    }
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(45000)
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`${model} HTTP ${response.status}: ${errText.slice(0, 180)}`);
    }
    let buffer;
    if (contentType.includes('application/json')) {
        const data = await response.json();
        const b64 = data?.result?.image || data?.image;
        if (!b64) throw new Error(`${model} não retornou imagem no JSON`);
        buffer = Buffer.from(b64, 'base64');
    } else {
        buffer = Buffer.from(await response.arrayBuffer());
    }
    return {
        imageUrl: null,
        localFilePath: saveImageBuffer(buffer),
        actualSeed: seed,
        modelName: `${model.replace('@cf/black-forest-labs/', '')} (Cloudflare)`
    };
}

async function tryCloudflare(prompts, _negativePrompt, width, height, seed, options = {}) {
    const accountId = config.cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID;
    const token = config.cloudflareAiToken || process.env.CLOUDFLARE_AI_TOKEN;
    if (!accountId || !token) {
        throw new Error('CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_AI_TOKEN não configurado');
    }
    const models = options.mode === 'character_anime'
        ? ['@cf/black-forest-labs/flux-2-klein-4b', '@cf/black-forest-labs/flux-1-schnell']
        : ['@cf/black-forest-labs/flux-1-schnell', '@cf/black-forest-labs/flux-2-klein-4b'];
    let lastError;
    for (const model of models) {
        try {
            return await invokeCloudflareModel(accountId, token, model, prompts.generalPrompt, width, height, seed);
        } catch (err) {
            lastError = err;
            if (/daily free allocation|code":4006|401|403/i.test(String(err.message))) throw err;
        }
    }
    throw lastError;
}

function scaleHordeDimensions(width, height, maxSide = 768) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const w = Math.max(512, Math.round((width * scale) / 64) * 64);
    const h = Math.max(512, Math.round((height * scale) / 64) * 64);
    return { w, h };
}

async function tryStableHorde(prompts, negativePrompt, width, height, seed, options = {}) {
    const apiKey = config.hordeImageApiKey || '0000000000';
    const isAnime = options.mode === 'character_anime';
    const activePrompt = isAnime ? prompts.animePrompt : prompts.generalPrompt;
    const fullPrompt = negativePrompt ? `${activePrompt} ### ${negativePrompt}` : activePrompt;
    const models = isAnime
        ? ['Nova Anime XL', 'Animagine XL', 'MeinaMix', 'Counterfeit', 'Anything v5']
        : ['Z-Image-Turbo', 'Flux.1-Schnell fp8 (Compact)', 'Dreamshaper', 'Deliberate 3.0', 'AlbedoBase XL (SDXL)'];
    const initialSize = apiKey === '0000000000' ? scaleHordeDimensions(width, height, 768) : { w: width, h: height };
    const sizePlans = [
        { ...initialSize, steps: apiKey === '0000000000' ? 18 : 22 },
        { w: 512, h: 512, steps: 16 }
    ];
    let jobId = null;
    for (let i = 0; i < sizePlans.length; i++) {
        const plan = sizePlans[i];
        try {
            const submitRes = await axios.post('https://stablehorde.net/api/v2/generate/async', {
                prompt: fullPrompt,
                params: {
                    sampler_name: 'k_euler_a',
                    cfg_scale: 7,
                    width: plan.w,
                    height: plan.h,
                    steps: plan.steps,
                    n: 1
                },
                nsfw: Boolean(options.bypassSafety),
                censor_nsfw: !options.bypassSafety,
                trusted_workers: false,
                models
            }, {
                headers: {
                    apikey: apiKey,
                    'Client-Agent': 'HikariBot:3.0:Guilhermy',
                    'User-Agent': 'Mozilla/5.0',
                    'Content-Type': 'application/json'
                },
                timeout: 15000
            });
            jobId = submitRes.data?.id;
            break;
        } catch (err) {
            const isKudos = err.response?.status === 403 && /KudosUpfront|kudos/i.test(JSON.stringify(err.response?.data || ''));
            if (!isKudos || i === sizePlans.length - 1) throw err;
        }
    }
    if (!jobId) throw new Error('Stable Horde não retornou ID do job');
    const maxWaitMs = options.explicitProvider ? 120000 : 60000;
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 3500));
        const statusRes = await axios.get(`https://stablehorde.net/api/v2/generate/status/${jobId}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            timeout: 10000
        });
        const st = statusRes.data;
        if (st?.faulted) throw new Error('Job falhou no Stable Horde');
        if (st?.done && st.generations?.[0]?.img) {
            const gen = st.generations[0];
            const imgRes = await axios.get(gen.img, { responseType: 'arraybuffer', timeout: 30000 });
            const buffer = Buffer.from(imgRes.data);
            return {
                imageUrl: null,
                localFilePath: saveImageBuffer(buffer),
                actualSeed: Number(gen.seed) || seed,
                modelName: `${gen.model || models[0]} (Stable Horde)`
            };
        }
        if (!options.explicitProvider && st?.waiting > 0 && st?.processing === 0 && st?.wait_time > 180 && st?.queue_position > 150) {
            try { await axios.delete(`https://stablehorde.net/api/v2/generate/status/${jobId}`, { headers: { apikey: apiKey, 'User-Agent': 'Mozilla/5.0' }, timeout: 5000 }); } catch (_) {}
            throw new Error(`Fila congestionada (${st.queue_position} na frente, ~${st.wait_time}s)`);
        }
    }
    throw new Error('Timeout aguardando geração no Stable Horde');
}

async function tryPollinations(prompts, negativePrompt, width, height, seed, options = {}) {
    const primaryModel = options.mode === 'character_anime' ? 'flux-anime' : 'flux';
    const modelsToTry = primaryModel === 'flux-anime' ? ['flux-anime', 'flux'] : ['flux'];
    const apiKey = config.pollinationsApiKey || process.env.POLLINATIONS_API_KEY;
    const query = encodeURIComponent(prompts.generalPrompt);
    const negQuery = negativePrompt ? `&negative=${encodeURIComponent(negativePrompt)}` : '';
    const urls = [];
    for (const model of modelsToTry) {
        if (apiKey) {
            urls.push({
                url: `https://gen.pollinations.ai/image/${query}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=${model}${negQuery}`,
                headers: { Authorization: `Bearer ${apiKey}` },
                label: `Pollinations (${model})`
            });
        }
        urls.push({
            url: `https://image.pollinations.ai/prompt/${query}?width=${width}&height=${height}&seed=${seed}&nologo=true&model=${model}&safe=${!options.bypassSafety}${negQuery}`,
            headers: { 'User-Agent': 'Mozilla/5.0' },
            label: `Pollinations (${model})`
        });
    }
    let lastError;
    for (let i = 0; i < urls.length; i++) {
        const candidate = urls[i];
        try {
            const res = await axios.get(candidate.url, {
                headers: candidate.headers,
                responseType: 'arraybuffer',
                timeout: 45000
            });
            const buffer = Buffer.from(res.data);
            return {
                imageUrl: null,
                localFilePath: saveImageBuffer(buffer),
                actualSeed: seed,
                modelName: candidate.label
            };
        } catch (err) {
            lastError = err;
            if ([502, 503, 504].includes(err.response?.status) && i < urls.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 1800));
            }
        }
    }
    throw lastError;
}

const PROVIDERS = {
    animagine: { name: 'Animagine XL 4.0', fn: tryAnimagine },
    cloudflare: { name: 'Cloudflare Workers AI', fn: tryCloudflare },
    zimage: { name: 'Z-Image-Turbo', fn: tryZImage },
    illustrious: { name: 'Illustrious XL', fn: tryIllustrious },
    flux: { name: 'FLUX.1-schnell (HF)', fn: tryFluxSpace },
    noobai: { name: 'NoobAI-XL v1.1', fn: tryNoobAI },
    stablehorde: { name: 'Stable Horde', fn: tryStableHorde },
    pollinations: { name: 'Pollinations', fn: tryPollinations }
};

async function generateImage(prompt, negativePrompt = '', width = 1024, height = 1024, options = {}) {
    const startTime = Date.now();
    const cleanWidth = clampDimension(width, 1024);
    const cleanHeight = clampDimension(height, 1024);
    const provider = String(options.provider || 'auto').toLowerCase();
    const bypassSafety = Boolean(options.bypassSafety);
    const finalNegative = buildFinalNegative(negativePrompt, bypassSafety);
    const prompts = await preparePromptAndMode(prompt);
    const randomSeed = Math.floor(Math.random() * 2147483647);

    const autoOrder = prompts.mode === 'character_anime'
        ? ['animagine', 'cloudflare', 'zimage', 'illustrious', 'flux', 'noobai', 'stablehorde', 'pollinations']
        : ['cloudflare', 'zimage', 'flux', 'animagine', 'illustrious', 'noobai', 'stablehorde', 'pollinations'];

    const explicitProvider = provider !== 'auto' && Boolean(PROVIDERS[provider]);
    const providerIds = explicitProvider ? [provider] : autoOrder;

    console.log(`[ImageHandler] Gerando [${prompts.mode}]: "${prompts.generalPrompt.slice(0, 120)}" | ${cleanWidth}x${cleanHeight} | Ordem: ${providerIds.join(' -> ')}`);

    for (let i = 0; i < providerIds.length; i++) {
        const id = providerIds[i];
        const entry = PROVIDERS[id];
        if (!entry) continue;
        try {
            const result = await entry.fn(prompts, finalNegative, cleanWidth, cleanHeight, randomSeed, {
                mode: prompts.mode,
                bypassSafety,
                explicitProvider
            });
            if (result) {
                const durationMs = Date.now() - startTime;
                const providerIndex = i + 1;
                const providerTotal = providerIds.length;
                const modelName = result.modelName || entry.name;
                const modelDisplay = `${providerIndex}/${providerTotal} ${modelName}`;
                console.log(`[ImageHandler] Sucesso via ${entry.name} (${modelDisplay}) em ${durationMs}ms | Seed: ${result.actualSeed} | Arquivo: ${result.localFilePath}`);
                const telemetryLogger = require('../utils/telemetryLogger');
                telemetryLogger.image({
                    model: modelDisplay,
                    provider: entry.name,
                    width: cleanWidth,
                    height: cleanHeight,
                    durationMs,
                    status: '200 OK'
                });
                return {
                    ...result,
                    providerIndex,
                    providerTotal,
                    modelDisplay,
                    mode: prompts.mode,
                    enhancedPrompt: prompts.mode === 'character_anime' ? prompts.animePrompt : prompts.generalPrompt
                };
            }
        } catch (err) {
            console.warn(`[ImageHandler] ${entry.name} falhou: ${err.message}`);
        }
    }

    console.error(`[ImageHandler] CRITICAL: Todos os provedores falharam (${providerIds.join(', ')}).`);
    const telemetryLogger = require('../utils/telemetryLogger');
    telemetryLogger.error({
        category: 'IMAGE',
        message: `Falha na geração de imagem (${cleanWidth}x${cleanHeight}) após tentar provedores`
    });
    return null;
}

function formatImageModelLabel(imageData) {
    const modelName = imageData?.modelName || 'Desconhecido';
    if (imageData?.providerIndex && imageData?.providerTotal) {
        return `${imageData.providerIndex}/${imageData.providerTotal} ${modelName}`;
    }
    return imageData?.modelDisplay || modelName;
}

module.exports = { generateImage, formatImageModelLabel };
