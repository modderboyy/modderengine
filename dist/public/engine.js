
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
                if(path.endsWith('index.html')) path = path.replace(/\/index\.html$/, '/');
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
    