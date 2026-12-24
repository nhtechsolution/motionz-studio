import { getUser, login, logout, getPlan, isPaid, formatPlanName, bootstrap } from './auth.js';

const $ = (id) => document.getElementById(id);

function ensureModal() {
  if (document.getElementById('loginModal')) return;
  const m = document.createElement('div');
  m.className = 'modal';
  m.id = 'loginModal';
  m.innerHTML = `
    <div class="modal-box">
      <h3>🔐 MotionZ Pro-তে লগইন</h3>
      <p>Gmail দিয়ে লগইন করো। পেমেন্ট যাচাই হলে যে Gmail দিয়ে কিনেছ, সেটাতেই প্ল্যান চালু হবে।</p>
      <div class="field">
        <label for="loginEmail">Gmail</label>
        <input type="email" id="loginEmail" placeholder="you@gmail.com" autocomplete="email" />
      </div>
      <p class="notice" id="loginNotice"></p>
      <div class="modal-actions">
        <button class="btn btn-sm" id="btnCloseLogin" type="button">বন্ধ</button>
        <button class="btn btn-sm btn-primary" id="btnDoLogin" type="button">লগইন</button>
      </div>
    </div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); });
  document.getElementById('btnCloseLogin').addEventListener('click', () => m.classList.remove('open'));
  document.getElementById('btnDoLogin').addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value;
    const btn = document.getElementById('btnDoLogin');
    btn.disabled = true;
    const r = await login(email);
    btn.disabled = false;
    const n = document.getElementById('loginNotice');
    if (!r.ok) { n.textContent = r.error; n.className = 'notice err'; return; }
    const p = getPlan();
    if (p.plan === 'lifetime' && !p.deviceOk) {
      n.textContent = 'লগইন হয়েছে, কিন্তু এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)।';
      n.className = 'notice err';
    } else {
      n.textContent = 'লগইন হয়েছে ✓'; n.className = 'notice ok';
    }
    setTimeout(() => { m.classList.remove('open'); render(); }, 900);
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
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = `${user.email.split('@')[0]} · ${formatPlanName(plan.plan)}`;
      const acc = document.createElement('a');
      acc.className = 'btn btn-sm btn-ghost';
      acc.href = '/account.html';
      acc.textContent = 'অ্যাকাউন্ট';
      const buy = document.createElement('a');
      buy.className = 'btn btn-sm btn-violet';
      buy.href = '/buy.html';
      buy.textContent = isPaid() ? 'প্ল্যান' : 'আপগ্রেড';
      const out = document.createElement('button');
      out.className = 'btn btn-sm';
      out.textContent = 'লগআউট';
      out.addEventListener('click', async () => { await logout(); render(); location.reload(); });
      c.append(badge, acc, buy, out);
    } else {
      const loginBtn = document.createElement('button');
      loginBtn.className = 'btn btn-sm btn-primary';
      loginBtn.textContent = '🔐 লগইন';
      loginBtn.addEventListener('click', () => {
        ensureModal();
        document.getElementById('loginModal').classList.add('open');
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
