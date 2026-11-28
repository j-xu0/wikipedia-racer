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
  .option('--db <path>', 'SQLite database path', 'entries.db')
  .action(({ db }) => {
    const loopNodesPath = path.join(__dirname, 'loopNodes.js');
    const child = spawn('node', [loopNodesPath, '--db', db], {
      stdio: 'inherit',
      env: { ...process.env, RUN_ONCE: 'true' }
    });

    child.on('close', (code) => {
      process.exitCode = code ?? 1;
      console.log(`Batch completed with exit code ${code}`);
    });
  });

program
  .command('stats')
  .description('Run logDbStats.js')
  .option('--db <path>', 'SQLite database path', 'entries.db')
  .action(({ db }) => {
    const logStatsPath = path.join(__dirname, 'logDbStats.js');
    const child = spawn('node', [logStatsPath, '--db', db], {
      stdio: 'inherit'
    });

    child.on('close', (code) => {
      process.exitCode = code ?? 1;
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
