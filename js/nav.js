import {
  getUser, logout, getPlan, isPaid, isAdmin, formatPlanName, bootstrap,
  requestCode, verifyCode, isGmailAddress,
} from './auth.js';

const $ = (id) => document.getElementById(id);

function ensureModal() {
  if (document.getElementById('loginModal')) return;
  const m = document.createElement('div');
  m.className = 'modal';
  m.id = 'loginModal';
  m.innerHTML = `
    <div class="modal-box">
      <h3>🔐 MotionZ Pro-তে লগইন</h3>
      <p>শুধু আসল Gmail (@gmail.com) দিয়ে লগইন করা যায়। Temp mail কাজ করবে না। Gmail-এ ৬ ডিজিটের কোড পাঠানো হবে।</p>
      <div id="loginStep1">
        <div class="field">
          <label for="loginEmail">Gmail</label>
          <input type="email" id="loginEmail" placeholder="you@gmail.com" autocomplete="email" />
        </div>
        <div class="modal-actions">
          <button class="btn btn-sm" id="btnCloseLogin" type="button">বন্ধ</button>
          <button class="btn btn-sm btn-primary" id="btnSendCode" type="button">কোড পাঠাও</button>
        </div>
      </div>
      <div id="loginStep2" style="display:none">
        <p class="hint" id="loginSentMsg" style="margin:0 0 8px"></p>
        <div class="field">
          <label for="loginCode">৬ ডিজিটের কোড</label>
          <input type="text" id="loginCode" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code" />
        </div>
        <div class="modal-actions">
          <button class="btn btn-sm" id="btnBackLogin" type="button">পিছনে</button>
          <button class="btn btn-sm" id="btnResendCode" type="button">আবার পাঠাও</button>
          <button class="btn btn-sm btn-primary" id="btnDoLogin" type="button">লগইন</button>
        </div>
      </div>
      <p class="notice" id="loginNotice"></p>
    </div>`;
  document.body.appendChild(m);

  m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); });
  const noticeEl = () => document.getElementById('loginNotice');
  const setNotice = (msg, cls = '') => { const n = noticeEl(); n.textContent = msg || ''; n.className = 'notice ' + cls; };

  document.getElementById('btnCloseLogin').addEventListener('click', () => m.classList.remove('open'));
  document.getElementById('btnBackLogin').addEventListener('click', () => {
    document.getElementById('loginStep2').style.display = 'none';
    document.getElementById('loginStep1').style.display = '';
  });

  async function sendCode() {
    const email = document.getElementById('loginEmail').value.trim();
    if (!isGmailAddress(email)) {
      setNotice('শুধু আসল Gmail (@gmail.com) দাও। Temp mail চলবে না।', 'err');
      return;
    }
    setNotice('কোড পাঠানো হচ্ছে…');
    const btn = document.getElementById('btnSendCode');
    btn.disabled = true;
    const r = await requestCode(email);
    btn.disabled = false;
    if (!r.ok) { setNotice(r.error || 'কোড পাঠানো যায়নি', 'err'); return; }
    document.getElementById('loginStep1').style.display = 'none';
    document.getElementById('loginStep2').style.display = '';
    const msg = document.getElementById('loginSentMsg');
    if (r.devCode) {
      msg.textContent = `মেইল পাঠানো হয়নি (শুধু localhost ডেভ মোড)। তোমার কোড: ${r.devCode} — নিচে বসিয়ে লগইন করো।`;
    } else {
      msg.textContent = `কোড পাঠানো হয়েছে ${r.email || email}-এ। স্প্যাম ফোল্ডারও দেখো। কোড ১০ মিনিট বৈধ।`;
    }
    setNotice('');
    const codeInput = document.getElementById('loginCode');
    codeInput.value = '';
    codeInput.focus();
    if (r.devCode) codeInput.placeholder = r.devCode;
  }

  document.getElementById('btnSendCode').addEventListener('click', sendCode);
  document.getElementById('btnResendCode').addEventListener('click', sendCode);
  document.getElementById('btnDoLogin').addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value.trim();
    const code = document.getElementById('loginCode').value.trim();
    if (!/^\d{6}$/.test(code)) { setNotice('৬ ডিজিটের কোড দাও।', 'err'); return; }
    const btn = document.getElementById('btnDoLogin');
    btn.disabled = true;
    const r = await verifyCode(email, code);
    btn.disabled = false;
    if (!r.ok) { setNotice(r.error || 'লগইন ব্যর্থ', 'err'); return; }
    const p = getPlan();
    if (p.plan === 'lifetime' && !p.deviceOk) {
      setNotice('লগইন হয়েছে, কিন্তু এই ডিভাইসে প্ল্যান চালু নয়। অ্যাকাউন্ট থেকে ডিভাইস সরাও বা সিরিয়াল কী দাও।', 'err');
    } else {
      setNotice('লগইন হয়েছে ✓', 'ok');
    }
    setTimeout(() => { m.classList.remove('open'); location.reload(); }, 800);
  });
}

