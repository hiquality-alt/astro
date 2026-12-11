import cron from 'node-cron';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  REST,
  Routes
} from 'discord.js';
import { config } from './config.js';
import { commandDefinitions } from './commands.js';
import { db, statements, getSetting, setSetting, mondayUtcStart } from './db.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const BRAND = 0x5865f2;
const ROLE_DEFINITIONS = [
  { name: 'Verified Member', color: 0x57f287, hoist: false },
  { name: 'Astrocade Creator', color: 0x5865f2, hoist: false },
  { name: 'Game Tester', color: 0xfee75c, hoist: false },
  { name: 'Event Ping', color: 0xeb459e, hoist: false },
  { name: 'Community Helper', color: 0x9b59b6, hoist: false }
];

function isAdmin(interaction) {
  if (config.ownerId && interaction.user.id === config.ownerId) return true;
  return Boolean(interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator));
}
function channelMention(id) { return id ? `<#${id}>` : '`not configured`'; }
function cleanTitle(value) {
  return String(value || '').replace(/[\r\n\t]/g, ' ').replace(/@everyone|@here/g, '').trim().slice(0, 100);
}
function titleFromUrl(raw) {
  try {
    const parts = new URL(raw).pathname.split('/').filter(Boolean);
    const last = parts.at(-1) || '';
    const previous = parts.at(-2) || '';
    const slug = /^[0-9A-Z]{20,}$/i.test(last) ? previous : last;
    const result = decodeURIComponent(slug).replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
    return result || 'Astrocade Game';
  } catch { return 'Astrocade Game'; }
}
function validateAstrocadeUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || !['astrocade.com', 'www.astrocade.com'].includes(url.hostname.toLowerCase())) return null;
  if (url.pathname === '/' || url.pathname.length < 2) return null;
  url.hash = '';
  return url.toString();
}
function gameEmbed(game, creator) {
  const embed = new EmbedBuilder()
    .setColor(BRAND)
    .setTitle(game.title)
    .setURL(game.source_url)
    .setDescription(game.description || 'A new game from the Astrocade community!')
    .setAuthor({ name: creator.displayName || creator.username, iconURL: creator.displayAvatarURL() })
    .addFields(
      { name: '🎮 Game link', value: `[**Play ${game.title}**](${game.source_url})`, inline: true },
      { name: '⭐ Hall of Fame', value: 'Vote using the button below.', inline: true },
     { name: '👤 Creator', value: `**${cleanTitle(creator.displayName || creator.username) || creator.username}** (<@${game.creator_id}>)`, inline: false }
    )
    .setFooter({ text: 'AstroPaws • Astrocade Game Showcase' })
    .setTimestamp(new Date(game.created_at));
  return embed;
}
function gameButtons(gameUrl) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('astropaws:vote').setLabel('⭐ Vote for Hall of Fame').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setLabel('🎮 Play game').setStyle(ButtonStyle.Link).setURL(gameUrl),
    new ButtonBuilder().setCustomId('astropaws:feedback').setLabel('💬 Give feedback').setStyle(ButtonStyle.Secondary)
  );
}
function formatGameLines(games, start = 1) {
  return games.map((g, i) => `**${start + i}. [${g.title}](https://discord.com/channels/${g.guild_id}/${g.thread_id})** · [Play](<${g.source_url}>)`).join('\n');
}
async function fetchConfiguredChannel(guild, id, label) {
  if (!id) throw new Error(`${label} channel ID is missing in the environment variables.`);
  const channel = await guild.channels.fetch(id).catch(() => null);
  if (!channel) throw new Error(`I cannot access the configured ${label} channel (${id}). Check the ID and my permissions.`);
  return channel;
}
async function sendWelcome(member) {
  if (!config.channels.welcome) return;
  const channel = await member.guild.channels.fetch(config.channels.welcome).catch(() => null);
  if (!channel?.isTextBased()) return;
  await channel.send({ content: `👋 Welcome to **Hi-QUALITY fan club**, ${member}!\n\n🎮 Explore ${channelMention(config.channels.showcase)} to discover Astrocade games.\n✨ Use **/submit** to share your own game.\n💬 Say hello in ${channelMention(config.channels.general)} and have fun!` });
}
async function sendWeeklyWinner() {
  const guild = await client.guilds.fetch(config.guildId).catch(() => null);
  if (!guild || !config.channels.announcements) return;
  const winner = statements.weeklyWinner.get(config.guildId, mondayUtcStart());
  const channel = await guild.channels.fetch(config.channels.announcements).catch(() => null);
  if (!channel?.isTextBased()) return;
  if (!winner) {
    await channel.send({ content: '🏆 **Astrocade Game of the Week**\nNo votes were cast this week. Submit a game and support your favourites next week!' });
    return;
  }
  await channel.send({ embeds: [new EmbedBuilder().setColor(BRAND).setTitle('🏆 Astrocade Game of the Week')
    .setDescription(`This week's community favourite is **${winner.title}** with **${winner.votes} votes**!\n\n[Play the game](${winner.source_url}) · <#${winner.thread_id}>\n\nThanks to everyone who voted!`)] });
}

