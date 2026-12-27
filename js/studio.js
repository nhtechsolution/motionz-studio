import { drawFrame, STYLES, STYLE_KEYS } from './renderer.js';
import { AudioEngine } from './audio.js';
import {
  putSceneImage, deleteSceneImage, allSceneImages, blobToImage,
  generateSceneImage, buildSceneImagePrompt,
} from './images.js';
import {
  parseScriptToScenes, parseAIStoryboard, retime, getTotal, fmtTime,
  buildDirectorPrompt, normalizeScene, DEMO_SCRIPT,
} from './storyboard.js';


const SIZES = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] };
const STORAGE_KEY = 'mzs-draft-v2';
const GEMINI_KEY_STORE = 'mzs-gemini-key';
const $ = (id) => document.getElementById(id);

const canvasEl = $('canvas');
const ctx = canvasEl.getContext('2d');
const engine = new AudioEngine();

const state = { script: DEMO_SCRIPT, ratio: '9:16', style: 'classic', music: true, sfx: true, scenes: [] };
let srtText = '';
let voiceBlob = null;
const whisperPipelines = {};
let whisperLoading = false;
let currentT = 0;
let playing = false;
let exporting = false;
let rafId = 0;
let downloadUrl = null;
let saveTimer = 0;

function notice(msg, cls = '') {
  const el = $('notice');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'notice ' + cls;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const scenes = state.scenes.map(({ img, ...rest }) => rest);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, script: $('script').value, scenes }));
    } catch { /* storage full or blocked */ }
  }, 150);
}

/* ---------- scene images (AI photo cinema) ---------- */
async function setSceneImage(sc, blob) {
  const img = await blobToImage(blob);
  if (sc.img && typeof sc.img.src === 'string' && sc.img.src.startsWith('blob:')) {
    URL.revokeObjectURL(sc.img.src);
  }
  sc.img = img;
  try { await putSceneImage(sc.id, blob); } catch (e) { console.warn('ছবি সেভ হয়নি', e); }
}

function buildImgList() {
  const box = $('imgList');
  if (!box) return;
  box.innerHTML = '';
  if (!state.scenes.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'আগে স্টোরিবোর্ড বানাও।';
    box.appendChild(empty);
    return;
  }
  state.scenes.forEach((sc, i) => {
    const item = document.createElement('div');
    item.className = 'img-item';

    const head = document.createElement('div');
    head.className = 'head';
    const name = document.createElement('span');
    name.textContent = `#${i + 1} · ${(sc.title || sc.narration || sc.kind || '').slice(0, 60)}`;
    const st = document.createElement('span');
    st.className = 'st';
    st.textContent = sc.img ? '✓ ছবি আছে' : 'ছবি নেই';
    head.append(name, st);

    const ta = document.createElement('textarea');
    ta.value = sc.imgPrompt || buildSceneImagePrompt(sc, state.ratio);
    ta.addEventListener('input', () => { sc.imgPrompt = ta.value; save(); });

    const acts = document.createElement('div');
    acts.className = 'acts';

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn btn-sm';
    copy.textContent = '📋 প্রম্পট কপি';
    copy.addEventListener('click', async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(ta.value); ok = true; } catch {
        ta.focus(); ta.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
      }
      copy.textContent = ok ? '✓ কপি' : 'Ctrl+C করো';
      setTimeout(() => { copy.textContent = '📋 প্রম্পট কপি'; }, 1800);
    });

    const gen = document.createElement('button');
    gen.type = 'button';
    gen.className = 'btn btn-sm btn-violet';
    gen.textContent = '✨ Gemini দিয়ে বানাও';
    gen.addEventListener('click', async () => {
      const key = ($('geminiKey').value || '').trim();
      if (!key) { st.textContent = 'আগে Gemini API key দাও'; return; }
      localStorage.setItem(GEMINI_KEY_STORE, key);
      gen.disabled = true;
      st.textContent = 'ছবি বানানো হচ্ছে… (১০–৩০ সে.)';
      try {
        const blob = await generateSceneImage(key, ta.value);
        await setSceneImage(sc, blob);
        st.textContent = '✓ ছবি তৈরি';
        renderScenes(); drawAt(currentT); save();
      } catch (err) {
        console.error(err);
        st.textContent = 'ব্যর্থ: ' + (err && err.message ? err.message : err);
      } finally {
        gen.disabled = false;
      }
    });

    const pick = document.createElement('label');
    pick.className = 'file-btn pick grow';
    pick.innerHTML = '<input type="file" accept="image/*" /><span>🖼️ ছবি আপলোড</span>';
    pick.querySelector('input').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        await setSceneImage(sc, f);
        st.textContent = '✓ আপলোড হয়েছে';
        renderScenes(); drawAt(currentT); save();
      } catch (err) {
        st.textContent = 'ব্যর্থ: ' + (err && err.message ? err.message : err);
      }
    });

    acts.append(copy, gen, pick);
    item.append(head, ta, acts);
    box.appendChild(item);
  });
}

function updateImgModalStatus() {
  const el = $('imgGenLabel');
  if (!el) return;
  const total = state.scenes.length;
  const withImg = state.scenes.filter((s) => s.img).length;
  el.textContent = `${withImg}/${total}টা সিনে ছবি আছে`;
}

async function generateAllMissing() {
  const label = $('imgGenLabel');
  const btn = $('btnGenAll');
  const key = ($('geminiKey').value || '').trim();
  if (!key) { label.textContent = 'আগে Gemini API key দাও'; return; }
  localStorage.setItem(GEMINI_KEY_STORE, key);
  const todo = state.scenes.filter((s) => !s.img);
  if (!todo.length) { label.textContent = 'সব সিনে ছবি আছে ✓'; return; }
  btn.disabled = true;
  let done = 0;
  for (const sc of todo) {
    label.textContent = `ছবি বানানো হচ্ছে ${done + 1}/${todo.length}… (ট্যাব খোলা রাখো)`;
    try {
      const blob = await generateSceneImage(key, sc.imgPrompt || buildSceneImagePrompt(sc, state.ratio));
      await setSceneImage(sc, blob);
      done++;
    } catch (err) {
      console.error(err);
      label.textContent = `থেমে গেছে (${done}/${todo.length} হয়েছে): ` + (err && err.message ? err.message : err);
      btn.disabled = false;
      buildImgList(); renderScenes(); drawAt(currentT); save();
      return;
    }
    buildImgList(); renderScenes(); drawAt(currentT); save();
  }
  btn.disabled = false;
  label.textContent = `${done}/${todo.length}টা ছবি তৈরি ✓`;
  renderScenes(); drawAt(currentT); save();
}

