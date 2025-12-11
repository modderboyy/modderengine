
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// MEMORY-ONLY KEY
const MASTER_KEY = Buffer.from("BM82W8TCxxbAN0EjYlc3f3sDYbl5admjBdyBlilnek0=", 'base64');
const PORT = 3000;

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
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');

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
    