async function xApiGet(path) {
  const response = await fetch(`https://api.x.com/2/${path}`, {
    headers: {
      Authorization: `Bearer ${config.xBearerToken}`
    }
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `X API ${response.status}: ${body.detail || body.title || response.statusText}`
    );
  }

  return body;
}

async function startXAutoPost() {
  if (!config.xBearerToken) {
    console.log('X auto-post disabled: X_BEARER_TOKEN is missing.');
    return;
  }

  let busy = false;

  async function checkForXPosts() {
    if (busy) return;
    busy = true;

    try {
      let userId = getSetting('x_user_id');

      if (!userId) {
        const profile = await xApiGet(
          `users/by/username/${encodeURIComponent(config.xUsername)}`
        );

        userId = profile.data?.id;

        if (!userId) {
          throw new Error(`Could not find X account @${config.xUsername}`);
        }

        setSetting('x_user_id', userId);
      }

      const lastId = getSetting('x_last_post_id');

      const params = new URLSearchParams({
        max_results: '10',
        exclude: 'replies,retweets',
        'tweet.fields': 'created_at,attachments',
        expansions: 'attachments.media_keys',
        'media.fields': 'media_key,type,url,preview_image_url'
      });

      if (lastId) params.set('since_id', lastId);

      const result = await xApiGet(
        `users/${userId}/tweets?${params.toString()}`
      );

      const posts = (result.data || []).sort((a, b) =>
        BigInt(a.id) < BigInt(b.id) ? -1 : 1
      );

      // First connection: remember the newest post without reposting old ones.
      if (!lastId) {
        if (posts.length) {
          setSetting('x_last_post_id', posts[posts.length - 1].id);
        }

        console.log(
          `X connected to @${config.xUsername}. Waiting for new posts.`
        );
        return;
      }

      if (!posts.length) return;

      const guild = await client.guilds.fetch(config.guildId);
      const channel = await fetchConfiguredChannel(
        guild,
        config.channels.announcements,
        'announcements'
      );

      if (!channel.isTextBased()) {
        throw new Error('Announcements channel is not a text channel.');
      }

      const media = result.includes?.media || [];

      for (const post of posts) {
        const link = `https://x.com/${config.xUsername}/status/${post.id}`;

        const embeds = (post.attachments?.media_keys || [])
          .map(key => media.find(item => item.media_key === key))
          .filter(Boolean)
          .filter(item => item.type === 'photo' && item.url)
          .slice(0, 4)
          .map(item =>
            new EmbedBuilder()
              .setColor(BRAND)
              .setURL(link)
              .setImage(item.url)
              .setFooter({ text: `@${config.xUsername} on X` })
          );

        await channel.send({
          content:
            `🐦 **New post from @${config.xUsername}**\n\n` +
            `${post.text}\n\n` +
            `[View original post on X](<${link}>)`,
          embeds
        });

        setSetting('x_last_post_id', post.id);
        console.log(`Forwarded X post ${post.id} to Discord.`);
      }
    } catch (error) {
      console.error('X auto-post check failed:', error);
    } finally {
      busy = false;
    }
  }

  await checkForXPosts();

  setInterval(checkForXPosts, 120000);

  console.log('X auto-post checker scheduled every 2 minutes.');
}

