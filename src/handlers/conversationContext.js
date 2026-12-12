const cleanTopic = value => String(value || '').replace(/^\s*(?:<@!?\d+>|hikari\b)[,:\s]*/iu, '').trim();
const noTopic = /^(?:isso|isto|aquilo|a[ií]|sobre|pesquise|pesquisa|pesquisar|por favor|na web|na internet|no google|query|consulta|termo|search)[.!?\s]*$/iu;
const clipped = value => cleanTopic(value).slice(0, 400);

function searchRequest(text, context = {}) {
    const request = cleanTopic(text);
    const directive = request.match(/^(?:(?:por favor|pode|poderia)[,\s]+)?(?:(?:fa[çc]a|faz|fazer)\s+(?:uma\s+)?(?:pesquisa|busca)|pesquis(?:a+|e|ar)|busc(?:a|ar)|busque|procure|procura|google|mcp\s+(?:de\s+)?(?:pesquisa|search_web|web))(?=$|[\s,:.!?])[,\s:!.?]*(.*)$/iu);
    const marketplacePrice = /\b(?:quanto (?:custa|t[aá]|est[aá])|pre[çc]o|valor)\b.*\b(?:nintendo(?:\s+eshop)?|eshop|playstation\s+store|xbox\s+store|epic\s+games)\b/iu.test(request);
    if (!directive && !marketplacePrice) return null;
    if (marketplacePrice && !directive) return { query: clipped(request) };
    const subject = clipped(directive[1].replace(/^(?:(?:na web|na internet|no google)\b[\s,:]*)?(?:(?:sobre|por|pra|para|de)\b[\s,:]*)?/iu, ''));
    const reference = clipped(context.referenceTopic);
    const previous = clipped(context.previousTopic);
    const related = !subject || noTopic.test(subject) || /^(?:e\b|sobre\b|isso\b|isto\b)/iu.test(subject);
    const antecedent = [reference, previous].find(topic => topic && !noTopic.test(topic));
    if (related && antecedent) {
        return { query: clipped(antecedent + (subject && !noTopic.test(subject) ? ' ' + subject.replace(/^e\s+/iu, '') : '')) };
    }
    return { query: subject && !noTopic.test(subject) && !related ? subject : null };
}

const promiseAction = /\b(?:(?:vou|irei|deixa eu)\s+(?:checar|consultar|pesquisar|procurar|buscar|verificar|converter|calcular|baixar|gerar|criar|anotar|salvar|guardar|registrar|abrir|mandar|enviar)|(?:j[aá]|agora)\s+(?:checo|consulto|pesquiso|procuro|busco|verifico|converto|calculo|baixo|gero|crio|anoto|salvo|guardo|registro|abro|mando|envio)|(?:estou|t[oô])\s+(?:pesquisando|buscando|consultando|convertendo|baixando|gerando)|aguarde enquanto)\b/iu;

