// Scene images: IndexedDB storage, prompt builder, optional Gemini image generation.

const DB_NAME = 'motionz-media';
const STORE = 'scene-images';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB নেই')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putSceneImage(id, blob) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSceneImage(id) {
  try {
    const db = await openDB();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  } catch { /* storage blocked */ }
}

export async function allSceneImages() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const out = {};
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) { resolve(out); return; }
      out[cur.key] = cur.value;
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

export function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('ছবি পড়া যায়নি')); };
    img.src = url;
  });
}

export function buildSceneImagePrompt(sc, ratio = '9:16') {
  const shape = ratio === '16:9' ? 'wide 16:9 horizontal' : ratio === '1:1' ? 'square 1:1' : 'vertical 9:16 portrait';
  const parts = [sc.title, sc.narration]
    .map((s) => String(s || '').trim().replace(/[.।!?]+$/, ''))
    .filter(Boolean)
    .filter((s, i, a) => a.indexOf(s) === i);
  const subject = parts.join('. ') || 'a meaningful scene that explains the story';
  const items = (sc.items || []).map((s) => String(s).trim()).filter(Boolean).join(', ');
  return [
    `Create a ${shape} cinematic film still for a documentary video.`,
    `Scene: ${subject}.`,
    items && !subject.includes(items) ? `Details to show: ${items}.` : '',
    'Look: high-end 3D render and photorealistic aerial view, warm golden-hour sunlight, soft clouds, rich green and teal tones, sharp detail, depth of field, dramatic composition, professional color grading, 8k.',
    'Very important: no text, no letters, no numbers, no captions, no labels, no watermark, no logo, no collage, no split screen. One single scene only.',
  ].filter(Boolean).join(' ');
}

const GEMINI_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-image-preview',
  'gemini-2.0-flash-preview-image-generation',
];

export async function generateSceneImage(apiKey, prompt) {
  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
        },
      );
    } catch (e) {
      throw new Error('নেটওয়ার্ক সমস্যা: ' + (e && e.message ? e.message : e));
    }
    if (res.status === 404) { lastErr = new Error('মডেল পাওয়া যায়নি: ' + model); continue; }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
      if (/not found|not supported|unknown model|does not support/i.test(msg)) { lastErr = new Error(msg); continue; }
      throw new Error(msg);
    }
    const parts =
      (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const p = parts.find((x) => (x.inlineData && x.inlineData.data) || (x.inline_data && x.inline_data.data));
    if (!p) {
      const txt = parts.map((x) => x.text).filter(Boolean).join(' ').slice(0, 140);
      throw new Error('ছবি আসেনি' + (txt ? ': ' + txt : ' (API key বা মডেল ঠিক আছে কিনা দেখো)'));
    }
    const b64 = (p.inlineData && p.inlineData.data) || (p.inline_data && p.inline_data.data);
    const mime = (p.inlineData && p.inlineData.mimeType) || (p.inline_data && p.inline_data.mime_type) || 'image/png';
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: mime });
  }
  throw lastErr || new Error('কোনো ইমেজ মডেল পাওয়া যায়নি');
}
