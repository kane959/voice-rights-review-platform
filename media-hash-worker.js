self.onmessage = async ({ data: file }) => {
  try {
    const bytes = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = `0x${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    self.postMessage({ ok: true, hash });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : '音频指纹计算失败' });
  }
};
