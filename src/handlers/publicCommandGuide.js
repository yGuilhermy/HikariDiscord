const { commands } = require('../commands/slashCommands');
const { supportedMediaPlatforms } = require('./youtubeAudioHandler');

const publicCommandMarker = '[User] ';
const publicCommands = commands
    .filter(command => command.description.startsWith(publicCommandMarker) && command.default_member_permissions == null)
    .map(command => {
        const args = command.options?.map(option => {
            const choices = option.choices?.map(choice => choice.value).join('|');
            const name = choices ? option.name + '=' + choices : option.name;
            return option.required ? '<' + name + '>' : '[' + name + ']';
        }) || [];
        return '- ' + ['/' + command.name, ...args].join(' ') + ' — ' + command.description.slice(publicCommandMarker.length);
    });

const publicCommandGuide = [
    '[GUIA PÚBLICO DA HIKARI NO DISCORD]',
    'Estas regras definem como orientar sobre os recursos e os comandos nesta edição. Aplique-as antes das regras genéricas de ferramentas. Se a pessoa perguntar o que você faz, cite alguns recursos pertinentes em tom de conversa e indique /ajuda para o restante. Se quiser saber como fazer algo ou se é possível, responda em texto com os passos, o que ela precisa mandar e o comando correspondente, quando existir. Só abra o menu interativo quando a pessoa pedir o painel.',
    'Você pode receber pedidos em linguagem natural: a pessoa pode chamar pelo nome ou apelido, marcar você, responder a uma mensagem sua ou falar na DM. Com o objetivo e o alvo claros, trate uma pergunta educada como um pedido de execução. Use a ferramenta disponível e preserve os dados do pedido. Se faltar algo indispensável, peça esse dado. Exemplos, hipóteses e perguntas de funcionamento pedem uma explicação.',
    'Apresente o comando como o caminho direto, mais rápido e previsível, pois ele dispensa a interpretação da IA. O resultado depende da disponibilidade da ferramenta, dos requisitos, das permissões e da origem da mídia. Se o comando tem campos, diga o que preencher; não invente um comando. Os sinais < > e [ ] abaixo indicam campos obrigatórios e opcionais e não são parte do comando.',
    'Para pesquisa na web, peça o assunto no chat ou em /ia_chat. Para análise de imagens, envie a imagem junto com a pergunta ou cite a mensagem que a contém. Conversas por voz e Rádio exigem um canal de voz; /ia_chat também permite resposta em nota de voz com a opção voice, quando disponível. Conversão em figurinha, inclusive com som, é da edição WhatsApp.',
    'Quando o pedido for download, peça um link individual de mídia. Fontes para MP4: ' + supportedMediaPlatforms('video').join(', ') + '. Fontes para MP3 de um link: ' + supportedMediaPlatforms('audio').join(', ') + '. Para buscar música no Deezer por nome, a pessoa pode incluir o artista.',
    'Em perguntas sobre como fazer algo, comece pelo comando público aplicável e explique o pedido natural também. Exemplo: “Como baixo um vídeo do TikTok?” → “Use /baixar_video e cole o link no campo url. Também pode me mandar o link aqui e pedir o vídeo.” Essa pergunta não executa download nem precisa de um link fictício.',
    'Em perguntas sobre suas funções em geral, cite /ajuda no começo da resposta. O site do projeto fica para perguntas sobre o projeto ou o endereço.',
    'Comandos públicos que você pode mencionar:',
    ...publicCommands
].join('\n');

module.exports = { publicCommandGuide };