function isActionPromise(value) {
    if (typeof value !== 'string') return false;
    const text = value.replace(/^\s*-# .*$/gm, '').trim();
    const match = promiseAction.exec(text);
    if (!match || match.index > 130) return false;
    const prefix = text.slice(0, match.index);
    if (/\b(?:encontrei|achei|consultei|converti|resultado|pre[çc]o|cust[ao])\b|https?:\/\/|(?:R\$|€|US\$)\s*\d/iu.test(prefix)) return false;
    if (/(?:\bn[aã]o|\bnunca)\s*$/iu.test(prefix)) return false;
    return !/(?:https?:\/\/|(?:R\$|€|US\$)\s*\d|\b(?:encontrei|achei|consultei|converti)\b)/iu.test(text.slice(match.index + match[0].length));
}

function profileRequest(value) {
    const text = cleanTopic(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (/^(?:doq|do que|de que|o que)\s+eu gosto\b|\b(?:meus?|minhas?)\s+(?:gostos?|preferencias?|[^.!?]{0,26}favorit[oa]s?)\b|\bo que (?:voce )?sabe sobre mim\b/u.test(text)) return 'personal';
    if (/\b(?:quem (?:e|foi) (?:o )?(?:seu )?criador|quem te criou|(?:sobre|gosta) (?:o |do |seu |dos )?(?:seu )?criadore?s?|(?:gostos?|preferencias?) (?:do|dos) criadore?s?)\b/u.test(text)) return 'creator';
    if (/^(?:quem e voce|como voce (?:e|se parece)|quem e a hikari)\b|\b(?:sua aparencia|sua personalidade|do que voce gosta|me fale sobre voce)\b/u.test(text)) return 'hikari';
    return null;
}

function usableToolReply(value) {
    let cleaned = String(value || '').replace(/^\s*-# .*$/gm, '').trim();
    if (/^\{/.test(cleaned)) {
        try {
            const parsed = JSON.parse(cleaned);
            if (!parsed.tool || parsed.tool === 'generate_reply') {
                const text = parsed.args?.content ?? parsed.content ?? parsed.text ?? parsed.reply ?? parsed.resposta;
                cleaned = typeof text === 'string' ? text.trim() : '';
            }
        } catch { return ''; }
    }
    if (!cleaned || /⚠️ SYSTEM ERROR|limites de processamento atingidos|default_api\.|tool_code|^\s*\{|^\s*```/iu.test(cleaned)) return '';
    if (isActionPromise(cleaned)) return '';
    if (/^\s*(?:(?:blz|ok|certo|beleza)[,.!\s]*)?(?:(?:t[oô]|estou)\s+pesquisando|vou\s+(?:pesquisar|buscar|verificar))\b[^.!?]*[.!?]*$/iu.test(cleaned)) return '';
    return (cleaned.match(/[\p{L}\p{N}]+/gu) || []).length >= 2 ? cleaned : '';
}

function limitMentions(content, allowedIds) {
    if (typeof content !== 'string') return content;
    const allowed = new Set(allowedIds.filter(Boolean));
    return content.replace(/<@!?(\d+)>/g, (mention, id) => allowed.has(id) ? mention : '@usuário')
        .replace(/<@&(\d+)>/g, '@cargo');
}

function stripHallucinatedFooters(value) {
    return String(value || '').replace(/^\s*-#\s*⚙️.*$/gm, '').trim();
}

function isImageRequestPrompt(value) {
    const text = cleanTopic(value);
    return /\b(?:ger[ae]|gerar|cri[ae]|criar|desenh[ae]|desenhar|faz|fazer|fa[çc]a)\b.{0,40}\b(?:imagem|imagens|foto|fotos|arte|artes|desenho|ilustra[çc][ãa]o|cen[aá]rio|wallpaper|personagem|casal)\b|\b(?:ger[ae]|gere|desenh[ae])\s+(?:dnv|de\s+novo|novamente|mais\s+uma|outra)\b/iu.test(text);
}

function isFakeMediaClaim(value) {
    if (typeof value !== 'string') return false;
    if (/-#\s*⚙️\s*Gera[çc][ãa]o\s+de\s+imagem/iu.test(value)) return true;
    const text = stripHallucinatedFooters(value);
    return /\b(?:gerei|criei|desenhei|fiz)\s+(?:de\s+novo|novamente|outra|a\s+imagem|uma\s+imagem|pra\s+vc|pra\s+voc[êe]|para\s+voc[êe])|\b(?:t[aá]\s+aqui|aqui\s+est[aá]|segue|enviei|mandei)\b.{0,30}\b(?:imagem|arte|desenho|ilustra[çc][ãa]o)\b/iu.test(text);
}

module.exports = {
    searchRequest,
    usableToolReply,
    limitMentions,
    profileRequest,
    isActionPromise,
    stripHallucinatedFooters,
    isImageRequestPrompt,
    isFakeMediaClaim
};
