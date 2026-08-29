import "dotenv/config";
import express from "express";
import session from "express-session";
import fetch from "node-fetch";
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// ---- Prisma (optional — demo works without DB) ----
let prisma = null;
try {
    prisma = new PrismaClient({
        datasources: { db: { url: process.env.DATABASE_URL || "file:./prisma/demo.db" } }
    });
} catch (e) {
    console.warn("[dashboard] Prisma init failed (demo will use mocks):", e.message);
    prisma = null;
}

const PORT = parseInt(process.env.DASHBOARD_PORT, 10) || 9875;
const HOST = "0.0.0.0";
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const REDIRECT_URI = `${PUBLIC_BASE}/callback`;
const SESSION_SECRET = process.env.SESSION_SECRET || "angel-demo-secret-change-me";

// DEMO mode: always available as fallback when OAuth invalid/missing
const DEMO_ENABLED = true; // demo variant always exposed
const FORCE_DEMO = process.env.DEMO === "true" || process.env.DEMO_MODE === "true";
const OAUTH_CONFIGURED = Boolean(CLIENT_ID && CLIENT_SECRET && CLIENT_SECRET !== "change_me" && CLIENT_SECRET.length > 10);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

// ---- Theme / helpers ----
const BRAND = { name: "A.N.G.E.L.", accent: "#9b8ecf" };

