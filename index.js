require('dotenv').config();
const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./src/config');
const { logger, init } = require('./src/utils/logger');
init(config.logWebhookUrl,{
    directory:config.errorLogDir,
    channelId:config.errorLogChannelId,
    ownerId:config.ownerId,
    token:config.discordToken
});

const { startActivityUpdater } = require('./src/utils/activity');
const { setDiscordClient } = require('./src/handlers/llmHandler');

process.on('unhandledRejection', (reason) => {
    logger.event('ERROR', 'unhandled-rejection', reason);
});

process.on('uncaughtException', (err) => {
    logger.event('ERROR', 'uncaught-exception', err);
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessageReactions,
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User, Partials.Reaction],
});

setDiscordClient(client);
client.on('error', error => logger.event('ERROR','client-error',error));

const eventsPath = path.join(__dirname, 'src/events');
const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));

for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    const event = require(filePath);
    const execute = async (...args) => {
        try { await event.execute(...args, client); }
        catch (error) { logger.event('ERROR','event-handler',error,undefined,event.name); }
    };
    if (event.once) {
        client.once(event.name, execute);
    } else {
        client.on(event.name, execute);
    }
}

startActivityUpdater(client);

client.login(config.discordToken).catch(err => {
    logger.event('ERROR', 'login', err);
});