/* ---------- voice -> SRT (Gemini Transcribe) ---------- */
function fileToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = r.result || '';
      const idx = String(s).indexOf(',');
      resolve(idx >= 0 ? String(s).slice(idx + 1) : String(s));
    };
    r.onerror = () => reject(r.error || new Error('ফাইল পড়া যায়নি'));
    r.readAsDataURL(blob);
  });
}

function parseOffset(v) {
  const n = parseFloat(String(v || '').replace(/s$/i, ''));
  return Number.isFinite(n) ? n : 0;
}

function fmtSrtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const ms = Math.round((s % 1) * 1000);
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const r = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function wordsToCues(words) {
  const cues = [];
  let group = [];
  let gStart = 0, gEnd = 0;
  const flush = () => {
    if (!group.length) return;
    cues.push({ start: gStart, end: gEnd, text: group.join(' ') });
    group = [];
  };
  for (const w of words) {
    if (!group.length) gStart = w.start;
    group.push(w.word);
    gEnd = w.end;
    const last = String(w.word).trim();
    const isBoundary = /[।.!?…]$/.test(last) || group.length >= 14;
    if (isBoundary) flush();
  }
  flush();
  for (let i = 0; i < cues.length; i++) {
    if (cues[i].end <= cues[i].start) cues[i].end = cues[i].start + 0.5;
    if (i > 0 && cues[i].start < cues[i - 1].end) cues[i].start = cues[i - 1].end;
  }
  return cues;
}

async function transcribeVoiceToSrt(key, blob) {
  const b64 = await fileToBase64(blob);
  const mime = blob.type || 'audio/mpeg';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-transcribe-1:generateContent?key=${encodeURIComponent(key)}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ inlineData: { mimeType: mime, data: b64 } }] }],
        generationConfig: { audioTranscriptionConfig: { wordTimestamp: true } },
      }),
    });
  } catch (e) {
    throw new Error('নেটওয়ার্ক সমস্যা: ' + (e && e.message ? e.message : e));
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
    throw new Error(msg);
  }
  const parts = [];
  for (const c of (data.candidates || [])) {
    for (const p of (c.content && c.content.parts) || []) {
      if (p.audioTranscription) {
        parts.push(p.audioTranscription);
      } else if (typeof p.text === 'string' && p.text.trim()) {
        parts.push({ text: p.text, words: [] });
      }
    }
  }
  try { console.log('[gemini-srt] raw parts:', JSON.stringify(parts).slice(0, 500)); } catch (e) { /* noop */ }
  const words = [];
  for (const at of parts) {
    for (const w of (at.words || [])) {
      words.push({ word: w.word || '', start: parseOffset(w.startOffset), end: parseOffset(w.endOffset) });
    }
  }
  const fullText = parts.map((at) => at.text || '').filter(Boolean).join(' ').trim();
  let cues = [];
  if (words.length) {
    cues = wordsToCues(words);
  } else if (fullText) {
    const sents = fullText.split(/(?<=[।.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
    const dur = engine.voiceDuration || (sents.length * 3);
    const per = dur / Math.max(1, sents.length);
    let t = 0;
    cues = sents.map((s) => {
      const c = { start: t, end: t + per, text: s };
      t += per;
      return c;
    });
    if (cues.length) cues[cues.length - 1].end = Math.max(cues[cues.length - 1].end, dur);
  }
  if (!cues.length) throw new Error('ট্রান্সক্রিপশন খালি এসেছে');
  const srt = cues.map((c, i) => `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}`).join('\n\n');
  return { text: fullText || cues.map((c) => c.text).join(' '), srt };
}

/* ---------- voice -> SRT (Whisper, offline WASM) ---------- */
const WHISPER_MODELS = {
  bengali: 'Xenova/whisper-base',
  english: 'Xenova/whisper-base',
};

async function decodeAudioTo16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC({ sampleRate: 16000 });
  const ab = await blob.arrayBuffer();
  const buf = await ctx.decodeAudioData(ab);
  let data = buf.getChannelData(0);
  if (buf.sampleRate !== 16000) {
    // manual linear resample
    const ratio = buf.sampleRate / 16000;
    const outLen = Math.floor(data.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const src = i * ratio;
      const i0 = Math.floor(src);
      const frac = src - i0;
      const a = data[i0] || 0;
      const b = data[Math.min(i0 + 1, data.length - 1)] || 0;
      out[i] = a + (b - a) * frac;
    }
    data = out;
  }
  try { ctx.close(); } catch { /* noop */ }
  return data;
}

async function loadWhisper(progressCb, modelId) {
  if (whisperPipelines[modelId]) return whisperPipelines[modelId];
  if (whisperLoading) throw new Error('Whisper লোড হচ্ছে, একটু অপেক্ষা করো');
  whisperLoading = true;
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.0');
    const { pipeline, env } = mod;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    const p = await pipeline('automatic-speech-recognition', modelId, {
      progress_callback: (p) => {
        if (progressCb) progressCb(p);
      },
    });
    whisperPipelines[modelId] = p;
    return p;
  } finally {
    whisperLoading = false;
  }
}

async function transcribeVoiceWithWhisper(blob, progressCb, lang) {
  const isBn = (lang === 'bengali' || lang === 'bn');
  const modelId = isBn ? WHISPER_MODELS.bengali : WHISPER_MODELS.english;
  const audio = await decodeAudioTo16k(blob);
  const p = await loadWhisper(progressCb, modelId);
  const opts = {
    return_timestamps: true,
    chunk_length_s: 30,
    stride_length_s: 5,
  };
  if (!isBn) {
    opts.language = 'english';
    opts.task = 'transcribe';
  }
  const out = await p(audio, opts);
  const chunks = Array.isArray(out.chunks) ? out.chunks : [];
  const cues = chunks
    .map((c) => ({
      start: Array.isArray(c.timestamp) ? Number(c.timestamp[0]) || 0 : 0,
      end: Array.isArray(c.timestamp) ? Number(c.timestamp[1]) || 0 : 0,
      text: String(c.text || '').trim(),
    }))
    .filter((c) => c.text);
  // fix ends
  for (let i = 0; i < cues.length; i++) {
    if (cues[i].end <= cues[i].start) cues[i].end = cues[i].start + 0.5;
    if (i > 0 && cues[i].start < cues[i - 1].end) cues[i].start = cues[i - 1].end;
  }
  if (!cues.length) {
    const t = String(out.text || '').trim();
    if (!t) throw new Error('Whisper ট্রান্সক্রিপশন খালি এসেছে');
    const dur = engine.voiceDuration || 3;
    cues.push({ start: 0, end: dur, text: t });
  }
  const srt = cues.map((c, i) => `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}`).join('\n\n');
  const text = cues.map((c) => c.text).join(' ');
  return { text, srt };
}