function isDemoSession(req) {
    return req.session?.isDemo === true || req.session?.accessToken === "demo_token";
}
function requireAuth(req, res, next) {
    if (!req.session.user) {
        // if demo forced, auto-login demo user
        if (FORCE_DEMO) {
            req.session.user = DEMO_USER;
            req.session.accessToken = "demo_token";
            req.session.isDemo = true;
            return next();
        }
        return res.redirect("/login");
    }
    next();
}
async function getOwnedGuilds(accessToken) {
    if (!accessToken || accessToken === "demo_token") return DEMO_GUILDS;
    try {
        const res = await fetch("https://discord.com/api/users/@me/guilds", { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!res.ok) {
            const txt = await res.text().catch(()=> "");
            console.warn("[dashboard] getOwnedGuilds failed", res.status, txt.slice(0,200));
            return null; // signal error (invalid oauth)
        }
        const guilds = await res.json();
        return guilds.filter(g => (g.permissions & 0x20) === 0x20);
    } catch (e) {
        console.warn("[dashboard] getOwnedGuilds error", e.message);
        return null;
    }
}
async function getBotGuilds() {
    const token = process.env.DISCORD_TOKEN;
    if (!token) return new Set(DEMO_GUILDS.filter(g=>g.bot).map(g=>g.id)); // in demo, assume demo bot guilds
    try {
        const res = await fetch("https://discord.com/api/users/@me/guilds", { headers: { Authorization: `Bot ${token}` } });
        if (!res.ok) return new Set();
        const guilds = await res.json();
        return new Set(guilds.map(g => g.id));
    } catch { return new Set(); }
}

// quick DB wrapper that never throws
async function safePrisma(fn, fallback=null) {
    if (!prisma) return fallback;
    try { return await fn(prisma); } catch (e) { console.warn("[dashboard] prisma error", e.message); return fallback; }
}

// ---- Mock data (heavenly, realistic) ----
const DEMO_USER = { id: "999999999999999999", username: "DemoAngel", discriminator: "0001", avatar: null, email: "demo@angel.local" };
const DEMO_GUILDS = [
    { id:"111111111111111111", name:"Cryx Designs", icon:"a_abc123", owner:true, bot:true, panels:4, members: 3247 },
    { id:"222222222222222222", name:"Heavenly Café", icon:null, owner:true, bot:true, panels:3, members: 892 },
    { id:"333333333333333333", name:"Pixel Atelier", icon:"bcd234", owner:true, bot:false, panels:0, members: 1560 },
    { id:"444444444444444444", name:"Seraph Studio", icon:"efc567", owner:true, bot:true, panels:4, members: 5210 },
    { id:"555555555555555555", name:"Cherub Collective", icon:null, owner:true, bot:false, panels:0, members: 43 },
];
const DEMO_PANELS = {
    "111111111111111111": [
        { panelType:"ORDER", enabled:true, channelId:"120000000000000001", title:"✦  Place Your Order", description:"Welcome to **A.N.G.E.L.** — your atelier for bespoke design.\nChoose a service below to open a private ticket.", bannerUrl:null },
        { panelType:"ASSISTANCE", enabled:true, channelId:"120000000000000002", title:"🛟  Assistance", description:"Need guidance? Open a private ticket — handled with care.", bannerUrl:null },
        { panelType:"REGULATIONS", enabled:true, channelId:"120000000000000003", title:"📜  Regulations", description:"*Grace • Respect • Integrity*", bannerUrl:null },
        { panelType:"DASHBOARD", enabled:true, channelId:"120000000000000004", title:"✦  A.N.G.E.L. Dashboard", description:"Your gateway to our world — story, craft, community.", bannerUrl:null },
    ],
    "222222222222222222": [
        { panelType:"ORDER", enabled:true, channelId:"130000000000000001", title:"Place Your Order", description:"Commission art & design", bannerUrl:null },
        { panelType:"DASHBOARD", enabled:true, channelId:"130000000000000002", title:"Dashboard", description:"Welcome to Heavenly Café", bannerUrl:null },
        { panelType:"ASSISTANCE", enabled:false, channelId:null, title:"Assistance", description:"", bannerUrl:null },
    ],
    "444444444444444444": [
        { panelType:"ORDER", enabled:true, channelId:"140000000000000001", title:"Orders", description:"Full catalog", bannerUrl:"https://cdn.discordapp.com/attachments/123/banner.png" },
        { panelType:"ASSISTANCE", enabled:true, channelId:"140000000000000002", title:"Assistance", description:"Support", bannerUrl:null },
        { panelType:"REGULATIONS", enabled:true, channelId:"140000000000000003", title:"Regulations", description:"Rules", bannerUrl:null },
        { panelType:"DASHBOARD", enabled:true, channelId:"140000000000000004", title:"Dashboard", description:"Gateway", bannerUrl:null },
    ],
};
const DEMO_TYPES = {
    "111111111111111111": [
        { id:"t1", key:"uniform", displayName:"Uniform", description:"Apparel / clothing", emoji:"👕", enabled:true, channelPrefix:"uni", priority:"NORMAL", cooldown:0, maxOpen:1, questions:[{label:"Reference?"},{label:"Budget?"}] },
        { id:"t2", key:"livery", displayName:"Livery", description:"Vehicle wraps", emoji:"🚗", enabled:true, channelPrefix:"liv", priority:"HIGH", cooldown:60, maxOpen:1, questions:[] },
        { id:"t3", key:"gfx", displayName:"Graphics / GFX", description:"Banners, logos", emoji:"🎨", enabled:true, channelPrefix:"gfx", priority:"NORMAL", cooldown:0, maxOpen:2, questions:[{label:"Style?"}] },
        { id:"t4", key:"botdev", displayName:"Bot Development", description:"Custom bot", emoji:"💻", enabled:false, channelPrefix:"bot", priority:"NORMAL", cooldown:300, maxOpen:1, questions:[] },
    ],
    "222222222222222222": [
        { id:"t5", key:"general", displayName:"General Support", description:"General help", emoji:"🛠️", enabled:true, channelPrefix:"sup", priority:"NORMAL", cooldown:0, maxOpen:3, questions:[] },
    ],
    "444444444444444444": [
        { id:"t6", key:"logo", displayName:"Logo", description:"Brand logos", emoji:"✦", enabled:true, channelPrefix:"logo", priority:"NORMAL", cooldown:0, maxOpen:1, questions:[] },
        { id:"t7", key:"banner", displayName:"Banner", description:"Social banners", emoji:"🖼️", enabled:true, channelPrefix:"ban", priority:"NORMAL", cooldown:0, maxOpen:1, questions:[] },
    ],
};
const DEMO_AUTOMOD = {
    enabled:true,
    detectors:{ spam:{enabled:true, maxMessages:5, interval:5}, duplicate:{enabled:true}, mentions:{enabled:true, maxMentions:5}, invites:{enabled:true, allowPartner:false}, links:{enabled:false}, words:{enabled:true, rules:[{phrase:"badword", match:"phrase", action:"timeout"}]}, caps:{enabled:true, threshold:0.7}, emojiSpam:{enabled:true, threshold:10}, raid:{enabled:true, threshold:5} },
    whitelistServers:["discord.gg/angel"], whitelistDomains:["angel.gg","cdn.discordapp.com"], whitelistInviteChannels:["123"], ignoredChannelIds:[], ignoredRoleIds:[]
};
const DEMO_STATS = { ticketsOpen: 12, ticketsClosed: 148, cases: 37, members: 3247, levelAvg: 14.2 };

// ---- Layout helper ----
function baseStyles() {
    return `
    :root{--bg:#0f0f12;--card:#1a1a1f;--card2:#1e1e24;--border:#2a2a34;--border2:#334155;--accent:#9b8ecf;--accent2:#a99be6;--success:#6ee7b7;--danger:#f87171;--warn:#fbbf24;--info:#7dd3fc;--muted:#94a3b8;--text:#e2e8f0;--text2:#cbd5e1}
    *{box-sizing:border-box} body{margin:0;font-family: ui-sans-system, system-ui, -apple-system, Segoe UI, Roboto, Inter, sans-serif;background:radial-gradient(1200px 600px at 20% -10%, rgba(155,142,207,0.12), transparent), radial-gradient(900px 500px at 90% 0%, rgba(125,211,252,0.08), transparent), var(--bg);color:var(--text);min-height:100vh}
    a{color:var(--info);text-decoration:none} a:hover{text-decoration:underline}
    .nav{max-width:1100px;margin:0 auto;padding:18px 24px;display:flex;align-items:center;justify-content:space-between}
    .nav a.brand{color:var(--text);font-weight:800;letter-spacing:0.06em;display:flex;align-items:center;gap:10px;text-decoration:none}
    .nav a.brand span.mark{color:var(--accent);font-size:20px}
    .btn{display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:10px;font-weight:700;border:1px solid transparent;cursor:pointer;text-decoration:none;transition:all .15s}
    .btn-primary{background:var(--accent);color:#0f0f12;border-color:var(--accent)} .btn-primary:hover{background:var(--accent2);transform:translateY(-1px)}
    .btn-ghost{background:transparent;border-color:var(--border);color:var(--text2)} .btn-ghost:hover{border-color:var(--accent);color:var(--text)}
    .btn-invite{background:#5865F2;color:white} .btn-invite:hover{background:#4752c4}
    .btn-demo{background:#0f172a;color:var(--text2);border-color:var(--border2)} .btn-demo:hover{border-color:var(--accent);color:var(--text)}
    .container{max-width:1100px;margin:0 auto;padding:0 24px 40px}
    .hero{padding:24px 0 12px} .hero h1{font-size:32px;margin:0 0 8px;color:var(--text)} .hero h1 span{color:var(--accent)} .hero p{color:var(--muted);margin:0}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px} @media(max-width:820px){.grid{grid-template-columns:1fr}}
    .card{background:linear-gradient(180deg, var(--card2), var(--card));border:1px solid var(--border);border-radius:16px;padding:18px;box-shadow:0 8px 32px rgba(0,0,0,0.24)}
    .guild{display:flex;align-items:center;gap:16px;padding:16px;border-radius:14px;background:var(--card);border:1px solid var(--border);margin:10px 0;transition:all .15s}
    .guild:hover{border-color:var(--accent);transform:translateY(-1px);box-shadow:0 8px 24px rgba(0,0,0,0.2)}
    .guild img{width:56px;height:56px;border-radius:14px;background:#2a2a34;object-fit:cover}
    .badge{padding:4px 10px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:0.03em}
    .badge-live{background:rgba(110,231,183,0.14);color:var(--success);border:1px solid rgba(110,231,183,0.3)}
    .badge-missing{background:rgba(248,113,113,0.12);color:var(--danger);border:1px solid rgba(248,113,113,0.25)}
    .badge-demo{background:rgba(155,142,207,0.14);color:var(--accent);border:1px solid rgba(155,142,207,0.28)}
    .badge-warn{background:rgba(251,191,36,0.14);color:var(--warn);border:1px solid rgba(251,191,36,0.28)}
    .kpi{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0}
    .kpi .pill{background:var(--card);border:1px solid var(--border);border-radius:999px;padding:8px 14px;font-size:13px;color:var(--text2)}
    .kpi .pill b{color:var(--text)}
    .notice{padding:12px 16px;border-radius:12px;border:1px solid transparent;margin:12px 0;font-size:14px}
    .notice-info{background:rgba(125,211,252,0.08);border-color:rgba(125,211,252,0.2);color:var(--text2)}
    .notice-warn{background:rgba(251,191,36,0.08);border-color:rgba(251,191,36,0.22);color:var(--warn)}
    .notice-error{background:rgba(248,113,113,0.08);border-color:rgba(248,113,113,0.22);color:#fecaca}
    .notice-success{background:rgba(110,231,183,0.08);border-color:rgba(110,231,183,0.22);color:var(--success)}
    .embed{border-left:4px solid var(--accent);background:#0f172a;border-radius:10px;padding:14px;margin:10px 0}
    .embed h4{margin:0 0 6px;color:var(--text)} .embed p{margin:0;color:var(--text2);font-size:13px;line-height:1.5}
    .tabs{display:flex;gap:8px;border-bottom:1px solid var(--border);padding-bottom:0;margin:16px 0 0;overflow:auto}
    .tab{padding:10px 14px;border-radius:10px 10px 0 0;cursor:pointer;color:var(--muted);border:1px solid transparent;border-bottom:none;font-weight:600;font-size:13px;white-space:nowrap}
    .tab.active{background:var(--card);color:var(--text);border-color:var(--border)}
    .field{margin:10px 0} .field label{display:block;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin-bottom:6px;font-weight:700}
    .field input, .field select, .field textarea{width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--border2);background:#0b1220;color:var(--text);font-size:14px}
    .field input:focus, .field textarea:focus, .field select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(155,142,207,0.2)}
    pre{margin:0;background:#0b1220;border:1px solid var(--border);border-radius:10px;padding:14px;overflow:auto;font-size:12px;line-height:1.6;color:var(--text2)}
    .divider{height:1px;background:var(--border);margin:16px 0}
    .footer{max-width:1100px;margin:40px auto 0;padding:20px 24px;border-top:1px solid var(--border);color:var(--muted);font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px}
    `;
}
function layout({ title, body, headExtra="" }) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — A.N.G.E.L.</title><style>${baseStyles()}${headExtra}</style></head><body>
    <div class="nav"><a class="brand" href="/"><span class="mark">✦</span> A.N.G.E.L.</a><div style="display:flex;gap:8px;align-items:center"><a href="/demo" class="btn btn-demo">Demo</a><a href="/health" style="color:var(--muted);font-size:12px">health</a></div></div>
    ${body}
    <div class="footer"><span>✦ A.N.G.E.L. — Heavenly service • Dashboard on ${HOST}:${PORT} • <a href="/demo">Demo variant</a> (no OAuth needed)</span><span style="opacity:.7">Separate from bot • 0.0.0.0 • per-guild config</span></div>
    </body></html>`;
}
function guildIconUrl(g, size=128) {
    if (!g.icon) return `https://cdn.discordapp.com/embed/avatars/${parseInt(g.id.slice(-1),10)%5}.png`;
    const ext = g.icon.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.${ext}?size=${size}`;
}
function panelEmbedPreview(panel) {
    // mimics src/services/panels.js buildPanelEmbed but as HTML
    const typeEmoji = { ORDER:"🛒", ASSISTANCE:"🛟", REGULATIONS:"📜", DASHBOARD:"📊" }[panel.panelType] || "✦";
    const color = "#9b8ecf";
    return `<div class="embed" style="border-left-color:${color}">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:var(--muted);font-weight:800">A.N.G.E.L. • ${panel.panelType}</div>
        <h4>${typeEmoji} ${panel.title || panel.panelType}</h4>
        <p>${(panel.description || "No description").slice(0,400).replace(/\n/g,"<br>")}</p>
        ${panel.bannerUrl ? `<img src="${panel.bannerUrl}" style="width:100%;max-height:220px;object-fit:cover;border-radius:8px;margin-top:10px" onerror="this.style.display='none'">` : ""}
        <div style="margin-top:10px;font-size:12px;color:var(--muted)">Channel: ${panel.channelId ? `<b style="color:var(--text2)">#${panel.channelId}</b>` : "<span style='opacity:.6'>— not set</span>"} • ${panel.enabled ? '<span class="badge badge-live" style="font-size:10px">Live</span>' : '<span class="badge badge-missing" style="font-size:10px">Disabled</span>'}</div>
    </div>`;
}

// ---- Routes ----
app.get("/health", (req,res)=> res.json({ ok:true, service:"angel-dashboard", demo:true, oauthConfigured:OAUTH_CONFIGURED, port:PORT, publicBase:PUBLIC_BASE, time:new Date().toISOString() }));
app.get("/api/demo/guilds", (req,res)=> res.json({ demo:true, guilds: DEMO_GUILDS, stats: DEMO_STATS }));

app.get("/", (req,res)=>{
    if (req.session.user && !isDemoSession(req)) return res.redirect("/dashboard");
    // demo entry is always primary when OAuth invalid
    const oauthWarn = !OAUTH_CONFIGURED ? `<div class="notice notice-warn">⚠ OAuth2 invalid / not configured — <b>CLIENT_SECRET missing or invalid</b>. Use Demo below (no login) or set <code>CLIENT_ID</code> + <code>CLIENT_SECRET</code> + <code>PUBLIC_BASE_URL</code> in <code>.env</code>.<br><small style="color:var(--muted)">Current: PUBLIC_BASE_URL=${PUBLIC_BASE} → callback ${REDIRECT_URI}</small></div>` : "";
    const _pbMatch = PUBLIC_BASE.match(/:(\d+)(?:\/|$)/);
    const _pbPort = _pbMatch ? parseInt(_pbMatch[1],10) : (PUBLIC_BASE.startsWith("https:") ? 443 : 80);
    const publicBaseMismatch = _pbMatch && _pbPort !== PORT ? `<div class="notice notice-info">ℹ <b>Heads up:</b> <code>PUBLIC_BASE_URL</code> is <code>${PUBLIC_BASE}</code> (port ${_pbPort}) but <code>DASHBOARD_PORT</code> is <code>${PORT}</code>. For local dev set <code>PUBLIC_BASE_URL=http://localhost:${PORT}</code> so Discord redirects to the right port — otherwise you'll get <code>redirect_uri mismatch</code> / oauth2 invalid.</div>` : "";
    const body = `<div class="container">
        <div class="hero">
            <h1><span>✦</span> A.N.G.E.L. Dashboard</h1>
            <p>Heavenly service — per-guild configurator. Separate from bot working dir • finds every owned server with <code>MANAGE_GUILD</code> • live panels, tickets, automod.</p>
        </div>
        ${oauthWarn}
        ${publicBaseMismatch}
        <div class="grid">
            <div class="card" style="border-color:rgba(155,142,207,0.35)">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><span class="badge badge-demo">DEMO VARIANT</span><span style="color:var(--muted);font-size:12px">no login required</span></div>
                <h3 style="margin:0 0 6px">✦ Try Demo (OAuth invalid safe)</h3>
                <p style="color:var(--muted);margin:0 0 14px;font-size:14px;line-height:1.6">Full UI preview with mock guilds, panels, ticket types, automod — no Discord token needed. Ideal when <code>oauth2 invalid</code>.</p>
                <div class="kpi"><span class="pill"><b>3</b> bot guilds</span><span class="pill"><b>4</b> panels</span><span class="pill"><b>8</b> ticket types</span></div>
                <div style="display:flex;gap:10px;flex-wrap:wrap">
                    <a class="btn btn-primary" href="/demo">Enter Demo →</a>
                    <a class="btn btn-ghost" href="/demo/login">Demo Login → Dashboard</a>
                </div>
                <p style="margin-top:12px;font-size:12px;color:var(--muted)">Works offline • no DB writes • mock data in <code>server.js: DEMO_*</code></p>
            </div>
            <div class="card">
                <h3 style="margin:0 0 6px">Login with Discord</h3>
                <p style="color:var(--muted);margin:0 0 14px;font-size:14px;line-height:1.6">Real OAuth2 flow: <code>identify + guilds</code> → filter <code>MANAGE_GUILD (0x20)</code> → intersect with bot guilds.</p>
                ${OAUTH_CONFIGURED ? `<a class="btn btn-invite" href="/login">Login with Discord</a> <a class="btn btn-ghost" href="/demo" style="margin-left:8px">View demo first</a>` : `<div class="notice notice-error" style="margin:0 0 12px">OAuth not configured — <a href="/demo">use Demo</a> or fill <code>.env</code></div><a class="btn btn-ghost" href="/login">Try Login (will show error)</a>`}
                <div style="margin-top:14px;padding:10px 12px;background:#0b1220;border:1px solid var(--border);border-radius:10px;font-size:12px;color:var(--muted)">
                    <div><b style="color:var(--text2)">Env check</b></div>
                    <div>CLIENT_ID: ${CLIENT_ID ? `<code style="color:var(--success)">${CLIENT_ID.slice(0,6)}…</code>` : "<code style='color:var(--danger)'>missing</code>"} • CLIENT_SECRET: ${OAUTH_CONFIGURED ? "<code style='color:var(--success)'>set</code>" : "<code style='color:var(--danger)'>missing/invalid</code>"} • PUBLIC_BASE_URL: <code>${PUBLIC_BASE}</code></div>
                </div>
            </div>
        </div>
        <div class="notice notice-info" style="margin-top:16px">
            <b>What this dashboard does</b>
            <ul style="margin:8px 0 0 18px;line-height:1.7;color:var(--text2)">
                <li><b>Finds every owned server with perms</b> (OAuth <code>guilds</code> + <code>MANAGE_GUILD</code> bit)</li>
                <li>Per-guild <b>GuildConfig</b> (log/modLog/welcome/prefix), <b>Panels</b> (ORDER/ASSISTANCE/REGULATIONS/DASHBOARD), <b>TicketTypes</b>, <b>Automod</b> JSON, <b>Modules</b></li>
                <li>Separate from bot dir, binds <code>0.0.0.0:${PORT}</code> — works on Pi / Pterodactyl / localhost together with bot</li>
            </ul>
        </div>
        <div class="card" style="margin-top:16px">
            <h3 style="margin:0 0 8px">Quick start — demo variant</h3>
            <pre>npm install
cp .env.example .env   # optional for demo — demo works even without .env
# set DEMO=true to force demo login on / 
npm run dev   # or npm start
# open http://localhost:${PORT}/demo</pre>
            <p style="color:var(--muted);font-size:12px;margin:8px 0 0">No <code>DATABASE_URL</code> needed for demo — mocks in memory. With real bot DB, point <code>DATABASE_URL=file:.../WingzBot/prisma/wings.db</code>.</p>
        </div>
    </div>`;
    res.send(layout({ title:"Home", body }));
});

