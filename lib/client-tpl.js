module.exports = `
(function() {
    window.ModderEngine = {
        routes: {},
        apiConfig: {},
        masterKey: null,
        nodeServer: 'http://localhost:3000', // Default, overridden by loader
        
        start: async function(cfg) {
            // cfg.route = The route this specific HTML file represents (e.g., "/about")
            // cfg.server = The address of the Node Key Server
            if(cfg.server) this.nodeServer = cfg.server;

            try {
                // Fetch bundle from Node Server (Cross-Origin)
                const bundle = await (await fetch(this.nodeServer + '/app.mdc?t=' + Date.now())).arrayBuffer();
                this.masterKey = await this.getKey();
                await this.decryptBundle(this.masterKey, bundle, cfg.rootId, cfg.route);
                this.overrideFetch();
            } catch(e) { console.error("ModderEngine Security Error:", e); }
        },

        getKey: function() {
            return new Promise((res, rej) => {
                // Connect to Node Server WSS, not Django
                const wsUrl = this.nodeServer.replace('http', 'ws');
                const ws = new WebSocket(wsUrl);
                ws.binaryType = 'arraybuffer';
                ws.onmessage = e => {
                    const d = new Uint8Array(e.data);
                    const t = d.slice(0,32), x = d.slice(32,64), k = new Uint8Array(32);
                    for(let i=0; i<32; i++) k[i] = x[i] ^ t[i];
                    res(k);
                };
                ws.onclose = () => { setTimeout(()=>location.reload(), 1000); };
            });
        },

        cryptoOp: async function(op, keyBytes, dataBytes, ivBytes) {
            const key = await crypto.subtle.importKey("raw", keyBytes, {name:"AES-GCM"}, true, [op]);
            const algo = { name: "AES-GCM", iv: ivBytes };
            if(op === 'decrypt') return await crypto.subtle.decrypt(algo, key, dataBytes);
            else return await crypto.subtle.encrypt(algo, key, dataBytes);
        },

        decryptBundle: async function(key, buffer, rootId, initialRoute) {
            const dv = new Uint8Array(buffer);
            const iv = dv.slice(0,12), tag = dv.slice(12,28), data = dv.slice(28);
            const fullData = new Uint8Array(data.length + tag.length);
            fullData.set(data); fullData.set(tag, data.length);
            
            const dec = await this.cryptoOp('decrypt', key, fullData, iv);
            const app = JSON.parse(new TextDecoder().decode(dec));
            
            this.routes = app.routes;
            this.apiConfig = app.api || {};
            this.inject(app.css, app.js);
            
            // If Django requested a specific route (e.g. /about), load that. 
            // Otherwise default to SPA mode.
            this.router(rootId, initialRoute);
        },

        inject: function(css, js) {
            if(css) {
                const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
            }
            if(js) {
                const s = document.createElement('script'); s.textContent = js; document.body.appendChild(s); s.remove();
            }
        },

        router: function(rid, forceRoute) {
            const root = document.getElementById(rid);
            const render = (p) => {
                let path = p || '/';
                // Normalize
                if(path.endsWith('index.html')) path = path.replace(/\\/index\\.html$/, '/');
                if(path.length>1 && path.endsWith('/')) path = path.slice(0,-1);
                
                let html = this.routes[path];
                if(!html) Object.keys(this.routes).forEach(k=>{if(path.endsWith(k)&&k!=='/') html=this.routes[k]});
                if(!html) html = this.routes['/'] || '<h1>404 (Encrypted Content Not Found)</h1>';
                
                root.innerHTML = html;
                root.querySelectorAll('script').forEach(os => {
                    const ns = document.createElement('script');
                    Array.from(os.attributes).forEach(a=>ns.setAttribute(a.name,a.value));
                    ns.textContent = os.textContent;
                    os.parentNode.replaceChild(ns, os);
                });
            };

            // If Django provided a specific route, render it immediately
            if(forceRoute) {
                render(forceRoute);
            } else {
                window.addEventListener('popstate', ()=>render(location.pathname));
                document.body.addEventListener('click', e=>{
                    if(e.target.matches('a[href^="/"]')) {
                        e.preventDefault(); 
                        history.pushState(null,null,e.target.getAttribute('href')); 
                        render(e.target.getAttribute('href'));
                    }
                });
                render(location.pathname);
            }
        },

        overrideFetch: function() {
            const originalFetch = window.fetch;
            const self = this;

            window.fetch = async function(inputUrl, options = {}) {
                let targetUrl = inputUrl;
                if (inputUrl instanceof Request) targetUrl = inputUrl.url;
                
                // STRICT CHECK: Only intercept if in api.json
                const apiDef = self.apiConfig[targetUrl];
                if (!apiDef || !apiDef.redirected_path) {
                    return originalFetch(inputUrl, options);
                }

                try {
                    const payload = JSON.stringify({
                        target: targetUrl,
                        method: options.method || apiDef.method || 'GET',
                        headers: options.headers,
                        body: options.body
                    });

                    const iv = crypto.getRandomValues(new Uint8Array(12));
                    const enc = await self.cryptoOp('encrypt', self.masterKey, new TextEncoder().encode(payload), iv);
                    const finalBody = new Uint8Array(iv.length + enc.byteLength);
                    finalBody.set(iv);
                    finalBody.set(new Uint8Array(enc), iv.length);

                    // Send to Node Server (redirected_path)
                    const response = await originalFetch(self.nodeServer + apiDef.redirected_path, {
                        method: 'POST',
                        body: finalBody,
                        headers: { 'Content-Type': 'application/octet-stream' }
                    });

                    const resBuffer = await response.arrayBuffer();
                    const rDv = new Uint8Array(resBuffer);
                    const rIv = rDv.slice(0,12);
                    const rData = rDv.slice(12);
                    const decRes = await self.cryptoOp('decrypt', self.masterKey, rData, rIv);
                    const jsonText = new TextDecoder().decode(decRes);

                    return new Response(jsonText, {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });

                } catch(err) {
                    console.error("Secure Tunnel Failed");
                    return new Response('{"error":"Transport Failed"}', {status:500});
                }
            };
        }
    };
})();
`;