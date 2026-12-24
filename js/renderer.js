// Canvas 2D motion-graphics renderer for the video studio.

export const FONT_SANS = '"Hind Siliguri","Anek Bangla","Noto Sans Bengali",system-ui,sans-serif';
export const FONT_DISPLAY = '"Baloo Da 2","Hind Siliguri","Space Grotesk",sans-serif';
export const FONT_SERIF = '"Tiro Bangla","Noto Serif Bengali",Georgia,serif';

export const STYLES = {
  classic: {
    name: 'ক্লাসিক মোশন', bg: ['#0f1024', '#1b1446', '#2a1b6e'],
    accent: '#7cf5c4', accent2: '#7b6cff', text: '#ffffff', muted: '#c3c1e8',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'dark', pattern: 'grid',
  },
  kinetic: {
    name: 'বোল্ড কাইনেটিক', bg: ['#151513', '#20201b'],
    accent: '#ffdf3a', accent2: '#ff5a36', text: '#ffffff', muted: '#cfcfc4',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'dark', pattern: 'diagonal',
  },
  clean: {
    name: 'ক্লিন এক্সপ্লেইনার', bg: ['#f7f8fc', '#e7edfb'],
    accent: '#2b5cff', accent2: '#7c9bff', text: '#0e1330', muted: '#4a5378',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'light', pattern: 'grid-soft',
  },
  paper: {
    name: 'ওয়ার্ম পেপার', bg: ['#f6ead6', '#edd9bb'],
    accent: '#c2402a', accent2: '#a8723c', text: '#2b1d12', muted: '#6b5340',
    heading: FONT_SERIF, body: FONT_SANS, serif: FONT_SERIF, mode: 'light', pattern: 'dots',
  },
  cinematic: {
    name: 'সিনেমাটিক থ্রিডি', bg: ['#05060c', '#0c1330', '#1a1040'],
    accent: '#ffc861', accent2: '#6ea8ff', text: '#ffffff', muted: '#b9c2ee',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'dark', pattern: 'none',
  },
  neon: {
    name: 'নিয়ন গ্লো', bg: ['#05010f', '#12043a', '#1f0a5c'],
    accent: '#39ff14', accent2: '#ff2bd6', text: '#ffffff', muted: '#c4bdf5',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'dark', pattern: 'neon-grid',
  },
  news: {
    name: 'নিউজ টিকার', bg: ['#f7f4ed', '#eae5d8'],
    accent: '#d61f26', accent2: '#1f4fd6', text: '#101319', muted: '#4b5160',
    heading: FONT_SANS, body: FONT_SANS, serif: FONT_SERIF, mode: 'light', pattern: 'ticker',
  },
  cartoon: {
    name: 'কার্টুন পপ', bg: ['#ffe873', '#ffd23f', '#ffbb2e'],
    accent: '#ff4d3d', accent2: '#3b6bff', text: '#1b1b2b', muted: '#43435c',
    heading: FONT_DISPLAY, body: FONT_SANS, serif: FONT_SERIF, mode: 'light', pattern: 'balloons',
  },
  minimal: {
    name: 'মিনিমাল', bg: ['#fcfcfe', '#eef0f5'],
    accent: '#111318', accent2: '#8b93a3', text: '#111318', muted: '#5b6472',
    heading: FONT_SANS, body: FONT_SANS, serif: FONT_SERIF, mode: 'light', pattern: 'minimal',
  },
  photo: {
    name: 'এআই ফটো সিনেমা', bg: ['#07090f', '#0d1420', '#141a26'],
    accent: '#ffd23f', accent2: '#ff9b3d', text: '#ffffff', muted: '#c9d1de',
    heading: FONT_SANS, body: FONT_SANS, serif: FONT_SERIF, mode: 'dark', pattern: 'none', photo: true,
  },
};

export const STYLE_KEYS = Object.keys(STYLES);

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeBack = (t) => {
  t = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function hexA(hex, a) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitFont(ctx, text, maxWidth, maxLines, startSize, weight, family) {
  let size = startSize;
  for (let i = 0; i < 48; i++) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrapLines(ctx, text, maxWidth);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
      return { size, lines };
    }
    size *= 0.92;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  return { size, lines: wrapLines(ctx, text, maxWidth) };
}