// ---- Demo: guild list ----
app.get("/demo", (req,res)=>{
    // header stats
    const withBot = DEMO_GUILDS.filter(x=>x.bot);
    const withoutBot = DEMO_GUILDS.filter(x=>!x.bot);
    let html = `<div class="container">
        <div class="hero">
            <h1>✦ Demo — Your Servers <span class="badge badge-demo" style="font-size:12px;vertical-align:middle">DEMO MODE • No OAuth</span></h1>
            <p>Mock of <b>finds every owned server with perms</b> • <b>${DEMO_GUILDS.length}</b> owned, <b>${withBot.length}</b> with bot, <b>${withoutBot.length}</b> need invite. When <code>oauth2 invalid</code>, share this URL — no login required.</p>
            <div class="kpi"><span class="pill"><b>${DEMO_GUILDS.length}</b> owned</span><span class="pill"><b>${withBot.length}</b> live</span><span class="pill"><b>${DEMO_STATS.ticketsOpen}</b> open tickets</span><span class="pill"><b>${DEMO_STATS.ticketsClosed}</b> closed</span><span class="pill">avg lvl <b>${DEMO_STATS.levelAvg}</b></span></div>
            <div style="display:flex;gap:10px;flex-wrap:wrap"><a href="/" class="btn btn-ghost">← Home</a><a href="/demo/login" class="btn btn-primary">Demo Login (simulate OAuth) →</a><a href="/login" class="btn btn-demo">Try real OAuth</a></div>
        </div>
        <div class="notice notice-success">✦ <b>Demo variant active</b> — you are viewing <code>/demo</code>. No <code>CLIENT_SECRET</code> needed. Click <b>Configure →</b> to preview per-guild panels, tickets, automod, embeds.</div>
        <h2 style="color:var(--text);margin:18px 0 6px">With A.N.G.E.L. — Configurable</h2>`;
    for(const g of withBot){
        const panels = DEMO_PANELS[g.id]?.length ?? g.panels;
        const types = DEMO_TYPES[g.id]?.length ?? 0;
        html += `<div class="guild">
            <img src="${guildIconUrl(g)}" alt="" onerror="this.src='https://cdn.discordapp.com/embed/avatars/0.png'">
            <div style="flex:1;min-width:0">
                <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${g.name}</div>
                <div style="font-size:12px;color:var(--muted)">${g.id} • ${g.members?.toLocaleString?.() ?? "?"} members</div>
                <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><span class="badge badge-live">Live</span><span style="font-size:12px;color:var(--muted)">${panels} panels • ${types} ticket types</span></div>
            </div>
            <a class="btn btn-primary" href="/demo/guild/${g.id}">Configure →</a>
        </div>`;
    }
    html += `<h2 style="margin-top:22px">Without Bot — Invite needed</h2><p style="color:var(--muted);font-size:13px">In real dashboard these show an <b>Invite</b> button (<code>bot + applications.commands</code>). Demo mocks the flow.</p>`;
    for(const g of withoutBot){
        html += `<div class="guild" style="opacity:.9">
            <img src="${guildIconUrl(g)}" alt="">
            <div style="flex:1"><b>${g.name}</b><br><span style="color:var(--muted);font-size:12px">${g.id}</span><br><span class="badge badge-missing">Invite needed</span></div>
            <a class="btn btn-invite" href="#" onclick="alert('Demo: would open https://discord.com/oauth2/authorize?client_id=${CLIENT_ID ?? "DEMO"}&permissions=8&scope=bot%20applications.commands&guild_id=${g.id}');return false">Invite (demo)</a>
        </div>`;
    }
    html += `<div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 6px">What Demo Shows</h3>
        <div class="grid" style="grid-template-columns:1fr 1fr 1fr">
            <div><b style="color:var(--accent)">OAuth discovery</b><p style="color:var(--muted);font-size:13px;margin:4px 0 0">Real: <code>GET /users/@me/guilds</code> + <code>MANAGE_GUILD</code> filter. Demo: mock ${DEMO_GUILDS.length} guilds.</p></div>
            <div><b style="color:var(--accent)">Per-guild config</b><p style="color:var(--muted);font-size:13px;margin:4px 0 0">Panels, TicketTypes, automod JSON, modules, embed previews with heavenly theme (#9b8ecf).</p></div>
            <div><b style="color:var(--accent)">Separate runtime</b><p style="color:var(--muted);font-size:13px;margin:4px 0 0">Dashboard is <b>separate</b> from bot dir. Bind <code>0.0.0.0:${PORT}</code>. Works on Pi 5, Pterodactyl 320MB, localhost вместе с ботом.</p></div>
        </div>
        <div class="divider"></div>
        <div style="font-size:12px;color:var(--muted)">Tip: set <code>DEMO=true</code> in <code>.env</code> to make <code>/</code> auto-enter demo login, or visit <code>/demo/login</code> to simulate a logged-in session and test <code>/dashboard</code> with mock data.</div>
    </div>
    </div>`;
    res.send(layout({ title:"Demo — Your Servers", body: html }));
});

