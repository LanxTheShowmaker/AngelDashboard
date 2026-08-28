import "dotenv/config";
import express from "express";
import session from "express-session";
import fetch from "node-fetch";
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL || "file:C:/Users/ultim/Documents/WingzBot/prisma/wings.db" } }
});

const PORT = process.env.DASHBOARD_PORT || 9875;
const HOST = "0.0.0.0";
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const REDIRECT_URI = process.env.PUBLIC_BASE_URL ? `${process.env.PUBLIC_BASE_URL}/callback` : `http://localhost:${PORT}/callback`;
const SESSION_SECRET = process.env.SESSION_SECRET || "change_me";

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({ secret: SESSION_SECRET, resave: false, saveUninitialized: false, cookie: { maxAge: 24*60*60*1000 } }));
app.use(express.static(path.join(__dirname, "public")));

// Helpers
function requireAuth(req, res, next){ if(!req.session.user) return res.redirect("/login"); next(); }
async function getOwnedGuilds(accessToken){
    const res = await fetch("https://discord.com/api/users/@me/guilds", { headers:{ Authorization:`Bearer ${accessToken}` }});
    if(!res.ok) return [];
    const guilds = await res.json();
    // MANAGE_GUILD 0x20
    return guilds.filter(g => (g.permissions & 0x20) === 0x20);
}
async function getBotGuilds(){
    const token = process.env.DISCORD_TOKEN;
    if(!token) return new Set();
    const res = await fetch("https://discord.com/api/users/@me/guilds", { headers:{ Authorization:`Bot ${token}` }});
    if(!res.ok) return new Set();
    const guilds = await res.json();
    return new Set(guilds.map(g=>g.id));
}

app.get("/", (req,res)=>{
    if(req.session.user) return res.redirect("/dashboard");
    res.send(`<html><head><title>A.N.G.E.L. Dashboard</title><style>body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0} a{background:#9b8ecf;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600} h1{color:#9b8ecf} a.demo{background:transparent;border:1px solid #334155;color:#cbd5e1}</style></head><body><h1>✦ A.N.G.E.L. Dashboard</h1><p>Heavenly service — per-guild configurator</p><a href="/login">Login with Discord</a> <a class="demo" href="/demo">View Demo (no login)</a><p style="margin-top:12px;color:#94a3b8">Separate from bot working dir • Finds every owned server with perms</p>${!CLIENT_SECRET ? '<p style="color:#f87171;margin-top:8px">⚠ OAuth not configured — use Demo or set CLIENT_SECRET in .env</p>' : ''}</body></html>`);
});

