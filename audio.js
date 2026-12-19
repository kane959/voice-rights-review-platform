import { sha256 } from './registry.js';

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const AUDIO_EXTENSION = /\.(wav|mp3|m4a|aac|ogg|flac|opus|webm)$/i;

export function validateAudioFile(file) {
  if (!file?.size) throw new Error('请选择非空音频文件');
  if (file.size > MAX_AUDIO_BYTES) throw new Error('音频文件不能超过 100 MB');
  const mime = String(file.type ?? '').toLowerCase();
  const hasAudioMime = mime.startsWith('audio/');
  const hasAudioExtension = AUDIO_EXTENSION.test(String(file.name ?? ''));
  if (!hasAudioMime && !hasAudioExtension) throw new Error('请选择音频文件');
  return file;
}

async function openAudioStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('voice-rights-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('submissions');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('无法打开浏览器音频存储'));
    request.onblocked = () => reject(new Error('音频存储正在被其他页面占用，请关闭重复页面后重试'));
  });
}

async function audioTransaction(mode, operation) {
  const database = await openAudioStore();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('submissions', mode);
      const request = operation(transaction.objectStore('submissions'));
      transaction.oncomplete = () => resolve(request.result);
      const fail = () => reject(new Error('音频读写失败，请检查浏览器空间后重试'));
      transaction.onabort = fail;
      transaction.onerror = fail;
      request.onerror = fail;
    });
  } finally {
    database.close();
  }
}

export const storeAudio = (id, file) => audioTransaction('readwrite', store => store.put(validateAudioFile(file), id));
export const findAudio = id => audioTransaction('readonly', store => store.get(id));
export const removeAudio = id => audioTransaction('readwrite', store => store.delete(id));

export async function fingerprint(file) {
  const validated = validateAudioFile(file);
  if (typeof Worker === 'undefined') return sha256(await validated.arrayBuffer());
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./media-hash-worker.js', import.meta.url), { type: 'module' });
    const finish = (callback) => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      callback();
    };
    worker.onmessage = (event) => {
      if (event.data?.ok) finish(() => resolve(event.data.hash));
      else finish(() => reject(new Error(event.data?.error || '音频指纹计算失败')));
    };
    worker.onerror = () => finish(() => reject(new Error('音频指纹 Worker 启动失败')));
    worker.postMessage(validated);
  });
}

export function sampleAudio(version) {
  const sampleRate = 16000;
  const samples = sampleRate;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const header = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const encoder = new TextEncoder();
  bytes.set(encoder.encode('RIFF'), 0);
  header.setUint32(4, buffer.byteLength - 8, true);
  bytes.set(encoder.encode('WAVEfmt '), 8);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  bytes.set(encoder.encode('data'), 36);
  header.setUint32(40, samples * 2, true);
  const frequency = version === 'v2' ? 550 : 440;
  for (let index = 0; index < samples; index++) {
    const envelope = Math.sin(Math.PI * index / samples);
    const value = 5000 * envelope * Math.sin(2 * Math.PI * frequency * index / sampleRate);
    header.setInt16(44 + index * 2, value, true);
  }
  return new File([buffer], `演示样音-${version}.wav`, { type: 'audio/wav' });
}
