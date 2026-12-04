const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const axios = require('axios');

const MAX_BYTES = 1024 * 1024;
const FILE_COUNT = 5;
const WINDOW_MS = 60000;
const MAX_ALERTS = 5;
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const FILE_NAME = index => 'log-err-' + String(index).padStart(2, '0') + '.log';
const snowflake = value => /^\d{17,20}$/.test(String(value ?? '').trim()) ? String(value).trim() : '';

const reasons = {
    EACCES: 'Permissão de acesso negada pelo sistema.',
    EPERM: 'Operação bloqueada pelo sistema.',
    ENOENT: 'Arquivo ou programa necessário não encontrado.',
    ENOSPC: 'Espaço em disco insuficiente.',
    EADDRINUSE: 'Porta já está em uso.',
    ETIMEDOUT: 'Tempo de espera esgotado.',
    ECONNABORTED: 'Conexão interrompida antes de concluir.',
    ECONNREFUSED: 'Conexão recusada pelo destino.',
    ECONNRESET: 'Conexão encerrada pelo destino.',
    ENETUNREACH: 'Rede indisponível.',
    ENOTFOUND: 'Endereço do serviço não encontrado.',
    EAI_AGAIN: 'Falha temporária para resolver o endereço.',
    EPIPE: 'Conexão ou processo terminou antes da escrita.',
    ERR_CANCELED: 'Operação cancelada.',
    ERR_INVALID_ARG_TYPE: 'Argumento de tipo inválido.',
    ERR_STREAM_PREMATURE_CLOSE: 'Fluxo de dados encerrado antes do fim.',
    TokenInvalid: 'Token do bot rejeitado pelo Discord.',
    InteractionAlreadyReplied: 'A interação do Discord já foi respondida.',
    InteractionNotReplied: 'A interação ainda não recebeu uma resposta inicial.',
    10003: 'Canal desconhecido ou removido.',
    10008: 'Mensagem desconhecida ou removida.',
    10062: 'A interação do Discord expirou ou não está mais disponível.',
    40060: 'A interação do Discord já foi confirmada.',
    50001: 'O bot não tem acesso ao recurso do Discord.',
    50007: 'O Discord não permite enviar mensagem direta ao destinatário.',
    50013: 'O bot não tem a permissão necessária no Discord.',
    50035: 'O Discord rejeitou os campos da requisição.'
};

const operations = {
    fatal: 'Inicialização ou execução',
    login: 'Login no Discord',
    'event-handler': 'Processamento de evento do Discord',
    'client-error': 'Conexão do cliente Discord',
    'unhandled-rejection': 'Tarefa assíncrona sem tratamento',
    'uncaught-exception': 'Exceção sem tratamento'
};

const eventNames = new Set([
    'ready', 'messageCreate', 'messageReactionAdd', 'messageReactionRemove',
    'interactionCreate', 'guildCreate', 'guildDelete', 'guildMemberAdd',
    'guildMemberRemove', 'voiceStateUpdate', 'presenceUpdate', 'error'
]);

const errorNames = new Set([
    'Error','TypeError','RangeError','ReferenceError','SyntaxError','AggregateError',
    'AxiosError','AbortError','DiscordAPIError','HTTPError','DiscordjsError'
]);

function findOrigins(...stacks) {
    const frames = new Set();
    for (const stack of stacks) {
        for (const line of String(stack || '').split('\n').slice(1, 16)) {
            const match = line.match(/(?:\(|\s)([^\s()]+):(\d+):(\d+)\)?$/);
            if (!match) continue;
            const relative = path.relative(PROJECT_ROOT, match[1]).replace(/\\/g, '/');
            if (!/^(?:index\.js|src\/[a-zA-Z0-9_./-]+\.[cm]?js)$/.test(relative)) continue;
            if (relative.split('/').includes('..') || /^src\/utils\/(?:errorAlerts|logPolicy|logger)\.js$/.test(relative)) continue;
            frames.add(relative + ':' + match[2] + ':' + match[3]);
            if (frames.size === 3) return [...frames];
        }
    }
    return [...frames];
}