// Demo login — simulate OAuth without Discord
app.get("/demo/login", (req,res)=>{
    req.session.user = DEMO_USER;
    req.session.accessToken = "demo_token";
    req.session.isDemo = true;
    res.redirect("/dashboard");
});

// Demo guild detail — full tabbed preview (no DB)
app.get("/demo/guild/:id", (req,res)=>{
    const g = DEMO_GUILDS.find(x=>x.id===req.params.id);
    if(!g) return res.status(404).send(layout({ title:"Not found", body:`<div class="container"><div class="notice notice-error">Demo guild ${req.params.id} not found</div><p><a href="/demo">← Back to demo</a></p></div>` }));
    if(!g.bot) return res.send(layout({ title:`${g.name} — Invite`, body:`<div class="container"><h1>${g.name} — Not installed</h1><p>Demo: bot not in this guild. In real mode you'd see an Invite button.</p><p><a href="/demo">← Back</a></p></div>` }));
    const panels = DEMO_PANELS[g.id] || [];
    const types = DEMO_TYPES[g.id] || [];
    const am = DEMO_AUTOMOD;
    let html = `<div class="container">
        <div class="hero">
            <h1>✦ Demo Configure — ${g.name} <span class="badge badge-demo">DEMO</span> <span style="font-size:12px;color:var(--muted)">${g.id}</span></h1>
            <p><a href="/demo">← Back to demo guild list</a> • Mock data — no DB writes. All buttons show <em>Demo</em> alerts but preview real embed rendering.</p>
            <div class="kpi"><span class="pill"><b>${panels.length}</b> panels</span><span class="pill"><b>${types.length}</b> types</span><span class="pill">automod <b>${am.enabled?"on":"off"}</b></span><span class="pill">${g.members?.toLocaleString?.() ?? ""} members</span></div>
        </div>
        <div class="tabs">
            <div class="tab active" onclick="switchTab('overview')">Overview</div>
            <div class="tab" onclick="switchTab('panels')">Panels</div>
            <div class="tab" onclick="switchTab('tickets')">Ticket Types</div>
            <div class="tab" onclick="switchTab('automod')">Automod</div>
            <div class="tab" onclick="switchTab('branding')">Branding</div>
            <div class="tab" onclick="switchTab('preview')">Live Preview</div>
        </div>
        <div id="tab-overview" class="tab-pane">
            <div class="grid">
                <div class="card"><h3 style="margin:0 0 8px">GuildConfig (mock)</h3><div class="field"><label>Log Channel</label><input value="#server-log  (120000000000000010)" readonly></div><div class="field"><label>ModLog</label><input value="#mod-log" readonly></div><div class="field"><label>Welcome</label><input value="#welcome • embed: heavenly" readonly></div><div class="field"><label>Prefix</label><input value="!" readonly></div><button class="btn btn-primary" onclick="alert('Demo: would save GuildConfig to Prisma')">Save (demo)</button></div>
                <div class="card"><h3 style="margin:0 0 8px">Health & Stats</h3><div class="kpi"><span class="pill">🟢 Bot online</span><span class="pill">📊 ${DEMO_STATS.ticketsOpen} open</span><span class="pill">✅ ${DEMO_STATS.ticketsClosed} closed</span><span class="pill">⚖️ ${DEMO_STATS.cases} cases</span></div><div style="margin-top:10px;color:var(--muted);font-size:13px;line-height:1.6">Permissions: bot has <code>Manage Channels</code>, <code>Manage Roles</code>, <code>Send Messages</code>, <code>Embed Links</code> in panel channels. Demo shows how <code>/guild/:id</code> validates perms before deploy.</div><div class="notice notice-info" style="margin-top:12px">Real dashboard loads this from <code>GuildConfig</code> + <code>Panel</code> + <code>TicketType</code> tables via <code>DATABASE_URL</code>. Demo uses in-memory mocks.</div></div>
            </div>
        </div>
        <div id="tab-panels" class="tab-pane" style="display:none">
            <div class="card"><h3>Panels (${panels.length}) — heavenly embeds</h3><p style="color:var(--muted);font-size:13px;margin:0 0 10px">Each panel renders via <code>panels.buildPanelEmbed()</code> — lavender accent (#9b8ecf), airy fields, banner image on top.</p>`;
    for(const p of panels){
        html += `<div style="margin:14px 0;padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--card)">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><b>${p.panelType}</b><span class="${p.enabled?'badge badge-live':'badge badge-missing'}">${p.enabled?'Enabled':'Disabled'}</span></div>
            ${panelEmbedPreview(p)}
            <div style="display:flex;gap:8px;margin-top:10px"><a class="btn btn-ghost" href="#" onclick="alert('Demo: edit panel ${p.panelType}');return false">Edit</a><a class="btn btn-demo" href="#" onclick="alert('Demo: preview panel embed');return false">Preview</a><a class="btn btn-primary" href="#" onclick="alert('Demo: would deploy to #${p.channelId ?? '—'}');return false">Deploy</a></div>
        </div>`;
    }
    html += `</div></div>
        <div id="tab-tickets" class="tab-pane" style="display:none">
            <div class="card"><h3>Ticket Types (${types.length})</h3>`;
    for(const t of types){
        html += `<div class="guild" style="margin:8px 0">
            <div style="font-size:28px">${t.emoji}</div>
            <div style="flex:1"><b>${t.displayName}</b> <code>${t.key}</code> ${t.enabled?'<span class="badge badge-live" style="font-size:10px">enabled</span>':'<span class="badge badge-missing" style="font-size:10px">disabled</span>'}<br><small style="color:var(--muted)">${t.description}</small><br><small style="color:var(--muted)">prefix <code>${t.channelPrefix}</code> • priority ${t.priority} • cooldown ${t.cooldown}s • max ${t.maxOpen} • questions ${t.questions?.length ?? 0}</small></div>
            <a class="btn btn-ghost" href="#" onclick="alert('Demo: edit ${t.key}');return false">Edit</a>
        </div>`;
    }
    html += `<div style="margin-top:12px;display:flex;gap:8px"><a class="btn btn-primary" href="#" onclick="alert('Demo: create ticket type');return false">+ Create Type</a><a class="btn btn-ghost" href="#" onclick="alert('Demo: would open /guild/${g.id}/types');return false">Manage →</a></div>
            <div class="notice notice-info" style="margin-top:12px">Ticket types seed via <code>panels.ensureDefaultTicketTypes()</code> — ORDER gets uniform/livery/gfx/botdev/other, ASSISTANCE gets general/staff/etc. Demo shows fallback even before DB rows exist.</div>
            </div>
        </div>
        <div id="tab-automod" class="tab-pane" style="display:none">
            <div class="card"><h3>Automod (mock JSON)</h3><p style="color:var(--muted);font-size:13px">Deep detectors: spam, duplicate, mentions, invites, links, words, caps, emoji, raid + whitelist + escalation ladder.</p><pre>${JSON.stringify(am,null,2)}</pre><div style="margin-top:10px;display:flex;gap:8px"><a class="btn btn-primary" href="#" onclick="alert('Demo: would save automod JSON');return false">Save (demo)</a><a class="btn btn-ghost" href="#" onclick="alert('Demo: open detector toggles');return false">Toggle detectors</a></div></div>
        </div>
        <div id="tab-branding" class="tab-pane" style="display:none">
            <div class="card"><h3>Branding (per-guild)</h3><p style="color:var(--muted);font-size:13px">Powered by <code>services/branding.js</code> — per-guild logo/banner/colors/footer that theme every embed.</p>
                <div class="grid"><div class="field"><label>Brand Name</label><input value="A.N.G.E.L." readonly></div><div class="field"><label>Short Name</label><input value="ANGEL" readonly></div></div>
                <div class="grid"><div class="field"><label>Primary Color</label><input value="#9b8ecf" readonly></div><div class="field"><label>Accent</label><input value="#9b8ecf" readonly></div></div>
                <div class="field"><label>Banner URL</label><input value="(per-panel banner)" readonly></div>
                <button class="btn btn-ghost" onclick="alert('Demo: branding editor')">Edit branding (demo)</button>
            </div>
        </div>
        <div id="tab-preview" class="tab-pane" style="display:none">
            <div class="card"><h3>Live Preview — Discord-like</h3><p style="color:var(--muted);font-size:13px">What users see when you <b>Deploy</b> a panel channel.</p>
                <div style="background:#313338;border-radius:8px;padding:16px;color:#f2f3f5">
                    <div style="display:flex;gap:12px"><img src="${guildIconUrl(g,64)}" style="width:40px;height:40px;border-radius:50%"><div><div style="font-weight:700">${g.name} <span style="color:#b5bac1;font-weight:400;font-size:12px">Today at 12:00</span></div>
                        ${panels.slice(0,1).map(p=> panelEmbedPreview(p).replace(/var\(--[^)]+\)/g, "#2b2d31")).join("")}
                        <div style="margin-top:8px;display:flex;gap:8px"><span style="background:#2b2d31;border:1px solid #404249;padding:6px 12px;border-radius:4px;font-size:12px">🔽 Choose a service to begin</span></div>
                    </div></div>
                </div>
                <div class="notice notice-info" style="margin-top:12px">This mirrors <code>embeds.panel()</code> + <code>panels.buildPanelComponents()</code> — dropdown + banner + fields. Deploy creates/updates the message in the panel channel.</div>
            </div>
        </div>
        <script>
            function switchTab(id){
                document.querySelectorAll('.tab-pane').forEach(el=> el.style.display='none');
                document.querySelectorAll('.tab').forEach(el=> el.classList.remove('active'));
                document.getElementById('tab-'+id).style.display='block';
                event.target.classList.add('active');
            }
        </script>
    </div>`;
    res.send(layout({ title:`Demo — ${g.name}`, body: html }));
});

