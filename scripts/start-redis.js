const { spawnSync, spawn } = require('child_process');
const path = require('path');
const os = require('os');

function runCommand(command, args) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function commandExists(command) {
  const check = os.platform() === 'win32' ? runCommand('where', [command]) : runCommand('command', ['-v', command]);
  return check.status === 0 && check.stdout.trim().length > 0;
}

function startDockerRedis() {
  console.log('Docker detected. Starting Redis with docker compose...');
  const result = runCommand('docker', ['compose', 'up', '-d', 'redis']);
  if (result.status !== 0) {
    console.error(result.stderr || result.stdout || 'Failed to start Redis using Docker.');
    process.exit(result.status || 1);
  }
  console.log('Redis started with Docker compose.');
}

function findRedisBinary() {
  const binary = 'redis-server';
  const result = runCommand(os.platform() === 'win32' ? 'where' : 'command', [os.platform() === 'win32' ? binary : '-v', binary]);
  if (result.status !== 0) {
    return null;
  }
  return result.stdout.split(/\r?\n/)[0].trim();
}

function startLocalRedis() {
  const binary = findRedisBinary();
  if (!binary) {
    console.error('No local redis-server binary found in PATH.');
    console.error('Install Redis on your machine or use Docker Desktop.');
    console.error('If you have Redis installed in a custom location, add it to your PATH.');
    process.exit(1);
  }

  console.log(`Starting Redis locally from binary: ${binary}`);
  const server = spawn(binary, ['--port', '6379'], {
    stdio: 'ignore',
    detached: true
  });

  server.unref();
  console.log('Redis server started on port 6379.');
  console.log('If you need to stop it, terminate the redis-server process manually.');
}

if (commandExists('docker')) {
  startDockerRedis();
  process.exit(0);
}

console.log('Docker not found; attempting local redis-server startup.');
startLocalRedis();
