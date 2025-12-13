const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const config = require('./config');
const { buildSystem } = require('./builder');

let serverProcess = null;
let isBuilding = false;

function startServerProcess() {
    const serverPath = path.resolve(config.defaults.dist, 'server.js');
    if (!fs.existsSync(serverPath)) return;

    // Start Node.js server
    serverProcess = fork(serverPath);
    console.log("🟢 Server Process ID:", serverProcess.pid);
}

function killServerProcess() {
    if (serverProcess) {
        console.log("🛑 Restarting server for update...");
        serverProcess.kill();
        serverProcess = null;
    }
}

function runServer(flags) {
    const srcPath = path.resolve(config.defaults.src);

    // 1. Initial Start
    startServerProcess();

    // 2. Watcher Logic
    console.log(`👀 Watching for changes in: ${srcPath}`);
    
    // Recursive watch for Windows/Linux
    fs.watch(srcPath, { recursive: true }, async (eventType, filename) => {
        if (filename && !isBuilding) {
            isBuilding = true;
            console.log(`\n📝 Change detected in ${filename}. Rebuilding...`);
            
            // Kill old server immediately
            killServerProcess();

            // Rebuild
            await buildSystem(flags);

            // Restart Server
            startServerProcess();
            
            // Debounce to prevent double-builds
            setTimeout(() => { isBuilding = false; }, 500);
        }
    });

    process.on('SIGINT', () => {
        if (serverProcess) serverProcess.kill();
        process.exit();
    });
}

module.exports = { runServer };