function drawBg(ctx, W, H, S, t) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, S.bg[0]);
  g.addColorStop(0.55, S.bg[1]);
  if (S.bg[2]) g.addColorStop(1, S.bg[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const R = Math.min(W, H);
  for (let i = 0; i < 2; i++) {
    const cx = W * (0.28 + 0.44 * i) + Math.sin(t * 0.34 + i * 2.1) * W * 0.1;
    const cy = H * (0.32 + 0.36 * i) + Math.cos(t * 0.28 + i) * H * 0.08;
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.78);
    rg.addColorStop(0, hexA(i ? S.accent2 : S.accent, S.mode === 'light' ? 0.16 : 0.24));
    rg.addColorStop(1, hexA(i ? S.accent2 : S.accent, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.save();
  if (S.pattern === 'grid' || S.pattern === 'grid-soft') {
    ctx.strokeStyle = hexA(S.mode === 'light' ? '#0e1330' : '#ffffff', S.pattern === 'grid' ? 0.05 : 0.045);
    ctx.lineWidth = Math.max(1, R * 0.0012);
    const step = R * 0.085;
    const off = (t * step * 0.15) % step;
    for (let x = -step + off; x < W + step; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = -step + off; y < H + step; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  } else if (S.pattern === 'diagonal') {
    ctx.strokeStyle = hexA('#ffffff', 0.035);
    ctx.lineWidth = R * 0.02;
    for (let i = -2; i < 12; i++) {
      const x = ((i * R * 0.22 + t * R * 0.03) % (W + R * 2)) - R * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + H * 0.55, 0);
      ctx.stroke();
    }
  } else if (S.pattern === 'dots') {
    ctx.fillStyle = hexA('#2b1d12', 0.06);
    const step = R * 0.045;
    for (let y = step / 2; y < H; y += step) {
      for (let x = step / 2 + ((Math.round(y / step) % 2) * step) / 2; x < W; x += step) {
        ctx.beginPath(); ctx.arc(x, y, R * 0.0038, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (S.pattern === 'neon-grid') {
    // glowing grid + pulsing neon rings
    ctx.strokeStyle = hexA(S.accent2, 0.16);
    ctx.lineWidth = Math.max(1, R * 0.0015);
    const step = R * 0.09;
    for (let x = 0; x <= W; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    const off = (t * step * 0.35) % step;
    for (let y = off; y <= H; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    const pulse = 0.92 + Math.sin(t * 1.6) * 0.03;
    ctx.shadowColor = S.accent;
    ctx.shadowBlur = R * 0.03;
    ctx.strokeStyle = hexA(S.accent, 0.85);
    ctx.lineWidth = Math.max(3, R * 0.005);
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, R * 0.40 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowColor = S.accent2;
    ctx.strokeStyle = hexA(S.accent2, 0.7);
    ctx.lineWidth = Math.max(2, R * 0.003);
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, R * 0.52 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (S.pattern === 'ticker') {
    // newspaper background lines
    ctx.strokeStyle = hexA('#101319', 0.05);
    ctx.lineWidth = Math.max(1, R * 0.0012);
    const lstep = R * 0.07;
    for (let y = lstep; y < H; y += lstep) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // top bar with LIVE chip
    const barH = Math.max(36, R * 0.062);
    ctx.fillStyle = S.accent;
    ctx.fillRect(0, 0, W, barH);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(barH * 0.44)}px ${S.body}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const blink = 0.45 + 0.55 * Math.abs(Math.sin(t * 2.4));
    ctx.globalAlpha = blink;
    ctx.fillText('●', R * 0.035, barH / 2);
    ctx.globalAlpha = 1;
    ctx.fillText('LIVE', R * 0.075, barH / 2);
    ctx.textAlign = 'right';
    ctx.fillText('MOTIONZ NEWS', W - R * 0.035, barH / 2);
    // scrolling bottom ticker
    const tkH = Math.max(32, R * 0.05);
    const tkY = H - tkH - Math.max(4, H * 0.006);
    ctx.fillStyle = '#101319';
    ctx.fillRect(0, tkY, W, tkH);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, tkY, W, tkH); ctx.clip();
    ctx.font = `700 ${Math.round(tkH * 0.48)}px ${S.body}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tkText = 'BREAKING  •  MOTIONZ PRO  •  আজকের খবর  •  BREAKING  •  MOTIONZ PRO  •  আজকের খবর  •  ';
    const tw = Math.max(1, ctx.measureText(tkText).width);
    const start = -((t * R * 0.14) % tw);
    for (let x = start; x < W; x += tw) ctx.fillText(tkText, x, tkY + tkH / 2);
    ctx.restore();
  } else if (S.pattern === 'balloons') {
    // playful cartoon sky: sun, balloons and confetti
    ctx.save();
    ctx.lineWidth = Math.max(4, R * 0.006);
    ctx.strokeStyle = '#1b1b2b';
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath(); ctx.arc(W * 0.86, H * 0.10, R * 0.115, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const cols = ['#ff6b6b', '#4dabf7', '#69db7c', '#c77dff', '#ffa94d'];
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < 5; i++) {
      const bx = W * (0.08 + i * 0.21) + Math.sin(t * 0.5 + i * 1.7) * W * 0.02;
      const topSide = i % 2 === 0;
      const by = H * (topSide ? 0.10 : 0.86) + Math.cos(t * 0.6 + i) * H * 0.022;
      const br = R * (0.05 + (i % 3) * 0.012);
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = cols[i]; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(bx, by + br);
      ctx.quadraticCurveTo(bx + br * 0.6, by + br * 1.5, bx + Math.sin(t * 1.4 + i) * br * 0.4, by + br * 2.1);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 14; i++) {
      const px = ((i * 97.13) % 100) / 100 * W;
      const py = (((i * 57.7) % 100) / 100) * H;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.arc(px, py, R * 0.012, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  } else if (S.pattern === 'minimal') {
    const m = R * 0.045;
    ctx.strokeStyle = hexA(S.accent, 0.14);
    ctx.lineWidth = Math.max(1, R * 0.0016);
    ctx.strokeRect(m, m, W - m * 2, H - m * 2);
    ctx.fillStyle = S.accent;
    ctx.fillRect(W * 0.5 - R * 0.035, m, R * 0.07, Math.max(4, R * 0.006));
    ctx.fillStyle = hexA(S.accent2, 0.35);
    ctx.beginPath(); ctx.arc(W * 0.5, H - m, R * 0.008, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  if (S.mode === 'dark') {
    const v = ctx.createRadialGradient(W / 2, H / 2, R * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawWordLines(ctx, lines, cx, centerY, size, weight, family, color, accent, lt, base, opts = {}) {
  const { stagger = 0.055, wordDur = 0.4, activeIndex = null, lineH = 1.28 } = opts;
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const space = ctx.measureText(' ').width;
  const lineHpx = size * lineH;
  const totalH = lines.length * lineHpx;
  let wi = 0;
  lines.forEach((line, li) => {
    const ws = line.split(' ').filter(Boolean);
    if (!ws.length) return;
    const widths = ws.map((w) => ctx.measureText(w).width);
    const lineW = widths.reduce((a, b) => a + b, 0) + space * (ws.length - 1);
    let x = cx - lineW / 2;
    const y = centerY - totalH / 2 + lineHpx * (li + 0.5);
    ws.forEach((w, i) => {
      const idx = wi++;
      const p = clamp((lt - idx * stagger) / wordDur);
      const e = easeOut(p);
      ctx.globalAlpha = base * clamp(p * 1.6);
      ctx.fillStyle = activeIndex != null && activeIndex === idx ? accent : color;
      if (p > 0) ctx.fillText(w, x, y + (1 - e) * size * 0.55);
      x += widths[i] + space;
    });
  });
  ctx.restore();
}

function drawSubtitle(ctx, W, H, S, sc, lt, dur, base) {
  const narr = String(sc.narration || '').trim();
  if (!narr) return;
  const narrWords = narr.split(/\s+/).filter(Boolean);
  if (narrWords.length < 1) return;
  const u = Math.min(W, H);
  ctx.save();
  const size = Math.round(u * 0.041);
  ctx.font = `600 ${size}px ${S.body}`;
  let lines = wrapLines(ctx, narr, W * 0.78);
  if (lines.length > 4) lines = lines.slice(0, 4);
  const wordsAll = lines.join(' ').split(/\s+/).filter(Boolean);
  const activeIdx = Math.min(wordsAll.length - 1, Math.floor(clamp(lt / dur) * wordsAll.length));
  const space = ctx.measureText(' ').width;
  const lineH = size * 1.4;
  const padX = size * 0.8;
  const padY = size * 0.55;
  const boxH = lines.length * lineH + padY * 2;
  const boxW = W * 0.86;
  const bx = W / 2 - boxW / 2;
  const by = H * 0.94 - boxH;
  ctx.globalAlpha = base * 0.88;
  ctx.fillStyle = 'rgba(6,7,18,0.66)';
  rr(ctx, bx, by, boxW, boxH, size * 0.75);
  ctx.fill();
  ctx.font = `600 ${size}px ${S.body}`;
  ctx.textBaseline = 'middle';
  let wi = 0;
  lines.forEach((line, li) => {
    const ws = line.split(' ').filter(Boolean);
    const widths = ws.map((w) => ctx.measureText(w).width);
    const lw = widths.reduce((a, b) => a + b, 0) + space * (ws.length - 1);
    let x = W / 2 - lw / 2;
    const y = by + padY + lineH * (li + 0.5);
    ws.forEach((w, i) => {
      const act = wi === activeIdx;
      wi++;
      ctx.globalAlpha = base;
      ctx.fillStyle = act ? S.accent : '#ffffff';
      ctx.fillText(w, x, y);
      if (act) {
        ctx.fillStyle = S.accent;
        rr(ctx, x, y + size * 0.66, widths[i], Math.max(3, size * 0.11), size * 0.06);
        ctx.fill();
      }
      x += widths[i] + space;
    });
  });
  ctx.restore();
  void padX;
}

function drawTitle(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const text = sc.title || '';
  if (!text) return;
  // eyebrow
  ctx.save();
  ctx.globalAlpha = base * clamp(lt / 0.4);
  ctx.font = `700 ${Math.round(u * 0.03)}px ${S.body}`;
  ctx.fillStyle = S.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('● MOTIONZ PRO', W / 2, H * 0.24);
  ctx.restore();

  const { size, lines } = fitFont(ctx, text, W * 0.84, 3, u * 0.13, 700, S.heading);
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const activeIdx = Math.floor(clamp(lt / Math.max(dur * 0.65, 0.6)) * words) % Math.max(1, words);
  drawWordLines(ctx, lines, W / 2, H * 0.46, size, 700, S.heading, S.text, S.accent, lt, base, {
    stagger: 0.06, wordDur: 0.42, activeIndex: activeIdx, lineH: 1.22,
  });

  const barP = easeOut(clamp((lt - 0.25) / 0.7));
  const bw = Math.min(W * 0.26, u * 0.4) * barP;
  const by = H * 0.46 + (lines.length * size * 1.22) / 2 + size * 0.45;
  ctx.save();
  ctx.globalAlpha = base;
  ctx.fillStyle = S.accent;
  if (bw > 1) {
    rr(ctx, W / 2 - bw / 2, by, bw, Math.max(6, u * 0.014), 99);
    ctx.fill();
  }
  ctx.restore();
}

function drawText(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const text = sc.title || '';
  if (!text) return;
  const { size, lines } = fitFont(ctx, text, W * 0.80, 4, u * 0.085, 700, S.heading);
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const activeIdx = Math.floor(clamp(lt / dur) * words) % Math.max(1, words);
  const hasSub = String(sc.narration || '').trim() && sc.narration !== sc.title;
  const blockH = lines.length * size * 1.3;
  const cy = H * 0.44;
  // accent bar on the left
  ctx.save();
  ctx.globalAlpha = base * clamp(lt / 0.35);
  ctx.fillStyle = S.accent;
  const bx = Math.max(W * 0.05, W / 2 - W * 0.40 - u * 0.05);
  rr(ctx, bx, cy - blockH / 2 + size * 0.1, Math.max(5, u * 0.013), blockH * easeOut(clamp(lt / 0.6)) - size * 0.2, 99);
  ctx.fill();
  ctx.restore();
  drawWordLines(ctx, lines, W / 2, cy, size, 700, S.heading, S.text, S.accent, lt, base, {
    stagger: 0.045, wordDur: 0.36, activeIndex: hasSub ? activeIdx : null, lineH: 1.3,
  });
  // soft decoration dots
  ctx.save();
  ctx.globalAlpha = base * 0.6 * clamp((lt - 0.2) / 0.5);
  const r = u * 0.012;
  ctx.fillStyle = S.accent;
  ctx.beginPath(); ctx.arc(W * 0.88, cy - blockH / 2, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = S.accent2;
  ctx.beginPath(); ctx.arc(W * 0.12, cy + blockH / 2, r * 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawStat(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const val = Number(sc.value) || 0;
  const suffix = sc.suffix || '';
  const cp = easeOut(clamp(lt / Math.max(0.4, dur * 0.55)));
  const shown = val * cp;
  const isInt = Math.abs(val - Math.round(val)) < 0.001;
  const numStr = (isInt ? String(Math.round(shown)) : shown.toFixed(1)) + suffix;
  const cx = W / 2;
  const cy = H * 0.40;
  const R = u * 0.29;

  ctx.save();
  ctx.globalAlpha = base;
  ctx.lineWidth = u * 0.032;
  ctx.strokeStyle = hexA(S.accent2, 0.28);
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = S.accent;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(cp * 0.9 + 0.04));
  ctx.stroke();
  ctx.restore();

  // count-up number (shrink to fit ring)
  let fs = Math.min(u * 0.26, W * 0.5);
  ctx.save();
  ctx.font = `800 ${fs}px ${S.heading}`;
  const maxW = R * 1.7;
  while (ctx.measureText(numStr).width > maxW && fs > 20) {
    fs *= 0.92;
    ctx.font = `800 ${fs}px ${S.heading}`;
  }
  ctx.globalAlpha = base;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = S.text;
  ctx.fillText(numStr, cx, cy);
  ctx.restore();

  // label
  const label = sc.title || '';
  if (label) {
    ctx.save();
    ctx.font = `700 ${Math.round(u * 0.060)}px ${S.heading}`;
    const lines = wrapLines(ctx, label, W * 0.8).slice(0, 3);
    const lh = u * 0.078;
    const startY = H * 0.70 - ((lines.length - 1) * lh) / 2;
    ctx.fillStyle = S.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => {
      ctx.save();
      ctx.globalAlpha = base * clamp((lt - 0.18 - i * 0.09) / 0.4);
      ctx.fillText(l, W / 2, startY + i * lh);
      ctx.restore();
    });
    ctx.restore();
  }
}

function drawChart(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const items = (sc.items && sc.items.length ? sc.items : ['A', 'B', 'C']).slice(0, 6);
  const values = (sc.values && sc.values.length ? sc.values : items.map((_, i) => 100 - i * 15))
    .slice(0, items.length).map((v) => Math.max(0, Number(v) || 0));
  const max = Math.max(...values, 1);

  // title
  const title = sc.title || '';
  ctx.save();
  ctx.font = `700 ${Math.round(u * 0.062)}px ${S.heading}`;
  const tlines = wrapLines(ctx, title, W * 0.82).slice(0, 2);
  const tlh = u * 0.08;
  const ty = H * 0.15;
  ctx.fillStyle = S.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  tlines.forEach((l, i) => {
    ctx.save();
    ctx.globalAlpha = base * clamp((lt - i * 0.07) / 0.4);
    ctx.fillText(l, W / 2, ty + i * tlh);
    ctx.restore();
  });
  ctx.restore();

  const chartW = W * 0.78;
  const chartH = H * 0.34;
  const x0 = (W - chartW) / 2;
  const top = H * 0.36;
  const bottom = top + chartH;
  const n = items.length;
  const gap = chartW * 0.06;
  const bw = (chartW - gap * (n - 1)) / n;

  ctx.save();
  ctx.globalAlpha = base * 0.45;
  ctx.fillStyle = S.muted;
  ctx.fillRect(x0, bottom + 2, chartW, Math.max(2, u * 0.0025));
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  items.forEach((it, i) => {
    const p = easeOut(clamp((lt - 0.25 - i * 0.12) / 0.7));
    const h = Math.max(6, chartH * (values[i] / max) * p);
    const x = x0 + i * (bw + gap);
    const y = bottom - h;
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, S.accent);
    g.addColorStop(1, hexA(S.accent2, 0.85));
    ctx.save();
    ctx.globalAlpha = base;
    ctx.fillStyle = g;
    rr(ctx, x, y, bw, h, Math.min(bw * 0.18, u * 0.018));
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = base * p;
    ctx.fillStyle = S.text;
    ctx.font = `700 ${Math.round(u * 0.036)}px ${S.body}`;
    ctx.fillText(String(values[i]) + (sc.suffix || ''), x + bw / 2, y - u * 0.036);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = base * clamp((lt - 0.2) / 0.4);
    ctx.fillStyle = S.muted;
    ctx.font = `600 ${Math.round(u * 0.027)}px ${S.body}`;
    wrapLines(ctx, it, bw + gap * 0.5).slice(0, 2).forEach((l, li) => {
      ctx.fillText(l, x + bw / 2, bottom + u * 0.05 + li * u * 0.034);
    });
    ctx.restore();
  });
}

function drawList(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const title = sc.title || '';
  const items = (sc.items || []).slice(0, 6);
  let startY = H * 0.16;
  if (title) {
    const { size: ts, lines: tlines } = fitFont(ctx, title, W * 0.82, 2, u * 0.068, 700, S.heading);
    ctx.save();
    ctx.font = `700 ${ts}px ${S.heading}`;
    ctx.fillStyle = S.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    tlines.forEach((l, i) => {
      ctx.globalAlpha = base * clamp((lt - i * 0.08) / 0.4);
      ctx.fillText(l, W * 0.09, startY + i * ts * 1.25);
    });
    ctx.restore();
    startY += tlines.length * ts * 1.25 + u * 0.035;
  }
  const area = H * 0.86 - startY;
  const rowH = Math.min(u * 0.125, area / Math.max(1, items.length));
  const fs = Math.min(u * 0.05, rowH * 0.4);
  items.forEach((it, i) => {
    const p = easeOut(clamp((lt - 0.15 - i * 0.14) / 0.45));
    const y = startY + i * rowH;
    const x = W * 0.09;
    const r = Math.min(rowH * 0.32, u * 0.04);
    const dx = (1 - p) * W * 0.05;
    ctx.save();
    ctx.globalAlpha = base * p;
    ctx.fillStyle = hexA(S.accent, 0.18);
    ctx.beginPath(); ctx.arc(x + r + dx, y + rowH * 0.45, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = S.accent;
    ctx.font = `800 ${Math.round(r * 1.05)}px ${S.body}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x + r + dx, y + rowH * 0.47);
    ctx.textAlign = 'left';
    ctx.fillStyle = S.text;
    ctx.font = `600 ${Math.round(fs)}px ${S.body}`;
    const lines = wrapLines(ctx, it, W * 0.74).slice(0, 2);
    const ty = y + rowH * 0.45 - ((lines.length - 1) * fs * 1.25) / 2;
    lines.forEach((l, li) => ctx.fillText(l, x + r * 2 + u * 0.03 + dx, ty + li * fs * 1.3));
    ctx.restore();
  });
}

function drawQuote(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  ctx.save();
  ctx.globalAlpha = base * 0.22 * clamp(lt / 0.5);
  ctx.fillStyle = S.accent;
  ctx.font = `900 ${u * 0.3}px ${S.serif}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('“', W / 2, H * 0.19);
  ctx.restore();

  const text = sc.title || '';
  const { size, lines } = fitFont(ctx, text, W * 0.8, 6, u * 0.085, 600, S.serif);
  drawWordLines(ctx, lines, W / 2, H * 0.47, size, 600, S.serif, S.text, S.accent, lt, base, {
    stagger: 0.04, wordDur: 0.35, activeIndex: null, lineH: 1.5,
  });
  if (sc.subtitle) {
    ctx.save();
    const p = clamp((lt - 0.45) / 0.5);
    ctx.globalAlpha = base * p;
    ctx.fillStyle = S.accent;
    ctx.font = `700 ${Math.round(u * 0.04)}px ${S.body}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('— ' + sc.subtitle, W / 2, H * 0.47 + (lines.length * size * 1.5) / 2 + u * 0.07);
    ctx.restore();
  }
}

function drawIcon(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  const u = Math.min(W, H);
  const icon = sc.icon || '💡';
  const bounce = easeBack(clamp(lt / 0.6));
  const cy = H * 0.37;
  ctx.save();
  ctx.globalAlpha = base;
  const g = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, u * 0.3);
  g.addColorStop(0, hexA(S.accent, 0.32));
  g.addColorStop(1, hexA(S.accent, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(W / 2, cy, u * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.font = `${u * 0.28}px ${S.body}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, W / 2, cy + (1 - bounce) * u * 0.08);
  ctx.restore();

  const label = sc.title || '';
  if (label) {
    const { size, lines } = fitFont(ctx, label, W * 0.8, 3, u * 0.072, 700, S.heading);
    ctx.save();
    ctx.font = `700 ${size}px ${S.heading}`;
    ctx.fillStyle = S.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => {
      ctx.save();
      ctx.globalAlpha = base * clamp((lt - 0.2 - i * 0.09) / 0.4);
      ctx.fillText(l, W / 2, H * 0.66 + i * size * 1.25);
      ctx.restore();
    });
    ctx.restore();
  }
}

function drawScene(ctx, W, H, S, sc, lt, dur) {
  const base = ctx.globalAlpha;
  switch (sc.kind) {
    case 'stat': drawStat(ctx, W, H, S, sc, lt, dur); break;
    case 'chart': drawChart(ctx, W, H, S, sc, lt, dur); break;
    case 'list': drawList(ctx, W, H, S, sc, lt, dur); break;
    case 'quote': drawQuote(ctx, W, H, S, sc, lt, dur); break;
    case 'icon': drawIcon(ctx, W, H, S, sc, lt, dur); break;
    case 'title': drawTitle(ctx, W, H, S, sc, lt, dur); break;
    default: drawText(ctx, W, H, S, sc, lt, dur);
  }
  const skipSub = sc.kind === 'title' || sc.kind === 'quote' || sc.kind === 'list' || sc.kind === 'chart';
  if (!skipSub) drawSubtitle(ctx, W, H, S, sc, lt, dur, base);
}

/* ---------- AI photo cinema style (reference look) ---------- */
let grainTileCanvas = null;
function grainTile() {
  if (grainTileCanvas) return grainTileCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 160; c.height = 160;
  const g = c.getContext('2d');
  const data = g.createImageData(160, 160);
  for (let i = 0; i < data.data.length; i += 4) {
    const v = 120 + Math.floor(Math.random() * 135);
    data.data[i] = v; data.data[i + 1] = v; data.data[i + 2] = v; data.data[i + 3] = 255;
  }
  g.putImageData(data, 0, 0);
  grainTileCanvas = c;
  return c;
}

function hashStr(s) {
  let h = 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const KB = [
  { z0: 1.06, z1: 1.2, x0: -0.3, x1: 0.3, y0: 0.1, y1: -0.1 },
  { z0: 1.22, z1: 1.07, x0: 0.3, x1: -0.3, y0: -0.1, y1: 0.1 },
  { z0: 1.2, z1: 1.2, x0: 0, x1: 0, y0: -0.85, y1: 0.85 },
  { z0: 1.2, z1: 1.2, x0: 0, x1: 0, y0: 0.85, y1: -0.85 },
  { z0: 1.08, z1: 1.24, x0: 0.35, x1: -0.35, y0: 0.25, y1: -0.25 },
];

const LABEL_POS = [
  { ax: 0.36, ay: 0.45, side: 1 },
  { ax: 0.64, ay: 0.55, side: -1 },
  { ax: 0.44, ay: 0.66, side: 1 },
  { ax: 0.68, ay: 0.35, side: -1 },
  { ax: 0.3, ay: 0.58, side: 1 },
  { ax: 0.58, ay: 0.72, side: -1 },
];

function drawImageCover(ctx, img, W, H, zoom, panX, panY) {
  const iw = img.naturalWidth || img.width || 0;
  const ih = img.naturalHeight || img.height || 0;
  if (!iw || !ih) return;
  const base = Math.max(W / iw, H / ih) * zoom;
  const dw = iw * base;
  const dh = ih * base;
  const dx = (W - dw) / 2 + panX * (dw - W) * 0.5;
  const dy = (H - dh) / 2 + panY * (dh - H) * 0.5;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawPhotoTitleCard(ctx, W, H, sc, lt) {
  const text = String(sc.title || '').trim();
  if (!text) return;
  const u = Math.min(W, H);
  const size = Math.round(u * 0.052);
  const padX = u * 0.036;
  const padY = u * 0.028;
  const maxW = W * 0.56;
  const lh = size * 1.34;
  ctx.save();
  ctx.font = `700 ${size}px ${FONT_SANS}`;
  const lines = wrapLines(ctx, text, maxW).slice(0, 4);
  const boxW = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + padX * 2;
  const boxH = lines.length * lh + padY * 2;
  const p = easeOut(clamp((lt - 0.15) / 0.55));
  const bx = W - boxW - W * 0.06 + (1 - p) * W * 0.12;
  const by = H * 0.12 + (1 - p) * u * 0.02;
  ctx.globalAlpha = clamp((lt - 0.15) / 0.4);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = u * 0.03;
  ctx.shadowOffsetY = u * 0.006;
  ctx.fillStyle = 'rgba(248,247,241,0.93)';
  rr(ctx, bx, by, boxW, boxH, u * 0.014);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#14161a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, bx + padX, by + padY + lh * (i + 0.5)));
  ctx.restore();
}

function drawPhotoLabels(ctx, W, H, sc, lt) {
  const items = (sc.items || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 6);
  if (!items.length) return;
  const u = Math.min(W, H);
  const fs = Math.round(u * 0.034);
  const padX = fs * 0.7;
  const padY = fs * 0.42;
  const lh = fs * 1.3;
  const gap = u * 0.035;
  items.forEach((it, i) => {
    const p = easeOut(clamp((lt - 0.5 - i * 0.42) / 0.4));
    if (p <= 0) return;
    const pos = LABEL_POS[i % LABEL_POS.length];
    const ax = W * pos.ax;
    const ay = H * pos.ay;
    ctx.save();
    ctx.font = `600 ${fs}px ${FONT_SANS}`;
    const txt = wrapLines(ctx, it, W * 0.42).slice(0, 2);
    const tw = Math.max(...txt.map((l) => ctx.measureText(l).width));
    const bw = tw + padX * 2;
    const bh = txt.length * lh + padY * 2;
    let bx = pos.side > 0 ? ax + gap : ax - gap - bw;
    let by = ay - bh - gap * 0.9;
    bx = Math.max(W * 0.04, Math.min(W * 0.96 - bw, bx));
    by = Math.max(H * 0.04, Math.min(H * 0.86 - bh, by));
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    // leader line from pill edge to anchor
    const dx = ax - cx;
    const dy = ay - cy;
    const k = Math.min((bw / 2) / Math.max(1e-6, Math.abs(dx)), (bh / 2) / Math.max(1e-6, Math.abs(dy)));
    const sx = cx + dx * k;
    const sy = cy + dy * k;
    ctx.globalAlpha = p * 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.5, u * 0.0022);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (ax - sx) * p, sy + (ay - sy) * p);
    ctx.stroke();
    // anchor dot + pulse ring
    ctx.globalAlpha = p;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ax, ay, u * 0.008, 0, Math.PI * 2); ctx.fill();
    const pulse = (lt * 0.9 + i * 0.3) % 1;
    ctx.globalAlpha = p * (1 - pulse) * 0.85;
    ctx.lineWidth = Math.max(1.5, u * 0.0025);
    ctx.beginPath(); ctx.arc(ax, ay, u * (0.01 + pulse * 0.03), 0, Math.PI * 2); ctx.stroke();
    // pill
    ctx.globalAlpha = p;
    ctx.fillStyle = 'rgba(18,22,28,0.78)';
    rr(ctx, bx, by, bw, bh, u * 0.012);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    txt.forEach((l, li) => ctx.fillText(l, cx, by + padY + lh * (li + 0.5)));
    ctx.restore();
  });
}

function drawPhotoSubtitle(ctx, W, H, sc, lt) {
  const narr = String(sc.narration || '').trim();
  if (!narr) return;
  const u = Math.min(W, H);
  const size = Math.round(u * 0.044);
  ctx.save();
  ctx.font = `700 ${size}px ${FONT_SANS}`;
  const lines = wrapLines(ctx, narr, W * 0.82).slice(0, 3);
  const p = easeOut(clamp(lt / 0.35));
  const lh = size * 1.42;
  const baseY = H * 0.9 - ((lines.length - 1) * lh) / 2;
  ctx.globalAlpha = p;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.34;
  ctx.strokeStyle = 'rgba(8,10,14,0.85)';
  ctx.fillStyle = '#ffffff';
  lines.forEach((l, i) => {
    const y = baseY + i * lh + (1 - p) * size * 0.3;
    ctx.strokeText(l, W / 2, y);
    ctx.fillText(l, W / 2, y);
  });
  ctx.restore();
}

function drawPhotoScene(ctx, W, H, S, sc, lt, dur, idx) {
  const p = clamp(lt / Math.max(0.1, dur));
  ctx.fillStyle = '#07090f';
  ctx.fillRect(0, 0, W, H);
  const img = sc.img;
  if (img && (img.naturalWidth || img.width)) {
    const kb = KB[hashStr(sc.id || idx) % KB.length];
    const zoom = kb.z0 + (kb.z1 - kb.z0) * p;
    const px = kb.x0 + (kb.x1 - kb.x0) * p;
    const py = kb.y0 + (kb.y1 - kb.y0) * p;
    ctx.save();
    try { ctx.filter = 'saturate(1.08) contrast(1.04) brightness(1.02)'; } catch { /* filter not supported */ }
    drawImageCover(ctx, img, W, H, zoom, px, py);
    ctx.restore();

    // warm cinematic grade
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(255,196,120,0.16)');
    g.addColorStop(0.45, 'rgba(255,170,90,0.04)');
    g.addColorStop(1, 'rgba(8,18,32,0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // top-left sun glow
    const rg = ctx.createRadialGradient(W * 0.15, H * 0.08, 0, W * 0.15, H * 0.08, W * 0.75);
    rg.addColorStop(0, 'rgba(255,220,150,0.25)');
    rg.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    // vignette
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.max(W, H) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    // film grain
    const gt = grainTile();
    if (gt) {
      const pat = ctx.createPattern(gt, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.045;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  } else {
    // no image yet: fall back to the classic cinematic look
    const C = STYLES.cinematic;
    drawBg(ctx, W, H, C, lt + idx * 3);
    drawScene(ctx, W, H, C, sc, lt, dur);
    return;
  }

  // bottom scrim for subtitle readability
  const scrim = ctx.createLinearGradient(0, H * 0.72, 0, H);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, H * 0.72, W, H * 0.28);

  drawPhotoLabels(ctx, W, H, sc, lt);
  drawPhotoTitleCard(ctx, W, H, sc, lt);
  drawPhotoSubtitle(ctx, W, H, sc, lt);
}

export function drawFrame(ctx, W, H, scenes, t, styleKey) {
  const S = STYLES[styleKey] || STYLES.classic;
  const list = Array.isArray(scenes) ? scenes : [];
  const total = list.length ? list[list.length - 1].end : 0;

  if (S.photo) {
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, W, H);
    if (!list.length) return;
    let idx = list.findIndex((s) => t >= s.start && t < s.end);
    if (idx < 0) idx = t < list[0].start ? 0 : list.length - 1;
    const sc = list[idx];
    const dur = Math.max(0.1, sc.end - sc.start);
    const lt = clamp(t - sc.start, 0, dur);
    ctx.save();
    drawPhotoScene(ctx, W, H, S, sc, lt, dur, idx);
    ctx.restore();
    const fin = clamp(lt / 0.3);
    const fout = clamp((dur - lt) / 0.3);
    const dark = 1 - Math.min(fin, fout || 1);
    if (dark > 0.001) {
      ctx.fillStyle = `rgba(4,5,9,${dark.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }

  drawBg(ctx, W, H, S, t);

  if (list.length) {
    let sc = list.find((s) => t >= s.start && t < s.end);
    if (!sc) sc = t < list[0].start ? list[0] : list[list.length - 1];
    const dur = Math.max(0.1, sc.end - sc.start);
    const lt = clamp(t - sc.start, 0, dur);
    const fadeIn = clamp(0.5 + lt / 0.12);
    const fadeOut = clamp((dur - lt) / 0.16);
    ctx.save();
    ctx.globalAlpha = Math.min(fadeIn, fadeOut || 1);
    drawScene(ctx, W, H, S, sc, lt, dur);
    ctx.restore();
  }

  if (total > 0) {
    ctx.save();
    ctx.fillStyle = hexA(S.mode === 'light' ? '#0e1330' : '#ffffff', 0.14);
    ctx.fillRect(0, H - Math.max(4, H * 0.006), W, Math.max(4, H * 0.006));
    ctx.fillStyle = S.accent;
    ctx.fillRect(0, H - Math.max(4, H * 0.006), W * clamp(t / total), Math.max(4, H * 0.006));
    ctx.restore();
  }
}
