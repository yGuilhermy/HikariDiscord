const privateHeading = /^\s*(?:#{1,6}\s*|>\s*)?(?:\*{1,2}|__)?(?:thinking(?: process)?|thought|analysis|reasoning|internal monologue|chain of thought|pensamento(?: interno)?|racioc[ií]nio(?: interno)?|an[aá]lise interna|planejamento interno)(?:\*{1,2}|__)?[ \t]*(?::(?:\*{1,2}|__)?|\n|$)/im;
const finalHeading = /^\s*(?:#{1,6}\s*)?(?:\*{1,2}|__)?(?:final answer|final response|resposta final)(?:\*{1,2}|__)?[ \t]*:(?:\*{1,2}|__)?[ \t]*/im;

const modelContext = /(?:^\s*(?:user'?s|s) asking\b|\b(?:the user (?:is asking|wants|asked|requested|(?:also )?mentioned)|(?:o usu[aá]rio|a pessoa) (?:quer|pediu|perguntou|mencionou)|(?:in|no) (?:the |seu )?prompt)\b)/i;
const internalDecision = /\b(?:(?:i (?:should|must|need to)|the (?:model|assistant) (?:should|must|needs to)) (?:ask|explain|tell|respond|answer|use|call|provide|follow)|(?:devo|preciso) (?:explicar|dizer|responder|usar|chamar|seguir)|(?:the (?:\x60?[\w.]+\x60? )?tool|a ferramenta) (?:seems appropriate|is appropriate|can be used|requires|mais adequada)|a resposta deve ser)\b/i;

function stripPrivateReasoning(value) {
    if (typeof value !== 'string') return '';
    let text = value
        .replace(/<(think|thinking|analysis|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/<(?:think|thinking|analysis|reasoning)\b[^>]*>[\s\S]*$/gi, '')
        .replace(/^[\s\S]*<\/(?:think|thinking|analysis|reasoning)\s*>/i, '')
        .replace(/\x60{3}(?:thinking|analysis|reasoning|think)\b[^\n]*\n[\s\S]*?(?:\x60{3}|$)/gi, '');

    const analysisChannel = /\[start\]assistant\[channel\]analysis\[message\]|<\|(?:im_start|start)\|>assistant(?:<\|channel\|>|\s+)analysis<\|message\|>/i.exec(text);
    if (analysisChannel) {
        const tail = text.slice(analysisChannel.index);
        const final = /(?:\[start\]assistant\[channel\]final\[message\]|<\|(?:im_start|start)\|>assistant(?:<\|channel\|>|\s+)final<\|message\|>)([\s\S]*?)(?:\[end\]|<\|(?:im_end|end)\|>|$)/i.exec(tail);
        text = text.slice(0, analysisChannel.index) + (final?.[1] || '');
    }

    const privateBlock = privateHeading.exec(text);
    if (privateBlock) {
        const tail = text.slice(privateBlock.index);
        const final = finalHeading.exec(tail);
        text = text.slice(0, privateBlock.index) + (final ? tail.slice(final.index + final[0].length) : '');
    }

    if (modelContext.test(text) && internalDecision.test(text)) return '';
    return text.trim();
}

module.exports = { stripPrivateReasoning };
