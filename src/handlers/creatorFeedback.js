const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {MessageFlags} = require('discord.js');
const config = require('../config');
const {logger} = require('../utils/logger');
const {redact} = require('../utils/logPolicy');
const {stripPrivateReasoning} = require('./privateReasoning');
const {verifyCreatorFeedback} = require('./creatorFeedbackPolicy');

const date = new Intl.DateTimeFormat('en-CA',{
    timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'
});
const categories = {bug:'Relato de erro',suggestion:'Sugestão de recurso',message:'Recado ao criador'};
const stateFile = path.resolve(__dirname,'../data/creator_feedback_state.json');

function settings() {
    const recipient = config.ownerId;
    const limit = Number(process.env.DISCORD_FEEDBACK_DAILY_LIMIT?.trim() || 3);
    return {recipient,limit,enabled:/^\d{17,20}$/.test(recipient || '') && Number.isInteger(limit) && limit > 0 && limit <= 25};
}

function reserve(file,userId,requestId,limit,now) {
    const day = date.format(now);
    const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : null;
    const entries = saved?.day === day ? saved.entries : [];
    const used = entries.filter(entry=>entry.userId === userId).length;
    if (entries.some(entry=>entry.requestId === requestId)) return {state:'duplicate',day,used};
    if (used >= limit) return {state:'limited',day,used};
    const next = {day,entries:[...entries,{userId,requestId}]};
    const temp = file + '.tmp';
    fs.writeFileSync(temp,JSON.stringify(next),{mode:0o600});
    fs.renameSync(temp,file);
    return {state:'reserved',day,used:used+1};
}

function code(error) {
    return String(error?.code || error?.status || error?.name || 'UNKNOWN').replace(/[^a-z0-9_-]/gi,'').slice(0,48);
}

function clean(value,max) {
    return redact(stripPrivateReasoning(value)).trim().slice(0,max);
}

async function notifyCreator(args,{client,userId,requestId,channelId,guildId,file = stateFile,now = Date.now,currentRequest,review} = {}) {
    const {recipient,limit,enabled} = settings();
    const startedAt = now();
    const traceId = randomUUID();
    const category = Object.hasOwn(categories,args?.category) ? args.category : undefined;
    const data = {traceId,category,userId,requestId,channelId,guildId,recipient,limit};
    const log = (phase,details) => logger.event('AI','creator-feedback-'+phase,{
        ...data,...details,elapsedMs:now()-startedAt
    });
    log('requested');
    const replies = {
        confirmed:clean(args?.replySuccess,450),
        failed:clean(args?.replyFailure,450),
        limited:clean(args?.replyLimited,450),
        unconfirmed:clean(args?.replyUnconfirmed,450)
    };
    if (Object.values(replies).some(text=>!text)) {
        log('result',{state:'rejected',code:'INVALID_REPLY_DRAFT'});
        return {error:'Nenhum recado foi enviado. Explique que não foi possível preparar a notificação e pergunte se a pessoa quer tentar novamente.'};
    }
    const verdict = await verifyCreatorFeedback(currentRequest,args,review);
    if (verdict.state !== 'authorized') {
        log('result',{state:'blocked',code:verdict.state});
        return {state:'blocked',reply:clean(verdict.reply,450) || replies.failed,
            recordReply:sent=>log('reply',{state:sent?.id ? 'confirmed' : 'unconfirmed',replyId:sent?.id})};
    }
    let state = 'failed';
    let failureCode = 'UNAVAILABLE';
    let messageId;
    const text = clean(args?.message,1400);
    try {
        if (!category || !text) failureCode = 'INVALID_REPORT';
        else if (enabled && client?.users?.send && /^\d{17,20}$/.test(userId || '') && requestId) {
            const quota = reserve(file,userId,requestId,limit,startedAt);
            data.day = quota.day;
            data.usedToday = quota.used;
            state = quota.state;
            if (state === 'reserved') {
                log('reserved');
                const sent = await client.users.send(recipient,{
                    content:categories[category] + ' · ' + traceId + '\n\n' + text,
                    allowedMentions:{parse:[]},
                    flags:MessageFlags.SuppressEmbeds
                });
                messageId = sent?.id;
                state = messageId ? 'confirmed' : 'unconfirmed';
                failureCode = messageId ? undefined : 'NO_MESSAGE_ID';
            } else failureCode = state === 'limited' ? 'DAILY_LIMIT' : 'DUPLICATE';
        }
    } catch (error) {
        failureCode = code(error);
        state = Number.isInteger(error?.status) && error.status < 500 ? 'failed' :
            state === 'reserved' ? 'unconfirmed' : 'failed';
    }
    log('result',{state,code:failureCode,messageId});
    const reply = state === 'duplicate' ? '' : replies[state] || replies.failed;
    return {reply,state,recordReply:sent=>log('reply',{state:sent?.id ? 'confirmed' : 'unconfirmed',replyId:sent?.id})};
}

module.exports = {settings,notifyCreator};
