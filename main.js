/**
 * RAVI YADAV — PORTFOLIO (REFINED)
 * main.js — Interactions, animations, canvas systems
 *
 * Hero canvas: Option C — sparse node graph, upper-right quadrant
 * Status panel: rotating real stats (val_loss, SHAP feature, anomaly count)
 * Project mini canvases: teal / amber / violet-grey per-project
 */

'use strict';

/* ═══════════════════════════════════════════════════════════════
   UTILITY
   ═══════════════════════════════════════════════════════════════ */

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const lerp = (a, b, t) => a + (b - a) * t;

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isLowPower = () =>
  window.innerWidth < 768 ||
  navigator.hardwareConcurrency <= 4 ||
  (navigator.connection && navigator.connection.saveData);

/* ═══════════════════════════════════════════════════════════════
   PRELOADER
   ═══════════════════════════════════════════════════════════════ */

const Preloader = (() => {
  const el = $('#preloader');
  const bar = $('#preloaderBar');
  const pct = $('#preloaderPct');
  let progress = 0;
  let raf;

  const step = (target) => {
    progress = lerp(progress, target, 0.08);
    const rounded = Math.round(progress);
    if (bar) bar.style.width = `${rounded}%`;
    if (pct) pct.textContent = `${rounded}%`;
    if (Math.abs(progress - target) > 0.5) {
      raf = requestAnimationFrame(() => step(target));
    }
  };

  const hide = () => {
    cancelAnimationFrame(raf);
    step(100);
    setTimeout(() => {
      if (el) {
        el.classList.add('fade-out');
        setTimeout(() => {
          el.style.display = 'none';
          document.body.classList.remove('no-js');
          onPreloaderDone();
        }, 600);
      }
    }, 400);
  };

  const init = () => {
    if (prefersReducedMotion) { hide(); return; }
    let t = 0;
    const fake = () => {
      t += 0.8;
      progress = lerp(progress, Math.min(60, t), 0.06);
      const rounded = Math.round(progress);
      if (bar) bar.style.width = `${rounded}%`;
      if (pct) pct.textContent = `${rounded}%`;
      if (progress < 59) requestAnimationFrame(fake);
    };
    fake();
  };

  return { init, hide };
})();

/* ═══════════════════════════════════════════════════════════════
   SMOOTH SCROLL
   ═══════════════════════════════════════════════════════════════ */

class SmoothScroll {
  constructor() {
    this.current = 0;
    this.target = 0;
    this.ease = 0.085;
    this.raf = null;
    this.enabled = !prefersReducedMotion && !isLowPower();
    this.scrollListeners = [];
    if (this.enabled) this.init();
  }

  init() {
    window.addEventListener('scroll', this.onScroll.bind(this), { passive: true });
  }

  onScroll() {
    this.target = window.scrollY;
    this.notifyListeners();
  }

  notifyListeners() {
    this.scrollListeners.forEach(fn => fn(this.target));
  }

  on(fn) { this.scrollListeners.push(fn); }
  get scrollY() { return this.target; }
}

const scroll = new SmoothScroll();

/* ═══════════════════════════════════════════════════════════════
   CUSTOM CURSOR
   ═══════════════════════════════════════════════════════════════ */

