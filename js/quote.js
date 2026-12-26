// Quote / poster card maker. Canvas 2D, HD PNG export.

const $ = (id) => document.getElementById(id);

const SIZES = { post: [1080, 1080], story: [1080, 1920], portrait: [1080, 1350], landscape: [1200, 630] };

// 27 premium templates. The first 8 use their classic hand-drawn backgrounds;
// the rest are data-driven (bg stops + deco pattern + text colors).
const TEMPLATES = {
  night: { name: 'নাইট গ্রেডিয়েন্ট', accent: '#9b8cff', text: '#ffffff', muted: '#c9c4f0', chip: 'rgba(255,255,255,.10)', serif: false },
  emerald: { name: 'এমারেল্ড', accent: '#f5d67b', text: '#f2fff9', muted: '#b7e2d1', chip: 'rgba(255,255,255,.10)', serif: false },
  paper: { name: 'ওয়ার্ম পেপার', accent: '#c2402a', text: '#2b1d12', muted: '#6b5340', chip: 'rgba(43,29,18,.07)', serif: true },
  gold: { name: 'গোল্ড ফ্রেম', accent: '#e9c46a', text: '#fffaf0', muted: '#cfc6b0', chip: 'rgba(233,196,106,.12)', serif: true },
  light: { name: 'ক্লিন হোয়াইট', accent: '#2b5cff', text: '#0e1330', muted: '#4a5378', chip: 'rgba(14,19,48,.06)', serif: false },
  sunset: { name: 'সানসেট', accent: '#ffe08a', text: '#ffffff', muted: '#ffe3d6', chip: 'rgba(255,255,255,.16)', serif: false },
  ocean: { name: 'ওশান', accent: '#9bf0e0', text: '#f2ffff', muted: '#bfe6ea', chip: 'rgba(255,255,255,.12)', serif: false },
  mono: { name: 'মোনো ডার্ক', accent: '#9bf06a', text: '#ffffff', muted: '#b9b9c6', chip: 'rgba(255,255,255,.08)', serif: false },

  crimson: { name: 'ক্রিমসন নাইট', bg: ['#2a0710', '#7a0f1e'], deco: 'glow', accent: '#ffb199', text: '#ffffff', muted: '#ffd9d0', chip: 'rgba(255,255,255,.10)', serif: false },
  royal: { name: 'রয়েল পার্পল', bg: ['#1a0b3d', '#4b1e8c'], deco: 'arcs', accent: '#ffd166', text: '#ffffff', muted: '#d9ccff', chip: 'rgba(255,255,255,.10)', serif: false },
  mint: { name: 'মিন্ট ফ্রেশ', bg: ['#eafff6', '#c9f5e4'], deco: 'waves', light: true, accent: '#0f9d76', text: '#0c2a22', muted: '#3d6a5c', chip: 'rgba(12,42,34,.06)', serif: false },
  lavender: { name: 'ল্যাভেন্ডার', bg: ['#f3efff', '#e2d7ff'], deco: 'dots', light: true, accent: '#6b3fd9', text: '#1b1235', muted: '#5a4a86', chip: 'rgba(27,18,53,.06)', serif: false },
  charcoal: { name: 'চারকোল', bg: ['#111214', '#24272d'], deco: 'lines', accent: '#f97f4f', text: '#ffffff', muted: '#b8bcc6', chip: 'rgba(255,255,255,.08)', serif: false },
  sand: { name: 'ওয়ার্ম স্যান্ড', bg: ['#efe3cf', '#d9c3a0'], deco: 'frame', light: true, accent: '#8a5a2b', text: '#2a1d10', muted: '#6d553d', chip: 'rgba(42,29,16,.07)', serif: true },
  rose: { name: 'রোজগোল্ড', bg: ['#ffeef1', '#ffd7de'], deco: 'circles', light: true, accent: '#c2185b', text: '#3a0d1a', muted: '#8a4a5f', chip: 'rgba(58,13,26,.06)', serif: false },
  teal: { name: 'ডিপ টিল', bg: ['#04262b', '#0a5c63'], deco: 'waves', accent: '#7ff0d8', text: '#f0fffb', muted: '#a9ded4', chip: 'rgba(255,255,255,.10)', serif: false },
  cosmic: { name: 'কসমিক স্পেস', bg: ['#05031a', '#1c1245', '#3b1d7a'], deco: 'stars', accent: '#9ad0ff', text: '#ffffff', muted: '#c3c9f5', chip: 'rgba(255,255,255,.10)', serif: false },
  sunrise: { name: 'সানরাইজ', bg: ['#ffb347', '#ff7a59', '#d94f70'], deco: 'sun', accent: '#fff2b0', text: '#ffffff', muted: '#ffe9d6', chip: 'rgba(255,255,255,.16)', serif: false },
  ink: { name: 'ইঙ্ক ব্ল্যাক', bg: ['#0a0a0a', '#181818'], deco: 'frame', accent: '#eaeaea', text: '#ffffff', muted: '#a9a9a9', chip: 'rgba(255,255,255,.08)', serif: true },
  forest: { name: 'ডিপ ফরেস্ট', bg: ['#0b2016', '#1e4630'], deco: 'dots', accent: '#c9f27a', text: '#f4ffe6', muted: '#b7d6a8', chip: 'rgba(255,255,255,.08)', serif: false },
  berry: { name: 'বেরি', bg: ['#3b0b2e', '#7d1a55'], deco: 'circles', accent: '#ffc2e0', text: '#ffffff', muted: '#f0c4de', chip: 'rgba(255,255,255,.10)', serif: false },
  steel: { name: 'স্টিল ব্লু', bg: ['#0e1a2b', '#20364f'], deco: 'grid', accent: '#7fb4ff', text: '#f4f8ff', muted: '#b6c8e2', chip: 'rgba(255,255,255,.09)', serif: false },
  coffee: { name: 'কফি ব্রাউন', bg: ['#2a1c14', '#4a3122'], deco: 'frame', accent: '#e2b07a', text: '#fff6ea', muted: '#d3bda5', chip: 'rgba(255,255,255,.08)', serif: true },
  neon: { name: 'নিয়ন গ্লো', bg: ['#07020f', '#1a0433'], deco: 'neon', accent: '#39ff14', text: '#ffffff', muted: '#c8b8ff', chip: 'rgba(255,255,255,.10)', serif: false },
  peach: { name: 'পিচ সফট', bg: ['#fff3e8', '#ffe0cc'], deco: 'glow', light: true, accent: '#e2572b', text: '#2a1a10', muted: '#7a5544', chip: 'rgba(42,26,16,.06)', serif: false },
  midnight: { name: 'মিডনাইট ব্লু', bg: ['#020a1f', '#0b2350'], deco: 'stars', accent: '#6ea8ff', text: '#ffffff', muted: '#b9cdf2', chip: 'rgba(255,255,255,.10)', serif: false },
  earth: { name: 'আর্থ টোন', bg: ['#3a2f25', '#5c4a37'], deco: 'lines', accent: '#f0c27b', text: '#fff8ef', muted: '#d9c7b0', chip: 'rgba(255,255,255,.09)', serif: true },
};

