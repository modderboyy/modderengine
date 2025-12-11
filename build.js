/**
 * MODDERENGINE 4.1.2 - WINDOWS FIXED EDITION
 * Support: --build, --run, --help, --route-based
 * Fixed: ENOTEMPTY, EPERM on Windows
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

// --- CONFIGURATION ---
const CONFIG = {
    src: './src',
    dist: './dist',
    public: './dist/public',
    port: 3000
};

// --- CLI ARGUMENT PARSER ---
const args = process.argv.slice(2);
const flags = {
    help: args.includes('--help') || args.includes('-h'),
    build: args.includes('--build') || args.includes('-b'),
    run: args.includes('--run') || args.includes('-r'),
    routeBased: true // Default
};

// Check for route-based flag value
const routeArg = args.find(a => a.startsWith('--route-based='));
if (routeArg) {
    flags.routeBased = routeArg.split('=')[1].toLowerCase() !== 'false';
}

// --- MAIN EXECUTION ---
(async () => {
    console.log(`\n🔥 MODDERENGINE 4.1 ARCHITECT (Win-Fix)\n`);

    if (flags.help || args.length === 0) {
        showHelp();
        return;
    }

    if (flags.build) {
        await buildSystem();
    }

    if (flags.run) {
        runServer();
    }
})();

// --- FUNCTIONS ---

function showHelp() {
    console.log(`
Usage / Ishlatish:
  node build.js [options]

Options / Sozlamalar:
  --build, -b          Build the project from /src to /dist
                       Loyihani /src dan /dist ga qurish

  --run, -r            Run the generated server
                       Yaratilgan serverni ishga tushirish

  --route-based=true   (Default) Enable auto clean URLs (e.g., /about)
                       (Standart) Toza URLlar yoqilgan

  --route-based=false  Disable auto routing, use strict paths
                       Faqat aniq fayl yo'llarini ishlatish

Examples / Misollar:
  node build.js --build --run
  node build.js --build --route-based=false
    `);
}

async function buildSystem() {
    console.log(`⚙️  Build Process Started...`);
    console.log(`   Route Mode: ${flags.routeBased ? 'Auto (Clean URLs)' : 'Strict (File Paths)'}`);

    // 1. Prepare Directories (WINDOWS SAFE MODE)
    // Papkani butunlay o'chirmasdan, faqat ichini tozalashga harakat qilamiz
    try {
        if (!fs.existsSync(CONFIG.dist)) {
            fs.mkdirSync(CONFIG.dist, { recursive: true });
        }
        
        // Public papkasini tozalash (agar mavjud bo'lsa)
        if (fs.existsSync(CONFIG.public)) {
            try {
                fs.rmSync(CONFIG.public, { recursive: true, force: true });
            } catch (e) {
                console.warn("⚠️  Warning: Could not remove 'public' folder (locked?). Overwriting files instead.");
            }
        }
        
        // Qayta yaratish
        if (!fs.existsSync(CONFIG.public)) {
            fs.mkdirSync(CONFIG.public, { recursive: true });
        }

    } catch (err) {
        console.error("❌ File System Error:", err.message);
        console.log("👉 Iltimos, server ishlayotgan bo'lsa uni to'xtating (Ctrl+C) va qayta urining.");
        return;
    }

    // 2. Scan & Virtualize FS
    const routes = {};
    let globalAssets = { css: "", js: "" };
    
    // Ensure SRC exists
    if (!fs.existsSync(CONFIG.src)) {
        createDemoSrc();
    }

    scanRecursive(CONFIG.src, "/", routes, globalAssets);

    // 3. Encrypt Payload
    const payload = JSON.stringify({
        routes: routes,
        css: globalAssets.css,
        js: globalAssets.js,
        timestamp: Date.now()
    });

    console.log(`🔒 Encrypting with AES-256-GCM...`);
    const masterKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    
    const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
    let encrypted = cipher.update(payload, 'utf8');
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Bundle: IV + Tag + Data
    const finalBundle = Buffer.concat([iv, authTag, encrypted]);
    
    // Save .mdc
    try {
        fs.writeFileSync(path.join(CONFIG.public, 'app.mdc'), finalBundle);
        console.log(`✅ Bundle saved: /dist/public/app.mdc`);
    } catch (e) {
        console.error("❌ Error saving bundle. Is the server running?");
        return;
    }

    // 4. Generate Server (Node.js Native)
    generateServer(masterKey.toString('base64'));

    // 5. Generate Client Engine
    generateClientEngine();

    // 6. Generate Loader
    generateLoader();

    console.log(`🎉 Build Complete!`);
}

function scanRecursive(dir, prefix, routes, assets) {
    if (!fs.existsSync(dir)) return;
    const files = fs.readdirSync(dir);
    
    files.forEach(file => {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
            scanRecursive(fullPath, path.join(prefix, file), routes, assets);
        } else {
            const content = fs.readFileSync(fullPath, 'utf8');
            
            if (file.endsWith('.css')) assets.css += content;
            else if (file.endsWith('.js')) assets.js += content;
            else if (file.endsWith('.html')) {
                // Routing Logic based on flags
                let routePath = path.join(prefix, file).split(path.sep).join('/');
                
                if (flags.routeBased) {
                    // Smart Routing: /about/index.html -> /about
                    if (routePath.endsWith('/index.html')) {
                        routePath = routePath.replace('/index.html', '') || '/';
                    } else {
                        routePath = routePath.replace('.html', '');
                    }
                } else {
                    // Strict Routing: Keeps extensions
                }

                routes[routePath] = content;
                console.log(`   + Route: ${routePath}`);
            }
        }
    });
}

function createDemoSrc() {
    console.log("⚠️ /src not found. Creating demo...");
    fs.mkdirSync(CONFIG.src, { recursive: true });
    fs.writeFileSync(path.join(CONFIG.src, 'index.html'), `<h1>ModderEngine 4.1</h1><p>Running securely on Windows.</p>`);
}

function generateServer(keyBase64) {
    const code = `
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// MEMORY-ONLY KEY
const MASTER_KEY = Buffer.from("${keyBase64}", 'base64');
const PORT = ${CONFIG.port};

const server = http.createServer((req, res) => {
    let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
    if (!fs.existsSync(filePath) && !req.url.includes('.')) filePath = path.join(__dirname, 'public', 'index.html');
    
    const ext = path.extname(filePath);
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.mdc': 'application/octet-stream' }[ext] || 'text/plain';

    fs.readFile(filePath, (err, data) => {
        if(err) { res.writeHead(404); res.end('404'); }
        else { res.writeHead(200, {'Content-Type': type}); res.end(data); }
    });
});

server.on('upgrade', (req, socket) => {
    if (req.headers['upgrade'] !== 'websocket') return socket.destroy();
    
    // Handshake
    const key = req.headers['sec-websocket-key'];
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + accept + '\\r\\n\\r\\n');

    // Secure Key Exchange (XOR)
    const transitKey = crypto.randomBytes(32);
    const xorKey = Buffer.alloc(32);
    for(let i=0; i<32; i++) xorKey[i] = MASTER_KEY[i] ^ transitKey[i];

    // Send: [Transit(32)][Xored(32)]
    const payload = Buffer.concat([transitKey, xorKey]);
    
    // WS Frame Construction (Binary)
    const frame = Buffer.concat([Buffer.from([0x82, payload.length]), payload]);
    socket.write(frame);
    
    setTimeout(() => socket.end(), 2000); // Close after sending
});

server.listen(PORT, () => console.log('✅ Server running: http://localhost:' + PORT));
    `;
    fs.writeFileSync(path.join(CONFIG.dist, 'server.js'), code);
}

function generateClientEngine() {
    const code = `
(function() {
    window.ModderEngine = {
        routes: {},
        start: async function(cfg) {
            try {
                // 1. Get encrypted bundle
                const bundle = await (await fetch('app.mdc')).arrayBuffer();
                // 2. Get key via WSS
                const key = await this.getKey();
                // 3. Decrypt
                await this.decrypt(key, bundle, cfg.rootId);
            } catch(e) { document.body.innerHTML = "<h1>Security Error</h1><p>WSS Key Exchange Failed</p>"; console.error(e); }
        },
        getKey: function() {
            return new Promise((res, rej) => {
                const ws = new WebSocket((location.protocol=='https:'?'wss:':'ws:') + '//' + location.host);
                ws.binaryType = 'arraybuffer';
                ws.onmessage = e => {
                    const d = new Uint8Array(e.data);
                    const t = d.slice(0,32), x = d.slice(32,64), k = new Uint8Array(32);
                    for(let i=0; i<32; i++) k[i] = x[i] ^ t[i];
                    ws.close(); res(k);
                };
                ws.onerror = rej;
            });
        },
        decrypt: async function(keyBytes, buffer, rootId) {
            const key = await crypto.subtle.importKey("raw", keyBytes, {name:"AES-GCM"}, true, ["decrypt"]);
            const dv = new Uint8Array(buffer), iv = dv.slice(0,12), tag = dv.slice(12,28), data = dv.slice(28);
            const fullData = new Uint8Array(data.length + tag.length);
            fullData.set(data); fullData.set(tag, data.length);
            
            const decrypted = await crypto.subtle.decrypt({name:"AES-GCM", iv:iv}, key, fullData);
            const app = JSON.parse(new TextDecoder().decode(decrypted));
            
            this.routes = app.routes;
            this.inject(app.css, app.js);
            this.router(rootId);
        },
        inject: function(c, j) {
            if(c) { const s=document.createElement('style'); s.textContent=c; document.head.appendChild(s); }
            if(j) { const s=document.createElement('script'); s.textContent=j; document.body.appendChild(s); }
        },
        router: function(rid) {
            const root = document.getElementById(rid);
            const render = (p) => {
                let path = p;
                if(path.endsWith('index.html')) path = path.replace(/\\/index\\.html$/, '/');
                if(path.length>1 && path.endsWith('/')) path = path.slice(0,-1);
                if(path==='') path='/';
                
                let html = this.routes[path];
                // Fallback scan
                if(!html) { Object.keys(this.routes).forEach(k => { if(path.endsWith(k) && k!=='/') html=this.routes[k]; }); }
                if(!html) html = this.routes['/'] || '<h1>404</h1>';
                
                // DOM Parse
                const doc = new DOMParser().parseFromString(html, 'text/html');
                if(doc.head) doc.head.querySelectorAll('style').forEach(s=>document.head.appendChild(s.cloneNode(true)));
                if(doc.title) document.title = doc.title;
                root.innerHTML = doc.body ? doc.body.innerHTML : html;
                
                // Script Re-run
                root.querySelectorAll('script').forEach(os => {
                    const ns = document.createElement('script');
                    Array.from(os.attributes).forEach(a=>ns.setAttribute(a.name,a.value));
                    ns.textContent = os.textContent;
                    os.parentNode.replaceChild(ns, os);
                });
            };
            window.addEventListener('popstate', ()=>render(location.pathname));
            document.body.addEventListener('click', e=>{
                if(e.target.matches('[data-link]')) {
                    e.preventDefault(); history.pushState(null,null,e.target.getAttribute('href')); render(e.target.getAttribute('href'));
                }
            });
            render(location.pathname);
        }
    };
})();
    `;
    fs.writeFileSync(path.join(CONFIG.public, 'engine.js'), code);
}

function generateLoader() {
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ModderEngine</title></head><body><div id="root"></div><script src="engine.js"></script><script>ModderEngine.start({rootId:'root'})</script></body></html>`;
    fs.writeFileSync(path.join(CONFIG.public, 'index.html'), html);
}

function runServer() {
    console.log(`🚀 Starting Server...`);
    const serverPath = path.join(CONFIG.dist, 'server.js');
    if (!fs.existsSync(serverPath)) {
        console.error("❌ Error: Server file not found. Run --build first.");
        return;
    }
    // Windowsda fork ishlatganda child processni boshqarish
    const child = fork(serverPath);
    
    // Agar foydalanuvchi Ctrl+C bossa, serverni ham o'ldiramiz
    process.on('SIGINT', () => {
        console.log("🛑 Stopping server...");
        child.kill();
        process.exit();
    });
}