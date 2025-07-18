#!/usr/bin/env node

const { program } = require('commander');
const { spawn } = require('child_process');
const path = require('path');

program
  .name('wiki-scraper-cli')
  .description('CLI utility for wiki scraper operations')
  .version('1.0.0');

program
  .command('batch')
  .description('Run a single batch of loopNodes.js')
  .action(() => {
    const loopNodesPath = path.join(__dirname, 'loopNodes.js');
    const process = spawn('node', [loopNodesPath], {
      stdio: 'inherit',
      env: { ...process.env, RUN_ONCE: 'true' }
    });

    process.on('close', (code) => {
      console.log(`Batch completed with exit code ${code}`);
    });
  });

program
  .command('stats')
  .description('Run logDbStats.js')
  .action(() => {
    const logStatsPath = path.join(__dirname, 'logDbStats.js');
    const process = spawn('node', [logStatsPath], {
      stdio: 'inherit'
    });

    process.on('close', (code) => {
      console.log(`Stats completed with exit code ${code}`);
    });
  });

program
  .command('server')
  .description('Start the Discord bot server')
  .action(() => {
    const serverPath = path.join(__dirname, 'server.js');
    const process = spawn('node', [serverPath], {
      stdio: 'inherit'
    });

    process.on('close', (code) => {
      console.log(`Server stopped with exit code ${code}`);
    });
  });

program.parse();
