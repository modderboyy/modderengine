#!/usr/bin/env node

const config = require('../lib/config');
const { buildSystem } = require('../lib/builder');
const { runServer } = require('../lib/runner');

const args = process.argv.slice(2);
const flags = {
    help: args.includes('--help') || args.includes('-h'),
    build: args.includes('--build') || args.includes('-b'),
    run: args.includes('--run') || args.includes('-r'),
    routeBased: true,
    dirs: ['src'],
    serverMode: false,
    django: false
};

// Flags
const routeArg = args.find(a => a.startsWith('--route-based='));
if (routeArg) flags.routeBased = routeArg.split('=')[1].toLowerCase() !== 'false';

const dirsArg = args.find(a => a.startsWith('--dirs='));
if (dirsArg) flags.dirs = dirsArg.split('=')[1].split(',').map(d => d.trim());

if (args.includes('--server-mode=true')) flags.serverMode = true;
if (args.includes('--django=true')) flags.django = true;

console.log(`\n🔥 MODDERENGINE ${config.VERSION} [Django-Ready]\n`);

if (flags.help) {
    console.log(`
Usage: modderengine [options]

Options:
  --build, -b             Build the project
  --run, -r               Run the Key Server (Port 3000)
  --dirs=folder1,folder2  Input folders (default: src)
  --django=true           Generate directory-mirrored skeleton files for Django
  --server-mode=true      Preserve backend syntax ({% %}) inside encrypted bundle
    `);
    process.exit(0);
}

(async () => {
    if (flags.build) await buildSystem(flags);
    if (flags.run) runServer(flags);
})();