/* The hero's ASCII field: noise sampled per 8 by 16 cell into a character ramp.
 * Loose on the left, it settles into ruled lanes that run into the capture.
 * It drifts for under five seconds on load, then moves only with the pointer.
 * Under reduced motion it is one still; without script the hero keeps a dot grid. */
(() => {
  const canvas = document.querySelector('[data-field]');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const CELL_W = 8, CELL_H = 16, FRAME = 1000 / 30, SETTLE = 4500, LENS = 88;
  const RAMP = ' .:-=+*#%@';
  const hero = canvas.parentElement;
  const text = hero.querySelector('.hero__text');
  const capture = hero.querySelector('.capture');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const css = getComputedStyle(document.documentElement);
  const tints = ['--color-glyph-1', '--color-glyph-2', '--color-glyph-3', '--color-glyph-4', '--color-accent-deep']
    .map((name) => css.getPropertyValue(name).trim());

  let cols = 0, rows = 0, calm, edge = 1, time = 12, energy = 1, drift = SETTLE;
  let last = 0, frame = 0, visible = true;
  const pointer = { x: -1e4, y: -1e4 };

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
    const top = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u;
    const low = hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u;
    return top * (1 - v) + low * v;
  };

  /* How much of the field a cell may show: none behind the text, all of it clear of the text */
  function measure() {
    const box = hero.getBoundingClientRect(), t = text.getBoundingClientRect(), c = capture.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = `500 ${CELL_W / 0.6}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    cols = Math.ceil(box.width / CELL_W);
    rows = Math.ceil(box.height / CELL_H);
    edge = Math.max(1, (c.left > t.right ? c.left - box.left : box.width) / CELL_W);
    calm = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const px = (x + 0.5) * CELL_W + box.left, py = (y + 0.5) * CELL_H + box.top;
      const dx = Math.max(t.left - px, 0, px - t.right), dy = Math.max(t.top - py, 0, py - t.bottom);
      /* the caption sits on the paper too */
      const under = py > c.top && py < c.bottom + CELL_H && px > c.left - CELL_H;
      calm[y * cols + x] = under ? 0 : smooth((Math.hypot(dx, dy * 1.4) - 20) / 120);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < rows; y++) {
      const lines = tints.map(() => '');
      const lane = y % 4 === 1 ? 1 : 0;
      for (let x = 0; x < cols; x++) {
        const order = smooth((x / edge - 0.45) / 0.55);
        const loose = noise(x * 0.045 - time * 0.22, y * 0.16 + time * 0.05) * 0.72 + noise(x * 0.13 - time * 0.4, y * 0.37) * 0.28;
        const ruled = lane * (0.35 + 0.5 * noise(x * 0.06 - time * 0.9, y * 7.3));
        let v = (clamp((loose - 0.46) * 2.6) * (1 - order) + ruled * order) * calm[y * cols + x];
        const d = Math.hypot((x + 0.5) * CELL_W - pointer.x, (y + 0.5) * CELL_H - pointer.y);
        if (d < LENS) v = clamp(v + 0.35 * (1 - d / LENS) * calm[y * cols + x]);
        const step = Math.min(RAMP.length - 1, Math.floor(v * RAMP.length));
        const tint = step ? Math.min(tints.length - 1, Math.floor((step - 1) / 2)) : -1;
        for (let i = 0; i < lines.length; i++) lines[i] += i === tint ? RAMP[step] : ' ';
      }
      lines.forEach((line, i) => {
        if (!line.trim()) return;
        ctx.fillStyle = tints[i];
        ctx.fillText(line, 0, (y + 0.5) * CELL_H);
      });
    }
    canvas.classList.add('is-drawn');
  }

  function tick(now) {
    frame = 0;
    const gap = now - last;
    if (gap >= FRAME - 2) {
      const dt = Math.min(gap, 100);
      last = now;
      drift = Math.max(0, drift - dt);
      energy = smooth(drift / 1500);
      time += (dt / 1000) * energy;
      draw();
    }
    if (drift > 0) play();
  }
  function play() {
    if (!frame && visible && drift > 0 && !still.matches) frame = requestAnimationFrame(tick);
  }
  function reset() {
    if (!canvas.offsetWidth) { visible = false; return; } /* hidden on small screens */
    visible = true; measure(); draw(); play();
  }

  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || still.matches) return;
    const box = hero.getBoundingClientRect();
    pointer.x = e.clientX - box.left;
    pointer.y = e.clientY - box.top;
    drift = Math.max(drift, 1500);
    play();
  });
  hero.addEventListener('pointerleave', () => { pointer.x = pointer.y = -1e4; drift = Math.max(drift, 300); play(); });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && canvas.offsetWidth > 0;
    if (visible) play(); else { cancelAnimationFrame(frame); frame = 0; }
  }).observe(hero);
  new ResizeObserver(reset).observe(hero);
  still.addEventListener('change', reset);
  document.fonts.load('500 13px "JetBrains Mono"').then(() => document.fonts.ready).then(reset, reset);
})();
