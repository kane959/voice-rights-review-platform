import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const requiredFiles = [
  'index.html', 'app.js', 'audio.js', 'registry.js', 'styles.css',
  'role-portraits.webp', 'media-hash-worker.js', 'scripts/browser-regression.mjs', 'contracts/VoiceRightsRegistry.sol',
  'artifacts/VoiceRightsRegistry.json', 'monad-config.json',
];
const sourceFiles = [
  'app.js', 'audio.js', 'media-hash-worker.js', 'registry.js',
  'scripts/check-chain.mjs', 'scripts/deploy.mjs', 'scripts/check-static.mjs', 'scripts/browser-regression.mjs',
];

for (const relative of requiredFiles) {
  try {
    await fs.access(path.join(root, relative));
  } catch {
    throw new Error(`Missing required file: ${relative}`);
  }
}

const config = JSON.parse(await fs.readFile(path.join(root, 'monad-config.json'), 'utf8'));
if (config.chainId !== 10143) throw new Error('monad-config.json must target chain 10143.');
if (!/^0x[a-f\d]{40}$/i.test(config.contractAddress || '')) {
  throw new Error('monad-config.json has no valid contract address.');
}

const artifact = JSON.parse(await fs.readFile(path.join(root, 'artifacts/VoiceRightsRegistry.json'), 'utf8'));
if (!Array.isArray(artifact.abi) || artifact.abi.length === 0) {
  throw new Error('The checked-in contract artifact must contain a non-empty ABI.');
}

for (const relative of sourceFiles) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, relative)], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Syntax check failed for ${relative}\n${result.stderr}`);
}

const trackedText = ['app.js', 'audio.js', 'registry.js', 'scripts/check-chain.mjs', 'scripts/deploy.mjs'];
for (const relative of trackedText) {
  const source = await fs.readFile(path.join(root, relative), 'utf8');
  if (/MONAD_PRIVATE_KEY\s*=\s*['\"][^'\"]+/i.test(source) || /\bsk-[A-Za-z0-9_-]{20,}\b/.test(source)) {
    throw new Error(`Possible embedded provider secret in ${relative}.`);
  }
}

console.log(`Static checks passed: ${requiredFiles.length} required files, ${sourceFiles.length} syntax checks, ABI and secret scan.`);