// ---- Real OAuth ----
app.get("/login", (req,res)=>{
    if (!CLIENT_ID) return res.send(layout({ title:"OAuth Error", body:`<div class="container"><div class="notice notice-error">CLIENT_ID not set in .env — cannot start OAuth. Use <a href="/demo">Demo</a>.</div><p><a href="/demo" class="btn btn-primary">Enter Demo →</a></p></div>` }));
    if (!OAUTH_CONFIGURED) {
        // still allow attempt but warn; Discord will return invalid_client
        console.warn("[dashboard] login attempt with unconfigured CLIENT_SECRET");
    }
    const url = `https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&scope=identify%20guilds`;
    res.redirect(url);
});

app.get("/callback", async (req,res)=>{
    const code = req.query.code;
    const error = req.query.error;
    const errorDesc = req.query.error_description;
    if (error) {
        return res.send(layout({ title:"OAuth Error", body:`<div class="container"><div class="notice notice-error"><b>OAuth failed:</b> ${error} — ${errorDesc || ""}</div><div class="card"><h3>oauth2 invalid?</h3><p style="color:var(--muted)">Discord returned <code>${error}</code>. Common causes:</p><ul style="color:var(--text2);line-height:1.7"><li><code>invalid_client</code> — <code>CLIENT_SECRET</code> wrong or app not found</li><li><code>redirect_uri</code> mismatch — <code>PUBLIC_BASE_URL</code> must exactly match Discord Developer Portal → OAuth2 → Redirects</li><li>Current redirect: <code>${REDIRECT_URI}</code></li><li><code>CLIENT_ID</code>: <code>${CLIENT_ID}</code></li></ul><p><a href="/demo" class="btn btn-primary">Enter Demo (no OAuth) →</a> <a href="/" class="btn btn-ghost">← Home</a> <a href="/login" class="btn btn-demo">Retry login</a></p></div></div>` }));
    }
    if(!code) return res.send(layout({ title:"OAuth", body:`<div class="container"><div class="notice notice-error">No code — <a href="/demo">use Demo</a></div></div>` }));
    try{
        const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
            method:"POST",
            headers:{ "Content-Type":"application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type:"authorization_code", code, redirect_uri: REDIRECT_URI })
        });
        const tokenData = await tokenRes.json();
        if(!tokenData.access_token) {
            const err = tokenData.error || "unknown_error";
            const desc = tokenData.error_description || JSON.stringify(tokenData);
            console.warn("[dashboard] token failed", tokenData);
            return res.send(layout({ title:"OAuth Invalid", body:`<div class="container"><div class="notice notice-error"><b>oauth2 invalid:</b> Discord token exchange failed — <code>${err}</code><br><small>${desc}</small></div><div class="card"><h3>Fix or use Demo</h3><p style="color:var(--muted)">Your <code>CLIENT_SECRET</code> is invalid, expired, or <code>PUBLIC_BASE_URL</code> doesn't match the redirect in <a href="https://discord.com/developers/applications/${CLIENT_ID}/oauth2/general" target="_blank">Developer Portal</a>.</p><ul style="color:var(--text2)"><li>Current <code>REDIRECT_URI</code>: <code>${REDIRECT_URI}</code></li><li>Must be allow-listed exactly (including port) in portal</li><li>After fixing, restart dashboard: <code>npm run dev</code></li></ul><div style="display:flex;gap:10px;flex-wrap:wrap"><a href="/demo" class="btn btn-primary">Enter Demo (no login) →</a><a href="/demo/login" class="btn btn-ghost">Demo Login → Dashboard</a><a href="/" class="btn btn-demo">Home</a></div><details style="margin-top:12px"><summary style="cursor:pointer;color:var(--muted)">Raw Discord response</summary><pre>${JSON.stringify(tokenData,null,2)}</pre></details></div></div>` }));
        }
        const userRes = await fetch("https://discord.com/api/users/@me", { headers:{ Authorization:`Bearer ${tokenData.access_token}` }});
        if(!userRes.ok) {
            const txt = await userRes.text().catch(()=> "");
            return res.send(layout({ title:"OAuth", body:`<div class="container"><div class="notice notice-error">Failed to fetch user: ${userRes.status} — <a href="/demo">use Demo</a></div><pre>${txt.slice(0,1000)}</pre></div>` }));
        }
        const user = await userRes.json();
        req.session.user = user;
        req.session.accessToken = tokenData.access_token;
        req.session.isDemo = false;
        res.redirect("/dashboard");
    }catch(e){
        console.error("[dashboard] callback error", e);
        res.send(layout({ title:"OAuth Error", body:`<div class="container"><div class="notice notice-error">OAuth error: ${e.message} — <a href="/demo">use Demo</a></div><p><a href="/demo" class="btn btn-primary">Enter Demo →</a></p></div>` }));
    }
});

