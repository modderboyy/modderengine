
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const url = require('url');

const MASTER_KEY = Buffer.from("7u4GoWbzDMHxISTnEYjVg0WkVxZ8LgdXk17TX5YmJLg=", 'base64');
const PORT = 3000;
const API_CONFIG = {"https://jsonplaceholder.typicode.com/users/1":{"method":"GET","redirected_path":"/secure/get-user-data"}};

// Build Redirect Map
const VALID_REDIRECTS = new Set();
Object.values(API_CONFIG).forEach(cfg => {
    if(cfg.redirected_path) VALID_REDIRECTS.add(cfg.redirected_path);
});

// --- ENCRYPTION HELPERS ---
function encryptData(text) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
    let encrypted = cipher.update(text, 'utf8');
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, encrypted]);
}

function decryptData(buffer) {
    try {
        const iv = buffer.slice(0, 12);
        const tag = buffer.slice(12, 28);
        const text = buffer.slice(28);
        const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, iv);
        decipher.setAuthTag(tag);
        let decrypted = decipher.update(text);
        decrypted = Buffer.concat([decrypted, decipher.final()]);
        return JSON.parse(decrypted.toString('utf8'));
    } catch (e) { return null; }
}

const server = http.createServer(async (req, res) => {
    // Enable CORS for Django/External Access
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // --- SECURE API INTERCEPTOR ---
    if (VALID_REDIRECTS.has(req.url) && req.method === 'POST') {
        const chunks = [];
        req.on('data', chunk => chunks.push(chunk));
        req.on('end', async () => {
            const bodyBuffer = Buffer.concat(chunks);
            const requestData = decryptData(bodyBuffer);

            if (!requestData || !requestData.target) {
                res.writeHead(400); res.end(); return;
            }

            const targetUrl = new url.URL(requestData.target);
            const lib = targetUrl.protocol === 'https:' ? https : http;
            
            const forwardHeaders = { ...requestData.headers, host: targetUrl.host };
            
            const proxyReq = lib.request(requestData.target, {
                method: requestData.method || 'GET',
                headers: forwardHeaders
            }, (proxyRes) => {
                const resChunks = [];
                proxyRes.on('data', c => resChunks.push(c));
                proxyRes.on('end', () => {
                    const realBody = Buffer.concat(resChunks).toString();
                    const secureResponse = encryptData(realBody);
                    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
                    res.end(secureResponse);
                });
            });
            
            proxyReq.on('error', (e) => { 
                res.writeHead(500); 
                res.end(encryptData(JSON.stringify({error: "Upstream Error"}))); 
            });
            
            if (requestData.body) proxyReq.write(requestData.body);
            proxyReq.end();
        });
        return;
    }

    // --- STATIC FILES ---
    // Serve engine.js and app.mdc to the Django Frontend
    let cleanUrl = req.url.split('?')[0];
    if (cleanUrl === '/') cleanUrl = '/index.html'; // Default for direct access
    
    let filePath = path.join(__dirname, 'public', cleanUrl);
    
    // Safety check
    if (!filePath.startsWith(path.join(__dirname, 'public'))) {
        res.writeHead(403); res.end(); return;
    }

    if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath);
        const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mdc': 'application/octet-stream' }[ext] || 'text/plain';
        res.writeHead(200, {'Content-Type': mime, 'Cache-Control': 'no-store'});
        fs.createReadStream(filePath).pipe(res);
    } else {
        res.writeHead(404); res.end('404 Not Found (Key Server)');
    }
});

// --- WEBSOCKET KEY EXCHANGE ---
server.on('upgrade', (req, socket) => {
    if (req.headers['upgrade'] !== 'websocket') return socket.destroy();
    const key = req.headers['sec-websocket-key'];
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    
    const transitKey = crypto.randomBytes(32);
    const xorKey = Buffer.alloc(32);
    for(let i=0; i<32; i++) xorKey[i] = MASTER_KEY[i] ^ transitKey[i];
    
    socket.write(Buffer.concat([Buffer.from([0x82, 64]), transitKey, xorKey]));
});

server.listen(PORT, () => console.log('✅ Key Server running on port ' + PORT));
