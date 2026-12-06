import { REST, Routes } from 'discord.js';
import { config } from './config.js';
import { commandDefinitions } from './commands.js';

const rest = new REST({ version: '10' }).setToken(config.token);
await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commandDefinitions });
console.log(`Registered ${commandDefinitions.length} AstroPaws slash commands in guild ${config.guildId}.`);