app.get("/dashboard", requireAuth, async (req,res)=>{
    const demo = isDemoSession(req);
    const owned = demo ? DEMO_GUILDS : await getOwnedGuilds(req.session.accessToken);
    if (!demo && owned === null) {
        // OAuth invalid mid-session — show error + demo fallback
        return res.send(layout({ title:"Dashboard — OAuth Invalid", body:`<div class="container"><div class="notice notice-error"><b>oauth2 invalid</b> — Discord rejected your token (maybe expired or CLIENT_SECRET changed). Please <a href="/logout">logout</a> and login again, or use Demo.</div><p><a href="/demo" class="btn btn-primary">Enter Demo →</a> <a href="/logout" class="btn btn-ghost">Logout</a></p></div>` }));
    }
    const botGuilds = demo ? new Set(DEMO_GUILDS.filter(g=>g.bot).map(g=>g.id)) : await getBotGuilds();
    const list = demo ? DEMO_GUILDS : (owned || []);
    const ownedWithBot = list.filter(g=> botGuilds.has(g.id));
    const ownedWithoutBot = list.filter(g=> !botGuilds.has(g.id));
    let html = `<div class="container">
        <div class="hero">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><h1 style="margin:0">✦ Your Servers — ${req.session.user.username}</h1>${demo ? '<span class="badge badge-demo">DEMO SESSION</span>' : ''}</div>
            <p>Found <b>${list.length}</b> owned servers with <code>MANAGE_GUILD</code>. <b>${ownedWithBot.length}</b> have A.N.G.E.L., ${ownedWithoutBot.length} need invite. ${demo ? '<b style="color:var(--accent)">Demo session — mock data</b> • <a href="/demo">view demo guilds</a>' : ''}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><a href="/logout" class="btn btn-ghost">Logout</a><a href="/" class="btn btn-demo">Home</a>${demo ? '<a href="/demo" class="btn btn-primary">Demo guilds →</a>' : ''}</div>
        </div>
        ${demo ? '<div class="notice notice-info">Demo session active — this mimics the real <code>/dashboard</code> but with mock guilds from <code>DEMO_GUILDS</code>. No real Discord API call was made.</div>' : ''}
        <h2>With A.N.G.E.L. — Configurable</h2>`;
    for(const g of ownedWithBot){
        // try DB, fallback to mocks
        const cfg = demo ? { logChannelId:"demo" } : await safePrisma(p=> p.guildConfig.findUnique({ where:{ guildId:g.id }}), null);
        const panelsCount = demo ? (DEMO_PANELS[g.id]?.length ?? 0) : await safePrisma(p=> p.panel.count({ where:{ guildId:g.id }}), 0);
        html += `<div class="guild">
            <img src="${guildIconUrl(g)}" alt="" onerror="this.style.display='none'">
            <div style="flex:1;min-width:0"><b>${g.name}</b><br><span style="color:var(--muted);font-size:12px">${g.id}</span><br><span class="badge badge-live">Live</span> ${panelsCount} panels • ${cfg?'configured':'not configured'}</div>
            <a class="btn btn-primary" href="${demo ? `/demo/guild/${g.id}` : `/guild/${g.id}`}">Configure${demo ? " (demo)" : ""}</a>
        </div>`;
    }
    if (ownedWithBot.length===0) html += `<div class="notice notice-warn">No guilds with bot found. Invite the bot to a server you own, or check the Demo.</div>`;
    html += `<h2 style="margin-top:22px">Without Bot</h2>`;
    if (ownedWithoutBot.length===0) html += `<p style="color:var(--muted)">All your owned servers already have A.N.G.E.L. ✨</p>`;
    for(const g of ownedWithoutBot){
        html += `<div class="guild" style="opacity:.95">
            <img src="${guildIconUrl(g)}" alt="">
            <div style="flex:1"><b>${g.name}</b><br><span style="color:var(--muted);font-size:12px">${g.id}</span><br><span class="badge badge-missing">Invite needed</span></div>
            <a class="btn btn-invite" href="https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands&guild_id=${g.id}" target="_blank">Invite</a>
        </div>`;
    }
    html += `</div>`;
    res.send(layout({ title:"Dashboard", body: html }));
});

