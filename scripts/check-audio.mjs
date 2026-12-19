import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { MAX_AUDIO_BYTES, fingerprint, sampleAudio, validateAudioFile } from '../audio.js';

const first = sampleAudio('v1');
const second = sampleAudio('v1');
const other = sampleAudio('v2');

assert.equal(validateAudioFile(first), first);
assert.equal(await fingerprint(first), await fingerprint(second));
assert.notEqual(await fingerprint(first), await fingerprint(other));
assert.throws(() => validateAudioFile(new File([], 'empty.wav', { type: 'audio/wav' })), /非空音频/);
assert.throws(() => validateAudioFile(new File(['text'], 'notes.txt', { type: 'text/plain' })), /音频文件/);
assert.throws(() => validateAudioFile({
  size: MAX_AUDIO_BYTES + 1,
  type: 'audio/wav',
  name: 'oversized.wav',
}), /100 MB/);

const workerSource = await fs.readFile(new URL('../media-hash-worker.js', import.meta.url), 'utf8');
assert.match(workerSource, /`0x\$\{/);

console.log('Audio checks passed: stable SHA-256, MIME/extension validation, empty and size boundaries.');