// --- DEMO VARIANT (no OAuth) ---
const DEMO_GUILDS = [
    { id:"111111111111111111", name:"Cryx Designs", icon:"a_abc123", owner:true, bot:true, panels:4, configured:true },
    { id:"222222222222222222", name:"Heavenly Café", icon:null, owner:true, bot:true, panels:2, configured:true },
    { id:"333333333333333333", name:"Pixel Atelier", icon:"bcd234", owner:true, bot:false, panels:0, configured:false },
];
app.get("/demo", async (req,res)=>{
    let html = `<html><head><title>Demo — A.N.G.E.L.</title><style>
        body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px}
        h1{color:#9b8ecf} .guild{background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:16px;margin:12px 0;display:flex;align-items:center;gap:16px}
        .guild img{width:64px;height:64px;border-radius:12px;background:#2a2a30}
        .badge{padding:4px 8px;border-radius:999px;font-size:12px;font-weight:600}
        .live{background:#6ee7b7;color:#0f0f12} .missing{background:#f87171;color:white} .demo{padding:4px 8px;border-radius:999px;background:#334155;color:#cbd5e1;font-size:11px}
        a.btn{background:#9b8ecf;color:white;padding:8px 16px;border-radius:8px;text-decoration:none;font-weight:600}
        a.invite{background:#5865F2}
        </style></head><body>
        <h1>✦ Demo — Your Servers <span class="demo">DEMO MODE • No login required</span></h1>
        <p>Mock of <b>finds every owned server with perms</b> • <b>3</b> owned, <b>2</b> with bot, 1 needs invite.</p>
        <p><a href="/">← Home</a> • <a href="/login" style="color:#94a3b8">Try real OAuth</a></p>
        <h2>With A.N.G.E.L. — Configurable</h2>`;
    for(const g of DEMO_GUILDS.filter(x=>x.bot)){
        html += `<div class="guild"><img src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png" onerror="this.style.display='none'"><div style="flex:1"><b>${g.name}</b><br><span style="color:#94a3b8">${g.id}</span><br><span class="badge live">Live</span> ${g.panels} panels • ${g.configured?'configured':'not configured'}</div><a class="btn" href="/demo/guild/${g.id}">Configure →</a></div>`;
    }
    html += `<h2>Without Bot</h2>`;
    for(const g of DEMO_GUILDS.filter(x=>!x.bot)){
        html += `<div class="guild"><img src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png" onerror="this.style.display='none'"><div style="flex:1"><b>${g.name}</b><br><span style="color:#94a3b8">${g.id}</span><br><span class="badge missing">Invite needed</span></div><a class="btn invite" href="#">Invite (demo)</a></div>`;
    }
    html += `<div style="margin-top:24px;background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:16px"><h3>What Demo Shows</h3><ul style="color:#cbd5e1"><li>OAuth guild discovery (MANAGE_GUILD) → bot guild intersect</li><li>Per-guild panel/ticket/automod config (mock data)</li><li>Separate from bot dir, 0.0.0.0:9875</li></ul></div></body></html>`;
    res.send(html);
});
app.get("/demo/guild/:id", async (req,res)=>{
    const g = DEMO_GUILDS.find(x=>x.id===req.params.id);
    if(!g) return res.status(404).send("Demo guild not found");
    if(!g.bot) return res.send(`<html><body style="font-family:system-ui;background:#0f0f12;color:#e2e8f0;padding:24px"><h1>${g.name} — Not installed</h1><p>Demo: bot not in this guild. In real mode you'd see an Invite button.</p><p><a href="/demo">← Back to demo</a></p></body></html>`);
    const mockPanels = [
        { panelType:"ORDER", enabled:true, channelId:"123", title:"Place Your Order" },
        { panelType:"ASSISTANCE", enabled:true, channelId:"124", title:"Assistance" },
        { panelType:"REGULATIONS", enabled:false, channelId:null, title:"Regulations" },
        { panelType:"DASHBOARD", enabled:true, channelId:"125", title:"Dashboard" },
    ];
    const mockTypes = [{key:"uniform", displayName:"Uniform", emoji:"👕"}, {key:"gfx", displayName:"GFX", emoji:"🎨"}];
    const mockAutomod = { enabled:true, detectors:{ spam:{enabled:true}, words:{enabled:true, rules:[{phrase:"badword", match:"phrase"}]} }, whitelistDomains:["example.com"] };
    let html = `<html><head><title>Demo Config ${g.name}</title><style>
        body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px}
        h1{color:#9b8ecf} .card{background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:16px;margin:12px 0}
        input,textarea,select{width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0}
        button{background:#9b8ecf;color:white;padding:10px 18px;border:none;border-radius:8px;font-weight:600}
        a{color:#7dd3fc} pre{background:#0f172a;padding:12px;border-radius:8px;overflow:auto}
        </style></head><body>
        <h1>✦ Demo Configure — ${g.name} <span style="font-size:14px;background:#334155;padding:4px 8px;border-radius:999px">DEMO</span></h1>
        <p><a href="/demo">← Back to demo guild list</a> • This is mock data — no DB writes</p>
        <div class="card"><h3>GuildConfig (mock)</h3><p>Log: #server-log • ModLog: #mod-log • Welcome: #welcome • Prefix: !</p><button onclick="alert('Demo: would save GuildConfig')">Save (demo)</button></div>
        <div class="card"><h3>Panels (${mockPanels.length})</h3>`;
    for(const p of mockPanels) html += `<div style="border:1px solid #334155;border-radius:8px;padding:12px;margin:8px 0"><b>${p.panelType}</b> — ${p.enabled?'🟢 Enabled':'🔴 Disabled'} — Channel: ${p.channelId??"—"} — ${p.title}<br><small><a href="#" onclick="alert('Demo: edit panel');return false">Edit</a> • <a href="#" onclick="alert('Demo: preview panel');return false">Preview</a> • <a href="#" onclick="alert('Demo: deploy panel');return false">Deploy</a></small></div>`;
    html += `</div><div class="card"><h3>TicketTypes (${mockTypes.length})</h3>${mockTypes.map(t=>`<div>• ${t.emoji} <b>${t.displayName}</b> (\`${t.key}\`)</div>`).join("")}<p><a href="#" onclick="alert('Demo: manage types');return false">Manage types →</a></p></div>
        <div class="card"><h3>Automod (mock)</h3><pre>${JSON.stringify(mockAutomod,null,2)}</pre><p><a href="#" onclick="alert('Demo: edit automod JSON');return false">Edit automod</a></p></div>
        <div class="card"><h3>Modules</h3><pre>{"moderation":true,"automod":true,"leveling":true,"economy":true}</pre></div>
        </body></html>`;
    res.send(html);
});

app.get("/login", (req,res)=>{
    if(!CLIENT_ID) return res.send("CLIENT_ID not set in .env");
    const url = `https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=code&scope=identify%20guilds`;
    res.redirect(url);
});

app.get("/callback", async (req,res)=>{
    const code = req.query.code;
    if(!code) return res.send("No code");
    try{
        const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
            method:"POST",
            headers:{ "Content-Type":"application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type:"authorization_code", code, redirect_uri: REDIRECT_URI })
        });
        const tokenData = await tokenRes.json();
        if(!tokenData.access_token) return res.send("Token failed: "+JSON.stringify(tokenData));
        const userRes = await fetch("https://discord.com/api/users/@me", { headers:{ Authorization:`Bearer ${tokenData.access_token}` }});
        const user = await userRes.json();
        req.session.user = user;
        req.session.accessToken = tokenData.access_token;
        res.redirect("/dashboard");
    }catch(e){ res.send("OAuth error: "+e.message); }
});

app.get("/dashboard", requireAuth, async (req,res)=>{
    const owned = await getOwnedGuilds(req.session.accessToken);
    const botGuilds = await getBotGuilds();
    const ownedWithBot = owned.filter(g=> botGuilds.has(g.id));
    const ownedWithoutBot = owned.filter(g=> !botGuilds.has(g.id));
    let html = `<html><head><title>Dashboard — A.N.G.E.L.</title><style>
        body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px}
        h1{color:#9b8ecf} .guild{background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:16px;margin:12px 0;display:flex;align-items:center;gap:16px}
        .guild img{width:64px;height:64px;border-radius:12px;background:#2a2a30}
        .badge{padding:4px 8px;border-radius:999px;font-size:12px;font-weight:600}
        .live{background:#6ee7b7;color:#0f0f12} .missing{background:#f87171;color:white}
        a.btn{background:#9b8ecf;color:white;padding:8px 16px;border-radius:8px;text-decoration:none;font-weight:600}
        a.invite{background:#5865F2}
        </style></head><body>
        <h1>✦ Your Servers — ${req.session.user.username}</h1>
        <p>Found <b>${owned.length}</b> owned servers with MANAGE_GUILD. <b>${ownedWithBot.length}</b> have A.N.G.E.L., ${ownedWithoutBot.length} need invite.</p>
        <h2>With A.N.G.E.L. — Configurable</h2>`;
    for(const g of ownedWithBot){
        const cfg = await prisma.guildConfig.findUnique({ where:{ guildId:g.id }}).catch(()=>null);
        const panels = await prisma.panel.count({ where:{ guildId:g.id }}).catch(()=>0);
        html += `<div class="guild"><img src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png" onerror="this.style.display='none'"><div style="flex:1"><b>${g.name}</b><br><span style="color:#94a3b8">${g.id}</span><br><span class="badge live">Live</span> ${panels} panels • ${cfg?'configured':'not configured'}</div><a class="btn" href="/guild/${g.id}">Configure</a></div>`;
    }
    html += `<h2>Without Bot</h2>`;
    for(const g of ownedWithoutBot){
        html += `<div class="guild"><img src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png" onerror="this.style.display='none'"><div style="flex:1"><b>${g.name}</b><br><span style="color:#94a3b8">${g.id}</span><br><span class="badge missing">Invite needed</span></div><a class="btn invite" href="https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands&guild_id=${g.id}" target="_blank">Invite</a></div>`;
    }
    html += `<p style="margin-top:24px"><a href="/logout">Logout</a> • <a href="/">Home</a></p></body></html>`;
    res.send(html);
});

app.get("/guild/:id", requireAuth, async (req,res)=>{
    const gid = req.params.id;
    const owned = await getOwnedGuilds(req.session.accessToken);
    if(!owned.find(g=>g.id===gid)) return res.status(403).send("Not owner with MANAGE_GUILD or not in guild list");
    const botGuilds = await getBotGuilds();
    if(!botGuilds.has(gid)) return res.send(`Bot not in guild ${gid} — <a href="https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands&guild_id=${gid}">Invite</a>`);
    const cfg = await prisma.guildConfig.findUnique({ where:{ guildId:gid }}).catch(()=>null);
    const panels = await prisma.panel.findMany({ where:{ guildId:gid }}).catch(()=>[]);
    const types = await prisma.ticketType.findMany({ where:{ guildId:gid }}).catch(()=>[]);
    const am = cfg ? JSON.parse(cfg.automod||"{}") : {};
    const modules = cfg ? JSON.parse(cfg.modules||"{}") : {};
    let html = `<html><head><title>Config ${gid}</title><style>
        body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px}
        h1{color:#9b8ecf} .card{background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:16px;margin:12px 0}
        label{display:block;margin:8px 0;color:#cbd5e1} input,select,textarea{width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0}
        button{background:#9b8ecf;color:white;padding:10px 18px;border:none;border-radius:8px;font-weight:600;cursor:pointer}
        a{color:#7dd3fc}
        </style></head><body>
        <h1>✦ Configure ${gid}</h1>
        <p><a href="/dashboard">← Back to guild list</a></p>
        <div class="card"><h3>GuildConfig</h3>
        <form method="POST" action="/guild/${gid}/save">
            <label>Log Channel ID <input name="logChannelId" value="${cfg?.logChannelId??""}" placeholder="channel id"></label>
            <label>ModLog Channel ID <input name="modLogChannelId" value="${cfg?.modLogChannelId??""}"></label>
            <label>Welcome Channel ID <input name="welcomeChannelId" value="${cfg?.welcomeChannelId??""}"></label>
            <label>Prefix <input name="prefix" value="${cfg?.prefix??"!"}"></label>
            <button type="submit">Save GuildConfig</button>
        </form></div>
        <div class="card"><h3>Panels (${panels.length})</h3>`;
    for(const p of panels){
        html += `<div style="border:1px solid #334155;border-radius:8px;padding:12px;margin:8px 0"><b>${p.panelType}</b> — ${p.enabled?'🟢 Enabled':'🔴 Disabled'} — Channel: ${p.channelId??"—"} — <a href="/guild/${gid}/panel/${p.panelType}">Edit</a><br><small>${(p.title??"").slice(0,80)}</small></div>`;
    }
    html += `</div>
        <div class="card"><h3>TicketTypes (${types.length})</h3><a href="/guild/${gid}/types">Manage types</a></div>
        <div class="card"><h3>Automod</h3><pre style="background:#0f172a;padding:12px;border-radius:8px;overflow:auto">${JSON.stringify(am,null,2).slice(0,3000)}</pre><a href="/guild/${gid}/automod">Edit automod</a></div>
        <div class="card"><h3>Modules</h3><pre>${JSON.stringify(modules,null,2)}</pre></div>
        </body></html>`;
    res.send(html);
});

app.post("/guild/:id/save", requireAuth, async (req,res)=>{
    const gid=req.params.id;
    const owned = await getOwnedGuilds(req.session.accessToken);
    if(!owned.find(g=>g.id===gid)) return res.status(403).send("Not owner");
    const { logChannelId, modLogChannelId, welcomeChannelId, prefix } = req.body;
    await prisma.guildConfig.upsert({
        where:{ guildId:gid },
        update:{ logChannelId: logChannelId||null, modLogChannelId: modLogChannelId||null, welcomeChannelId: welcomeChannelId||null, prefix: prefix||"!" },
        create:{ guildId:gid, logChannelId: logChannelId||null, modLogChannelId: modLogChannelId||null, welcomeChannelId: welcomeChannelId||null, prefix: prefix||"!" }
    }).catch(e=>console.error(e));
    res.redirect(`/guild/${gid}`);
});

app.get("/guild/:id/panel/:type", requireAuth, async (req,res)=>{
    const {id, type} = req.params;
    const panel = await prisma.panel.findUnique({ where:{ guildId_panelType:{ guildId:id, panelType:type }}}).catch(()=>null);
    if(!panel) return res.send("Panel not found");
    res.send(`<html><body style="font-family:system-ui;background:#0f0f12;color:#e2e8f0;padding:24px"><h1>Panel ${type}</h1><pre>${JSON.stringify(panel,null,2)}</pre><form method="POST" action="/guild/${id}/panel/${type}/save"><label>Title <input name="title" value="${panel.title??""}" style="width:100%"></label><br><label>Description <textarea name="description" style="width:100%;height:120px">${panel.description??""}</textarea></label><br><label>Enabled <select name="enabled"><option value="true" ${panel.enabled?"selected":""}>Enabled</option><option value="false" ${!panel.enabled?"selected":""}>Disabled</option></select></label><br><button type="submit" style="background:#9b8ecf;color:white;padding:8px 16px;border:none;border-radius:8px">Save</button></form><p><a href="/guild/${id}">Back</a></p></body></html>`);
});
app.post("/guild/:id/panel/:type/save", requireAuth, async (req,res)=>{
    const {id, type} = req.params;
    const { title, description, enabled } = req.body;
    await prisma.panel.update({ where:{ guildId_panelType:{ guildId:id, panelType:type }}, data:{ title, description, enabled: enabled==="true" }}).catch(()=>{});
    res.redirect(`/guild/${id}`);
});

app.get("/guild/:id/types", requireAuth, async (req,res)=>{
    const id=req.params.id;
    const owned = await getOwnedGuilds(req.session.accessToken);
    if(!owned.find(g=>g.id===id)) return res.status(403).send("Not owner");
    const types = await prisma.ticketType.findMany({ where:{ guildId:id }}).catch(()=>[]);
    let html = `<html><head><title>Ticket Types ${id}</title><style>body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px} h1{color:#9b8ecf} .card{background:#1e1e22;border:1px solid #2a2a30;border-radius:12px;padding:12px;margin:8px 0} input,select{width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0} button{background:#9b8ecf;color:white;padding:8px 16px;border:none;border-radius:8px}</style></head><body><h1>Ticket Types — ${id}</h1><p><a href="/guild/${id}">← Back</a></p>`;
    for(const t of types){
        html += `<div class="card"><b>${t.emoji??""} ${t.displayName}</b> (\`${t.key}\`) — ${t.enabled?"🟢":"🔴"}<br><small>${t.description??""}</small><br>Category: ${t.categoryId??"auto"} • Prefix: ${t.channelPrefix} • Cooldown:${t.cooldown}s • Max:${t.maxOpen}<br><a href="/guild/${id}/types/${t.id}/edit">Edit</a> • <a href="/guild/${id}/types/${t.id}/delete" onclick="return confirm('Delete?')">Delete</a></div>`;
    }
    html += `<div class="card"><h3>Create Type</h3><form method="POST" action="/guild/${id}/types/create"><label>Key <input name="key" required></label><label>Display Name <input name="displayName" required></label><label>Emoji <input name="emoji"></label><label>PanelType <select name="panelType"><option>ORDER</option><option>ASSISTANCE</option></select></label><button>Create</button></form></div></body></html>`;
    res.send(html);
});
app.post("/guild/:id/types/create", requireAuth, async (req,res)=>{
    const id=req.params.id;
    const { key, displayName, emoji, panelType } = req.body;
    await prisma.ticketType.create({ data:{ guildId:id, panelType: panelType||"ORDER", key: key.toLowerCase().replace(/[^a-z0-9_-]/g,"-"), displayName, emoji: emoji||null }}).catch(e=>console.error(e));
    res.redirect(`/guild/${id}/types`);
});
app.get("/guild/:id/types/:tid/delete", requireAuth, async (req,res)=>{
    await prisma.ticketType.delete({ where:{ id:req.params.tid }}).catch(()=>{});
    res.redirect(`/guild/${req.params.id}/types`);
});
app.get("/guild/:id/automod", requireAuth, async (req,res)=>{
    const id=req.params.id;
    const cfg = await prisma.guildConfig.findUnique({ where:{ guildId:id }}).catch(()=>null);
    const am = cfg ? JSON.parse(cfg.automod||"{}") : {};
    res.send(`<html><head><title>Automod ${id}</title><style>body{font-family:system-ui;background:#0f0f12;color:#e2e8f0;max-width:900px;margin:0 auto;padding:24px} pre{background:#0f172a;padding:12px;border-radius:8px;overflow:auto} textarea{width:100%;height:300px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:12px} button{background:#9b8ecf;color:white;padding:10px 18px;border:none;border-radius:8px}</style></head><body><h1>Automod — ${id}</h1><p><a href="/guild/${id}">← Back</a></p><form method="POST" action="/guild/${id}/automod/save"><textarea name="automod">${JSON.stringify(am,null,2)}</textarea><br><button>Save Automod JSON</button></form><p>Detectors: spam, duplicate, mentions, invites, links, words, caps, emoji, raid — edit JSON directly for now.</p></body></html>`);
});
app.post("/guild/:id/automod/save", requireAuth, async (req,res)=>{
    const id=req.params.id;
    try{
        const parsed = JSON.parse(req.body.automod);
        const cfg = await prisma.guildConfig.findUnique({ where:{ guildId:id }}).catch(()=>null);
        const current = cfg ? JSON.parse(cfg.automod||"{}") : {};
        const merged = { ...current, ...parsed };
        await prisma.guildConfig.upsert({ where:{ guildId:id }, update:{ automod: JSON.stringify(merged) }, create:{ guildId:id, automod: JSON.stringify(merged) }});
    }catch(e){ return res.send("Invalid JSON: "+e.message); }
    res.redirect(`/guild/${id}`);
});

app.get("/logout", (req,res)=>{ req.session.destroy(()=>res.redirect("/")); });

app.listen(PORT, HOST, ()=> console.log(`A.N.G.E.L. Dashboard listening on ${HOST}:${PORT} — http://${HOST}:${PORT}`));
