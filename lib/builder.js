const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const serverTpl = require('./server-tpl');
const clientTpl = require('./client-tpl');

async function buildSystem(flags) {
    const distPath = path.resolve(config.defaults.dist);
    const publicPath = path.resolve(config.defaults.public);
    
    // 1. Prepare
    try {
        if (!fs.existsSync(distPath)) fs.mkdirSync(distPath, { recursive: true });
        if (fs.existsSync(publicPath)) fs.rmSync(publicPath, { recursive: true, force: true });
        fs.mkdirSync(publicPath, { recursive: true });
    } catch (err) { console.error("FS Error:", err.message); return; }

    // 2. Load API Config
    let apiConfig = {};
    for (const d of flags.dirs) {
        const apiPath = path.resolve(d, 'api.json');
        if (fs.existsSync(apiPath)) {
            try {
                const conf = JSON.parse(fs.readFileSync(apiPath, 'utf8'));
                apiConfig = { ...apiConfig, ...conf };
                console.log(`🔒 API Config loaded from ${d}`);
            } catch (e) { console.error(`❌ Invalid api.json in ${d}`); }
        }
    }

    // 3. Scan & Mirror
    const routes = {};
    const globalAssets = { css: "", js: "" };
    const skeletonsToCreate = []; // Store info to create Django skeletons later

    flags.dirs.forEach(dirName => {
        const fullDirPath = path.resolve(dirName);
        if (!fs.existsSync(fullDirPath)) createDemoSrc(fullDirPath);
        
        console.log(`📂 Scanning: ${dirName}`);
        
        scanRecursive(fullDirPath, fullDirPath, "/", routes, globalAssets, flags, skeletonsToCreate);
    });

    // 4. Encrypt Bundle
    const payload = JSON.stringify({
        routes: routes,
        css: globalAssets.css,
        js: globalAssets.js,
        api: apiConfig,
        timestamp: Date.now()
    });

    const masterKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
    let encrypted = cipher.update(payload, 'utf8');
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();
    const finalBundle = Buffer.concat([iv, authTag, encrypted]);
    
    fs.writeFileSync(path.join(publicPath, 'app.mdc'), finalBundle);

    // 5. Generate Server
    const serverCode = serverTpl(masterKey.toString('base64'), config.defaults.port, JSON.stringify(apiConfig));
    fs.writeFileSync(path.join(distPath, 'server.js'), serverCode);

    // 6. Generate Client Engine
    fs.writeFileSync(path.join(publicPath, 'engine.js'), clientTpl);

    // 7. Generate Skeleton HTMLs (For Django/Backend)
    // If --django flag is set, we recreate the folder structure in /dist
    if (flags.django) {
        skeletonsToCreate.forEach(item => {
            const targetDir = path.join(distPath, item.relativeDir);
            if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
            
            // Create a skeleton file that loads the engine
            // It points to the Node server (localhost:3000) for the engine and bundle
            const serverUrl = `http://localhost:${config.defaults.port}`;
            const skeletonHtml = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Secure Content</title>
    <style>body{background:#000;color:#fff;margin:0;font-family:sans-serif}</style>
</head>
<body>
    <div id="root"></div>
    <!-- Load Engine from Key Server -->
    <script src="${serverUrl}/engine.js"></script>
    <script>
        // Tell engine to load specific route and connect to Key Server
        ModderEngine.start({
            rootId: 'root',
            route: '${item.route}', 
            server: '${serverUrl}'
        });
    </script>
</body>
</html>`;
            fs.writeFileSync(path.join(targetDir, item.filename), skeletonHtml);
            console.log(`💀 Skeleton created: ${item.relativeDir}/${item.filename} -> Route: ${item.route}`);
        });
    } else {
        // SPA Mode (Default)
        const htmlLoader = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Loading...</title><style>body{background:#000;color:#fff}</style></head><body><div id="root"></div><script src="engine.js"></script><script>ModderEngine.start({rootId:'root', server: ''})</script></body></html>`;
        fs.writeFileSync(path.join(publicPath, 'index.html'), htmlLoader);
    }
}

function scanRecursive(rootDir, currentDir, prefix, routes, assets, flags, skeletons) {
    if (!fs.existsSync(currentDir)) return;
    const files = fs.readdirSync(currentDir);
    
    files.forEach(file => {
        const fullPath = path.join(currentDir, file);
        if (file === 'api.json') return;

        if (fs.statSync(fullPath).isDirectory()) {
            scanRecursive(rootDir, fullPath, path.join(prefix, file), routes, assets, flags, skeletons);
        } else {
            let content = fs.readFileSync(fullPath, 'utf8');
            
            if (file.endsWith('.css')) assets.css += content;
            else if (file.endsWith('.js')) assets.js += content;
            else if (file.endsWith('.html') || (flags.serverMode && (file.endsWith('.j2') || file.endsWith('.php')))) {
                
                // STRIP TAGS to prevent 404s
                content = content.replace(/<link\s+[^>]*rel=["']stylesheet["'][^>]*>/gi, '');
                content = content.replace(/<script\s+[^>]*src=["'][^>]*>[\s\S]*?<\/script>/gi, '');

                let routePath = path.join(prefix, file).split(path.sep).join('/');
                
                if (flags.routeBased) {
                    if (routePath.endsWith('/index.html')) routePath = routePath.replace('/index.html', '') || '/';
                    else routePath = routePath.replace('.html', '').replace('.j2', '').replace('.php', '');
                }
                if (routePath === '') routePath = '/';
                
                routes[routePath] = content;

                // Save info for skeleton generation
                if (flags.django) {
                    const relDir = path.relative(rootDir, currentDir);
                    skeletons.push({
                        relativeDir: relDir,
                        filename: file,
                        route: routePath
                    });
                }
            }
        }
    });
}

function createDemoSrc(srcPath) {
    fs.mkdirSync(srcPath, { recursive: true });
    fs.writeFileSync(path.join(srcPath, 'index.html'), `<h1>ModderEngine</h1>`);
}

module.exports = { buildSystem };