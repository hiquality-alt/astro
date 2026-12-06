# AstroPaws — standalone Discord bot

AstroPaws replaces the Kite-hosted showcase bot with a standalone Node.js bot. It uses Discord.js and a local SQLite database. It does not need Kite credits.

## Included features

- `/submit` — validates Astrocade links, prevents duplicate submissions, creates a forum post, and stores the creator.
- Forum buttons — Hall of Fame vote toggle, play link, and feedback modal that DMs the original creator.
- `/games`, `/mygames`, `/leaderboard` — latest submissions, personal submissions, and the weekly top 10.
- `/halloffame add` and `/halloffame list` — admin feature control and featured-game list.
- Welcome messages when members join.
- Weekly Game of the Week announcement every Sunday at 20:00 UTC.
- Verification button, `/createverify`, and `/createroles` role setup.
- `/publish-guides`, `/setup`, `/help`, and `/ping`.
- SQLite persistence across restarts when the database path is on a persistent volume.

## Important before switching from Kite

1. Create a backup/export of anything you want to keep from Kite. This bot starts with a new database; Kite's stored submissions and votes are not automatically copied.
2. Do not paste your bot token into chat, GitHub, or this README.
3. If you reuse the same Discord application/bot, stop or disable the Kite bot before starting this one. Do not run both against the same bot token at once.
4. This bot registers the slash commands for the configured server. It replaces that application's guild command list with the commands in this project.

## Local setup (Windows)

1. Install Node.js 24.17 or newer.
2. Extract this folder.
3. Copy `.env.example` to `.env`.
4. Fill in `DISCORD_TOKEN` and `CLIENT_ID`. The server and channel IDs are already prefilled from the Hi-QUALITY fan club setup; check them before starting.
5. Open a terminal in this folder and run:

   ```bash
   npm install
   npm start
   ```

The bot automatically registers the slash commands when it connects. You can also register them manually with `npm run register`.

## Discord Developer Portal setup

Open your application at https://discord.com/developers/applications.

- Under **Bot**, copy/reset the bot token and put it only in the hosting environment variable `DISCORD_TOKEN`.
- Enable **Server Members Intent** under Privileged Gateway Intents. This is required for welcome messages when a member joins.
- Under **OAuth2 → URL Generator**, select scopes `bot` and `applications.commands`.
- Grant the bot these permissions: View Channels, Send Messages, Embed Links, Read Message History, Create Public Threads, Send Messages in Threads, and Manage Roles.
- Invite the bot to the server.
- In Server Settings → Roles, move the AstroPaws bot role above the Verified Member and Astrocade Creator roles so it can assign them.

The bot does not need Message Content Intent.

## Railway hosting (24/7 worker)

1. Push this project to a private GitHub repository.
2. In Railway, create a project and deploy the repository as a service.
3. In the service's **Variables**, add the values from `.env.example` (do not upload `.env`).
4. Add a Railway **Volume** and mount it at `/data`.
5. Set `DATABASE_PATH` to `/data/astropaws.sqlite`.
6. Deploy. The start command is `npm start` (also defined in `railway.json`). Keep one running replica.
7. Check the deployment logs for `AstroPaws online` and `Registered ... slash commands`.

This is a background worker; it does not need a public domain. Railway's plan and current usage determine hosting cost. A persistent volume is important so SQLite data survives redeployments.

## First Discord setup

After the bot is online, run these in your server:

1. `/setup` — checks the configured channel IDs.
2. `/createroles` — creates any missing AstroPaws roles.
3. `/createverify` — creates any missing community roles and posts the verification button.
4. `/publish-guides` — posts the submission guide.
5. Test `/submit` with a game you own, then test vote and feedback buttons.

## Existing data and old forum posts

The new bot's database starts empty. New submissions made with `/submit` are fully tracked. Older Kite forum posts do not have creator records in the new database, so their vote/feedback buttons cannot be handled by this bot until their data is migrated or they are resubmitted. Keep the old Kite data until you have checked what needs to be transferred.

## Environment variables

See `.env.example`. `OWNER_ID` is optional; when blank, server members with Manage Server permissions can use admin commands. `VERIFIED_ROLE_ID` is prefilled with the existing role ID from the previous AstroPaws setup. If that role no longer exists, leave it blank and run `/createroles`.

## Troubleshooting

- **No welcome message:** confirm Server Members Intent is enabled in the Developer Portal and the bot has access to the welcome channel.
- **Cannot post a game:** check that `SHOWCASE_CHANNEL_ID` points to a forum channel and the bot can create public threads and send messages in threads.
- **Cannot assign Verified Member:** move the bot role above the Verified Member role and grant Manage Roles.
- **Feedback DM fails:** the creator may have DMs disabled for server members.
- **Commands do not appear:** check `CLIENT_ID`, `GUILD_ID`, and the startup logs. Guild commands usually appear quickly after registration.
- **Data disappears after redeploy:** check that a Railway Volume is mounted at `/data` and `DATABASE_PATH=/data/astropaws.sqlite`.