function describeError({ area, operation, eventName, error, status, fallbackStack }, now = Date.now()) {
    const kind = errorNames.has(error?.name) ? error.name : 'Error';
    const candidateCode = String(error?.code ?? error?.cause?.code ?? '');
    const code = Object.hasOwn(reasons, candidateCode) ? candidateCode : undefined;
    const candidateStatus = Number(status ?? error?.status ?? error?.response?.status);
    const http = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599 ? candidateStatus : undefined;
    const stack = findOrigins(error?.stack, fallbackStack);
    const action = operations[operation] || 'Execução da operação';
    const name = eventNames.has(eventName) ? eventName : '';
    return {
        id:randomUUID(),
        at:new Date(now).toISOString(),
        level:'error',
        area,
        operation:name ? action + ' · ' + name : action,
        type:kind,
        ...(code ? {code} : {}),
        ...(http ? {http} : {}),
        reason:code ? reasons[code] : http ? 'O serviço remoto retornou HTTP ' + http + '.'
            : 'A operação lançou uma exceção. Use a origem abaixo para localizar a causa.',
        origin:stack[0] || 'Origem indisponível',
        stack
    };
}

function appendLocalError(directory, record, maxBytes) {
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    const current = path.join(directory, FILE_NAME(0));
    const line = JSON.stringify(record) + '\n';
    let size = 0;
    try { size = fs.statSync(current).size; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (size && size + Buffer.byteLength(line) > maxBytes) {
        for (let i = FILE_COUNT - 1; i > 0; i--) {
            const source = path.join(directory, FILE_NAME(i - 1));
            const target = path.join(directory, FILE_NAME(i));
            fs.rmSync(target,{force:true});
            try { fs.renameSync(source,target); }
            catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
    }
    const fd = fs.openSync(current, 'a', 0o600);
    try { fs.writeSync(fd, line); }
    finally { fs.closeSync(fd); }
}

function buildDiscordErrorMessage(record, ownerId, test = false) {
    const owner = snowflake(ownerId);
    const fields = [
        {name:'Componente',value:record.area,inline:true},
        {name:'Tipo',value:[record.type,record.code,record.http && 'HTTP '+record.http].filter(Boolean).join(' · '),inline:true},
        {name:'Operação',value:record.operation,inline:false},
        {name:'Origem',value:record.origin,inline:false},
        {name:'Motivo técnico',value:record.reason,inline:false}
    ];
    return {
        ...(owner ? {content:'<@'+owner+'>'} : {}),
        allowed_mentions:{parse:[],users:owner ? [owner] : []},
        embeds:[{
            title:test ? 'Teste de alerta · Hikari Discord' : 'Erro registrado · Hikari Discord',
            description:test ? 'Validação do canal de erros. Os dados abaixo são fictícios.' : 'Falha registrada na instância Discord.',
            color:test ? 0x5865f2 : 0xe25353,
            fields,
            timestamp:record.at,
            footer:{text:'Incidente '+record.id+' · log-err-00.log'}
        }]
    };
}

function sendDiscordErrorMessage({channelId, token}, body) {
    return axios.post('https://discord.com/api/v10/channels/'+channelId+'/messages',body,{
        headers:{Authorization:'Bot '+token},
        timeout:7000,
        maxRedirects:0
    });
}

function createErrorReporter({
    directory = path.join(PROJECT_ROOT,'logs'), channelId, ownerId, token,
    now = Date.now, send = sendDiscordErrorMessage, onFailure = () => {}, maxBytes = MAX_BYTES
} = {}) {
    const destination = snowflake(channelId);
    let currentWindow = -Infinity;
    let sent = 0;
    const fingerprints = new Set();
    let retryAt = 0;
    let lastLocalWarning = -Infinity;

    function capture(input) {
        const time = now();
        const record = describeError(input,time);
        try { appendLocalError(directory,record,maxBytes); }
        catch {
            if (time - lastLocalWarning >= WINDOW_MS) {
                lastLocalWarning = time;
                onFailure('Falha ao gravar o arquivo local de erros.');
            }
        }

        if (!destination || !token || time < retryAt) return;
        if (time - currentWindow >= WINDOW_MS) {
            currentWindow = time;
            sent = 0;
            fingerprints.clear();
        }
        const fingerprint = [record.area,record.operation,record.code,record.http,record.origin].join('|');
        if (sent >= MAX_ALERTS || fingerprints.has(fingerprint)) return;
        sent++;
        fingerprints.add(fingerprint);
        void Promise.resolve().then(() => send({channelId:destination,token},buildDiscordErrorMessage(record,ownerId))).catch(error => {
            const seconds = error?.response?.status === 429 ? Number(error.response?.data?.retry_after) : 0;
            retryAt = Math.max(retryAt, now() + Math.max(WINDOW_MS, Number.isFinite(seconds) ? seconds*1000 : 0));
            onFailure('Falha ao enviar alerta ao Discord. O registro local continua ativo.');
        });
    }

    return {capture};
}

module.exports = {createErrorReporter,buildDiscordErrorMessage,sendDiscordErrorMessage,snowflake};
