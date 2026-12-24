// Storyboard helpers: script -> scenes, SRT parsing, AI prompt, AI JSON import.

export const uid = () => Math.random().toString(36).slice(2, 9);

const BULLET = /^\s*(?:[-•*–—]|\d+[.)।]|[০-৯]+[.)।])\s+/;
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function asciiDigits(s) {
  return String(s).replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
}

export const DEMO_SCRIPT = `মাসের শেষে টাকা কোথায় যায়?
৭০% মানুষ মাসের শেষে টাকার অভাবে পড়ে।
কারণগুলো দেখো:
- দৈনন্দিন ছোট খরচ
- পরিকল্পনা ছাড়া কেনাকাটা
- সঞ্চয় না রাখা
সমাধান ৩টি ধাপে:
1. আয়ের ২০% আগে সঞ্চয় করো
2. খরচ লিখে রাখো
3. বাজেট ঠিক করো
“সঞ্চয়ই ভবিষ্যতের নিরাপত্তা।” — সফল মানুষ
শুরু করো আজ থেকেই।`;

export function parseSRT(text) {
  const cues = [];
  const blocks = String(text).replace(/\r/g, '').trim().split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split('\n').map((s) => s.trim()).filter(Boolean);
    const idx = lines.findIndex((l) => l.includes('-->'));
    if (idx < 0) continue;
    const m = lines[idx].match(/(\d+):(\d+):([\d.,]+)\s*-->\s*(\d+):(\d+):([\d.,]+)/);
    if (!m) continue;
    const toSec = (h, mi, s) => Number(h) * 3600 + Number(mi) * 60 + Number(String(s).replace(',', '.'));
    cues.push({
      start: toSec(m[1], m[2], m[3]),
      end: toSec(m[4], m[5], m[6]),
      text: lines.slice(idx + 1).join(' '),
    });
  }
  return cues;
}