const Cursor = (() => {
  if (prefersReducedMotion || window.matchMedia('(hover: none)').matches) return { init: () => {} };

  const cursor = $('#cursor');
  const dot = $('#cursor-dot');
  const ring = $('#cursor-ring');

  let mx = -100, my = -100;
  let dx = -100, dy = -100;

  const move = (e) => { mx = e.clientX; my = e.clientY; };

  const tick = () => {
    dx = lerp(dx, mx, 0.18);
    dy = lerp(dy, my, 0.18);
    if (dot) dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%)`;
    if (ring) ring.style.transform = `translate(${dx}px, ${dy}px) translate(-50%, -50%)`;
    requestAnimationFrame(tick);
  };

  const magneticEls = $$('[data-magnetic]');
  magneticEls.forEach(el => {
    el.addEventListener('mouseenter', () => document.body.classList.add('cursor-hover'));
    el.addEventListener('mouseleave', () => {
      document.body.classList.remove('cursor-hover');
      el.style.transform = '';
    });
    el.addEventListener('mousemove', (e) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      el.style.transform = `translate(${(e.clientX - cx) * 0.15}px, ${(e.clientY - cy) * 0.15}px)`;
    });
  });

  const init = () => { window.addEventListener('mousemove', move); tick(); };
  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   HERO CANVAS — Option C: Sparse node graph, upper-right quadrant
   A minimal Isolation Forest tree / feature-correlation graph.
   ~15% visual weight of hero, never competing with headline.
   ═══════════════════════════════════════════════════════════════ */

class HeroCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 0;
    this.h = 0;
    this.t = 0;
    this.isLow = isLowPower();
    this.raf = null;

    // Sparse node graph — 9-12 nodes, slowly drifting
    this.nodes = [];
    this.edges = [];
    this.nodeCount = this.isLow ? 8 : 12;
  }

  resize() {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.canvas.offsetWidth;
    this.h = this.canvas.offsetHeight;
    this.canvas.width = this.w * pr;
    this.canvas.height = this.h * pr;
    this.ctx.scale(pr, pr);
    this.buildGraph();
  }

  buildGraph() {
    const { w, h } = this;
    // Nodes drift slowly in their quadrant
    this.nodes = Array.from({ length: this.nodeCount }, (_, i) => ({
      // Start positions — spread across the canvas area
      baseX: 0.05 + Math.random() * 0.88,
      baseY: 0.05 + Math.random() * 0.88,
      phase: Math.random() * Math.PI * 2,
      phaseY: Math.random() * Math.PI * 2,
      speed: 0.0008 + Math.random() * 0.0012,
      radius: 2 + Math.random() * 2.5,
      // Node type determines visual weight
      isFeature: i < 4,         // larger "feature" nodes
      alpha: 0.3 + Math.random() * 0.35,
    }));

    // Build edges — connect nearby nodes sparsely
    this.edges = [];
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        const dx = this.nodes[i].baseX - this.nodes[j].baseX;
        const dy = this.nodes[i].baseY - this.nodes[j].baseY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // Only connect nodes that are close enough — keep graph sparse
        if (dist < 0.32 && this.edges.length < this.nodeCount * 1.5) {
          this.edges.push({ from: i, to: j, alpha: 0.08 + Math.random() * 0.1 });
        }
      }
    }
  }

  getNodePos(node, t) {
    const { w, h } = this;
    const driftX = Math.sin(t * node.speed * 0.7 + node.phase) * 0.025;
    const driftY = Math.cos(t * node.speed + node.phaseY) * 0.025;
    return {
      x: (node.baseX + driftX) * w,
      y: (node.baseY + driftY) * h,
    };
  }

  drawFrame() {
    const ctx = this.ctx;
    const { w, h, t } = this;

    ctx.clearRect(0, 0, w, h);

    // Draw edges first
    this.edges.forEach(edge => {
      const pA = this.getNodePos(this.nodes[edge.from], t);
      const pB = this.getNodePos(this.nodes[edge.to], t);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.strokeStyle = `rgba(0, 212, 255, ${edge.alpha})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // Draw nodes
    this.nodes.forEach((node, i) => {
      const pos = this.getNodePos(node, t);
      const pulse = (Math.sin(t * 0.015 + node.phase) * 0.5 + 0.5);

      if (node.isFeature) {
        // Feature nodes — teal, slightly larger
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, node.radius * (1 + pulse * 0.3), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 212, 255, ${node.alpha * (0.7 + pulse * 0.3)})`;
        ctx.fill();
        // Subtle ring
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, node.radius * 2.5 + pulse * 2, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0, 212, 255, ${0.06 + pulse * 0.06})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        // Regular nodes — dimmer
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, node.radius * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 237, 232, ${node.alpha * 0.4})`;
        ctx.fill();
      }
    });
  }

  animate() {
    this.t += prefersReducedMotion ? 0 : 1;
    this.drawFrame();
    this.raf = requestAnimationFrame(this.animate.bind(this));
  }

  init() {
    this.resize();
    window.addEventListener('resize', () => this.resize(), { passive: true });
    this.animate();
  }
}

/* ═══════════════════════════════════════════════════════════════
   PROJECT MINI CANVASES
   (unchanged rendering logic, scaled to new canvas size 400×280)
   ═══════════════════════════════════════════════════════════════ */

