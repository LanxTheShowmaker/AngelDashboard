# AngelDashboard — A.N.G.E.L. Per-Guild Configurator

> **Heavenly service** — separate from the bot, per-guild configurator for panels, tickets, automod, and guild settings. Binds `0.0.0.0:9875`, works alongside the bot on Pi, Pterodactyl, or localhost.

![accent](https://img.shields.io/badge/accent-9b8ecf-purple) ![node](https://img.shields.io/badge/node-%3E%3D20-6ee7b7)

## OAuth2 invalid? Use the Demo variant (no login)

When `CLIENT_SECRET` is missing/invalid or Discord returns `oauth2 invalid` / `invalid_client`, the real OAuth flow can't complete. **Demo variant is always available** — no credentials needed.

```bash
npm install
npm run demo          # or: DEMO=true npm start
# open http://localhost:9875/demo
```

| Route | What it shows | Auth |
|-------|---------------|------|
| `/` | Home — OAuth status + demo entry | none |
| `/demo` | Mock guild list (5 owned, 3 live) + panels/tickets/automod preview | **none** — use when OAuth invalid |
| `/demo/guild/:id` | Full per-guild config with tabs: Overview, Panels, Ticket Types, Automod, Branding, Live Preview (Discord-like embed rendering) | none |
| `/demo/login` | Sets mock session `DemoAngel#0001` + `demo_token` → redirects to `/dashboard` with mock guilds (simulates logged-in flow) | sets demo session |
| `/dashboard` | Real: finds every owned server with `MANAGE_GUILD (0x20)` → intersect with bot guilds. Demo session: shows mock data instead of calling Discord API | requires session (or demo) |
| `/health` / `/api/demo/guilds` | Health + JSON for demo guilds | none |
| `/login` → `/callback` | Real Discord OAuth2 (`identify + guilds`) — needs `CLIENT_ID` + `CLIENT_SECRET` + allow-listed `PUBLIC_BASE_URL/callback` in Developer Portal | Discord |

**When OAuth is invalid**, you'll see a friendly error on `/callback` with:

- `error` + `error_description` from Discord (e.g. `invalid_client`, `redirect_uri mismatch`)
- Current `REDIRECT_URI` vs portal value
- Buttons: **Enter Demo** / **Demo Login → Dashboard**

No crash, no raw stack — demo is the fallback.

## Quick start

### Demo-only (no .env needed)

```bash
git clone https://github.com/LanxTheShowmaker/AngelDashboard
cd AngelDashboard
npm install
npm run demo
# http://localhost:9875/demo  — full UI preview
```

### With real bot (full configurator)

```bash
cp .env.example .env
# fill:
# DISCORD_TOKEN=bot token (for bot guild intersect)
# CLIENT_ID=application id
# CLIENT_SECRET=oauth secret (from portal → OAuth2 → Client Secret)
# DATABASE_URL=file:../WingzBot/prisma/wings.db  (or ./prisma/demo.db for standalone)
# PUBLIC_BASE_URL=http://localhost:9875   ← must exactly match Portal → OAuth2 → Redirects (with port)
# SESSION_SECRET=random string

npm install
npx prisma generate   # if using DATABASE_URL with real DB
npm start             # or npm run dev (watch)
# http://localhost:9875
```

## Environment

| Var | Required for | Default | Notes |
|-----|--------------|---------|-------|
| `DISCORD_TOKEN` | real `/dashboard` (bot guild check) | — | If missing, demo assumes mock bot guilds |
| `CLIENT_ID` | real login | — | From Developer Portal |
| `CLIENT_SECRET` | real login | — | If missing/invalid, home shows warning and `/demo` is still usable |
| `DATABASE_URL` | real guild config saves | `file:./prisma/demo.db` | Demo uses in-memory mocks if DB missing/unreachable (safe fallback via `safePrisma`) |
| `PUBLIC_BASE_URL` | OAuth redirect | `http://localhost:9875` | Must match portal redirect exactly; if `3000` vs `9875` mismatch, home shows warning |
| `SESSION_SECRET` | sessions | `change_me` | |
| `DASHBOARD_PORT` | bind port | `9875` | `HOST` is `0.0.0.0` |
| `DEMO` | force demo session | `false` | `DEMO=true` makes `/` auto-login demo user |

## What it configures (per-guild)

- **GuildConfig** — `logChannelId`, `modLogChannelId`, `welcomeChannelId`, `prefix`, `staffRoleIds`, `moderatorRoleIds`, `ignored*`, `modules` JSON
- **Panels** — `ORDER` / `ASSISTANCE` / `REGULATIONS` / `DASHBOARD` — title, description, banner, `config` JSON (sections, dropdownOptions), channel/message, `enabled`
- **TicketTypes** — per panel, with `key`, `displayName`, `emoji`, `categoryId`, `channelPrefix`, `priority`, `cooldown`, `maxOpen`, `questions`
- **Automod** — deep JSON: spam, duplicate, mentions, invites, links, words, caps, emoji, raid, whitelistServers/Domains, exemptions, escalation
- **Modules** — moderation, automod, leveling, economy, etc.

Embeds use heavenly theme (`#9b8ecf` lavender, `#1e1e22` card, `#0f0f12` bg) — demo previews render `panelEmbedPreview()` so you see exactly what Discord will show after **Deploy**.

## Troubleshooting OAuth2 invalid

Discord `invalid_client` / `oauth2 invalid` means:

1. `CLIENT_SECRET` wrong/expired — reset in Portal → OAuth2 → Client Secret, copy new value to `.env`, restart.
2. `PUBLIC_BASE_URL/callback` not allow-listed — in Portal → OAuth2 → General → Redirects, add **exactly** `http://localhost:9875/callback` (or your public URL + `/callback`), save.
3. `CLIENT_ID` mismatch — must match the app whose secret you use.

Check `http://localhost:9875/` → **Env check** shows current values. Callback errors also display raw Discord response in a `<details>`.

**Workaround:** use `/demo` and `/demo/login` until OAuth is fixed — they are fully functional and show the same UI with mock data.

## Project structure

```
server.js           Express + session + Prisma + demo mocks + all routes
prisma/schema.prisma  SQLite — GuildConfig, Panel, TicketType, Ticket, Case, etc.
.env.example        Fill for real bot; demo works without
public/             Static (optional)
```

## Variants

- **Seraph** (DIY at home) — `README_SERAPH.md` — Pi 5 / mini PC, 500GB, local SQLite at `C:/Users/ultim/Documents/WingzBot/prisma/wings.db`
- **Cherub** (ultra-light / 320 MB) — `README_CHERUB.md` — Pterodactyl free tiers, paginated, `npm ci --omit=dev`

## Deploy notes

- Runs **separate** from bot — no shared working dir. Bot and dashboard can be on same host (`0.0.0.0:9875` while bot runs separately).
- `prisma` is optional at runtime — if `DATABASE_URL` points to missing file, dashboard still serves demo via `safePrisma` fallback; real saves will no-op with a warning.
- For production, put behind reverse proxy (nginx) with `PUBLIC_BASE_URL=https://your.domain` and HTTPS redirect in portal.

---

Crafted with grace — **A.N.G.E.L.** ✦
