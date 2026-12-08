import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const extraArgs = process.argv.slice(3);

function readArgValue(flag) {
  const index = extraArgs.indexOf(flag);
  if (index !== -1 && extraArgs[index + 1]) {
    return extraArgs[index + 1];
  }
  const shortFlag = flag === '--port' ? '-p' : flag === '--host' ? '-H' : null;
  if (shortFlag) {
    const shortIndex = extraArgs.indexOf(shortFlag);
    if (shortIndex !== -1 && extraArgs[shortIndex + 1]) {
      return extraArgs[shortIndex + 1];
    }
  }
  return null;
}

const rawHost = (readArgValue('--host') || process.env.HOST || '0.0.0.0').trim();
const rawPort = (readArgValue('--port') || process.env.PORT || '3000').trim();

if (!/^[a-zA-Z0-9._:-]+$/.test(rawHost)) {
  console.error(`Host tidak valid: "${rawHost}"`);
  process.exit(1);
}

const portNumber = Number(rawPort);
if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
  console.error(`Port tidak valid: "${rawPort}" (gunakan angka 1-65535)`);
  process.exit(1);
}

function listLocalIpv4Addresses() {
  const ips = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (
        entry.family === 'IPv4' &&
        !entry.internal &&
        entry.address &&
        !entry.address.startsWith('169.254.')
      ) {
        ips.push(entry.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

const lanIps = listLocalIpv4Addresses();
const modeLabel = mode === 'start' ? 'Production' : 'Development';

console.log(`\nClasnet PRD (${modeLabel}) — Bind ${rawHost}:${portNumber}`);
console.log('Alamat akses lokal yang tersedia:');
if (rawHost === '0.0.0.0' || rawHost === '::') {
  console.log(`  • Localhost : http://localhost:${portNumber}`);
  console.log(`  • Loopback  : http://127.0.0.1:${portNumber}`);
  if (lanIps.length > 0) {
    for (const ip of lanIps) {
      console.log(`  • IP Lokal  : http://${ip}:${portNumber}`);
    }
  } else {
    console.log(`  • IP Lokal  : http://<IP-PERANGKAT-ANDA>:${portNumber}`);
  }
} else {
  console.log(`  • Alamat    : http://${rawHost}:${portNumber}`);
}
console.log('');

const nextBinPath = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next');
const child = spawn(
  process.execPath,
  [nextBinPath, mode, '-H', rawHost, '-p', String(portNumber)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(portNumber),
      HOSTNAME: rawHost,
    },
  }
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