async function render() {
  await bootstrap();
  const containers = document.querySelectorAll('[data-auth-area]');
  const user = getUser();
  const plan = getPlan();
  containers.forEach((c) => {
    c.innerHTML = '';
    if (user) {
      const roleTag = user.role === 'owner' ? ' · মালিক' : user.role === 'admin' ? ' · অ্যাডমিন' : '';
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = `${user.email.split('@')[0]} · ${formatPlanName(plan.plan)}${roleTag}`;
      const acc = document.createElement('a');
      acc.className = 'btn btn-sm btn-ghost';
      acc.href = '/account.html';
      acc.textContent = 'অ্যাকাউন্ট';
      const buy = document.createElement('a');
      buy.className = 'btn btn-sm btn-violet';
      buy.href = '/buy.html';
      buy.textContent = isPaid() ? 'প্ল্যান' : 'আপগ্রেড';
      const nodes = [badge, acc];
      if (isAdmin()) {
        const adm = document.createElement('a');
        adm.className = 'btn btn-sm btn-ghost';
        adm.href = '/admin.html';
        adm.textContent = '⚙️ অ্যাডমিন';
        nodes.push(adm);
      }
      nodes.push(buy);
      const out = document.createElement('button');
      out.className = 'btn btn-sm';
      out.textContent = 'লগআউট';
      out.addEventListener('click', async () => { await logout(); render(); location.reload(); });
      nodes.push(out);
      c.append(...nodes);
    } else {
      const loginBtn = document.createElement('button');
      loginBtn.className = 'btn btn-sm btn-primary';
      loginBtn.textContent = '🔐 লগইন';
      loginBtn.addEventListener('click', () => {
        ensureModal();
        const modal = document.getElementById('loginModal');
        document.getElementById('loginStep1').style.display = '';
        document.getElementById('loginStep2').style.display = 'none';
        document.getElementById('loginNotice').textContent = '';
        document.getElementById('loginNotice').className = 'notice';
        modal.classList.add('open');
        setTimeout(() => document.getElementById('loginEmail').focus(), 50);
      });
      const buy = document.createElement('a');
      buy.className = 'btn btn-sm btn-violet';
      buy.href = '/buy.html';
      buy.textContent = 'লাইফটাইম কিনো';
      c.append(loginBtn, buy);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  ensureModal();
  render();
});

export { render as renderNav };

// 3D motion: gentle mouse parallax on hero stage (respects reduced motion)
(function () {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.matchMedia('(pointer: fine)').matches) return;
  const stage = document.getElementById('heroStage');
  if (!stage) return;
  let raf = 0, tx = 0, ty = 0, cx = 0, cy = 0;
  window.addEventListener('mousemove', (e) => {
    const r = stage.getBoundingClientRect();
    const cx0 = r.left + r.width / 2;
    const cy0 = r.top + r.height / 2;
    tx = ((e.clientX - cx0) / (r.width / 2)) * 8;
    ty = ((e.clientY - cy0) / (r.height / 2)) * 8;
    if (!raf) raf = requestAnimationFrame(tick);
  }, { passive: true });
  function tick() {
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    stage.style.transform = 'rotateY(' + cx + 'deg) rotateX(' + (-cy) + 'deg)';
    raf = (Math.abs(tx - cx) > 0.01 || Math.abs(ty - cy) > 0.01) ? requestAnimationFrame(tick) : 0;
  }
})();