app.get("/guild/:id", requireAuth, async (req,res)=>{
    const gid = req.params.id;
    const demo = isDemoSession(req);
    // in demo, skip owned check but mimic it
    let owned = demo ? DEMO_GUILDS : await getOwnedGuilds(req.session.accessToken);
    if (!demo && owned === null) return res.send(layout({ title:"OAuth Invalid", body:`<div class="container"><div class="notice notice-error">OAuth invalid — cannot verify ownership. <a href="/demo">Use Demo</a></div></div>` }));
    if(!demo && !owned.find(g=>g.id===gid)) return res.status(403).send(layout({ title:"403", body:`<div class="container"><div class="notice notice-error">Not owner with MANAGE_GUILD or not in guild list — <a href="/dashboard">back</a></div></div>` }));
    if(demo && !DEMO_GUILDS.find(g=>g.id===gid)) return res.status(404).send(layout({ title:"Not found", body:`<div class="container">Demo guild not found</div>` }));
    const botGuilds = demo ? new Set(DEMO_GUILDS.filter(g=>g.bot).map(g=>g.id)) : await getBotGuilds();
    if(!demo && !botGuilds.has(gid)) return res.send(layout({ title:"Invite", body:`<div class="container"><h1>Bot not in guild ${gid}</h1><p><a class="btn btn-invite" href="https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands&guild_id=${gid}">Invite A.N.G.E.L.</a></p><p><a href="/dashboard">← Back</a></p></div>` }));
    if(demo && !botGuilds.has(gid)) return res.send(layout({ title:"Invite", body:`<div class="container"><h1>Demo: bot not in ${gid}</h1><p>This is demo — invite is mocked.</p></div>` }));
    // demo: serve demo data but via real dashboard path for realism
    if (demo) return res.redirect(`/demo/guild/${gid}`);
    // real DB
    const cfg = await safePrisma(p=> p.guildConfig.findUnique({ where:{ guildId:gid }}), null);
    const panels = await safePrisma(p=> p.panel.findMany({ where:{ guildId:gid }}), []);
    const types = await safePrisma(p=> p.ticketType.findMany({ where:{ guildId:gid }}), []);
    const am = cfg ? (()=>{ try{ return JSON.parse(cfg.automod||"{}"); }catch{ return {}; }})() : {};
    const modules = cfg ? (()=>{ try{ return JSON.parse(cfg.modules||"{}"); }catch{ return {}; }})() : {};
    let html = `<div class="container">
        <h1 style="color:var(--accent)">✦ Configure ${gid}</h1>
        <p><a href="/dashboard">← Back to guild list</a> • <a href="/demo">demo</a></p>
        <div class="card"><h3>GuildConfig</h3>
        <form method="POST" action="/guild/${gid}/save">
            <div class="field"><label>Log Channel ID</label><input name="logChannelId" value="${cfg?.logChannelId??""}" placeholder="channel id"></div>
            <div class="field"><label>ModLog Channel ID</label><input name="modLogChannelId" value="${cfg?.modLogChannelId??""}"></div>
            <div class="field"><label>Welcome Channel ID</label><input name="welcomeChannelId" value="${cfg?.welcomeChannelId??""}"></div>
            <div class="field"><label>Prefix</label><input name="prefix" value="${cfg?.prefix??"!"}"></div>
            <button class="btn btn-primary" type="submit">Save GuildConfig</button>
        </form></div>
        <div class="card"><h3>Panels (${panels.length})</h3>`;
    for(const p of panels){
        html += `<div style="border:1px solid var(--border);border-radius:10px;padding:12px;margin:8px 0"><b>${p.panelType}</b> — ${p.enabled?'🟢 Enabled':'🔴 Disabled'} — Channel: ${p.channelId??"—"} — <a href="/guild/${gid}/panel/${p.panelType}">Edit</a><br><small style="color:var(--muted)">${(p.title??"").slice(0,80)}</small>${panelEmbedPreview({...p, description:p.description||""})}</div>`;
    }
    html += `</div>
        <div class="card"><h3>TicketTypes (${types.length})</h3><a class="btn btn-ghost" href="/guild/${gid}/types">Manage types →</a></div>
        <div class="card"><h3>Automod</h3><pre>${JSON.stringify(am,null,2).slice(0,4000)}</pre><a class="btn btn-ghost" href="/guild/${gid}/automod">Edit automod →</a></div>
        <div class="card"><h3>Modules</h3><pre>${JSON.stringify(modules,null,2)}</pre></div>
        </div>`;
    res.send(layout({ title:`Configure ${gid}`, body: html }));
});

