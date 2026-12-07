// A small live Vibe Check on the page: its aura, the slow river of a mood's colors with soft
// lights drifting through it, seen behind a pane of frosted glass. The light gathers where the
// pointer is; a click or tap picks the next mood, and its colors wash in with a small flash.
// Ported from the app's LivingAura: the same twelve mood palettes, eased through OKLab so a
// change of feeling never cuts. Draws only while on screen, at most 30 frames a second; holds
// still when the reader asks for reduced motion, or presses Pause.
(() => {
  const canvas = document.getElementById("aura-demo");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const hold = document.querySelector("[data-aura-hold]");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  // The aura is drawn small and scaled up, which is both soft and cheap; the glass shows an
  // even smaller copy, so what sits behind it reads as frosted.
  const field = document.createElement("canvas"), fctx = field.getContext("2d");
  const frost = document.createElement("canvas"), gctx = frost.getContext("2d");

  const MOODS = [
    ["Fired up", [0xF97316, 0xEF4444, 0xFB923C, 0xBE123C], 0.85, 1.05],
    ["Happy", [0xF59E0B, 0xF97316, 0xEAB308, 0xEA580C], 0.6, 1.05],
    ["Focused", [0x2563EB, 0x06B6D4, 0x1D4ED8, 0x0EA5E9], 0.22, 1],
    ["Chill", [0x10B981, 0x14B8A6, 0x047857, 0x0891B2], 0.28, 1],
    ["Creative", [0xA855F7, 0xEC4899, 0x7C3AED, 0xDB2777], 0.6, 1],
    ["Tired", [0x7C3AED, 0x6366F1, 0x4C1D95, 0x818CF8], 0.16, 0.85],
    ["Frazzled", [0xF43F5E, 0xFB7185, 0xBE123C, 0xF97316], 0.95, 1],
    ["Low", [0x475569, 0x3B82F6, 0x1E3A8A, 0x64748B], 0.14, 0.82],
    ["Grateful", [0xEC4899, 0xF59E0B, 0xBE185D, 0xFB7185], 0.35, 1.04],
    ["Bored", [0x65A30D, 0x78716C, 0x4D7C0F, 0x57534E], 0.12, 0.86],
    ["Restless", [0xF59E0B, 0x8B5CF6, 0xD97706, 0x6D28D9], 0.8, 1],
    ["Grumpy", [0xB91C1C, 0x7F1D1D, 0xDC2626, 0x9A3412], 0.45, 0.9],
  ].map(([name, palette, energy, brightness]) => ({ name, palette, energy, brightness }));
  // Before anything is picked: indigo, violet, sky and rose.
  const DAWN = { name: "How's the vibe?", palette: [0x4F46E5, 0x7C3AED, 0x0EA5E9, 0xDB2777], energy: 0.32, brightness: 1 };

  // sRGB hex <-> OKLab.
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  function lab(hex) {
    const r = lin(((hex >> 16) & 255) / 255), g = lin(((hex >> 8) & 255) / 255), b = lin((hex & 255) / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function rgb([L, A, B], k = 1) {
    L *= k; A *= k; B *= k; // k < 1 mixes toward black
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const ch = (v) => Math.round(255 * Math.min(1, Math.max(0, enc(Math.max(0, v)))));
    return [ch(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), ch(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), ch(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  }
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

  // State, all easing on one clock so nothing jumps.
  let mood = DAWN, index = -1;
  let colors = mood.palette.map(lab), target = colors.map((c) => c.slice());
  let brightness = 1, speed = 0, phase = 0, clock = 0, kick = -10, shown = 0;
  const glow = { x: 0, y: 0, tx: 0, ty: 0, light: 0, on: false };
  let w = 0, h = 0, dpr = 1, fw = 0, fh = 0;
  let visible = true, paused = still.matches, frame = 0, last = 0, idle = 0;
  const speedOf = (energy) => 0.06 + 0.32 * energy;
  speed = speedOf(mood.energy);

  function pick(next, instantly) {
    index = next;
    mood = MOODS[index];
    target = mood.palette.map(lab);
    if (instantly) { colors = target.map((c) => c.slice()); brightness = mood.brightness; speed = speedOf(mood.energy); }
    kick = clock; shown = performance.now(); idle = 0;
  }

  // Fine grain over everything, like the texture of the glass.
  const grain = (() => {
    const side = 128, g = document.createElement("canvas");
    g.width = g.height = side;
    const gc = g.getContext("2d"), img = gc.createImageData(side, side);
    let seed = 0x9e3779b9;
    for (let i = 0; i < side * side; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = seed >>> 24;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    gc.putImageData(img, 0, 0);
    return ctx.createPattern(g, "repeat");
  })();

  function blob(c, x, y, r, stops) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function level() {
    const t = clock;
    let motion = 0.96 + 0.04 * Math.sin(t * 0.7);
    if (mood.name === "Fired up" || mood.name === "Frazzled") motion = 0.96 + 0.045 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1);
    if (mood.name === "Bored") motion = 0.9 + 0.04 * Math.sin(t * 0.4);
    // The little flash when you pick: swells in over a moment, then settles.
    const since = t - kick, rise = 0.22;
    const swell = since <= 0 ? 0 : since < rise ? ((x) => x * x * (3 - 2 * x))(since / rise) : Math.exp(-(since - rise) * 2.6);
    return (motion + 0.2 * swell) * brightness;
  }

  // The aura itself, in CSS pixels, onto the small field canvas.
  function paintField() {
    const t = phase, lv = level(), span = Math.min(w, h * 1.5);
    const c = fctx;
    c.setTransform(fw / w, 0, 0, fh / h, 0, 0);
    c.globalCompositeOperation = "source-over";
    const dark = colors.map((x) => rgb(x, 0.65));
    const middle = rgb(colors[0].map((v, i) => (v + colors[2][i]) / 2), 0.8);
    // A deep, slow river of the palette (the app's 3 x 3 mesh gradient, as overlapping pools).
    c.fillStyle = css(dark[0]);
    c.fillRect(0, 0, w, h);
    const a = Math.sin(t * 1.1) * 0.16, b = Math.cos(t * 0.9) * 0.16, cc = Math.sin(t * 0.7 + 1.3) * 0.1;
    const R = Math.hypot(w, h) * 0.42;
    [[1, 0, dark[2]], [0, 1, dark[2]], [0.5 + cc, 0, dark[1]], [0, 0.5 + b * 0.6, dark[3]], [1, 0.5 - a * 0.6, dark[1]], [0.5 - cc, 1, dark[3]], [0.5 + a, 0.5 + b, middle]]
      .forEach(([x, y, col]) => blob(c, x * w, y * h, R, [[0, css(col)], [1, css(col, 0)]]));
    // Soft lights drifting through it: the soul.
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 5; i++) {
      const x = w * (0.5 + 0.34 * Math.sin(t * (0.9 + 0.23 * i) + i * 1.7));
      const y = h * (0.5 + 0.3 * Math.cos(t * (0.7 + 0.19 * i) + i * 2.3));
      const r = span * (0.3 + 0.1 * Math.sin(t * 1.3 + i)) * (0.75 + 0.35 * Math.min(lv, 1.4));
      const col = rgb(colors[i % 4]);
      blob(c, x, y, r, [[0, css(col, 0.95)], [0.5, css(col, 0.35)], [1, css(col, 0)]]);
    }
    // Light held up behind the glass where the pointer is.
    if (glow.light > 0.004) blob(c, glow.x, glow.y, span * 0.34, [[0, `rgba(255,255,255,${0.3 * glow.light})`], [1, "rgba(255,255,255,0)"]]);
    // Depth: the glow sits in the middle and the edges fall away.
    c.globalCompositeOperation = "source-over";
    const v = c.createRadialGradient(w / 2, h / 2, span * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)");
    c.fillStyle = v; c.fillRect(0, 0, w, h);
    // Dimmer as a mood fades, brighter as it swells.
    if (lv < 1) { c.fillStyle = `rgba(0,0,0,${(1 - lv) * 0.8})`; c.fillRect(0, 0, w, h); }
    if (lv > 1) { c.globalCompositeOperation = "lighter"; c.fillStyle = `rgba(255,255,255,${(lv - 1) * 0.22})`; c.fillRect(0, 0, w, h); }
    c.globalCompositeOperation = "source-over";
  }

  function rounded(c, x, y, rw, rh, r) {
    c.beginPath();
    if (c.roundRect) { c.roundRect(x, y, rw, rh, r); return; }
    c.moveTo(x + r, y); c.arcTo(x + rw, y, x + rw, y + rh, r); c.arcTo(x + rw, y + rh, x, y + rh, r);
    c.arcTo(x, y + rh, x, y, r); c.arcTo(x, y, x + rw, y, r); c.closePath();
  }

  function draw() {
    if (!w || !h) return;
    paintField();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(field, 0, 0, w, h);
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = grain; ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // The glass: a pane floating in the light, frosted, with a bright rim.
    const pw = Math.min(w * 0.66, 420), ph = Math.min(h * 0.62, pw * 0.64);
    const px = (w - pw) / 2, py = (h - ph) / 2, pr = Math.min(28, ph * 0.18);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12;
    rounded(ctx, px, py, pw, ph, pr); ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.fill();
    ctx.restore();
    ctx.save();
    rounded(ctx, px, py, pw, ph, pr); ctx.clip();
    gctx.drawImage(field, 0, 0, frost.width, frost.height);
    ctx.drawImage(frost, 0, 0, w, h);
    // A little smoke in the glass, so white words read over the brightest light.
    ctx.fillStyle = "rgba(12,10,24,0.24)"; ctx.fillRect(px, py, pw, ph);
    const sheen = ctx.createLinearGradient(0, py, 0, py + ph);
    sheen.addColorStop(0, "rgba(255,255,255,0.16)"); sheen.addColorStop(0.45, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen; ctx.fillRect(px, py, pw, ph);
    ctx.restore();
    const rim = ctx.createLinearGradient(px, py, px + pw, py + ph);
    rim.addColorStop(0, "rgba(255,255,255,0.6)"); rim.addColorStop(0.5, "rgba(255,255,255,0.14)"); rim.addColorStop(1, "rgba(255,255,255,0.3)");
    rounded(ctx, px + 0.5, py + 0.5, pw - 1, ph - 1, pr); ctx.strokeStyle = rim; ctx.lineWidth = 1; ctx.stroke();

    // On the glass: the question, the mood, and where it sits among the twelve.
    const face = "ui-rounded, 'SF Pro Rounded', system-ui, -apple-system, 'Segoe UI', sans-serif";
    const fade = paused ? 1 : Math.min(1, (performance.now() - shown) / 350);
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 12;
    const cx = w / 2;
    let big = Math.min(ph * 0.27, pw * 0.2);
    ctx.font = `700 ${big}px ${face}`;
    const fit = (text) => { while (big > 12 && ctx.measureText(text).width > pw * 0.82) { big -= 1; ctx.font = `700 ${big}px ${face}`; } };
    if (index < 0) {
      big *= 0.72; ctx.font = `700 ${big}px ${face}`; fit(mood.name);
      ctx.fillStyle = `rgba(255,255,255,${0.96 * fade})`;
      ctx.fillText(mood.name, cx, py + ph * 0.44);
    } else {
      fit(mood.name);
      const small = Math.max(11, big * 0.36);
      ctx.font = `600 ${small}px ${face}`;
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.fillText(DAWN.name, cx, py + ph * 0.24);
      ctx.font = `700 ${big}px ${face}`;
      ctx.fillStyle = `rgba(255,255,255,${0.97 * fade})`;
      ctx.fillText(mood.name, cx, py + ph * 0.5);
    }
    ctx.shadowBlur = 0;
    const dot = Math.max(2, Math.min(4, ph * 0.022)), gap = dot * 3.4, row = py + ph * 0.78;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.arc(cx + (i - 5.5) * gap, row, dot, 0, Math.PI * 2);
      ctx.fillStyle = i === index ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.32)";
      ctx.fill();
    }
    ctx.restore();
  }

  function step(dt) {
    clock += dt;
    idle += dt;
    // Left alone for a while, it moves on to another mood by itself.
    if (idle > (index < 0 ? 4 : 7) && !glow.on) pick((index + 1) % 12, false);
    const k = ease(5, dt);
    colors = colors.map((c, i) => c.map((v, j) => v + (target[i][j] - v) * k));
    brightness += (mood.brightness - brightness) * ease(4, dt);
    speed += (speedOf(mood.energy) - speed) * ease(2.6, dt);
    phase += speed * dt;
    glow.x += (glow.tx - glow.x) * ease(11, dt);
    glow.y += (glow.ty - glow.y) * ease(11, dt);
    glow.light += ((glow.on ? 1 : 0) - glow.light) * ease(6, dt);
  }

  function loop(now) {
    frame = 0;
    if (!running()) return;
    frame = requestAnimationFrame(loop);
    if (now - last < 32) return; // about 30 frames a second, like the app
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 30;
    last = now;
    step(dt);
    draw();
  }
  const running = () => visible && !paused;
  function start() { if (!frame && running()) { last = 0; frame = requestAnimationFrame(loop); } }

  function layout() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = r.width; h = r.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    fw = Math.max(16, Math.round(w / 4)); fh = Math.max(16, Math.round(h / 4));
    field.width = fw; field.height = fh;
    frost.width = Math.max(4, Math.round(fw / 5)); frost.height = Math.max(4, Math.round(fh / 5));
    if (!glow.on) { glow.x = glow.tx = w / 2; glow.y = glow.ty = h / 2; }
    draw();
  }

  const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener("pointermove", (e) => {
    const p = toLocal(e);
    // Back after the glow has faded: start where the pointer is, not where it left.
    if (!glow.on && glow.light < 0.03) { glow.x = p.x; glow.y = p.y; }
    glow.tx = p.x; glow.ty = p.y; glow.on = true; idle = 0;
  });
  canvas.addEventListener("pointerleave", () => { glow.on = false; });
  canvas.addEventListener("pointercancel", () => { glow.on = false; });
  canvas.addEventListener("pointerdown", (e) => {
    const p = toLocal(e);
    glow.tx = p.x; glow.ty = p.y;
    // A tap lights the glass where the finger is, for as long as it rests there.
    if (e.pointerType !== "mouse") { glow.x = p.x; glow.y = p.y; glow.on = true; }
    pick((index + 1) % 12, paused);
    if (paused) draw();
  });
  canvas.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") glow.on = false; });

  function setPaused(value) {
    paused = value;
    if (hold) hold.textContent = paused ? "Play" : "Pause";
    if (paused) { if (frame) cancelAnimationFrame(frame); frame = 0; draw(); } else start();
  }
  if (hold) {
    hold.hidden = false;
    hold.addEventListener("click", () => setPaused(!paused));
  }

  new IntersectionObserver(([en]) => { visible = en.isIntersecting; start(); }).observe(canvas);
  new ResizeObserver(layout).observe(canvas);
  still.addEventListener("change", () => setPaused(still.matches));
  layout();
  setPaused(paused);
})();