async function createRoles(guild) {
  await guild.roles.fetch();
  const created = [];
  for (const definition of ROLE_DEFINITIONS) {
    let role = guild.roles.cache.find(r => r.name === definition.name);
    if (!role) role = await guild.roles.create({ name: definition.name, color: definition.color, hoist: definition.hoist, mentionable: false, reason: 'AstroPaws community role setup' });
    setSetting(`role_${definition.name.toLowerCase().replaceAll(' ', '_')}`, role.id);
    created.push(role);
  }
  const verifiedRole = created.find(role => role.name === 'Verified Member');
  if (verifiedRole) setSetting('verified_role_id', verifiedRole.id);
  return created;
}

async function handleSubmit(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const raw = interaction.options.getString('link', true).trim();
  const url = validateAstrocadeUrl(raw);
  if (!url) return interaction.editReply('❌ Please provide a valid HTTPS link from **astrocade.com**.');
  if (!config.channels.showcase) return interaction.editReply('❌ The showcase forum is not configured. Ask an admin to set SHOWCASE_CHANNEL_ID.');
  if (statements.getGameByUrl.get(config.guildId, url)) return interaction.editReply('⚠️ That game has already been submitted to the showcase.');

 const title = cleanTitle(interaction.options.getString('title') || '');
if (!title) return interaction.editReply('❌ Please enter a game name before submitting.');
  const description = (interaction.options.getString('description') || '').trim().slice(0, 900);
  const forum = await fetchConfiguredChannel(interaction.guild, config.channels.showcase, 'showcase');
  if (forum.type !== ChannelType.GuildForum && forum.type !== ChannelType.GuildMedia) {
    return interaction.editReply('❌ SHOWCASE_CHANNEL_ID must point to a forum or media channel.');
  }

  const createdAt = Date.now();
  const draft = { title, description, source_url: url, creator_id: interaction.user.id, created_at: createdAt };
  const thread = await forum.threads.create({
    name: title,
    message: { embeds: [gameEmbed(draft, interaction.user)], components: [gameButtons(url)] },
    reason: `Astrocade game submitted by ${interaction.user.tag}`
  });
  statements.insertGame.run({ thread_id: thread.id, guild_id: interaction.guildId, creator_id: interaction.user.id, source_url: url, title, description, created_at: createdAt });

  const creatorRoleId = getSetting('role_astrocade_creator');
  if (creatorRoleId) {
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    if (member) await member.roles.add(creatorRoleId).catch(() => {});
  }
  await interaction.editReply(`✅ **${title}** has been submitted!\nOpen your showcase post: ${thread.url}`);
}

async function handleVote(interaction) {
  const game = statements.getGame.get(interaction.channelId, interaction.guildId);
  if (!game) return interaction.reply({ content: 'I could not find this game in AstroPaws records. It may be an older post from before the bot was installed.', ephemeral: true });
  if (game.creator_id === interaction.user.id) return interaction.reply({ content: 'You cannot vote for your own game.', ephemeral: true });
  const existing = statements.getVote.get(game.thread_id, interaction.user.id);
  let message;
  if (existing) {
    statements.removeVote.run(game.thread_id, interaction.user.id);
    message = 'Your vote was removed.';
  } else {
    statements.addVote.run(game.thread_id, interaction.user.id, interaction.guildId, Date.now());
    message = 'Your vote has been counted!';
  }
  const count = statements.countVotes.get(game.thread_id, interaction.guildId).count;
  await interaction.reply({ content: `${message} **${game.title}** now has **${count}** current votes.`, ephemeral: true });
}

async function handleFeedbackButton(interaction) {
  const game = statements.getGame.get(interaction.channelId, interaction.guildId);
  if (!game) return interaction.reply({ content: 'I could not find the creator for this game. Older posts made before AstroPaws was installed are not in its database.', ephemeral: true });
  const modal = new ModalBuilder().setCustomId(`astropaws:feedback:${game.thread_id}`).setTitle('Send game feedback');
  const input = new TextInputBuilder().setCustomId('feedback_text').setLabel('Your feedback').setStyle(TextInputStyle.Paragraph)
    .setMinLength(3).setMaxLength(1000).setRequired(true).setPlaceholder('Write helpful and respectful feedback...');
  modal.addComponents(new ActionRowBuilder().addComponents(input));
  await interaction.showModal(modal);
}