function currentSize() {
  return SIZES[state.ratio] || SIZES['9:16'];
}

function drawAt(t) {
  const [w, h] = currentSize();
  drawFrame(ctx, w, h, state.scenes, t, state.style);
}

function updateTimeUI(t) {
  const total = getTotal(state.scenes);
  $('timeLabel').textContent = `${fmtTime(t)} / ${fmtTime(total)}`;
  const tl = $('timeline');
  tl.max = String(Math.max(0.1, total));
  if (document.activeElement !== tl || !playing) tl.value = String(Math.max(0, Math.min(total, t)));
}

function updateInfo() {
  const total = getTotal(state.scenes);
  $('sceneInfo').textContent = `${state.scenes.length}টা সিন · ${fmtTime(total)}`;
  $('totalLabel').textContent = `মোট ${fmtTime(total)}`;
  const [w, h] = currentSize();
  $('ratioBadge').textContent = `${w}×${h}`;
  updateTimeUI(currentT);
}

function updatePreview() {
  updateInfo();
  drawAt(playing ? currentT : currentT);
  save();
}

/* ---------- scene editor ---------- */
function textInput(value, placeholder, onInput, live) {
  const el = document.createElement('input');
  el.type = 'text';
  el.value = value || '';
  el.placeholder = placeholder;
  el.addEventListener('input', () => {
    onInput(el.value);
    if (live) { drawAt(currentT); save(); }
  });
  return el;
}

function textArea(value, placeholder, onInput, rows = 2) {
  const el = document.createElement('textarea');
  el.rows = rows;
  el.value = value || '';
  el.placeholder = placeholder;
  el.addEventListener('input', () => onInput(el.value));
  return el;
}

const KIND_LABELS = [['title', 'টাইটেল'], ['text', 'টেক্সট'], ['stat', 'সংখ্যা'], ['chart', 'চার্ট'], ['list', 'লিস্ট'], ['quote', 'কোট'], ['icon', 'আইকন']];

function renderScenes() {
  const box = $('scenes');
  box.innerHTML = '';
  const scenes = state.scenes;
  if (!scenes.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'এখনো কোনো সিন নেই। উপরে স্ক্রিপ্ট দিয়ে “অটো স্টোরিবোর্ড” চাপো, অথবা “সিন যোগ করো”।';
    box.appendChild(empty);
    updateInfo();
    return;
  }
  scenes.forEach((sc, i) => {
    const card = document.createElement('div');
    card.className = 'scene-card';

    const top = document.createElement('div');
    top.className = 'top';

    const idx = document.createElement('span');
    idx.className = 'idx';
    idx.textContent = '#' + (i + 1);

    const kindSel = document.createElement('select');
    KIND_LABELS.forEach(([v, l]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = l;
      if (sc.kind === v) o.selected = true;
      kindSel.appendChild(o);
    });
    kindSel.addEventListener('change', () => {
      sc.kind = kindSel.value;
      if (sc.kind === 'stat') {
        const m = String(sc.title || '').match(/(\d+(?:\.\d+)?)/);
        if (!sc.value) sc.value = m ? Number(m[1]) : 70;
        if (!sc.suffix) sc.suffix = '%';
      }
      if ((sc.kind === 'list' || sc.kind === 'chart') && !sc.items.length) {
        sc.items = ['প্রথম পয়েন্ট', 'দ্বিতীয় পয়েন্ট', 'তৃতীয় পয়েন্ট'];
        if (sc.kind === 'chart') sc.values = [70, 45, 25];
      }
      renderScenes(); updatePreview(true); save();
    });

    const st = document.createElement('input');
    st.type = 'number'; st.step = '0.1'; st.min = '0'; st.value = String(sc.start); st.className = 'time'; st.title = 'শুরু (সেকেন্ড)';
    st.addEventListener('input', () => { sc.start = Number(st.value) || 0; updateInfo(); drawAt(currentT); save(); });

    const dash = document.createElement('span');
    dash.textContent = '→';
    dash.style.color = 'var(--muted)';

    const en = document.createElement('input');
    en.type = 'number'; en.step = '0.1'; en.min = '0'; en.value = String(sc.end); en.className = 'time'; en.title = 'শেষ (সেকেন্ড)';
    en.addEventListener('input', () => { sc.end = Number(en.value) || 0; updateInfo(); drawAt(currentT); save(); });

    const del = document.createElement('button');
    del.className = 'ghost del'; del.type = 'button'; del.title = 'সিন মুছো'; del.textContent = '✕';
    del.addEventListener('click', () => {
      state.scenes.splice(i, 1);
      deleteSceneImage(sc.id);
      if (!state.scenes.length) currentT = 0;
      renderScenes(); updatePreview(true); save();
    });

    top.append(idx, kindSel, st, dash, en, del);
    card.appendChild(top);

    card.appendChild(textInput(sc.title, sc.kind === 'quote' ? 'কোট লেখা' : 'লেখা / হেডলাইন', (v) => {
      sc.title = v;
      if (['title', 'text', 'stat', 'icon'].includes(sc.kind) && sc.kind !== 'stat' && !sc.narration) sc.narration = v;
      updateInfo(); save();
    }, true));

    if (['title', 'text', 'stat', 'icon'].includes(sc.kind)) {
      card.appendChild(textArea(sc.narration, 'Narration / সাবটাইটেল', (v) => {
        sc.narration = v; drawAt(currentT); save();
      }, 2));
    }

    if (sc.kind === 'stat') {
      const ex = document.createElement('div');
      ex.className = 'extra';
      const num = document.createElement('input');
      num.type = 'number'; num.step = '0.1'; num.value = String(sc.value); num.placeholder = 'সংখ্যা';
      num.addEventListener('input', () => { sc.value = Number(num.value) || 0; drawAt(currentT); save(); });
      const suf = textInput(sc.suffix, 'সাফিক্স (%, টি...)', (v) => { sc.suffix = v; }, true);
      ex.append(num, suf);
      card.appendChild(ex);
    } else if (sc.kind === 'list' || sc.kind === 'chart' || (state.style === 'photo' && ['title', 'text', 'icon', 'quote'].includes(sc.kind))) {
      const isList = sc.kind === 'list' || sc.kind === 'chart';
      card.appendChild(textArea((sc.items || []).join('\n'), sc.kind === 'chart' ? 'লেবেল (প্রতি লাইনে একটা)' : isList ? 'আইটেম (প্রতি লাইনে একটা)' : 'ছবির ওপর লেবেল (প্রতি লাইনে একটা)', (v) => {
        sc.items = v.split('\n').map((s) => s.trim()).filter(Boolean);
        drawAt(currentT); save();
      }, 3));
      if (sc.kind === 'chart') {
        card.appendChild(textInput((sc.values || []).join(', '), 'মান (কমা দিয়ে, যেমন 70, 45, 30)', (v) => {
          sc.values = v.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
        }, true));
      }
    } else if (sc.kind === 'quote') {
      card.appendChild(textInput(sc.subtitle, 'লেখক / অ্যাট্রিবিউশন', (v) => { sc.subtitle = v; }, true));
    } else if (sc.kind === 'icon') {
      card.appendChild(textInput(sc.icon, 'আইকন (ইমোজি)', (v) => { sc.icon = v || '💡'; }, true));
    }

    // scene image (AI photo cinema)
    const imgRow = document.createElement('div');
    imgRow.className = 'img-row';
    const thumb = document.createElement('div');
    thumb.className = 'img-thumb' + (sc.img ? ' filled' : '');
    if (sc.img && sc.img.src) thumb.style.backgroundImage = `url("${sc.img.src}")`;
    const imgLabel = document.createElement('label');
    imgLabel.className = 'file-btn img-pick';
    imgLabel.innerHTML = '<input type="file" accept="image/*" /><span>🖼️ ' + (sc.img ? 'ছবি বদলাও' : 'সিনের ছবি দাও') + '</span>';
    imgLabel.querySelector('input').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        await setSceneImage(sc, f);
        renderScenes(); drawAt(currentT); save();
        notice(state.style === 'photo' ? 'ছবি বসেছে ✓' : 'ছবি বসেছে — স্টাইলে “এআই ফটো সিনেমা” বেছে নাও।', 'ok');
      } catch (err) {
        console.error(err);
        notice('ছবি নেওয়া যায়নি: ' + (err && err.message ? err.message : err), 'err');
      }
    });
    imgRow.append(thumb, imgLabel);
    if (sc.img) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-sm';
      rm.title = 'ছবি সরাও';
      rm.textContent = '✕';
      rm.addEventListener('click', async () => {
        if (sc.img && typeof sc.img.src === 'string' && sc.img.src.startsWith('blob:')) URL.revokeObjectURL(sc.img.src);
        sc.img = null;
        await deleteSceneImage(sc.id);
        renderScenes(); drawAt(currentT); save();
      });
      imgRow.appendChild(rm);
    }
    card.appendChild(imgRow);

    box.appendChild(card);
  });
  updateInfo();
}
// Draw loop that works in visible tabs (rAF, 60fps) and keeps going when rAF is
// throttled (hidden tab -> timer fallback) so preview/export never freeze.
function scheduleTick(fn) {
  let called = false;
  const run = () => {
    if (called) return;
    called = true;
    clearTimeout(tid);
    fn();
  };
  const tid = setTimeout(run, 50);
  requestAnimationFrame(() => {
    clearTimeout(tid);
    run();
  });
}