// 26 Bangla fonts. Each stylesheet is loaded on demand when the font is picked.
const BANGLA_WEB = 'https://banglawebfonts.pages.dev/css/';
const FONTS = [
  ['Hind Siliguri', 'hind-siliguri'],
  ['Anek Bangla', 'anek-bangla'],
  ['Baloo Da 2', 'baloo-da-2'],
  ['Tiro Bangla', 'tiro-bangla'],
  ['Noto Serif Bengali', 'noto-serif-bengali'],
  ['Noto Sans Bengali', 'noto-sans-bengali'],
  ['Atma', 'atma'],
  ['Mina', 'mina'],
  ['Galada', 'galada'],
  ['Alkatra', 'alkatra'],
  ['Solaiman Lipi', 'solaiman-lipi'],
  ['Kalpurush', 'kalpurush'],
  ['Siyam Rupali', 'siyam-rupali'],
  ['Adorsho Lipi', 'adorsho-lipi'],
  ['Charukola', 'charukola'],
  ['Bensen', 'bensen'],
  ['Charu Chandan', 'charu-chandan'],
  ['Lohit Bengali', 'lohit-bengali'],
  ['Bornomala', 'bornomala'],
  ['Bornoporichay', 'bornoporichay'],
  ['Hoogli', 'hoogli'],
  ['Aikya', 'aikya'],
  ['Kalaa', 'kalaa'],
  ['Ekushey Azad', 'ekushey-azad'],
  ['Mukti', 'mukti'],
  ['Tuli', 'tuli'],
].map(([name, slug]) => ({ name, css: BANGLA_WEB + slug + '.min.css' }));