async function handleFeedbackSubmit(interaction) {
  const threadId = interaction.customId.split(':')[2];
  const game = statements.getGame.get(threadId, interaction.guildId);
  if (!game) return interaction.reply({ content: 'This game is no longer available in AstroPaws records.', ephemeral: true });
  const feedback = interaction.fields.getTextInputValue('feedback_text').trim();
  const creator = await client.users.fetch(game.creator_id).catch(() => null);
  if (!creator) return interaction.reply({ content: 'I could not find the game creator’s Discord account.', ephemeral: true });
  try {
    await creator.send({ embeds: [new EmbedBuilder().setColor(BRAND).setTitle('💬 New game feedback')
      .addFields(
        { name: '🎮 Game', value: game.title },
        { name: '👤 From', value: `${interaction.user.tag} (${interaction.user.id})` },
        { name: '📝 Feedback', value: feedback.slice(0, 1024) }
      ).setFooter({ text: 'Sent via AstroPaws' }).setTimestamp()] });
  } catch {
    return interaction.reply({ content: 'I could not DM the creator. They may have DMs disabled. Ask them to allow messages from server members.', ephemeral: true });
  }
  await interaction.reply({ content: '✅ Thanks! Your feedback has been sent privately to the game creator.', ephemeral: true });
}

async function handleHallOfFame(interaction) {
  const sub = interaction.options.getSubcommand();
  if (sub === 'list') {
    const featured = statements.allGames.all(config.guildId).filter(g => g.featured).slice(0, 10);
    return interaction.reply({ content: featured.length ? `🏆 **Hall of Fame**\n${formatGameLines(featured)}` : 'The Hall of Fame is empty for now.', ephemeral: true });
  }
  if (!isAdmin(interaction)) return interaction.reply({ content: 'Only server administrators can feature games.', ephemeral: true });
  const url = validateAstrocadeUrl(interaction.options.getString('link', true));
  if (!url) return interaction.reply({ content: 'Please use a valid Astrocade HTTPS link.', ephemeral: true });
  const game = statements.getGameByUrl.get(interaction.guildId, url);
  if (!game) return interaction.reply({ content: 'That game is not in the showcase database yet. Ask its creator to submit it with /submit first.', ephemeral: true });
  statements.featureGame.run(interaction.guildId, url);
  const channel = await fetchConfiguredChannel(interaction.guild, config.channels.hallOfFame, 'Hall of Fame');
  if (!channel.isTextBased()) return interaction.reply({ content: 'The Hall of Fame channel must be a text channel.', ephemeral: true });
  await channel.send({ embeds: [new EmbedBuilder().setColor(0xf1c40f).setTitle(`🏆 ${game.title}`)
    .setDescription(`Featured in the AstroPaws Hall of Fame!\n\n[Play the game](${game.source_url})\nShowcase post: <#${game.thread_id}>\nCreator: <@${game.creator_id}>`)] });
  await interaction.reply({ content: `🏆 **${game.title}** has been added to the Hall of Fame.`, ephemeral: true });
}

async function postVerificationPanel(guild) {
  const channel = await fetchConfiguredChannel(guild, config.channels.verify, 'verification');
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('astropaws:verify').setLabel('✅ Verify me').setStyle(ButtonStyle.Success));
  await channel.send({ embeds: [new EmbedBuilder().setColor(BRAND).setTitle('Welcome to Hi-QUALITY fan club!')
    .setDescription('Press the button below to receive the **Verified Member** role and unlock the community.')], components: [row] });
  return channel;
}
async function handleVerificationPanel(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'Only server administrators can post the verification panel.', ephemeral: true });
  const channel = await postVerificationPanel(interaction.guild);
  await interaction.reply({ content: `✅ Verification panel posted in ${channel}.`, ephemeral: true });
}
async function handleCreateVerify(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'Only server administrators can create verification setup.', ephemeral: true });
  await interaction.deferReply({ ephemeral: true });
  await createRoles(interaction.guild);
  const channel = await postVerificationPanel(interaction.guild);
  await interaction.editReply(`✅ Verification roles are ready and the panel has been posted in ${channel}. Make sure the AstroPaws bot role is above Verified Member in Server Settings → Roles.`);
}