function setPlayIcon() {
  $('btnPlay').textContent = playing ? '⏸ থামাও' : '▶ প্লে';
}

function pausePlayback(ended = false) {
  playing = false;
  engine.stop();
  cancelAnimationFrame(rafId);
  setPlayIcon();
  if (ended) currentT = getTotal(state.scenes);
  updateTimeUI(currentT);
}

async function readyAudio() {
  const ctxA = engine.ensure();
  try {
    await Promise.race([ctxA.resume().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
  } catch { /* noop */ }
  return ctxA;
}

async function startPlayback() {
  if (!state.scenes.length) { notice('আগে স্টোরিবোর্ড বানাও।', 'err'); return; }
  const total = getTotal(state.scenes);
  if (total <= 0) return;
  if (currentT >= total - 0.03) currentT = 0;
  try {
    const ctxA = await readyAudio();
    const audioClock = ctxA.state === 'running';
    const p0 = performance.now();
    const baseOffset = currentT;
    const t0 = engine.start({
      offset: baseOffset,
      duration: Math.max(0.2, total - baseOffset),
      music: state.music,
      sfx: state.sfx,
      scenes: state.scenes,
    });
    const elapsed = () => (audioClock ? Math.max(0, ctxA.currentTime - t0) : (performance.now() - p0) / 1000);
    playing = true;
    setPlayIcon();
    const step = () => {
      if (!playing) return;
      const t = baseOffset + elapsed();
      currentT = Math.min(t, total);
      if (t >= total) {
        drawAt(total);
        pausePlayback(true);
        return;
      }
      drawAt(t);
      updateTimeUI(t);
      scheduleTick(step);
    };
    scheduleTick(step);
  } catch (err) {
    console.error(err);
    notice('প্লে করা যায়নি: ' + (err && err.message ? err.message : err), 'err');
  }
}

/* ---------- export ---------- */
function pickMime() {
  if (!window.MediaRecorder) return '';
  const list = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

async function exportVideo() {
  if (exporting) return;
  if (!state.scenes.length) { notice('আগে স্টোরিবোর্ড বানাও।', 'err'); return; }
  const total = getTotal(state.scenes);
  if (total <= 0) { notice('সময় ঠিক নেই।', 'err'); return; }
  // server-side quota/device enforcement
  const auth = await import('./auth.js');
  await auth.bootstrap();
  const deviceId = auth.getDeviceId();
  const plan = auth.getPlan();
  const entitled = auth.isEntitled();
  // Demo video banate age sign up / login korte hobe.
  if (!auth.getUser()) {
    notice('ভিডিও বানাতে আগে সাইন আপ / লগইন করো — Gmail দিয়ে ফ্রি লগইন। লগইন করলে দিনে ১টা ভিডিও ফ্রি, লাইফটাইমে আনলিমিটেড।', 'err');
    const loginBtn = document.querySelector('[data-auth-area] button');
    if (loginBtn) loginBtn.click();
    return;
  }
  if (plan.plan === 'lifetime' && !plan.deviceOk) {
    notice('এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)। অ্যাকাউন্ট থেকে একটা ডিভাইস সরাও।', 'err');
    return;
  }
  try {
    const r = await fetch('/api/quota/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (localStorage.getItem('mzp-token') || '') },
      body: JSON.stringify({ deviceId }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 401) {
        notice('আগে লগইন করো — ভিডিও বানানোর জন্য সাইন আপ / লগইন দরকার।', 'err');
        const loginBtn = document.querySelector('[data-auth-area] button');
        if (loginBtn) loginBtn.click();
      } else if (data.reason === 'daily_limit') notice('ফ্রি প্ল্যানে প্রতিদিন ১টা ভিডিও। আজকের কোটা শেষ — কাল আবার পারবে, বা লাইফটাইম প্ল্যান কিনো (৳৮৯৯)।', 'err');
      else if (data.reason === 'device_limit') notice(data.message || 'এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)।', 'err');
      else if (data.reason === 'device_mismatch') notice(data.message || 'ডিভাইস মিলছে না। আবার লগইন করো।', 'err');
      else notice(data.message || 'এক্সপোর্ট করা যায়নি।', 'err');
      return;
    }
  } catch (e) {
    // Quota can't be checked right now: do not render without a server check.
    notice('সার্ভারের সাথে যোগাযোগ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করো।', 'err');
    return;
  }
  if (playing) pausePlayback();

  const [w, h] = currentSize();
  exporting = true;
  $('btnExport').disabled = true;
  $('exportBar').style.width = '0%';
  $('exportLabel').textContent = 'রেন্ডার শুরু হচ্ছে…';
  $('downloadLink').style.display = 'none';
  notice('');

  try {
    const ctxA = await readyAudio();
    const audioClock = ctxA.state === 'running';
    const mime = pickMime();
    if (!mime) throw new Error('এই ব্রাউজারে MediaRecorder সাপোর্ট করে না');
    if (typeof canvasEl.captureStream !== 'function') throw new Error('canvas.captureStream সাপোর্ট করে না');

    const stream = canvasEl.captureStream(30);
    engine.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const videoBits = entitled ? 9000000 : 2500000;
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBits, audioBitsPerSecond: 128000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    rec.start(400);

    const p0 = performance.now();
    const t0 = engine.start({
      offset: 0,
      duration: total + 0.2,
      music: state.music,
      sfx: state.sfx,
      scenes: state.scenes,
      baseTime: audioClock ? ctxA.currentTime + 0.12 : null,
    });
    // If the audio clock is not running (e.g. autoplay is blocked), fall back to wall-clock
    // so the video still renders in real time, just without sound.
    const elapsed = () => (audioClock ? Math.max(0, ctxA.currentTime - t0) : (performance.now() - p0) / 1000);

    await new Promise((resolve) => {
      let finished = false;
      const tick = () => {
        if (finished) return;
        const now = elapsed();
        const t = Math.max(0, Math.min(total - 0.001, now));
        drawAt(t);
        if (!entitled) {
          const cctx = canvasEl.getContext('2d');
          cctx.save();
          cctx.font = `700 ${Math.round(Math.min(w, h) * 0.04)}px sans-serif`;
          cctx.fillStyle = 'rgba(255,255,255,0.35)';
          cctx.textAlign = 'right';
          cctx.textBaseline = 'bottom';
          cctx.fillText('MotionZ Pro', w - 16, h - 16);
          cctx.restore();
        }
        const p = Math.max(0, Math.min(1, now / total));
        $('exportBar').style.width = (p * 100).toFixed(1) + '%';
        $('exportLabel').textContent = `রেন্ডার ${Math.round(p * 100)}% · ${w}×${h} · ${total.toFixed(1)} সে.`;
        updateTimeUI(t);
        if (now >= total) { finished = true; resolve(); return; }
        scheduleTick(tick);
      };
      tick();
    });

    rec.stop();
    await stopped;
    engine.stop();

    const type = mime.split(';')[0];
    const blob = new Blob(chunks, { type });
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(blob);
    const a = $('downloadLink');
    a.href = downloadUrl;
    a.download = 'motionz-video.' + ext;
    a.textContent = `⬇ motionz-video.${ext} ডাউনলোড (${(blob.size / 1048576).toFixed(1)} MB)`;
    a.style.display = 'inline-flex';
    $('exportBar').style.width = '100%';
    $('exportLabel').textContent = 'রেন্ডার শেষ ✓';
    currentT = 0;
    updateTimeUI(0);
    drawAt(0);
    notice(`ভিডিও রেডি: ${w}×${h} · ${total.toFixed(1)} সে. · ${ext.toUpperCase()}${entitled ? '' : ' · ফ্রি প্ল্যান (ওয়াটারমার্ক + 720p)'}`, 'ok');
    try { await auth.recordExport(); } catch { /* ignore */ }
    // Refresh the quota hint right after the free video is used.
    const hint = $('quotaHint');
    if (hint) {
      if (entitled) hint.textContent = '✅ লাইফটাইম প্ল্যান — আনলিমিটেড ভিডিও।';
      else {
        try {
          const r2 = await fetch('/api/quota?deviceId=' + encodeURIComponent(deviceId), { headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('mzp-token') || '') } });
          const d2 = await r2.json();
          hint.textContent = d2.canExport
            ? 'ফ্রি প্ল্যান: আজ ১টা ভিডিও বাকি।'
            : 'ফ্রি প্ল্যান: আজকের ১টা ভিডিও বানানো হয়ে গেছে। কাল আবার পারবে, বা লাইফটাইম প্ল্যান কিনো (৳৮৯৯)।';
        } catch { /* keep old hint */ }
      }
    }
  } catch (err) {
    console.error(err);
    notice('রেন্ডার ব্যর্থ: ' + (err && err.message ? err.message : err), 'err');
    $('exportLabel').textContent = '';
  } finally {
    exporting = false;
    $('btnExport').disabled = false;
  }
}

/* ---------- wiring ---------- */
function fillStyleSelect() {
  const sel = $('style');
  sel.innerHTML = '';
  STYLE_KEYS.forEach((k) => {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = STYLES[k].name;
    sel.appendChild(o);
  });
  sel.value = state.style;
}

function applyRatio() {
  const [w, h] = currentSize();
  canvasEl.width = w;
  canvasEl.height = h;
  const shell = $('canvasShell');
  shell.classList.remove('ratio-portrait', 'ratio-landscape', 'ratio-square');
  shell.classList.add(state.ratio === '9:16' ? 'ratio-portrait' : state.ratio === '16:9' ? 'ratio-landscape' : 'ratio-square');
  drawAt(currentT);
  updateInfo();
}

const CLOUD_PROJECT_KEY = 'mzs-cloud-project-id';
let currentCloudProjectId = localStorage.getItem(CLOUD_PROJECT_KEY) || '';

function applyProjectData(data) {
  if (!data || typeof data !== 'object') return false;
  if (typeof data.script === 'string') state.script = data.script;
  if (SIZES[data.ratio]) state.ratio = data.ratio;
  if (STYLES[data.style]) state.style = data.style;
  state.music = data.music !== false;
  state.sfx = data.sfx !== false;
  if (Array.isArray(data.scenes)) state.scenes = data.scenes.map((s) => normalizeScene(s));
  else state.scenes = parseScriptToScenes(state.script || '', {});
  $('script').value = state.script;
  fillStyleSelect();
  $('ratio').value = state.ratio;
  $('music').checked = state.music;
  $('sfx').checked = state.sfx;
  currentT = 0;
  applyRatio();
  renderScenes();
  updatePreview(true);
  save();
  return true;
}

function runAuto() {
  const script = $('script').value.trim();
  if (!script) { notice('আগে স্ক্রিপ্ট লেখো।', 'err'); return; }
  state.script = script;
  const audioDuration = engine.voiceDuration || null;
  const prevScenes = state.scenes;
  try {
    state.scenes = parseScriptToScenes(script, { audioDuration, srt: srtText || null });
    const keep = new Set(state.scenes.map((s) => s.id));
    prevScenes.forEach((old) => { if (!keep.has(old.id)) deleteSceneImage(old.id); });
    currentT = 0;
    renderScenes();
    updatePreview(true);
    notice(`স্টোরিবোর্ড তৈরি: ${state.scenes.length}টা সিন${audioDuration ? ' · ভয়েসের সময় অনুযায়ী' : ' · আনুমানিক সময়'}`, 'ok');
  } catch (err) {
    console.error(err);
    notice('স্টোরিবোর্ড ব্যর্থ: ' + err.message, 'err');
  }
}

function init() {
  // load draft
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (typeof d.script === 'string') state.script = d.script;
      if (SIZES[d.ratio]) state.ratio = d.ratio;
      if (STYLES[d.style]) state.style = d.style;
      state.music = d.music !== false;
      state.sfx = d.sfx !== false;
      if (Array.isArray(d.scenes)) state.scenes = d.scenes.map((s) => normalizeScene(s));
    }
  } catch { /* ignore corrupt draft */ }

  // load saved scene images from IndexedDB (async, redraw when ready)
  allSceneImages().then(async (map) => {
    let changed = false;
    for (const sc of state.scenes) {
      const blob = map[sc.id];
      if (blob) {
        try { sc.img = await blobToImage(blob); changed = true; } catch { /* skip broken image */ }
      }
    }
    if (changed) { renderScenes(); drawAt(currentT); }
  }).catch(() => { /* IndexedDB blocked */ });

  $('script').value = state.script;
  fillStyleSelect();
  $('ratio').value = state.ratio;
  $('music').checked = state.music;
  $('sfx').checked = state.sfx;

  if (!state.scenes.length) {
    state.scenes = parseScriptToScenes(state.script, {});
  }
  applyRatio();
  renderScenes();
  updateInfo();
  drawAt(0);

  $('script').addEventListener('input', () => { state.script = $('script').value; save(); });

  $('btnAuto').addEventListener('click', runAuto);
  $('btnDemo').addEventListener('click', () => {
    $('script').value = DEMO_SCRIPT;
    state.script = DEMO_SCRIPT;
    runAuto();
  });

  $('ratio').addEventListener('change', () => {
    state.ratio = $('ratio').value;
    applyRatio();
    save();
  });
  $('style').addEventListener('change', () => {
    state.style = $('style').value;
    renderScenes();
    drawAt(currentT);
    save();
    if (state.style === 'photo') {
      const withImg = state.scenes.filter((s) => s.img).length;
      notice(
        withImg
          ? `এআই ফটো সিনেমা: ${withImg}টা সিনে ছবি আছে ✓ বাকিগুলোতে “🖼️ সিনের ছবি” থেকে ছবি দাও।`
          : 'এআই ফটো সিনেমা: প্রতিটা সিনে ছবি দাও — “🖼️ সিনের ছবি” বাটনে যাও।',
        'ok',
      );
    }
  });
  $('music').addEventListener('change', () => {
    state.music = $('music').checked;
    if (playing) { pausePlayback(); startPlayback(); }
    save();
  });
  $('sfx').addEventListener('change', () => {
    state.sfx = $('sfx').checked;
    if (playing) { pausePlayback(); startPlayback(); }
    save();
  });

  // voiceover
  $('voice').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    voiceBlob = f;
    try {
      notice('ভয়েস পড়া হচ্ছে…');
      const buf = await engine.decodeFile(f);
      engine.setVoice(buf);
      $('voiceLabel').textContent = `🎙️ ${f.name} · ${buf.duration.toFixed(1)} সে.`;
      $('voiceWrap').classList.add('filled');
      if (state.scenes.length) {
        retime(state.scenes, buf.duration);
        renderScenes();
        updatePreview(true);
        notice('ভয়েস আপলোড হয়েছে — টাইমিং ভয়েসের সাথে মেলানো হয়েছে।', 'ok');
      } else {
        notice('ভয়েস আপলোড হয়েছে। এখন “অটো স্টোরিবোর্ড” চাপো।', 'ok');
      }
    } catch (err) {
      console.error(err);
      notice('অডিও পড়া যায়নি: ' + (err && err.message ? err.message : err), 'err');
    }
  });

  // srt
  $('srt').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    srtText = await f.text();
    $('srtLabel').textContent = `📝 ${f.name}`;
    $('srtWrap').classList.add('filled');
    if ($('script').value.trim()) runAuto();
  });

  // voice -> SRT (Gemini)
  $('btnVoiceToSrt').addEventListener('click', async () => {
    const label = $('voiceSrtLabel');
    if (!voiceBlob) { notice('আগে ভয়েস (MP3/WAV) আপলোড করো।', 'err'); return; }
    const key = (($('geminiKey').value || '').trim() || localStorage.getItem(GEMINI_KEY_STORE) || '').trim();
    if (!key) { notice('Gemini API key দাও — “🖼️ সিনের ছবি” বাটনে key বসাও।', 'err'); return; }
    try {
      notice('ভয়েস থেকে SRT বানানো হচ্ছে…');
      if (label) label.textContent = 'ট্রান্সক্রাইব হচ্ছে…';
      const { text, srt } = await transcribeVoiceToSrt(key, voiceBlob);
      srtText = srt;
      const ta = $('script');
      ta.value = text;
      state.script = text;
      $('srtLabel').textContent = `📝 Gemini SRT · ${srt.split('\n\n').length}টি cue`;
      $('srtWrap').classList.add('filled');
      runAuto();
      if (label) label.textContent = `${srt.split('\n\n').length}টি cue তৈরি ✓`;
      notice(`SRT তৈরি: ${srt.split('\n\n').length}টি cue · স্টোরিবোর্ড বানানো হয়েছে`, 'ok');
    } catch (err) {
      console.error(err);
      if (label) label.textContent = '';
      notice('SRT বানাতে ব্যর্থ: ' + (err && err.message ? err.message : err), 'err');
    }
  });

  // voice -> SRT (Whisper)
  $('btnVoiceToSrtWhisper').addEventListener('click', async () => {
    const label = $('voiceSrtLabel');
    if (!voiceBlob) { notice('আগে ভয়েস (MP3/WAV) আপলোড করো।', 'err'); return; }
    try {
      notice('Whisper লোড হচ্ছে (প্রথমবার মডেল ডাউনলোড)…');
      if (label) label.textContent = 'Whisper লোড…';
      const { text, srt } = await transcribeVoiceWithWhisper(voiceBlob, (p) => {
        if (p && p.status === 'progress' && typeof p.progress === 'number') {
          if (label) label.textContent = `ডাউনলোড ${Math.round(p.progress)}%`;
        } else if (p && p.status) {
          if (label) label.textContent = p.status;
        }
      }, 'english');
      srtText = srt;
      const ta = $('script');
      ta.value = text;
      state.script = text;
      $('srtLabel').textContent = `📝 Whisper SRT · ${srt.split('\n\n').length}টি cue`;
      $('srtWrap').classList.add('filled');
      runAuto();
      if (label) label.textContent = `${srt.split('\n\n').length}টি cue তৈরি ✓`;
      notice(`Whisper SRT তৈরি: ${srt.split('\n\n').length}টি cue · স্টোরিবোর্ড বানানো হয়েছে`, 'ok');
    } catch (err) {
      console.error(err);
      if (label) label.textContent = '';
      notice('Whisper ব্যর্থ: ' + (err && err.message ? err.message : err), 'err');
    }
  });

  // add scene
  $('btnAddScene').addEventListener('click', () => {
    const total = getTotal(state.scenes);
    state.scenes.push(normalizeScene({ kind: 'text', title: 'নতুন সিন', narration: 'নতুন সিন', start: total, end: total + 3 }));
    renderScenes();
    updatePreview(true);
  });

  // preview controls
  $('btnPlay').addEventListener('click', () => {
    if (playing) pausePlayback();
    else startPlayback();
  });
  $('timeline').addEventListener('input', () => {
    if (exporting) return;
    const v = Number($('timeline').value) || 0;
    currentT = v;
    if (playing) {
      pausePlayback();
      startPlayback();
    } else {
      drawAt(currentT);
      updateTimeUI(currentT);
    }
  });

  // export
  $('btnExport').addEventListener('click', exportVideo);
  $('btnSrt').addEventListener('click', () => {
    if (!srtText) { notice('আগে SRT বানাও (ভয়েস → SRT)।', 'err'); return; }
    const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'motionz-subtitles.srt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notice('SRT ডাউনলোড হয়েছে ✓', 'ok');
  });
  $('btnVtt').addEventListener('click', () => {
    if (!srtText) { notice('আগে SRT বানাও (ভয়েস → SRT)।', 'err'); return; }
    const vtt = 'WEBVTT\n\n' + srtText
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'motionz-subtitles.vtt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notice('VTT ডাউনলোড হয়েছে ✓', 'ok');
  });
  $('btnFrame').addEventListener('click', () => {
    if (!state.scenes.length) return;
    canvasEl.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'motionz-frame.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  });

  // AI prompt modal
  const modal = $('promptModal');
  const openModal = () => {
    $('promptText').value = buildDirectorPrompt(state.script || $('script').value, {
      duration: engine.voiceDuration ? Number(engine.voiceDuration.toFixed(1)) : null,
      ratio: state.ratio,
      style: STYLES[state.style] ? STYLES[state.style].name : state.style,
    });
    modal.classList.add('open');
  };
  const closeModal = () => modal.classList.remove('open');
  $('btnPrompt').addEventListener('click', openModal);
  $('btnCloseModal').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); $('imgModal').classList.remove('open'); } });

  $('btnCopyPrompt').addEventListener('click', async () => {
    const ta = $('promptText');
    const btn = $('btnCopyPrompt');
    let ok = false;
    try {
      await navigator.clipboard.writeText(ta.value);
      ok = true;
    } catch {
      ta.focus(); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
    btn.textContent = ok ? '✓ কপি হয়েছে' : 'কপি করো হাতে (Ctrl+C)';
    setTimeout(() => { btn.textContent = '📋 প্রম্পট কপি করো'; }, 2200);
  });

  $('btnApplyAI').addEventListener('click', () => {
    try {
      const prevScenes = state.scenes;
      const scenes = parseAIStoryboard($('aiResponse').value, { audioDuration: engine.voiceDuration || null });
      state.scenes = scenes;
      const keep = new Set(scenes.map((s) => s.id));
      prevScenes.forEach((old) => { if (!keep.has(old.id)) deleteSceneImage(old.id); });
      currentT = 0;
      closeModal();
      renderScenes();
      updatePreview(true);
      notice(`AI স্টোরিবোর্ড বসানো হয়েছে: ${scenes.length}টা সিন`, 'ok');
    } catch (err) {
      notice('AI উত্তর বোঝা যায়নি: ' + err.message, 'err');
    }
  });

  // scene images modal
  const imgModal = $('imgModal');
  const openImgModal = () => {
    $('geminiKey').value = localStorage.getItem(GEMINI_KEY_STORE) || '';
    buildImgList();
    updateImgModalStatus();
    imgModal.classList.add('open');
  };
  const closeImgModal = () => imgModal.classList.remove('open');
  $('btnImgs').addEventListener('click', openImgModal);
  $('btnCloseImg').addEventListener('click', closeImgModal);
  imgModal.addEventListener('click', (e) => { if (e.target === imgModal) closeImgModal(); });
  $('btnGenAll').addEventListener('click', generateAllMissing);
  $('geminiKey').addEventListener('change', () => {
    localStorage.setItem(GEMINI_KEY_STORE, $('geminiKey').value.trim());
  });

  // quota hint
  async function updateQuotaHint() {
    const el = $('quotaHint');
    if (!el) return;
    const auth = await import('./auth.js');
    await auth.bootstrap();
    const p = auth.getPlan();
    if (!auth.getUser()) {
      el.textContent = '🔐 ভিডিও বানাতে আগে সাইন আপ / লগইন করো (Gmail দিয়ে ফ্রি)। লগইন করলে ফ্রি প্ল্যানে দিনে ১টা ভিডিও, লাইফটাইমে আনলিমিটেড।';
      return;
    }
    if (p.plan === 'lifetime') {
      if (!p.deviceOk) { el.textContent = '⚠️ এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)।'; return; }
      el.textContent = '✅ লাইফটাইম প্ল্যান — আনলিমিটেড ভিডিও।'; return;
    }
    try {
      const r = await fetch('/api/quota?deviceId=' + encodeURIComponent(auth.getDeviceId()), { headers: { 'Authorization': 'Bearer ' + (localStorage.getItem('mzp-token') || '') } });
      const data = await r.json();
      const left = data.canExport ? 1 : 0;
      el.textContent = left > 0 ? 'ফ্রি প্ল্যান: আজ ১টা ভিডিও বাকি।' : 'ফ্রি প্ল্যান: আজকের ১টা ভিডিও বানানো হয়ে গেছে। কাল আবার পারবে, বা লাইফটাইম প্ল্যান কিনো (৳৮৯৯)।';
    } catch {
      el.textContent = 'ফ্রি প্ল্যান: প্রতিদিন ১টা ভিডিও।';
    }
  }
  updateQuotaHint();

  // cloud project sync
  async function cloudSave() {
    const auth = await import('./auth.js');
    await auth.bootstrap();
    const status = $('cloudStatus');
    if (!auth.getUser()) { notice('ক্লাউডে সেভ করতে আগে লগইন করো (উপরে 🔐 লগইন)।', 'err'); return; }
    if (!state.scenes.length) { notice('সেভ করার মতো কিছু নেই — আগে স্টোরিবোর্ড বানাও।', 'err'); return; }
    const guess = (state.script || '').trim().split(/\n/)[0].slice(0, 40) || 'আমার প্রজেক্ট';
    const name = prompt('প্রজেক্টের নাম:', guess);
    if (name === null) return;
    const scenes = state.scenes.map(({ img, ...rest }) => rest);
    const data = { script: state.script, ratio: state.ratio, style: state.style, music: state.music, sfx: state.sfx, scenes };
    status.textContent = 'সেভ হচ্ছে…'; status.className = 'notice';
    const r = await auth.saveProject({ id: currentCloudProjectId || undefined, name: name.trim() || guess, data });
    if (!r.ok) { status.textContent = r.error || 'সেভ ব্যর্থ'; status.className = 'notice err'; return; }
    currentCloudProjectId = r.project.id;
    localStorage.setItem(CLOUD_PROJECT_KEY, currentCloudProjectId);
    status.textContent = '✓ ক্লাউডে সেভ হয়েছে'; status.className = 'notice ok';
  }

  async function openCloudLoad() {
    const auth = await import('./auth.js');
    await auth.bootstrap();
    const box = $('cloudList');
    $('cloudModal').classList.add('open');
    if (!auth.getUser()) {
      box.innerHTML = '<p class="notice err">আগে লগইন করো — উপরে 🔐 লগইন বাটনে চাপো।</p>';
      return;
    }
    box.innerHTML = '<p class="hint">লোড হচ্ছে…</p>';
    const list = await auth.listProjects();
    if (!list.length) { box.innerHTML = '<p class="hint">এখনো কোনো প্রজেক্ট সেভ করা নেই।</p>'; return; }
    box.innerHTML = '';
    list.forEach((p) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:wrap';
      const info = document.createElement('div');
      const nm = document.createElement('b'); nm.textContent = p.name;
      const meta = document.createElement('div'); meta.className = 'hint'; meta.style.margin = '2px 0 0';
      meta.textContent = new Date(p.updatedAt).toLocaleString('bn-BD') + ' · ' + Math.max(1, Math.round((p.size || 0) / 1024)) + ' KB';
      info.append(nm, meta);
      const acts = document.createElement('div');
      acts.className = 'row tight'; acts.style.margin = '0';
      const loadBtn = document.createElement('button');
      loadBtn.className = 'btn btn-sm btn-primary'; loadBtn.type = 'button'; loadBtn.textContent = 'লোড করো';
      loadBtn.addEventListener('click', async () => {
        const r = await auth.loadProject(p.id);
        if (!r.ok) { notice(r.error || 'লোড ব্যর্থ', 'err'); return; }
        if (applyProjectData(r.project.data)) {
          currentCloudProjectId = p.id;
          localStorage.setItem(CLOUD_PROJECT_KEY, p.id);
          $('cloudModal').classList.remove('open');
          notice(`ক্লাউড থেকে লোড হয়েছে: ${p.name}`, 'ok');
        } else {
          notice('প্রজেক্ট ডেটা পড়া যায়নি।', 'err');
        }
      });
      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-sm'; delBtn.type = 'button'; delBtn.textContent = 'ডিলিট';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`"${p.name}" ডিলিট করবে?`)) return;
        const r = await auth.deleteProject(p.id);
        if (!r.ok) { notice(r.error || 'ডিলিট ব্যর্থ', 'err'); return; }
        if (currentCloudProjectId === p.id) { currentCloudProjectId = ''; localStorage.removeItem(CLOUD_PROJECT_KEY); }
        openCloudLoad();
      });
      acts.append(loadBtn, delBtn);
      row.append(info, acts);
      box.appendChild(row);
    });
  }
  $('btnCloudSave').addEventListener('click', cloudSave);
  $('btnCloudLoad').addEventListener('click', openCloudLoad);
  $('btnCloseCloud').addEventListener('click', () => $('cloudModal').classList.remove('open'));
  $('cloudModal').addEventListener('click', (e) => { if (e.target === $('cloudModal')) $('cloudModal').classList.remove('open'); });

  // save script periodically on unload
  window.addEventListener('beforeunload', () => {
    try {
      const scenes = state.scenes.map(({ img, ...rest }) => rest);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, script: $('script').value, scenes }));
    } catch { /* noop */ }
  });
}

init();