class MiniCanvas {
  constructor(canvas, type) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.type = type;
    this.t = 0;
    this.raf = null;
    this.visible = false;

    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = 400 * pr;
    this.canvas.height = 280 * pr;
    this.ctx.scale(pr, pr);
    this.w = 400;
    this.h = 280;
  }

  drawAero() {
    const ctx = this.ctx;
    const { w, h, t } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, w, h);

    // AQI heatmap bands — teal theme
    const bands = [
      { y: 0,   color: 'rgba(0, 212, 255, 0.07)', label: 'GOOD' },
      { y: 56,  color: 'rgba(0, 212, 255, 0.05)', label: 'MODERATE' },
      { y: 112, color: 'rgba(0, 212, 255, 0.03)', label: 'UNHEALTHY' },
      { y: 168, color: 'rgba(139, 92, 246, 0.06)', label: 'HAZARDOUS' },
      { y: 224, color: 'rgba(139, 92, 246, 0.1)',  label: 'CRITICAL' },
    ];
    bands.forEach(b => {
      ctx.fillStyle = b.color;
      ctx.fillRect(0, b.y, w, 56);
      ctx.font = `300 8px 'JetBrains Mono'`;
      ctx.fillStyle = 'rgba(240,237,232,0.2)';
      ctx.fillText(b.label, 8, b.y + 16);
    });

    // LSTM prediction curve
    ctx.beginPath();
    for (let x = 0; x <= w; x++) {
      const nx = x / w;
      const y = 140 + Math.sin(nx * 6 + t * 0.05) * 55 + Math.sin(nx * 14 + t * 0.08) * 26;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Sentiment anomaly markers
    [0.25, 0.6, 0.82].forEach(nx => {
      const x = nx * w;
      const y = 140 + Math.sin(nx * 6 + t * 0.05) * 55 + Math.sin(nx * 14 + t * 0.08) * 26;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(139, 92, 246, 0.9)';
      ctx.fill();
    });
  }

  drawRail() {
    const ctx = this.ctx;
    const { w, h, t } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, w, h);

    // SHAP bar chart — amber theme
    const features = [
      { label: 'route_len',    val: 0.82, color: 'rgba(245,158,11,0.85)' },
      { label: 'time_of_day',  val: 0.68, color: 'rgba(245,158,11,0.65)' },
      { label: 'station_cong', val: 0.55, color: 'rgba(245,158,11,0.45)' },
      { label: 'weather',      val: 0.41, color: 'rgba(245,158,11,0.32)' },
      { label: 'season',       val: 0.28, color: 'rgba(245,158,11,0.22)' },
    ];

    const barH = 30;
    const startY = 24;
    const maxW = w * 0.6;

    features.forEach((f, i) => {
      const y = startY + i * (barH + 10);
      const fillW = f.val * maxW * (1 + Math.sin(t * 0.02 + i) * 0.015);

      ctx.font = `400 9px 'JetBrains Mono'`;
      ctx.fillStyle = 'rgba(240,237,232,0.45)';
      ctx.fillText(f.label, 8, y + 18);

      // Track
      ctx.fillStyle = 'rgba(240,237,232,0.04)';
      ctx.fillRect(100, y, maxW, barH - 6);
      // Fill
      ctx.fillStyle = f.color;
      ctx.fillRect(100, y, fillW, barH - 6);
      // Value
      ctx.fillStyle = 'rgba(240,237,232,0.55)';
      ctx.fillText(f.val.toFixed(2), 100 + fillW + 6, y + 18);
    });

    // SHAP label
    ctx.font = `400 9px 'JetBrains Mono'`;
    ctx.fillStyle = 'rgba(245,158,11,0.6)';
    ctx.fillText('SHAP feature importance', 8, h - 12);
  }

  drawAegis() {
    const ctx = this.ctx;
    const { w, h, t } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, w, h);

    // Transaction scatter — violet-grey theme
    const pts = 90;
    for (let i = 0; i < pts; i++) {
      const seed1 = Math.sin(i * 127.1) * 43758.5453;
      const seed2 = Math.sin(i * 311.7) * 43758.5453;
      const px = (seed1 - Math.floor(seed1)) * w;
      const py = (seed2 - Math.floor(seed2)) * h;
      const isAnomaly = i % 10 === 0;
      const pulse = Math.sin(t * 0.08 + i * 0.5) * 0.5 + 0.5;

      if (isAnomaly) {
        ctx.beginPath();
        ctx.arc(px, py, 4 + pulse * 2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(155, 142, 196, ${0.65 + pulse * 0.35})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 9 + pulse * 5, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(155, 142, 196, ${0.15 + pulse * 0.12})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 237, 232, ${0.08 + (i % 4) * 0.04})`;
        ctx.fill();
      }
    }

    // WebSocket stream line
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const y = h * 0.88 + Math.sin(x * 0.1 + t * 0.12) * 5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(155, 142, 196, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `400 9px 'JetBrains Mono'`;
    ctx.fillStyle = 'rgba(155, 142, 196, 0.6)';
    ctx.fillText(`● ${Math.floor(7 + Math.sin(t * 0.03) * 2)} anomalies/min`, w - 150, h - 12);
  }

  drawFrame() {
    if (!this.visible) return;
    switch (this.type) {
      case 'aero':  this.drawAero();  break;
      case 'rail':  this.drawRail();  break;
      case 'aegis': this.drawAegis(); break;
    }
    this.t += 0.5;
    this.raf = requestAnimationFrame(this.drawFrame.bind(this));
  }

  start() { this.visible = true; this.drawFrame(); }
  stop()  { this.visible = false; cancelAnimationFrame(this.raf); }
}

/* ═══════════════════════════════════════════════════════════════
   STATUS PANEL — Option B hybrid
   Rotating real stats: val_loss, SHAP top feature, anomaly count
   ═══════════════════════════════════════════════════════════════ */

const StatusPanel = (() => {
  const body = $('#statusPanelBody');
  if (!body) return { init: () => {} };

  const stats = [
    { key: 'val_loss',       val: () => (0.089 + Math.random() * 0.006).toFixed(4) },
    { key: 'shap_top_feat',  val: () => ['route_len', 'station_cong', 'time_of_day'][Math.floor(Math.random()*3)] },
    { key: 'anomalies',      val: () => `${Math.floor(6 + Math.random() * 4)}/min` },
    { key: 'epoch',          val: () => `${Math.floor(Math.random()*200)}/200` },
    { key: 'grad_norm',      val: () => (0.3 + Math.random() * 0.15).toFixed(4) },
    { key: 'inference_ms',   val: () => `${(3.8 + Math.random() * 0.8).toFixed(1)}ms` },
  ];

  let idx = 0;
  let lineCount = 0;
  const maxLines = 5;

  const addLine = () => {
    const stat = stats[idx % stats.length];
    idx++;
    const line = document.createElement('span');
    line.className = 'status-line';
    line.innerHTML = `<span class="sl-key">${stat.key}</span><span class="sl-val">${stat.val()}</span>`;
    body.appendChild(line);
    lineCount++;
    if (lineCount > maxLines) {
      const first = body.firstChild;
      if (first) body.removeChild(first);
      lineCount--;
    }
  };

  const init = () => {
    for (let i = 0; i < 3; i++) addLine();
    setInterval(addLine, 2200);
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   SCROLL REVEAL
   ═══════════════════════════════════════════════════════════════ */

const ScrollReveal = (() => {
  const init = () => {
    const options = { root: null, threshold: 0.1, rootMargin: '0px 0px -50px 0px' };

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const delay = parseFloat(el.dataset.delay || '0');
          setTimeout(() => {
            el.classList.add('in-view');
            if (el.classList.contains('dsa-item')) {
              const fill = el.querySelector('.dsa-bar-fill');
              if (fill) fill.style.width = `${fill.dataset.width}%`;
            }
          }, delay * 1000);
          io.unobserve(el);
        }
      });
    }, options);

    $$('.reveal-item').forEach((el, i) => {
      el.style.transitionDelay = `${(i % 4) * 0.07}s`;
      io.observe(el);
    });

    const clipObs = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.classList.add('in-view'); clipObs.unobserve(entry.target); }
      });
    }, { threshold: 0.12 });

    $$('.clip-reveal').forEach(el => clipObs.observe(el));

    // Hero word reveal
    $$('.word-mask span').forEach((span, i) => {
      span.style.transitionDelay = `${0.15 + i * 0.055}s`;
      span.style.transition = 'transform 0.85s cubic-bezier(0.76, 0, 0.24, 1)';
    });
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   HERO WORD REVEAL
   ═══════════════════════════════════════════════════════════════ */

const revealHeroWords = () => {
  $$('.word-mask span').forEach(span => { span.style.transform = 'translateY(0)'; });
  $$('.hero-eyebrow, .hero-sub, .hero-actions').forEach(el => el.classList.add('in-view'));
};

/* ═══════════════════════════════════════════════════════════════
   NAV
   ═══════════════════════════════════════════════════════════════ */

const Nav = (() => {
  const nav = $('#main-nav');
  const hamburger = $('#navHamburger');
  const menu = $('#mobileMenu');
  let menuOpen = false;

  const handleScroll = () => {
    if (nav) {
      if (window.scrollY > 60) nav.classList.add('scrolled');
      else nav.classList.remove('scrolled');
    }
  };

  const toggleMenu = () => {
    menuOpen = !menuOpen;
    if (hamburger) { hamburger.classList.toggle('active', menuOpen); hamburger.setAttribute('aria-expanded', menuOpen.toString()); }
    if (menu) { menu.classList.toggle('open', menuOpen); menu.setAttribute('aria-hidden', (!menuOpen).toString()); }
    document.body.style.overflow = menuOpen ? 'hidden' : '';
  };

  const init = () => {
    window.addEventListener('scroll', handleScroll, { passive: true });
    if (hamburger) hamburger.addEventListener('click', toggleMenu);
    $$('.mobile-nav-link').forEach(link => {
      link.addEventListener('click', () => { if (menuOpen) toggleMenu(); });
    });
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   3D TILT — removed from project rows (now zigzag editorial)
   keeping as optional for stat panels etc.
   ═══════════════════════════════════════════════════════════════ */

const Tilt = (() => {
  if (prefersReducedMotion || isLowPower()) return { init: () => {} };

  const init = () => {
    $$('[data-tilt]').forEach(el => {
      el.addEventListener('mousemove', (e) => {
        const rect = el.getBoundingClientRect();
        const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        el.style.transform = `perspective(1000px) rotateX(${clamp(dy * -4, -4, 4)}deg) rotateY(${clamp(dx * 4, -4, 4)}deg)`;
        el.style.transition = 'transform 0.1s ease';
      });
      el.addEventListener('mouseleave', () => {
        el.style.transform = '';
        el.style.transition = 'transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)';
      });
    });
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   COUNTERS
   ═══════════════════════════════════════════════════════════════ */

const Counters = (() => {
  const init = () => {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const el = entry.target;
          const target = parseInt(el.dataset.target, 10);
          let start = 0;
          const duration = 1200;
          const startTime = performance.now();
          const tick = (now) => {
            const progress = clamp((now - startTime) / duration, 0, 1);
            el.textContent = Math.round((1 - Math.pow(1 - progress, 3)) * target);
            if (progress < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          io.unobserve(el);
        }
      });
    }, { threshold: 0.5 });

    $$('.counter').forEach(el => io.observe(el));
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   CONTACT SPOTLIGHT (cursor-tracking)
   ═══════════════════════════════════════════════════════════════ */

const ContactSpotlight = (() => {
  if (prefersReducedMotion) return { init: () => {} };

  const init = () => {
    const section = $('#contact');
    const spotlight = $('#contactSpotlight');
    if (!section || !spotlight) return;
    section.addEventListener('mousemove', (e) => {
      const rect = section.getBoundingClientRect();
      spotlight.style.left = `${e.clientX - rect.left}px`;
      spotlight.style.top = `${e.clientY - rect.top}px`;
    });
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   MINI CANVAS OBSERVERS
   ═══════════════════════════════════════════════════════════════ */

const MiniCanvases = (() => {
  const init = () => {
    const configs = [
      { id: 'aeroCanvas', type: 'aero' },
      { id: 'railCanvas', type: 'rail' },
      { id: 'aegisCanvas', type: 'aegis' },
    ];

    const instances = configs.map(({ id, type }) => {
      const canvas = document.getElementById(id);
      if (!canvas) return null;
      return new MiniCanvas(canvas, type);
    }).filter(Boolean);

    if (prefersReducedMotion || isLowPower()) {
      instances.forEach(mc => { mc.t = 30; mc.visible = true; mc.drawFrame(); });
      return;
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const mc = instances.find(m => m.canvas === entry.target);
        if (!mc) return;
        if (entry.isIntersecting) mc.start();
        else mc.stop();
      });
    }, { threshold: 0.1 });

    instances.forEach(mc => io.observe(mc.canvas));
  };

  return { init };
})();

/* ═══════════════════════════════════════════════════════════════
   MAIN INIT
   ═══════════════════════════════════════════════════════════════ */

const onPreloaderDone = () => {
  revealHeroWords();

  // Hero canvas — sparse node graph
  const heroCanvasEl = $('#heroCanvas');
  if (heroCanvasEl && !prefersReducedMotion && !isLowPower()) {
    const heroCanvas = new HeroCanvas(heroCanvasEl);
    heroCanvas.init();
  }

  ScrollReveal.init();
  StatusPanel.init();
  MiniCanvases.init();
  Tilt.init();
  Counters.init();
  ContactSpotlight.init();
};

window.addEventListener('DOMContentLoaded', () => {
  document.body.classList.remove('no-js');
  Nav.init();
  Cursor.init();
  Preloader.init();

  if (document.readyState === 'complete') {
    Preloader.hide();
  } else {
    window.addEventListener('load', () => {
      setTimeout(() => Preloader.hide(), 600);
    });
  }
});