async function handleVerify(interaction) {
  const roleId = getSetting('verified_role_id', config.verifiedRoleId || getSetting('role_verified_member'));
  if (!roleId) return interaction.reply({ content: 'The Verified Member role is not set up yet. Ask an admin to run /createroles.', ephemeral: true });
  const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
  if (!role) return interaction.reply({ content: 'The Verified Member role could not be found. Ask an admin to run /createroles again.', ephemeral: true });
  const member = await interaction.guild.members.fetch(interaction.user.id);
  if (member.roles.cache.has(role.id)) return interaction.reply({ content: 'You are already verified!', ephemeral: true });
  await member.roles.add(role, 'Member completed AstroPaws verification');
  await interaction.reply({ content: '✅ You are verified! Welcome to the community.', ephemeral: true });
}

async function handleCreateRoles(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles) && !isAdmin(interaction)) {
    return interaction.reply({ content: 'You need Manage Roles permission to create community roles.', ephemeral: true });
  }
  await interaction.deferReply({ ephemeral: true });
  const roles = await createRoles(interaction.guild);
  await interaction.editReply(`✅ AstroPaws roles are ready:\n${roles.map(r => `• ${r}`).join('\n')}\n\nMake sure the AstroPaws bot role is **above** Verified Member in Server Settings → Roles so it can assign it.`);
}

async function handlePublishGuides(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'Only server administrators can publish the guide.', ephemeral: true });
  const channel = await fetchConfiguredChannel(interaction.guild, config.channels.guides, 'guides');
  await channel.send({ embeds: [
    new EmbedBuilder().setColor(BRAND).setTitle('📘 How to submit an Astrocade game')
      .setDescription('Use **/submit** to share your game with the community. The bot accepts Astrocade links only.')
      .addFields(
        { name: '1. Copy your game link', value: 'Open your game on Astrocade and copy its share link.' },
        { name: '2. Submit it', value: 'Run **/submit** and paste the link. You can add a title and description too.' },
        { name: '3. Share and collect votes', value: 'Your game gets its own showcase post. Members can play, vote for Hall of Fame and send feedback.' }
      ),
    new EmbedBuilder().setColor(0xed4245).setTitle('📜 Community rules')
      .setDescription('Be respectful, keep feedback constructive, do not spam submissions, and only submit games you are allowed to share.')
  ] });
  await interaction.reply({ content: `✅ Guide posted in ${channel}.`, ephemeral: true });
}

async function handleSetup(interaction) {
  if (!isAdmin(interaction)) return interaction.reply({ content: 'Only server administrators can run this check.', ephemeral: true });
  await interaction.deferReply({ ephemeral: true });
  const checks = [
    ['Showcase forum', config.channels.showcase], ['Welcome channel', config.channels.welcome], ['General channel', config.channels.general],
    ['Announcements channel', config.channels.announcements], ['Hall of Fame channel', config.channels.hallOfFame],
    ['Guides channel', config.channels.guides], ['Verification channel', config.channels.verify]
  ];
  const lines = await Promise.all(checks.map(async ([name, id]) => {
    if (!id) return `❌ **${name}:** ID not configured`;
    const channel = await interaction.guild.channels.fetch(id).catch(() => null);
    return channel ? `✅ **${name}:** ${channel}` : `❌ **${name}:** not found / no access`;
  }));
  const roleId = getSetting('verified_role_id', config.verifiedRoleId);
  const role = roleId ? await interaction.guild.roles.fetch(roleId).catch(() => null) : null;
  lines.push(role ? `✅ **Verified role:** ${role}` : '⚠️ **Verified role:** run /createroles');
  await interaction.editReply(`**AstroPaws configuration check**\n${lines.join('\n')}\n\nIf a channel is missing, update its ID in Railway Variables and redeploy.`);
}

