const path = require('node:path');
const {redact} = require('./logPolicy');

const projectLogger = /^src\/utils\/(?:errorAlerts|errorReporter|errorDetails|logPolicy|logger)\.js$/;

function clean(value, limit = 4000, root = '') {
    if (!['string','number','boolean'].includes(typeof value)) return undefined;
    let text = redact(String(value))
        .replace(/https?:\/\/[^\s<>"'`]+/gi, '[URL OCULTA]')
        .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[IDENTIFICADOR OCULTO]')
        .replace(/\b\d+(?::\d+)?@(?:lid|g\.us|s\.whatsapp\.net)\b/gi, '[IDENTIFICADOR OCULTO]')
        .replace(/(?<![\w.])\+?\d{10,}(?![\w.])/g, '[IDENTIFICADOR OCULTO]')
        .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
        .trim();
    if (root) text = text.split(root + path.sep).join('');
    return text.length > limit ? text.slice(0,limit-1)+'…' : text || undefined;
}

function framesFrom(stack, root) {
    if (typeof stack !== 'string') return [];
    return stack.split('\n').flatMap(line => {
        if (!/^\s+at\s/.test(line)) return [];
        const match = line.trim().replace(/^at\s+/,'').match(/^(.*):(\d+):(\d+)\)?$/);
        if (!match) return [];
        const filename = match[1].replace(/^.*\(/,'').replace(/^async\s+/,'');
        const relative = filename.startsWith('node:') ? filename : path.relative(root,filename).replaceAll('\\','/');
        if (projectLogger.test(relative) || !/^(?:index\.js|src\/[\w./ -]+\.[cm]?js|node_modules\/[\w@./ -]+\.[cm]?js|node:internal\/[\w/.-]+)$/.test(relative)) return [];
        if (relative.split('/').includes('..')) return [];
        return [relative+':'+match[2]+':'+match[3]];
    }).slice(0,24);
}

function requestHost(error) {
    try {
        const host = new URL(error.config?.url,error.config?.baseURL).hostname;
        return /^[a-z0-9.-]{1,253}$/i.test(host) ? host : undefined;
    } catch {
        return undefined;
    }
}

function describe(error, root, depth, seen, secrets) {
    const message = value => clean(secrets.reduce((text,secret) => text.split(secret).join('[OCULTO]'),
        ['string','number','boolean'].includes(typeof value) ? String(value) : ''),4000,root);
    if (!error || typeof error !== 'object') return {message:message(error)};
    if (seen.has(error) || seen.size >= 16 || depth >= 4) return {message:'Detalhes adicionais limitados.'};
    seen.add(error);
    const response = error.response?.data;
    const remoteError = response?.error ?? (Array.isArray(response) ? response[0]?.error : undefined)
        ?? error.rawError ?? error.output?.payload;
    const rawStatus = error.response?.status ?? error.status ?? error.statusCode ?? error.output?.statusCode;
    const http = Number(rawStatus);
    const method = String(error.config?.method ?? error.method ?? '').toUpperCase();
    return {
        type:clean(error.name,80),
        code:clean(error.code ?? remoteError?.code,80),
        http:Number.isInteger(http) && http >= 100 && http <= 599 ? http : undefined,
        message:message(error.message),
        remoteMessage:message(remoteError?.message ?? response?.message ?? (typeof remoteError === 'string' ? remoteError : undefined)),
        remoteCode:clean(remoteError?.code ?? remoteError?.status,80),
        host:requestHost(error),
        method:/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/.test(method) ? method : undefined,
        syscall:clean(error.syscall,80),
        errno:clean(error.errno,80),
        stack:framesFrom(error.stack,root),
        cause:error.cause !== undefined ? describe(error.cause,root,depth+1,seen,secrets) : undefined,
        errors:Array.isArray(error.errors) ? error.errors.slice(0,8).map(item=>describe(item,root,depth+1,seen,secrets)) : undefined
    };
}

function collectError({error,args = [],root,fallbackStack,secrets = []}) {
    const original = error ?? args.find(value => value && typeof value === 'object' && ('message' in value || 'stack' in value));
    const scrub = value => clean(secrets.reduce((text,secret)=>text.split(secret).join('[OCULTO]'),value),4000,root);
    const context = scrub(args.filter(value=>typeof value === 'string').join(' '));
    const details = describe(original,root,0,new Set(),secrets);
    const callers = framesFrom(fallbackStack,root);
    const frames = [...new Set([...(details.stack || []),...callers])];
    const origin = frames.find(frame=>/^(src\/|index\.js:)/.test(frame)) || frames[0];
    const {message,remoteMessage,remoteCode,host,method,syscall,errno,cause,errors} = details;
    return {
        type:details.type || 'Error',
        code:details.code || cause?.code,
        http:details.http || cause?.http,
        message:message || context,
        context:message && context && message !== context ? context : undefined,
        remoteMessage,remoteCode,host,method,syscall,errno,cause,errors,origin,frames
    };
}

module.exports = {collectError};