const fontLoads = new Map();
function ensureFont(name) {
  const f = FONTS.find((x) => x.name === name);
  if (!f) return Promise.resolve();
  if (fontLoads.has(name)) return fontLoads.get(name);
  const p = new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = f.css;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    link.onload = finish;
    link.onerror = finish;
    setTimeout(finish, 3500);
    document.head.appendChild(link);
  });
  fontLoads.set(name, p);
  return p;
}

const state = {
  quote: 'নিজের যত্ন নেওয়াটাও জরুরি। 💛',
  author: 'প্রতিদিনের উক্তি',
  handle: '@motionzstudio',
  size: 'post',
  template: 'night',
  font: 'Hind Siliguri',
  accent: '#9b8cff',
  fontSize: 1,
  photo: null,
  photoRound: true,
};

function hexA(hex, a) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxW) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; }
    else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitQ(ctx, text, maxW, maxLines, startSize, weight, family) {
  let size = startSize;
  for (let i = 0; i < 50; i++) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrap(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) return { size, lines };
    size *= 0.92;
    if (size < 14) break;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  return { size, lines: wrap(ctx, text, maxW) };
}

// Data-driven background for the newer templates (bg gradient + deco pattern).
function drawTemplateBg(ctx, W, H, u, accent, T) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  const stops = T.bg;
  stops.forEach((c, i) => g.addColorStop(i / Math.max(1, stops.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const light = !!T.light;
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.26, 0, W * 0.5, H * 0.26, u * 0.95);
  rg.addColorStop(0, hexA(accent, light ? 0.2 : 0.34));
  rg.addColorStop(1, hexA(accent, 0));
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  const ink = light ? '#2b1d12' : '#ffffff';
  switch (T.deco) {
    case 'frame': {
      ctx.strokeStyle = hexA(accent, 0.9);
      ctx.lineWidth = Math.max(4, u * 0.006);
      rr(ctx, u * 0.04, u * 0.04, W - u * 0.08, H - u * 0.08, u * 0.012);
      ctx.stroke();
      ctx.strokeStyle = hexA(accent, 0.45);
      ctx.lineWidth = Math.max(2, u * 0.0025);
      rr(ctx, u * 0.055, u * 0.055, W - u * 0.11, H - u * 0.11, u * 0.008);
      ctx.stroke();
      break;
    }
    case 'dots': {
      ctx.fillStyle = hexA(ink, light ? 0.07 : 0.1);
      const step = u * 0.045;
      for (let y = step / 2; y < H; y += step) {
        for (let x = step / 2 + ((Math.round(y / step) % 2) * step) / 2; x < W; x += step) {
          ctx.beginPath(); ctx.arc(x, y, u * 0.0042, 0, Math.PI * 2); ctx.fill();
        }
      }
      break;
    }
    case 'lines': {
      ctx.strokeStyle = hexA(ink, light ? 0.06 : 0.07);
      ctx.lineWidth = Math.max(2, u * 0.004);
      const gap = u * 0.07;
      for (let x = -H; x < W + H; x += gap) {
        ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.6, 0); ctx.stroke();
      }
      ctx.strokeStyle = hexA(accent, 0.5);
      ctx.lineWidth = Math.max(3, u * 0.005);
      ctx.beginPath(); ctx.moveTo(u * 0.08, u * 0.06); ctx.lineTo(u * 0.08 + u * 0.14, u * 0.06); ctx.stroke();
      break;
    }
    case 'arcs': {
      ctx.strokeStyle = hexA(accent, 0.22);
      ctx.lineWidth = Math.max(3, u * 0.006);
      for (let i = 0; i < 4; i++) {
        const r = u * (0.34 + i * 0.13);
        ctx.beginPath(); ctx.arc(W * 0.5, H * 0.18, r, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
      }
      ctx.fillStyle = hexA(accent, 0.16);
      ctx.beginPath(); ctx.arc(W * 0.92, H * 0.9, u * 0.16, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'waves': {
      ctx.lineWidth = Math.max(4, u * 0.008);
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = hexA(accent, 0.16 - i * 0.03);
        ctx.beginPath();
        const baseY = H * (0.78 + i * 0.055);
        for (let x = 0; x <= W; x += W / 40) {
          const y = baseY + Math.sin((x / W) * 6.2 + i * 1.1) * u * 0.035;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = hexA(accent, 0.12);
      ctx.beginPath(); ctx.arc(W * 0.12, H * 0.1, u * 0.18, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'circles': {
      ctx.strokeStyle = hexA(accent, 0.22);
      ctx.lineWidth = Math.max(3, u * 0.006);
      ctx.beginPath(); ctx.arc(W * 0.88, H * 0.12, u * 0.26, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(W * 0.1, H * 0.9, u * 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = hexA(accent, 0.14);
      ctx.beginPath(); ctx.arc(W * 0.1, H * 0.9, u * 0.3, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'stars': {
      for (let i = 0; i < 70; i++) {
        const px = (((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1) * W;
        const py = (((Math.sin(i * 78.233) * 12543.123) % 1 + 1) % 1) * H;
        const r = u * (0.0025 + ((i * 7) % 5) * 0.0012);
        ctx.fillStyle = hexA(i % 4 === 0 ? accent : '#ffffff', 0.35 + ((i * 13) % 5) * 0.1);
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = hexA(accent, 0.2);
      ctx.lineWidth = Math.max(2, u * 0.004);
      ctx.beginPath(); ctx.arc(W * 0.78, H * 0.16, u * 0.1, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'sun': {
      ctx.fillStyle = hexA('#fff2b0', 0.28);
      ctx.beginPath(); ctx.arc(W * 0.5, H * 0.2, u * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hexA('#fff2b0', 0.5);
      ctx.beginPath(); ctx.arc(W * 0.5, H * 0.2, u * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = hexA('#ffffff', 0.25);
      ctx.lineWidth = Math.max(3, u * 0.005);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(W * 0.5 + Math.cos(a) * u * 0.22, H * 0.2 + Math.sin(a) * u * 0.22);
        ctx.lineTo(W * 0.5 + Math.cos(a) * u * 0.3, H * 0.2 + Math.sin(a) * u * 0.3);
        ctx.stroke();
      }
      break;
    }
    case 'grid': {
      ctx.strokeStyle = hexA(ink, light ? 0.06 : 0.07);
      ctx.lineWidth = Math.max(1, u * 0.0015);
      const step = u * 0.075;
      for (let x = 0; x <= W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y <= H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      break;
    }
    case 'neon': {
      ctx.shadowColor = accent;
      ctx.shadowBlur = u * 0.05;
      ctx.strokeStyle = hexA(accent, 0.85);
      ctx.lineWidth = Math.max(4, u * 0.007);
      ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, u * 0.42, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowColor = '#ff2bd6';
      ctx.strokeStyle = 'rgba(255,43,214,.6)';
      ctx.lineWidth = Math.max(3, u * 0.004);
      rr(ctx, u * 0.07, u * 0.07, W - u * 0.14, H - u * 0.14, u * 0.03);
      ctx.stroke();
      ctx.shadowBlur = 0;
      break;
    }
    default: {
      // soft glow + corner rings
      ctx.strokeStyle = hexA(accent, 0.18);
      ctx.lineWidth = Math.max(4, u * 0.01);
      ctx.beginPath(); ctx.arc(W * 0.06, H * 0.06, u * 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(W * 0.96, H * 0.94, u * 0.28, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = hexA(accent, 0.14);
      ctx.beginPath(); ctx.arc(W * 0.9, H * 0.1, u * 0.07, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawBg(ctx, W, H, u, key, accent, T) {
  if (T && T.bg) { drawTemplateBg(ctx, W, H, u, accent, T); return; }
  const g = ctx.createLinearGradient(0, 0, W, H);
  if (key === 'night') { g.addColorStop(0, '#120b2e'); g.addColorStop(1, '#2a145f'); }
  else if (key === 'emerald') { g.addColorStop(0, '#05221c'); g.addColorStop(1, '#0f4a3a'); }
  else if (key === 'paper') { g.addColorStop(0, '#f7ecd9'); g.addColorStop(1, '#ead4b3'); }
  else if (key === 'gold') { g.addColorStop(0, '#0b0b0d'); g.addColorStop(1, '#18130b'); }
  else if (key === 'light') { g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#eaf0ff'); }
  else if (key === 'sunset') { g.addColorStop(0, '#ff7a59'); g.addColorStop(0.55, '#c9377a'); g.addColorStop(1, '#3b1340'); }
  else if (key === 'ocean') { g.addColorStop(0, '#062a4a'); g.addColorStop(0.6, '#0b6e8a'); g.addColorStop(1, '#0e9f8a'); }
  else { g.addColorStop(0, '#141419'); g.addColorStop(1, '#1f1f2a'); }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // glow
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.26, 0, W * 0.5, H * 0.26, u * 0.95);
  const light = key === 'paper' || key === 'light';
  rg.addColorStop(0, hexA(accent, light ? 0.2 : 0.34));
  rg.addColorStop(1, hexA(accent, 0));
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  if (key === 'paper') {
    ctx.strokeStyle = hexA('#2b1d12', 0.35);
    ctx.lineWidth = Math.max(3, u * 0.006);
    rr(ctx, u * 0.035, u * 0.035, W - u * 0.07, H - u * 0.07, u * 0.02);
    ctx.stroke();
    ctx.fillStyle = hexA('#2b1d12', 0.04);
    const step = u * 0.05;
    for (let y = step / 2; y < H; y += step) {
      for (let x = step / 2; x < W; x += step) {
        ctx.beginPath(); ctx.arc(x, y, u * 0.0035, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (key === 'gold') {
    ctx.strokeStyle = hexA(accent, 0.9);
    ctx.lineWidth = Math.max(4, u * 0.006);
    rr(ctx, u * 0.04, u * 0.04, W - u * 0.08, H - u * 0.08, u * 0.01);
    ctx.stroke();
    ctx.strokeStyle = hexA(accent, 0.5);
    ctx.lineWidth = Math.max(2, u * 0.0025);
    rr(ctx, u * 0.055, u * 0.055, W - u * 0.11, H - u * 0.11, u * 0.008);
    ctx.stroke();
  } else if (key === 'light') {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, Math.max(8, u * 0.02));
    ctx.fillStyle = hexA(accent, 0.25);
    ctx.beginPath(); ctx.arc(W * 0.92, H * 0.9, u * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hexA(accent, 0.12);
    ctx.beginPath(); ctx.arc(W * 0.06, H * 0.1, u * 0.14, 0, Math.PI * 2); ctx.fill();
  } else if (key === 'emerald') {
    ctx.strokeStyle = hexA(accent, 0.14);
    ctx.lineWidth = Math.max(3, u * 0.005);
    for (let i = 0; i < 3; i++) {
      const r = u * (0.3 + i * 0.14);
      ctx.beginPath(); ctx.arc(W * 0.5, H * 0.22, r, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    }
    ctx.strokeStyle = hexA('#ffffff', 0.05);
    for (let i = 0; i < 7; i++) {
      const r = u * (0.5 + i * 0.1);
      ctx.beginPath(); ctx.arc(W * 0.8, H * 0.85, r, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (key === 'night' || key === 'sunset' || key === 'ocean' || key === 'mono') {
    ctx.strokeStyle = hexA(accent, 0.16);
    ctx.lineWidth = Math.max(4, u * 0.012);
    ctx.beginPath(); ctx.arc(W * 0.08, H * 0.08, u * 0.34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W * 0.95, H * 0.92, u * 0.3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = hexA(accent, 0.14);
    ctx.beginPath(); ctx.arc(W * 0.9, H * 0.12, u * 0.08, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  void T;
}

function drawPhoto(ctx, img, x, y, w, h, r, accent, roundFull) {
  ctx.save();
  if (roundFull) ctx.beginPath(), ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2);
  else rr(ctx, x, y, w, h, r);
  ctx.clip();
  const ir = img.width / img.height;
  const tr = w / h;
  let sw, sh, sx, sy;
  if (ir > tr) { sh = img.height; sw = sh * tr; sx = (img.width - sw) / 2; sy = 0; }
  else { sw = img.width; sh = sw / tr; sx = 0; sy = (img.height - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(5, w * 0.03);
  if (roundFull) { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2 - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke(); }
  else { rr(ctx, x, y, w, h, r); ctx.stroke(); }
  ctx.restore();
}

let drawToken = 0;

async function redraw() {
  const token = ++drawToken;
  const [W, H] = SIZES[state.size] || SIZES.post;
  const cv = $('qCanvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const T = TEMPLATES[state.template] || TEMPLATES.night;
  const u = Math.min(W, H);
  const accent = state.accent || T.accent;
  try {
    await ensureFont(state.font);
    await Promise.race([
      document.fonts.load(`700 80px "${state.font}"`, 'কআক Aa'),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* fallback fonts */ }
  if (token !== drawToken) return;

  drawBg(ctx, W, H, u, state.template, accent, T);

  const isLand = W / H > 1.3;
  const maxW = isLand ? W * 0.58 : W * 0.8;
  const blockCx = isLand ? W * 0.65 : W / 2;
  const maxLines = isLand ? 3 : state.size === 'story' ? 11 : 6;
  const fam = `"${state.font}", "Hind Siliguri", "Noto Sans Bengali", sans-serif`;
  const startSize = u * (isLand ? 0.088 : 0.092) * state.fontSize * (T.serif ? 1.06 : 1);
  const { size, lines } = fitQ(ctx, state.quote || '', maxW, maxLines, startSize, 700, fam);
  const lh = size * 1.42;
  const quoteH = lines.length * lh;

  const photoSize = state.photo ? u * (isLand ? 0.3 : 0.23) : 0;
  const monoR = state.photo ? 0 : u * (isLand ? 0.08 : 0.062);
  const topH = state.photo ? photoSize : monoR * 2;
  const g1 = u * 0.055;
  const g2 = u * 0.035;

  let authorSize = u * 0.042;
  ctx.font = `600 ${authorSize}px "Hind Siliguri", sans-serif`;
  const authorText = '— ' + (state.author || '');
  const aw = ctx.measureText(authorText).width;
  if (aw > maxW) authorSize *= maxW / aw;

  let footSize = u * 0.027;
  ctx.font = `600 ${footSize}px "Hind Siliguri", sans-serif`;
  const footText = `${state.handle || ''}  ·  ❤ ১.২K  ·  💬 ৮৬  ·  ↗ শেয়ার`;
  const fw = ctx.measureText(footText).width;
  if (fw > maxW) footSize *= maxW / fw;

  const totalH = topH + g1 + quoteH + g2 + authorSize * 1.4 + g2 + footSize * 1.6;
  let y = Math.max(u * 0.06, (H - totalH) / 2);

  if (state.photo) {
    drawPhoto(ctx, state.photo, blockCx - photoSize / 2, y, photoSize, photoSize, state.photoRound ? photoSize / 2 : u * 0.045, accent, state.photoRound);
  } else {
    ctx.save();
    ctx.fillStyle = T.chip;
    ctx.beginPath(); ctx.arc(blockCx, y + monoR, monoR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(3, u * 0.004);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = `700 ${monoR * 1.05}px ${fam}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ch = (state.author || 'M').trim().charAt(0) || 'M';
    ctx.fillText(ch, blockCx, y + monoR * 1.05);
    ctx.restore();
  }
  y += topH + g1;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = T.text;
  ctx.font = `700 ${size}px ${fam}`;
  lines.forEach((l, i) => ctx.fillText(l, blockCx, y + lh * i + lh / 2));
  y += quoteH + g2;

  ctx.font = `600 ${authorSize}px "Hind Siliguri", sans-serif`;
  ctx.fillStyle = accent;
  ctx.fillText(authorText, blockCx, y + authorSize * 0.7);
  y += authorSize * 1.4 + g2;

  ctx.font = `600 ${footSize}px "Hind Siliguri", sans-serif`;
  ctx.fillStyle = T.muted;
  ctx.fillText(footText, blockCx, y + footSize * 0.8);
}

function qNotice(msg, cls = '') {
  const el = $('qNotice');
  el.textContent = msg || '';
  el.className = 'notice ' + cls;
}

function init() {
  const upsell = document.getElementById('quoteUpsell');
  if (upsell) {
    import('/js/auth.js').then(async ({ isEntitled, getPlan, bootstrap }) => {
      await bootstrap();
      const p = getPlan();
      const ok = isEntitled();
      upsell.textContent = ok
        ? '✅ লাইফটাইম প্ল্যান — কোট মেকার ১০০% ফ্রি।'
        : (p.plan === 'lifetime' && !p.deviceOk)
          ? '⚠️ এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)। অ্যাকাউন্ট থেকে ডিভাইস সরাও।'
          : '💡 কোট মেকার পেইড প্ল্যানে ১০০% ফ্রি (সব টেমপ্লেট, ফন্ট, ছবি)। আপগ্রেড করো: /buy.html';
      upsell.className = 'notice ' + (ok ? 'ok' : '');
      // Full gate: free users get a limited template set + locked font/photo
      if (ok) {
        // apply brand kit if present
        try {
          const { getBrandKit } = await import('/js/auth.js');
          const kit = await getBrandKit();
          if (kit) {
            if (kit.accent) { state.accent = kit.accent; $('qAccent').value = kit.accent; }
            if (kit.font) { state.font = kit.font; $('qFont').value = kit.font; }
            redraw();
          }
        } catch { /* ignore */ }
      }
      if (!ok) {
        const tSel = $('qTemplate');
        const allowed = ['night', 'emerald', 'paper', 'gold'];
        Array.from(tSel.options).forEach((o) => {
          if (!allowed.includes(o.value)) o.disabled = true;
        });
        if (!allowed.includes(tSel.value)) { tSel.value = 'night'; state.template = 'night'; }
        $('qFont').disabled = true;
        $('qPhoto').disabled = true;
        if ($('qPhotoLabel')) $('qPhotoLabel').textContent = '🔒 পেইড প্ল্যানে ছবি আপলোড';
      }
    }).catch(() => {});
  }
  // populate selects
  const tSel = $('qTemplate');
  Object.entries(TEMPLATES).forEach(([k, t]) => {
    const o = document.createElement('option');
    o.value = k; o.textContent = t.name;
    tSel.appendChild(o);
  });
  tSel.value = state.template;

  const fSel = $('qFont');
  FONTS.forEach((f) => {
    const o = document.createElement('option');
    o.value = f.name; o.textContent = f.name;
    fSel.appendChild(o);
  });
  fSel.value = state.font;

  $('qText').value = state.quote;
  $('qAuthor').value = state.author;
  $('qHandle').value = state.handle;
  $('qSize').value = state.size;
  $('qAccent').value = state.accent;
  $('qFont').value = state.font;
  $('qRound').checked = state.photoRound;

  $('qText').addEventListener('input', (e) => { state.quote = e.target.value; redraw(); });
  $('qAuthor').addEventListener('input', (e) => { state.author = e.target.value; redraw(); });
  $('qHandle').addEventListener('input', (e) => { state.handle = e.target.value; redraw(); });
  $('qSize').addEventListener('change', (e) => { state.size = e.target.value; redraw(); });

  $('qTemplate').addEventListener('change', (e) => {
    state.template = e.target.value;
    const T = TEMPLATES[state.template];
    if (T) {
      state.accent = T.accent;
      $('qAccent').value = T.accent;
      if (T.serif) {
        state.font = 'Tiro Bangla';
        $('qFont').value = state.font;
      }
    }
    redraw();
  });

  $('qFont').addEventListener('change', (e) => {
    state.font = e.target.value;
    qNotice(`ফন্ট লোড হচ্ছে: ${state.font}…`);
    redraw().then(() => qNotice(''));
  });
  $('qAccent').addEventListener('input', (e) => { state.accent = e.target.value; redraw(); });
  $('qFontSize').addEventListener('input', (e) => {
    state.fontSize = Number(e.target.value) || 1;
    $('qFontSizeLabel').textContent = Math.round(state.fontSize * 100) + '%';
    redraw();
  });
  $('qRound').addEventListener('change', (e) => { state.photoRound = e.target.checked; redraw(); });

  $('qPhoto').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      state.photo = img;
      $('qPhotoLabel').textContent = `🖼️ ${f.name}`;
      $('qPhotoWrap').classList.add('filled');
      redraw();
      URL.revokeObjectURL(url);
    };
    img.onerror = () => qNotice('ছবি পড়া যায়নি।', 'err');
    img.src = url;
  });

  $('qExport').addEventListener('click', () => {
    import('/js/auth.js').then(async ({ isEntitled, getPlan, bootstrap }) => {
      await bootstrap();
      if (!isEntitled()) {
        const p = getPlan();
        const msg = (p.plan === 'lifetime' && !p.deviceOk)
          ? 'এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)। অ্যাকাউন্ট থেকে ডিভাইস সরাও।'
          : 'কোট মেকার পেইড প্ল্যানে ১০০% ফ্রি। আপগ্রেড করো: /buy.html';
        qNotice(msg, 'err');
        return;
      }
      const cv = $('qCanvas');
      cv.toBlob((blob) => {
      if (!blob) { qNotice('এক্সপোর্ট ব্যর্থ হয়েছে।', 'err'); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `motionz-quote-${state.size}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      qNotice(`PNG রেডি: ${cv.width}×${cv.height}`, 'ok');
    }, 'image/png');
    }).catch(() => {});
  });

  redraw();
}

init();
