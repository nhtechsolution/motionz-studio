// Full-page 3D motion: scroll-driven depth, entrance animations, mouse parallax.
// Respects prefers-reduced-motion.
(function () {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;

  const sections = Array.from(document.querySelectorAll('section.block, .hero'));
  const floaters = Array.from(document.querySelectorAll('.orb, .hero-card, .float-3d'));

  // Inject visible floating 3D shapes into each section
  sections.forEach((sec, i) => {
    if (sec.querySelector('.float-cube')) return;
    const c = document.createElement('div');
    c.className = 'float-cube';
    c.style.top = (15 + (i * 13) % 60) + '%';
    c.style.left = (i % 2 === 0 ? 4 : 88) + '%';
    c.style.animationDelay = (i * 0.7) + 's';
    sec.style.position = sec.style.position || 'relative';
    sec.appendChild(c);
    const c2 = document.createElement('div');
    c2.className = 'float-cube';
    c2.style.width = '40px'; c2.style.height = '40px';
    c2.style.top = (55 + (i * 9) % 30) + '%';
    c2.style.right = (i % 2 === 0 ? 6 : 90) + '%';
    c2.style.left = 'auto';
    c2.style.animationDelay = (i * 1.1 + 2) + 's';
    sec.appendChild(c2);
  });

  // Entrance: add .in3d when section enters viewport
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('in3d');
      }
    });
  }, { threshold: 0.05, rootMargin: '0px 0px 0px 0px' });
  // fallback: never leave sections hidden
  setTimeout(() => { sections.forEach((s) => s.classList.add('in3d')); }, 1400);
  sections.forEach((s) => io.observe(s));

  // Scroll-driven 3D depth for sections
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const vh = window.innerHeight;
      sections.forEach((sec) => {
        const r = sec.getBoundingClientRect();
        const center = r.top + r.height / 2;
        const dist = (center - vh / 2) / (vh / 2); // -1..1 approx
        const clamped = Math.max(-1.6, Math.min(1.6, dist));
        // subtle scroll parallax: sections float slightly by their position
        const parallaxY = clamped * -18;
        sec.style.translate = '0 ' + parallaxY.toFixed(1) + 'px 0';
      });
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mouse parallax for floating elements across the page
  if (window.matchMedia('(pointer: fine)').matches) {
    let mx = 0, my = 0, cx = 0, cy = 0, raf = 0;
    window.addEventListener('mousemove', (e) => {
      mx = (e.clientX / window.innerWidth - 0.5) * 2;
      my = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(tickMouse);
    }, { passive: true });
    function tickMouse() {
      cx += (mx - cx) * 0.06;
      cy += (my - cy) * 0.06;
      floaters.forEach((f, i) => {
        const depth = (i % 3 + 1) * 6;
        f.style.translate = (cx * depth).toFixed(1) + 'px ' + (cy * depth).toFixed(1) + 'px';
      });
      raf = (Math.abs(mx - cx) > 0.001 || Math.abs(my - cy) > 0.001) ? requestAnimationFrame(tickMouse) : 0;
    }
  }
})();