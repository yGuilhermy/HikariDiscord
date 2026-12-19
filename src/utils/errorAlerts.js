const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const axios = require('axios');
const {collectError} = require('./errorDetails');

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
    'console.error': 'Erro registrado pelo console',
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

function describeError({ area, operation, eventName, error, args, status, fallbackStack }, now, token) {
    const {frames, ...details} = collectError({error,args,fallbackStack,root:PROJECT_ROOT,secrets:token ? [token] : []});
    const {code} = details;
    const candidateStatus = Number(status ?? details.http);
    const http = Number.isInteger(candidateStatus) && candidateStatus >= 100 && candidateStatus <= 599 ? candidateStatus : undefined;
    const action = operations[operation] || 'Execução da operação';
    const name = eventNames.has(eventName) ? eventName : '';
    return {
        id:randomUUID(),
        at:new Date(now).toISOString(),
        level:'error',
        area,
        operation:name ? action + ' · ' + name : action,
        ...details,
        http,
        reason:(Object.hasOwn(reasons,code) && reasons[code]) || (http ? 'O serviço remoto retornou HTTP '+http+'.' : undefined),
        origin:details.origin || 'Origem indisponível',
        stack:frames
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
    const field = (name,value,inline = false) => value ? {name,value:value.length > 500 ? value.slice(0,499)+'…' : value,inline} : null;
    const fields = [
        field('Componente',record.area,true),
        field('Tipo',[record.type,record.code,record.http && 'HTTP '+record.http].filter(Boolean).join(' · '),true),
        field('Operação',record.operation),
        field('Mensagem',record.message || record.reason || 'Sem mensagem registrada.'),
        field('Contexto',record.context || (record.message ? record.reason : undefined)),
        field('Serviço',[record.method,record.host].filter(Boolean).join(' '),true),
        field('Resposta do serviço',[record.remoteCode,record.remoteMessage].filter(Boolean).join(' · ')),
        field('Causa',[record.cause?.code,record.cause?.message || record.errors?.[0]?.message].filter(Boolean).join(' · ')),
        field('Origem',record.origin),
        field('Rastro de execução',record.stack?.slice(0,6).join('\n'))
    ].filter(Boolean);
    return {
        ...(owner ? {content:'<@'+owner+'>'} : {}),
        allowed_mentions:{parse:[],users:owner ? [owner] : []},
        embeds:[{
            title:test ? 'Teste de alerta · Hikari Discord' : 'Erro registrado · Hikari Discord',
            description:test ? 'Validação do canal de erros. Os dados abaixo são fictícios.' : 'Falha registrada na instância Discord.',
            color:test ? 0x5865f2 : 0xe25353,
            fields,
            timestamp:record.at,
            footer:{text:'Incidente '+record.id+' · logs/log-err-*.log'}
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
        const record = describeError(input,time,token);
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