// ---- Save routes (real, but demo sessions are read-only mocks) ----
app.post("/guild/:id/save", requireAuth, async (req,res)=>{
    if (isDemoSession(req)) return res.send(layout({ title:"Demo", body:`<div class="container"><div class="notice notice-info">Demo session — no DB writes. This would save <code>GuildConfig</code> for <code>${req.params.id}</code>.</div><p><a href="/demo/guild/${req.params.id}">← Back to demo</a></p></div>` }));
    const gid=req.params.id;
    const owned = await getOwnedGuilds(req.session.accessToken);
    if(!owned || !owned.find(g=>g.id===gid)) return res.status(403).send("Not owner");
    const { logChannelId, modLogChannelId, welcomeChannelId, prefix } = req.body;
    await safePrisma(p=> p.guildConfig.upsert({
        where:{ guildId:gid },
        update:{ logChannelId: logChannelId||null, modLogChannelId: modLogChannelId||null, welcomeChannelId: welcomeChannelId||null, prefix: prefix||"!" },
        create:{ guildId:gid, logChannelId: logChannelId||null, modLogChannelId: modLogChannelId||null, welcomeChannelId: welcomeChannelId||null, prefix: prefix||"!" }
    }));
    res.redirect(`/guild/${gid}`);
});

app.get("/guild/:id/panel/:type", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const {id, type} = req.params;
    const panel = await safePrisma(p=> p.panel.findUnique({ where:{ guildId_panelType:{ guildId:id, panelType:type }}}), null);
    if(!panel) return res.send(layout({ title:"Panel", body:`<div class="container">Panel not found — <a href="/guild/${id}">back</a></div>` }));
    res.send(layout({ title:`Panel ${type}`, body:`<div class="container"><h1>Panel ${type}</h1><pre>${JSON.stringify(panel,null,2)}</pre><form method="POST" action="/guild/${id}/panel/${type}/save"><div class="field"><label>Title</label><input name="title" value="${panel.title??""}"></div><div class="field"><label>Description</label><textarea name="description" style="height:120px">${panel.description??""}</textarea></div><div class="field"><label>Enabled</label><select name="enabled"><option value="true" ${panel.enabled?"selected":""}>Enabled</option><option value="false" ${!panel.enabled?"selected":""}>Disabled</option></select></div><button class="btn btn-primary" type="submit">Save</button></form><p><a href="/guild/${id}">Back</a></p></div>` }));
});
app.post("/guild/:id/panel/:type/save", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const {id, type} = req.params;
    const { title, description, enabled } = req.body;
    await safePrisma(p=> p.panel.update({ where:{ guildId_panelType:{ guildId:id, panelType:type }}, data:{ title, description, enabled: enabled==="true" }}));
    res.redirect(`/guild/${id}`);
});

app.get("/guild/:id/types", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const id=req.params.id;
    const owned = await getOwnedGuilds(req.session.accessToken);
    if(!owned || !owned.find(g=>g.id===id)) return res.status(403).send("Not owner");
    const types = await safePrisma(p=> p.ticketType.findMany({ where:{ guildId:id }}), []);
    let html = `<div class="container"><h1>Ticket Types — ${id}</h1><p><a href="/guild/${id}">← Back</a></p>`;
    for(const t of types){
        html += `<div class="card"><b>${t.emoji??""} ${t.displayName}</b> (\`${t.key}\`) — ${t.enabled?"🟢":"🔴"}<br><small style="color:var(--muted)">${t.description??""}</small><br>Category: ${t.categoryId??"auto"} • Prefix: ${t.channelPrefix} • Cooldown:${t.cooldown}s • Max:${t.maxOpen}<br><a href="/guild/${id}/types/${t.id}/delete" onclick="return confirm('Delete?')">Delete</a></div>`;
    }
    html += `<div class="card"><h3>Create Type</h3><form method="POST" action="/guild/${id}/types/create"><div class="field"><label>Key</label><input name="key" required></div><div class="field"><label>Display Name</label><input name="displayName" required></div><div class="field"><label>Emoji</label><input name="emoji"></div><div class="field"><label>PanelType</label><select name="panelType"><option>ORDER</option><option>ASSISTANCE</option></select></div><button class="btn btn-primary">Create</button></form></div></div>`;
    res.send(layout({ title:"Ticket Types", body: html }));
});
app.post("/guild/:id/types/create", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const id=req.params.id;
    const { key, displayName, emoji, panelType } = req.body;
    await safePrisma(p=> p.ticketType.create({ data:{ guildId:id, panelType: panelType||"ORDER", key: key.toLowerCase().replace(/[^a-z0-9_-]/g,"-"), displayName, emoji: emoji||null }}));
    res.redirect(`/guild/${id}/types`);
});
app.get("/guild/:id/types/:tid/delete", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    await safePrisma(p=> p.ticketType.delete({ where:{ id:req.params.tid }}));
    res.redirect(`/guild/${req.params.id}/types`);
});
app.get("/guild/:id/automod", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const id=req.params.id;
    const cfg = await safePrisma(p=> p.guildConfig.findUnique({ where:{ guildId:id }}), null);
    const am = cfg ? (()=>{ try{ return JSON.parse(cfg.automod||"{}"); }catch{ return {}; }})() : {};
    res.send(layout({ title:"Automod", body:`<div class="container"><h1>Automod — ${id}</h1><p><a href="/guild/${id}">← Back</a></p><form method="POST" action="/guild/${id}/automod/save"><div class="field"><label>Automod JSON</label><textarea name="automod" style="height:360px">${JSON.stringify(am,null,2)}</textarea></div><button class="btn btn-primary">Save Automod JSON</button></form><p style="color:var(--muted)">Detectors: spam, duplicate, mentions, invites, links, words, caps, emoji, raid — edit JSON directly for now.</p></div>` }));
});
app.post("/guild/:id/automod/save", requireAuth, async (req,res)=>{
    if(isDemoSession(req)) return res.redirect(`/demo/guild/${req.params.id}`);
    const id=req.params.id;
    try{
        const parsed = JSON.parse(req.body.automod);
        const cfg = await safePrisma(p=> p.guildConfig.findUnique({ where:{ guildId:id }}), null);
        const current = cfg ? (()=>{ try{ return JSON.parse(cfg.automod||"{}"); }catch{ return {}; }})() : {};
        const merged = { ...current, ...parsed };
        await safePrisma(p=> p.guildConfig.upsert({ where:{ guildId:id }, update:{ automod: JSON.stringify(merged) }, create:{ guildId:id, automod: JSON.stringify(merged) }}));
    }catch(e){ return res.send(layout({ title:"Error", body:`<div class="container"><div class="notice notice-error">Invalid JSON: ${e.message}</div></div>` })); }
    res.redirect(`/guild/${id}`);
});

app.get("/logout", (req,res)=>{ req.session.destroy(()=>res.redirect("/")); });

// 404
app.use((req,res)=> res.status(404).send(layout({ title:"404", body:`<div class="container"><h1>404 — Not found</h1><p><a href="/">Home</a> • <a href="/demo">Demo</a></p></div>` })));

// Start
app.listen(PORT, HOST, ()=> {
    console.log(`\n✦ A.N.G.E.L. Dashboard — listening on ${HOST}:${PORT}`);
    console.log(`  Local:  http://localhost:${PORT}`);
    console.log(`  Public: ${PUBLIC_BASE}`);
    console.log(`  Demo:   http://localhost:${PORT}/demo   (no OAuth needed — use when oauth2 invalid)`);
    console.log(`  Demo login: http://localhost:${PORT}/demo/login  → /dashboard with mock guilds`);
    console.log(`  OAuth:  ${OAUTH_CONFIGURED ? "configured" : "NOT configured — demo fallback active"}  (CLIENT_ID=${CLIENT_ID||"—"})`);
    if(!OAUTH_CONFIGURED) console.log(`  → Fix: set CLIENT_ID + CLIENT_SECRET in .env and allow-list ${REDIRECT_URI} in Discord Developer Portal OAuth2 Redirects`);
    console.log("");
});
