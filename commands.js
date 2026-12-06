import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';

export const commandDefinitions = [
  new SlashCommandBuilder()
  .setName('submit')
  .setDescription('Submit an Astrocade game to the showcase')
  .addStringOption(option =>
    option
      .setName('link')
      .setDescription('Your Astrocade game link')
      .setRequired(true)
  )
  .addStringOption(option =>
    option
      .setName('title')
      .setDescription('Name of your game')
      .setRequired(true)
      .setMaxLength(100)
  )
  .addStringOption(option =>
    option
      .setName('description')
      .setDescription('Short description (optional)')
      .setRequired(false)
      .setMaxLength(900)
  ),
  new SlashCommandBuilder().setName('games').setDescription('Show the latest Astrocade game submissions'),
  new SlashCommandBuilder().setName('mygames').setDescription('Show the games you have submitted'),
  new SlashCommandBuilder().setName('leaderboard').setDescription('Show this week’s Hall of Fame leaderboard'),
  new SlashCommandBuilder().setName('halloffame').setDescription('Feature a submitted game in the Hall of Fame')
    .addSubcommand(s => s.setName('add').setDescription('Feature an existing submission by its Astrocade link')
      .addStringOption(o => o.setName('link').setDescription('Astrocade game link').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Show featured games')),
  new SlashCommandBuilder().setName('verificationpanel').setDescription('Post the server verification button').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('createverify').setDescription('Create missing community roles and post the verification panel').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('createroles').setDescription('Create any missing AstroPaws community roles').setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),
  new SlashCommandBuilder().setName('publish-guides').setDescription('Post the game submission guide').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('setup').setDescription('Check AstroPaws channel and role configuration').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('ping').setDescription('Check whether AstroPaws is online'),
  new SlashCommandBuilder().setName('help').setDescription('Show AstroPaws commands')
].map(command => command.toJSON());