export function sceneText(s) {
  return [s.title, s.subtitle, s.narration, ...(s.items || [])].join(' ');
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function sceneFromText(raw, isFirst) {
  const t = String(raw || '').trim();
  if (!t) return null;
  const qm = t.match(/^["“”'‘’](.+?)["“”'‘’]\s*(?:[—–-]\s*(.+))?$/);
  if (qm) {
    return { kind: 'quote', title: qm[1].trim(), subtitle: (qm[2] || '').trim(), narration: '' };
  }
  const pct = asciiDigits(t).match(/(\d+(?:\.\d+)?)\s*(?:%|％|percent|শতাংশ)/i);
  if (pct) {
    return { kind: 'stat', title: t, narration: t, value: Number(pct[1]), suffix: '%' };
  }
  if (isFirst) return { kind: 'title', title: t, narration: t };
  return { kind: 'text', title: t, narration: t };
}

function scriptToBlocks(script) {
  const lines = String(script).replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (BULLET.test(line)) {
      const items = [];
      while (i < lines.length && BULLET.test(lines[i])) {
        items.push(lines[i].replace(BULLET, '').trim());
        i++;
      }
      let title = 'মূল পয়েন্ট';
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === 'header' && prev.text.endsWith(':')) {
        title = prev.text.replace(/[:：]\s*$/, '').trim() || title;
        blocks.pop();
      }
      blocks.push({ kind: 'list', items, title });
      continue;
    }
    const parts = line.split(/(?<=[।.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
    for (const p of parts) {
      if (p.endsWith(':') && i + 1 < lines.length && BULLET.test(lines[i + 1])) {
        blocks.push({ kind: 'header', text: p });
      } else {
        blocks.push({ kind: 'sentence', text: p });
      }
    }
    i++;
  }
  return blocks;
}

export function normalizeScene(s) {
  const kindMap = {
    statistic: 'stat', number: 'stat', counter: 'stat', bar: 'chart', graph: 'chart', bullets: 'list',
    points: 'list', headline: 'title', intro: 'title', hook: 'title', quote_card: 'quote', emoji: 'icon',
  };
  let kind = String(s.kind || 'text').toLowerCase();
  kind = kindMap[kind] || kind;
  if (!['title', 'text', 'stat', 'chart', 'list', 'quote', 'icon'].includes(kind)) kind = 'text';
  return {
    id: s.id || uid(),
    kind,
    title: String(s.title ?? s.headline ?? s.text ?? '').trim(),
    narration: String(s.narration ?? s.voice ?? '').trim(),
    subtitle: String(s.subtitle ?? s.author ?? '').trim(),
    start: Number(s.start) || 0,
    end: Number(s.end) || 0,
    value: Number(s.value) || 0,
    suffix: s.suffix != null ? String(s.suffix) : '',
    items: Array.isArray(s.items) ? s.items.map(String) : [],
    values: Array.isArray(s.values) ? s.values.map(Number) : [],
    icon: s.icon || '💡',
  };
}

export function assignTiming(scenes, audioDuration, srt) {
  const weights = scenes.map((s) => Math.max(6, sceneText(s).length));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  if (srt && srt.trim()) {
    const cues = parseSRT(srt);
    if (cues.length && cues.length === scenes.length) {
      scenes.forEach((s, i) => {
        s.start = round2(cues[i].start);
        s.end = round2(cues[i].end);
      });
      if (audioDuration && scenes.length) {
        const last = scenes[scenes.length - 1];
        if (last.end < audioDuration) last.end = round2(audioDuration);
      }
      return scenes;
    }
  }
  let t = 0;
  scenes.forEach((s, i) => {
    let dur;
    if (audioDuration && audioDuration > 0) dur = audioDuration * (weights[i] / sum);
    else dur = Math.max(2.4, Math.min(7, weights[i] * 0.075));
    s.start = round2(t);
    t += dur;
    s.end = round2(t);
  });
  return scenes;
}

export function retime(scenes, duration) {
  const total = scenes.length ? scenes[scenes.length - 1].end : 0;
  if (!total || total <= 0 || !duration || duration <= 0) return scenes;
  const k = duration / total;
  scenes.forEach((s) => {
    s.start = round2(s.start * k);
    s.end = round2(s.end * k);
  });
  if (scenes.length) scenes[scenes.length - 1].end = round2(duration);
  return scenes;
}

export function parseScriptToScenes(script, { audioDuration = null, srt = null } = {}) {
  let scenes = [];
  if (srt && srt.trim()) {
    const cues = parseSRT(srt);
    if (cues.length) {
      scenes = cues.map((c, i) => {
        const sc = sceneFromText(c.text, i === 0) || { kind: 'text', title: c.text, narration: c.text };
        sc.start = round2(c.start);
        sc.end = round2(c.end);
        return sc;
      });
      if (audioDuration && scenes.length) {
        const last = scenes[scenes.length - 1];
        if (last.end < audioDuration) last.end = round2(audioDuration);
      }
      return scenes.map(normalizeScene);
    }
  }
  const blocks = scriptToBlocks(script);
  let first = true;
  for (const b of blocks) {
    if (b.kind === 'list') {
      const items = b.items.map((s) => s.trim()).filter(Boolean);
      const pct = items.map((s) => {
        const m = asciiDigits(s).match(/(\d+(?:\.\d+)?)\s*%/);
        return m ? Number(m[1]) : null;
      });
      if (pct.length >= 2 && pct.every((v) => v != null)) {
        scenes.push({
          kind: 'chart', title: b.title, narration: '',
          items: items.map((s) => s.replace(/\d+(?:\.\d+)?\s*%/, '').trim() || s),
          values: pct, suffix: '%',
        });
      } else {
        scenes.push({ kind: 'list', title: b.title, narration: '', items });
      }
      first = false;
    } else if (b.kind === 'header') {
      scenes.push({ kind: 'title', title: b.text.replace(/[:：]\s*$/, ''), narration: '' });
      first = false;
    } else {
      const sc = sceneFromText(b.text, first);
      if (sc) {
        scenes.push(sc);
        first = false;
      }
    }
  }
  scenes = scenes.map(normalizeScene);
  assignTiming(scenes, audioDuration, null);
  return scenes;
}

export function getTotal(scenes) {
  return scenes && scenes.length ? Math.max(0, scenes[scenes.length - 1].end) : 0;
}

export function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = (s % 60).toFixed(1).padStart(4, '0');
  return `${m}:${r}`;
}

export function buildDirectorPrompt(script, { duration = null, ratio = '9:16', style = 'classic' } = {}) {
  return `You are a motion-graphics director. Turn this script into an animated explainer storyboard.

Output ONE JSON object only, no markdown, no extra text. Shape:
{
  "scenes": [
    {
      "start": 0,
      "end": 3,
      "kind": "title | text | stat | chart | list | quote | icon",
      "title": "short headline shown on screen",
      "narration": "exact words spoken in this scene (for subtitles)",
      "value": 70,
      "suffix": "%",
      "items": ["label one", "label two"],
      "values": [70, 20, 10],
      "icon": "💡",
      "subtitle": "author name (only for quote)"
    }
  ]
}

Rules:
- Keep the script's language (Bangla or English). Keep the exact words of the script for narration.
- Times are in seconds, continuous, starting at 0.${duration ? ` Total duration must be about ${duration} seconds and must match the voiceover.` : ''}
- kind "title": the opening hook. kind "stat": a sentence whose main point is one number (put the number in value and suffix). kind "chart": 2-6 comparable numbers (items = labels, values = numbers). kind "list": 2-6 tips/steps (items = short lines). kind "quote": a quotation (title = quote, subtitle = author).
- Aspect ratio: ${ratio}. Visual style: ${style}.

Script:
---
${script}
---`;
}

export function parseAIStoryboard(text, { audioDuration = null } = {}) {
  const src = String(text || '').trim();
  if (!src) throw new Error('AI উত্তর খালি');
  let candidate = null;
  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidate = fence[1].trim();
  if (!candidate) {
    const firstObj = src.indexOf('{');
    const firstArr = src.indexOf('[');
    let start = -1;
    if (firstObj >= 0 && (firstArr < 0 || firstObj < firstArr)) start = firstObj;
    else if (firstArr >= 0) start = firstArr;
    if (start < 0) throw new Error('JSON পাওয়া যায়নি');
    const close = src[start] === '{' ? '}' : ']';
    const end = src.lastIndexOf(close);
    candidate = src.slice(start, end + 1);
  }
  let data;
  try {
    data = JSON.parse(candidate);
  } catch (e) {
    throw new Error('JSON ভুল আছে: ' + e.message);
  }
  const rawScenes = Array.isArray(data) ? data : Array.isArray(data.scenes) ? data.scenes : null;
  if (!rawScenes || !rawScenes.length) throw new Error('"scenes" খালি');
  const scenes = rawScenes.map((s) => normalizeScene(s));
  const hasTimes = scenes.every((s) => s.end > s.start);
  if (!hasTimes) assignTiming(scenes, audioDuration, null);
  return scenes;
}
