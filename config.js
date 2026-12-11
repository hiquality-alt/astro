import 'dotenv/config';

const required = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID'];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`);
}

export const config = {
  token: process.env.DISCORD_TOKEN.trim(),
  clientId: process.env.CLIENT_ID.trim(),
  guildId: process.env.GUILD_ID.trim(),
 ownerId: process.env.OWNER_ID?.trim() || '',
xBearerToken: process.env.X_BEARER_TOKEN?.trim() || '',
xUsername: (process.env.X_USERNAME?.trim() || 'Hiquality_').replace(/^@/, ''),
  databasePath: process.env.DATABASE_PATH?.trim() || './data/astropaws.sqlite',
  channels: {
    showcase: process.env.SHOWCASE_CHANNEL_ID?.trim() || '',
    welcome: process.env.WELCOME_CHANNEL_ID?.trim() || '',
    general: process.env.GENERAL_CHANNEL_ID?.trim() || '',
    announcements: process.env.ANNOUNCEMENTS_CHANNEL_ID?.trim() || '',
    hallOfFame: process.env.HALL_OF_FAME_CHANNEL_ID?.trim() || '',
    guides: process.env.GUIDES_CHANNEL_ID?.trim() || '',
    verify: process.env.VERIFY_CHANNEL_ID?.trim() || ''
  },
  verifiedRoleId: process.env.VERIFIED_ROLE_ID?.trim() || ''
};