async function handleCommand(interaction) {
  try {
    switch (interaction.commandName) {
      case 'submit': return await handleSubmit(interaction);
      case 'games': {
        const games = statements.latestGames.all(interaction.guildId);
        return interaction.reply({ content: games.length ? `🎮 **Latest Astrocade game submissions**\n${formatGameLines(games)}` : 'No games have been submitted yet. Use **/submit** to add the first one!', ephemeral: true });
      }
      case 'mygames': {
        const games = statements.myGames.all(interaction.guildId, interaction.user.id);
        return interaction.reply({ content: games.length ? `🎮 **Your Astrocade games**\n${formatGameLines(games)}` : 'You have not submitted any games yet. Use **/submit** to add your first game!', ephemeral: true });
      }
      case 'leaderboard': {
        const rows = statements.weeklyLeaderboard.all(interaction.guildId, mondayUtcStart());
        const lines = rows.map((g, i) => `${['🥇','🥈','🥉'][i] || `**${i + 1}.**`} <#${g.thread_id}> — **${g.votes}** vote${g.votes === 1 ? '' : 's'}`);
        return interaction.reply({ content: `🏆 **Weekly Astrocade Leaderboard**\n${lines.length ? lines.join('\n') : 'No votes have been cast this week yet.'}\n\n_Weekly votes reset Monday at 00:00 UTC._`, ephemeral: true });
      }
      case 'halloffame': return await handleHallOfFame(interaction);
      case 'verificationpanel': return await handleVerificationPanel(interaction);
      case 'createverify': return await handleCreateVerify(interaction);
      case 'createroles': return await handleCreateRoles(interaction);
      case 'publish-guides': return await handlePublishGuides(interaction);
      case 'setup': return await handleSetup(interaction);
      case 'ping': return interaction.reply({ content: `🏓 Pong! Gateway: ${client.ws.ping}ms`, ephemeral: true });
      case 'help': return interaction.reply({ content: `**AstroPaws commands**\n\n` + '`/submit` — submit an Astrocade game\n`/games` — latest submissions\n`/mygames` — your submissions\n`/leaderboard` — weekly votes\n`/halloffame add` — feature a game (admin)\n`/halloffame list` — featured games\n`/verificationpanel` — post verification (admin)\n`/createverify` — create verification setup (admin)\n`/createroles` — create community roles (admin)\n`/publish-guides` — post the guide (admin)\n`/setup` — check configuration (admin)\n`/ping` — check bot status', ephemeral: true });
      default: return interaction.reply({ content: 'Unknown command.', ephemeral: true });
    }
  } catch (error) {
    console.error(`Command ${interaction.commandName} failed:`, error);
    const message = 'Something went wrong while running that command. Please try again or ask an admin to check the bot logs.';
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`AstroPaws online as ${readyClient.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(config.token);
    console.log(JSON.stringify(
  commandDefinitions.find(c => c.name === 'submit'),
  null,
  2
));
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commandDefinitions });
    const registered = await rest.get(
  Routes.applicationGuildCommands(config.clientId, config.guildId)
);

const submit = registered.find(command => command.name === 'submit');

console.log('REGISTERED SUBMIT OPTIONS:', JSON.stringify(
  submit?.options?.map(option => ({
    name: option.name,
    required: option.required ?? false
  })),
  null,
  2
));
    console.log(`Registered ${commandDefinitions.length} slash commands for guild ${config.guildId}.`);
  } catch (error) {
    console.error('Slash command registration failed:', error);
    startXAutoPost().catch(error => console.error('Could not start X auto-post:', error));
  }
  cron.schedule('0 20 * * 0', () => sendWeeklyWinner().catch(error => console.error('Weekly announcement failed:', error)), { timezone: 'UTC' });
  console.log('Weekly Game of the Week schedule active: Sundays at 20:00 UTC.');
});

client.on(Events.GuildMemberAdd, member => sendWelcome(member).catch(error => console.error('Welcome message failed:', error)));
client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isChatInputCommand()) return handleCommand(interaction);
  if (interaction.isButton()) {
    try {
      if (interaction.customId === 'astropaws:vote') return await handleVote(interaction);
      if (interaction.customId === 'astropaws:feedback') return await handleFeedbackButton(interaction);
      if (interaction.customId === 'astropaws:verify') return await handleVerify(interaction);
    } catch (error) {
      console.error('Button interaction failed:', error);
      const reply = { content: 'That button could not be processed. Please tell an admin.', ephemeral: true };
      if (interaction.deferred || interaction.replied) await interaction.followUp(reply).catch(() => {});
      else await interaction.reply(reply).catch(() => {});
    }
  }
  if (interaction.isModalSubmit() && interaction.customId.startsWith('astropaws:feedback:')) {
    try { await handleFeedbackSubmit(interaction); }
    catch (error) {
      console.error('Feedback submission failed:', error);
      await interaction.reply({ content: 'I could not send that feedback. Please try again.', ephemeral: true }).catch(() => {});
    }
  }
});

client.on(Events.Error, error => console.error('Discord client error:', error));
process.on('unhandledRejection', error => console.error('Unhandled promise rejection:', error));

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down AstroPaws...`);
  client.destroy();
  db.close();
  process.exit(0);
}
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

client.login(config.token);
