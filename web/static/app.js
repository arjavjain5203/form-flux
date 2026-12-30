/* FORM//FLUX Interactive Web Studio */
(() => {
  "use strict";

  const state = {
    episodes: [],
    themes: [],
    ramps: [],
    engineAvailable: false,
    episode: "rose",
    theme: "rose",
    ramp: "standard",
    customRamp: "",
    speed: 1.0,
    density: 1.0,
    message: "",
    sender: "",
    imageId: null,
    imageUrl: null,
    imageLum: null,
    imageCols: 0,
    imageRows: 0,
    playing: true,
    t: 0,
    duration: 15,
    yaw: 0,
    pitch: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastTs: 0,
    showingMp4: false,
    recorder: null,
    recordedChunks: [],
    pollTimer: null,
    giftMode: false,
  };

  const $ = (id) => document.getElementById(id);
  const canvas = $("ascii-canvas");
  const ctx = canvas.getContext("2d");

  const CODE_LINES = [
    "def grow_petals(bloom, t):",
    "  angle = i * 2.399963",
    "  lift = smooth(0, 1, k)",
    "  N = unit(cross(du, dv))",
    "  lit = max(dot(N, L), 0)",
    "  return rotate(p, 'y', a)",
    "def animate(t, gain):",
    "  rim = pow(1.0 - facing, 2.5)",
    "  wave = sin(t * 1.4 + u)",
    "  ch = ramp[clamp(step)]",
  ];

  function currentTheme() {
    return state.themes.find((t) => t.id === state.theme) || {
      id: "rose",
      name: "Crimson Rose",
      shade: "#240810",
      mid: "#d93b68",
      pale: "#ffd1e0",
      bg: "#0b0508",
    };
  }

  function currentRampChars() {
    if (state.customRamp.trim().length >= 2) {
      return state.customRamp;
    }
    const found = state.ramps.find((r) => r.id === state.ramp);
    return found ? found.chars : ".:=+*#%@";
  }

  function currentEpisodeMeta() {
    return state.episodes.find((e) => e.id === state.episode) || {
      id: state.episode,
      title: state.episode,
      code: "OBJECT_01",
      duration: 15,
      mode: "Self-typing",
    };
  }

  function applyAccent() {
    const theme = currentTheme();
    document.documentElement.style.setProperty("--accent", theme.mid);
    document.documentElement.style.setProperty("--accent-soft", hexToRgba(theme.mid, 0.18));
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function hexToRgba(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function mixRgb(a, b, k) {
    const t = Math.max(0, Math.min(1, k));
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  }

  function colorForLit(lit, shadeRgb, midRgb, paleRgb) {
    const c = lit < 0.55
      ? mixRgb(shadeRgb, midRgb, lit / 0.55)
      : mixRgb(midRgb, paleRgb, (lit - 0.55) / 0.45);
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function charForLit(lit, ramp) {
    const idx = Math.floor(Math.max(0, Math.min(0.999, lit)) * ramp.length);
    return ramp[idx] || "@";
  }

  function updateHud() {
    const meta = currentEpisodeMeta();
    state.duration = meta.duration || 15;
    $("hud-code").textContent = meta.code;
    $("hud-mode").textContent = meta.mode;

    const msg = state.message.trim();
    const sender = state.sender.trim();
    const overlay = $("dedication-overlay");
    if (msg || sender) {
      overlay.classList.remove("hidden");
      $("dedication-text").textContent = msg;
      $("dedication-from").textContent = sender ? `— ${sender}` : "";
    } else {
      overlay.classList.add("hidden");
    }

    $("custom-upload-card").classList.toggle("hidden", state.episode !== "custom");
  }

  function renderEpisodeGrid() {
    const grid = $("episode-grid");
    grid.innerHTML = "";
    state.episodes.forEach((ep) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ep-card" + (ep.id === state.episode ? " active" : "");
      btn.innerHTML = `
        <span class="ep-code">${ep.code}</span>
        <span class="ep-title">${ep.title}</span>
        <span class="ep-meta">${ep.duration}s · ${ep.mode}</span>
      `;
      btn.addEventListener("click", () => {
        state.episode = ep.id;
        state.t = 0;
        if (ep.defaultTheme && !state.giftMode) state.theme = ep.defaultTheme;
        if (ep.defaultRamp && !state.giftMode) {
          state.ramp = ep.defaultRamp;
          state.customRamp = "";
          $("ramp-select").value = state.ramp;
          $("ramp-custom").value = "";
        }
        showLiveCanvas();
        applyAccent();
        renderEpisodeGrid();
        renderThemeSwatches();
        updateHud();
      });
      grid.appendChild(btn);
    });
  }

  function renderThemeSwatches() {
    const wrap = $("theme-swatches");
    wrap.innerHTML = "";
    state.themes.forEach((th) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swatch" + (th.id === state.theme ? " active" : "");
      btn.innerHTML = `<span class="swatch-dot" style="background:${th.mid}"></span>${th.name}`;
      btn.addEventListener("click", () => {
        state.theme = th.id;
        applyAccent();
        renderThemeSwatches();
      });
      wrap.appendChild(btn);
    });
  }

  function renderRampOptions() {
    const select = $("ramp-select");
    select.innerHTML = "";
    state.ramps.forEach((r) => {
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = `${r.name}  (${r.chars})`;
      select.appendChild(opt);
    });
    select.value = state.ramp;
  }

  function showLiveCanvas() {
    state.showingMp4 = false;
    $("mp4-player").classList.add("hidden");
    $("mp4-player").pause();
    canvas.classList.remove("hidden");
    $("btn-toggle-source").textContent = "Show MP4";
  }

  function showMp4(url) {
    state.showingMp4 = true;
    const player = $("mp4-player");
    player.src = url;
    player.classList.remove("hidden");
    canvas.classList.add("hidden");
    player.play().catch(() => {});
    $("btn-toggle-source").classList.remove("hidden");
    $("btn-toggle-source").textContent = "Live Preview";
  }

  /* ---- Image loading for live custom 3D ASCII relief ---- */
  function sampleImageToLuminance(imgEl) {
    const cols = 68;
    const aspect = imgEl.naturalHeight / Math.max(imgEl.naturalWidth, 1);
    const rows = Math.max(36, Math.min(96, Math.round(cols * aspect)));
    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const octx = off.getContext("2d");
    octx.drawImage(imgEl, 0, 0, cols, rows);
    const data = octx.getImageData(0, 0, cols, rows).data;
    const lum = new Float32Array(cols * rows);
    let min = 1, max = 0;
    for (let i = 0; i < cols * rows; i++) {
      const r = data[i * 4] / 255;
      const g = data[i * 4 + 1] / 255;
      const b = data[i * 4 + 2] / 255;
      const v = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lum[i] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = Math.max(max - min, 0.001);
    for (let i = 0; i < lum.length; i++) {
      lum[i] = Math.max(0, Math.min(1, (lum[i] - min) / span));
    }
    state.imageLum = lum;
    state.imageCols = cols;
    state.imageRows = rows;
  }

  function loadImageFromUrl(url, label = "Shared image") {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      sampleImageToLuminance(img);
      $("dropzone-empty").classList.add("hidden");
      $("dropzone-preview").classList.remove("hidden");
      $("upload-thumb").src = url;
      $("upload-name").textContent = label;
      $("upload-status").textContent = "Animated in 3D ASCII";
    };
    img.src = url;
  }

  async function handleFileUpload(file) {
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    loadImageFromUrl(localUrl, file.name);
    $("upload-status").textContent = "Uploading for MP4 export…";
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");
      state.imageId = data.image_id;
      state.imageUrl = data.url;
      $("upload-status").textContent = "Uploaded · ready for share & MP4";
    } catch (err) {
      $("upload-status").textContent = `Live preview ready (${err.message})`;
    }
  }

  /* ---- 3D Projection Helper ---- */
  function project(x, y, z, yaw, pitch, scale, w, h) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cx - z1 * sx;
    const z2 = y * sx + z1 * cx;
    const dist = 4.2;
    const persp = dist / Math.max(0.6, dist - z2);
    return [w * 0.5 + x1 * scale * persp, h * 0.48 - y2 * scale * persp, z2, persp];
  }

  /* ---- Procedural ASCII Renderers for Each Episode ---- */
  function drawFrame(t) {
    const w = canvas.width;
    const h = canvas.height;
    const theme = currentTheme();
    const ramp = currentRampChars();
    const shadeRgb = hexToRgb(theme.shade);
    const midRgb = hexToRgb(theme.mid);
    const paleRgb = hexToRgb(theme.pale);

    // Background radial glow
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.48, h * 0.62);
    grad.addColorStop(0, hexToRgba(theme.mid, 0.16));
    grad.addColorStop(0.55, theme.bg);
    grad.addColorStop(1, "#030305");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle background code stream on self-typing episodes
    if (["rose", "butterfly", "watch"].includes(state.episode)) {
      ctx.font = `10px ${getComputedStyle(document.documentElement).getPropertyValue("--mono")}`;
      ctx.fillStyle = hexToRgba(theme.pale, 0.08);
      for (let i = 0; i < 16; i++) {
        const line = CODE_LINES[(i + Math.floor(t * 2)) % CODE_LINES.length];
        ctx.fillText(line, 24, 92 + i * 54);
      }
    }

    const yaw = state.yaw + Math.sin(t * 0.45) * 0.32;
    const pitch = state.pitch + Math.cos(t * 0.33) * 0.14;
    const pts = [];
    const density = state.density;
    const fontSize = Math.max(8, Math.round(13 / Math.sqrt(density)));

    if (state.episode === "rose") {
      const n = Math.round(780 * density);
      const bloom = 0.25 + 0.75 * Math.min(1, t / 5.5);
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const a = i * 2.3999632 + t * 0.22;
        const r = Math.sqrt(k) * 0.92 * (0.35 + 0.65 * bloom);
        const cup = Math.sin(k * Math.PI * 0.85) * 0.36;
        const petal = 0.18 * Math.sin(a * 5 + k * 9) * k;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = 0.32 + cup + petal - k * 0.38;
        const lit = Math.min(1, Math.max(0.1, 0.35 + 0.65 * (1 - k * 0.55) + 0.2 * Math.sin(a + t)));
        const [px, py, pz, ps] = project(x, y, z, yaw, pitch - 0.52, 230, w, h);
        pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
      // Stem
      const stemN = Math.round(120 * density);
      for (let i = 0; i < stemN; i++) {
        const k = i / stemN;
        const x = Math.sin(k * 2.8) * 0.12;
        const y = 0.05 - k * 1.45;
        const z = Math.cos(k * 2.0) * 0.05;
        const [px, py, pz, ps] = project(x, y, z, yaw, pitch - 0.25, 230, w, h);
        pts.push([pz, px, py, "|", colorForLit(0.32 + 0.3 * (1 - k), shadeRgb, midRgb, paleRgb), fontSize * ps * 0.95]);
      }
    } else if (state.episode === "butterfly") {
      const flap = Math.sin(t * 4.2) * 0.88;
      const n = Math.round(920 * density);
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const u = Math.random() * Math.PI;
        const r = Math.sin(u) * (0.65 + 0.45 * Math.sin(u * 2));
        const rad = ((i % 46) / 46) * 0.95;
        const bx = Math.sin(u) * rad * (1 + 0.35 * Math.sin(u * 3));
        const by = Math.cos(u) * rad * 0.92;
        const wingAngle = flap * side;
        const x = side * bx * Math.cos(wingAngle);
        const z = bx * Math.sin(wingAngle);
        const y = by + Math.sin(t * 1.6) * 0.12;
        const lit = Math.min(1, 0.28 + 0.65 * Math.abs(Math.sin(rad * 4 + u)) + 0.15 * Math.cos(t * 3));
        const [px, py, pz, ps] = project(x, y, z, yaw, pitch - 0.2, 235, w, h);
        pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
    } else if (state.episode === "watch") {
      const gears = [
        { cx: 0, cy: 0.15, r: 0.85, teeth: 24, speed: 0.25 },
        { cx: -0.28, cy: -0.22, r: 0.36, teeth: 14, speed: -0.9 },
        { cx: 0.26, cy: -0.05, r: 0.28, teeth: 12, speed: 1.4 },
        { cx: 0, cy: 0.45, r: 0.22, teeth: 10, speed: -2.0 },
      ];
      gears.forEach((g, gi) => {
        const count = Math.round((gi === 0 ? 340 : 170) * density);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + t * g.speed;
          const tooth = Math.sin(a * g.teeth) > 0.35 ? 0.06 : 0;
          const rad = g.r + tooth;
          const x = g.cx + Math.cos(a) * rad;
          const y = g.cy + Math.sin(a) * rad;
          const z = (gi - 1.5) * 0.08;
          const lit = 0.45 + 0.5 * Math.cos(a - t);
          const [px, py, pz, ps] = project(x, y, z, yaw * 0.7, pitch * 0.7, 250, w, h);
          pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
        }
      });
      // Watch hands
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const ang = hIdx === 0 ? -t * 0.5 : -t * 2.2;
        const len = hIdx === 0 ? 0.48 : 0.7;
        for (let i = 0; i < 24; i++) {
          const k = i / 24;
          const [px, py, pz, ps] = project(Math.sin(ang) * len * k, 0.15 + Math.cos(ang) * len * k, 0.22, yaw * 0.7, pitch * 0.7, 250, w, h);
          pts.push([pz, px, py, "@", theme.pale, fontSize * ps]);
        }
      }
    } else if (state.episode === "cherry") {
      // Night stars
      for (let i = 0; i < 55; i++) {
        const sx = ((i * 97) % w);
        const sy = ((i * 53) % (h * 0.65));
        const twinkle = 0.25 + 0.65 * Math.abs(Math.sin(t * 1.4 + i));
        ctx.fillStyle = hexToRgba(theme.pale, twinkle * 0.45);
        ctx.font = `10px monospace`;
        ctx.fillText(i % 3 === 0 ? "*" : ".", sx, sy);
      }
      // Trunk
      for (let i = 0; i < Math.round(130 * density); i++) {
        const k = i / (130 * density);
        const x = Math.sin(k * 2.2) * 0.15;
        const y = -1.25 + k * 1.15;
        const z = 0;
        const [px, py, pz, ps] = project(x, y, z, yaw * 0.4, pitch * 0.4, 240, w, h);
        pts.push([pz, px, py, "#", colorForLit(0.28 + 0.25 * k, shadeRgb, midRgb, paleRgb), fontSize * ps * 1.1]);
      }
      // Blossom canopy
      const canopyN = Math.round(680 * density);
      for (let i = 0; i < canopyN; i++) {
        const a = i * 2.39996;
        const r = Math.sqrt(i / canopyN);
        const x = Math.cos(a) * r * 1.05 + Math.sin(t * 0.9 + i * 0.1) * 0.03;
        const z = Math.sin(a) * r * 0.72;
        const y = 0.35 + Math.sin(r * Math.PI) * 0.55 - r * 0.15;
        const lit = 0.4 + 0.6 * (1 - r * 0.4) * (0.7 + 0.3 * Math.sin(t + a));
        const [px, py, pz, ps] = project(x, y, z, yaw * 0.4, pitch * 0.4, 235, w, h);
        pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
      // Falling petals
      for (let i = 0; i < 65; i++) {
        const fall = ((t * (0.28 + (i % 5) * 0.04) + i * 0.17) % 1.9);
        const x = Math.sin(i * 1.9 + t * 0.8) * 1.15;
        const y = 0.85 - fall;
        const z = Math.cos(i * 1.3 + t) * 0.5;
        const [px, py, pz, ps] = project(x, y, z, yaw * 0.3, pitch * 0.3, 235, w, h);
        pts.push([pz, px, py, i % 2 === 0 ? "*" : ".", theme.pale, fontSize * ps * 0.85]);
      }
    } else if (state.episode === "astronaut") {
      // Pixel starfield
      for (let i = 0; i < 75; i++) {
        const sx = (i * 73) % w;
        const sy = (i * 41) % h;
        ctx.fillStyle = hexToRgba(theme.pale, 0.25 + 0.5 * Math.abs(Math.sin(t + i)));
        ctx.fillRect(sx, sy, 2, 2);
      }
      const driftY = Math.sin(t * 0.9) * 0.14;
      const roll = Math.sin(t * 0.5) * 0.12;
      // Helmet sphere
      const headN = Math.round(320 * density);
      for (let i = 0; i < headN; i++) {
        const k = i / headN;
        const y = 1 - k * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const a = i * 2.399963;
        const x = Math.cos(a) * r * 0.42;
        const z = Math.sin(a) * r * 0.42;
        const hy = 0.48 + y * 0.42 + driftY;
        const visor = z > 0.2 && Math.abs(x) < 0.28 && y > -0.35 && y < 0.35;
        const lit = visor ? 0.95 : Math.max(0.18, 0.42 + z * 1.2 + y * 0.3);
        const [px, py, pz, ps] = project(x, hy, z, yaw + roll, pitch, 240, w, h);
        pts.push([pz, px, py, visor ? "#" : charForLit(lit, ramp), visor ? theme.pale : colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
      // Suit torso
      for (let i = 0; i < Math.round(300 * density); i++) {
        const u = ((i % 20) / 19 - 0.5) * 0.72;
        const v = (Math.floor(i / 20) / 14 - 0.5) * 0.88;
        const z = Math.cos(u * 2.0) * 0.26;
        const [px, py, pz, ps] = project(u, -0.22 + v + driftY, z, yaw + roll, pitch, 240, w, h);
        pts.push([pz, px, py, charForLit(0.45 + z * 1.5, ramp), colorForLit(0.45 + z * 1.5, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
      // Floating tether cord
      for (let i = 0; i < 60; i++) {
        const k = i / 60;
        const tx = -0.35 - k * 0.95;
        const ty = -0.2 + Math.sin(k * 5 + t * 1.8) * 0.28 + driftY;
        const [px, py, pz, ps] = project(tx, ty, -0.1, yaw, pitch, 240, w, h);
        pts.push([pz, px, py, "~", theme.mid, fontSize * ps]);
      }
    } else if (state.episode === "bouquet") {
      // Cluster of 7 roses
      const centers = [
        [0, 0.38, 0.12], [-0.36, 0.26, 0.05], [0.36, 0.26, 0.05],
        [-0.22, 0.58, -0.08], [0.22, 0.58, -0.08], [-0.46, 0.52, -0.12], [0.46, 0.52, -0.12],
      ];
      centers.forEach(([cx, cy, cz], ci) => {
        const rn = Math.round(95 * density);
        for (let i = 0; i < rn; i++) {
          const k = i / rn;
          const a = i * 2.39996 + t * 0.25 + ci;
          const rad = Math.sqrt(k) * 0.25;
          const x = cx + Math.cos(a) * rad;
          const y = cy + Math.sin(k * Math.PI) * 0.12 + Math.sin(a) * rad * 0.5;
          const z = cz + Math.sin(a) * rad * 0.6;
          const lit = Math.max(0.22, 0.95 - k * 0.55);
          const [px, py, pz, ps] = project(x, y, z, yaw * 0.6, pitch * 0.5 - 0.12, 245, w, h);
          pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
        }
      });
      // Paper cone wrap
      for (let i = 0; i < Math.round(280 * density); i++) {
        const v = (i % 16) / 15;
        const a = Math.floor(i / 16) / 17 * Math.PI * 2;
        const rad = 0.14 + v * 0.58;
        const x = Math.cos(a) * rad;
        const z = Math.sin(a) * rad * 0.7;
        const y = -0.95 + v * 1.15;
        const lit = 0.2 + 0.55 * (Math.cos(a) * 0.5 + 0.5);
        const [px, py, pz, ps] = project(x, y, z, yaw * 0.6, pitch * 0.5 - 0.12, 245, w, h);
        pts.push([pz, px, py, charForLit(lit, ramp), colorForLit(lit, shadeRgb, midRgb, paleRgb), fontSize * ps]);
      }
    } else if (state.episode === "custom") {
      const cols = state.imageLum ? state.imageCols : 46;
      const rows = state.imageLum ? state.imageRows : 54;
      const step = Math.max(1, Math.round(1.5 / density));
      const scale = state.imageLum ? 275 : 230;
      for (let r = 0; r < rows; r += step) {
        for (let c = 0; c < cols; c += step) {
          const u = c / Math.max(1, cols - 1) - 0.5;
          const v = 0.5 - r / Math.max(1, rows - 1);
          let lum;
          if (state.imageLum) {
            lum = state.imageLum[r * cols + c];
          } else {
            const rad = Math.sqrt(u * u + v * v) * 2.2;
            lum = Math.max(0, Math.min(1, 0.55 + 0.45 * Math.cos(rad * 7 - t * 2) * Math.exp(-rad * 0.8)));
          }
          const x = u * 1.45;
          const y = v * (rows / cols) * 1.45;
          const wave = Math.sin(t * 1.5 + u * 5 + v * 4) * 0.06;
          const z = (lum - 0.5) * 0.42 + wave * (0.4 + lum);
          const [px, py, pz, ps] = project(x, y, z, yaw * 0.55, pitch * 0.55, scale, w, h);
          const ch = charForLit(lum, ramp);
          if (lum > 0.06) {
            pts.push([pz, px, py, ch, colorForLit(lum, shadeRgb, midRgb, paleRgb), (fontSize * 0.92) * ps]);
          }
        }
      }
    }

    // Painter's sort back-to-front
    pts.sort((a, b) => a[0] - b[0]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const monoFont = getComputedStyle(document.documentElement).getPropertyValue("--mono") || "monospace";
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      ctx.font = `700 ${Math.max(7, p[5]).toFixed(1)}px ${monoFont}`;
      ctx.fillStyle = p[4];
      ctx.fillText(p[3], p[1], p[2]);
    }
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    if (state.playing && !state.showingMp4) {
      state.t = (state.t + dt * state.speed) % state.duration;
      drawFrame(state.t);
      const pct = (state.t / state.duration) * 100;
      $("progress-fill").style.width = `${pct}%`;
      $("time-readout").textContent = `${state.t.toFixed(1).padStart(4, "0")}s / ${state.duration.toFixed(1)}s`;
    }
    requestAnimationFrame(loop);
  }

  /* ---- Shareable Links ---- */
  function buildQueryFallback(shareId) {
    const p = new URLSearchParams({
      ep: state.episode,
      theme: state.theme,
      ramp: state.ramp,
      speed: String(state.speed),
      density: String(state.density),
      view: "gift",
    });
    if (state.message.trim()) p.set("msg", state.message.trim());
    if (state.sender.trim()) p.set("from", state.sender.trim());
    if (state.imageId) p.set("img", state.imageId);
    if (shareId) return `${location.origin}/share/${shareId}`;
    return `${location.origin}/?${p.toString()}`;
  }

  async function generateShareLink() {
    $("share-feedback").textContent = "Generating link…";
    let url = buildQueryFallback(null);
    try {
      const res = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          episode: state.episode,
          theme: state.theme,
          ramp: state.customRamp.trim() || state.ramp,
          density: state.density,
          speed: state.speed,
          message: state.message.trim(),
          sender: state.sender.trim(),
          image_id: state.imageId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        url = `${location.origin}${data.path}`;
      }
    } catch (_) {
      // Fallback query-param link still works cleanly
    }
    $("share-url").value = url;
    $("share-result").classList.remove("hidden");
    try {
      await navigator.clipboard.writeText(url);
      $("share-feedback").textContent = "Link copied to clipboard!";
    } catch (_) {
      $("share-feedback").textContent = "Shareable link ready — click Copy.";
    }
  }

  /* ---- Browser WebM Recording ---- */
  function toggleRecordWebm() {
    const btn = $("btn-record");
    if (state.recorder && state.recorder.state === "recording") {
      state.recorder.stop();
      return;
    }
    if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
      $("render-note").textContent = "Browser recording is not supported in this browser.";
      return;
    }
    showLiveCanvas();
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm";
    state.recordedChunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime });
    state.recorder = rec;
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
    };
    rec.onstop = () => {
      $("rec-badge").classList.add("hidden");
      btn.textContent = "Record Browser Clip (.webm)";
      const blob = new Blob(state.recordedChunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `formflux_${state.episode}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    rec.start();
    $("rec-badge").classList.remove("hidden");
    btn.textContent = "Stop & Save Clip (.webm)";
  }

  /* ---- Real OpenGL MP4 Export ---- */
  async function startMp4Render() {
    const btn = $("btn-render-mp4");
    const box = $("render-progress");
    const bar = $("render-bar");
    const statusText = $("render-status-text");
    const download = $("render-download");

    btn.disabled = true;
    box.classList.remove("hidden");
    download.classList.add("hidden");
    bar.style.width = "0%";
    statusText.textContent = "Submitting render job…";

    try {
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          episode: state.episode,
          theme: state.theme,
          ramp: state.customRamp.trim() || state.ramp,
          density: state.density,
          speed: state.speed,
          message: state.message.trim(),
          image_id: state.imageId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not start render");

      if (state.pollTimer) clearInterval(state.pollTimer);
      state.pollTimer = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${data.job_id}`);
          const job = await jr.json();
          statusText.textContent = job.message || job.status;
          bar.style.width = `${job.progress || 0}%`;
          if (job.status === "done") {
            clearInterval(state.pollTimer);
            btn.disabled = false;
            download.href = job.video_url;
            download.download = job.filename;
            download.classList.remove("hidden");
            showMp4(job.video_url);
          } else if (job.status === "error") {
            clearInterval(state.pollTimer);
            btn.disabled = false;
          }
        } catch (err) {
          clearInterval(state.pollTimer);
          btn.disabled = false;
          statusText.textContent = `Polling error: ${err.message}`;
        }
      }, 1000);
    } catch (err) {
      btn.disabled = false;
      statusText.textContent = err.message;
    }
  }

  /* ---- Apply Shared Config from URL ---- */
  function applyConfig(cfg, enterGiftMode) {
    if (!cfg) return;
    if (cfg.episode) state.episode = cfg.episode;
    if (cfg.theme) state.theme = cfg.theme;
    if (cfg.ramp) {
      const known = state.ramps.some((r) => r.id === cfg.ramp);
      if (known) {
        state.ramp = cfg.ramp;
        state.customRamp = "";
      } else {
        state.customRamp = cfg.ramp;
      }
    }
    if (cfg.speed) state.speed = Math.max(0.25, Math.min(2.5, Number(cfg.speed)));
    if (cfg.density) state.density = Math.max(0.6, Math.min(1.6, Number(cfg.density)));
    if (cfg.message) state.message = cfg.message;
    if (cfg.sender) state.sender = cfg.sender;
    if (cfg.image_id) {
      state.imageId = cfg.image_id;
      state.imageUrl = `/api/uploads/${cfg.image_id}`;
      loadImageFromUrl(state.imageUrl, "Shared photo");
    }
    if (enterGiftMode) {
      setGiftMode(true);
    }
  }

  function setGiftMode(enabled) {
    state.giftMode = enabled;
    document.body.classList.toggle("gift-mode", enabled);
    $("gift-exit-bar").classList.toggle("hidden", !enabled);
  }

  /* ---- Wire UI Events ---- */
  function bindEvents() {
    $("btn-play").addEventListener("click", () => {
      state.playing = !state.playing;
      $("btn-play").textContent = state.playing ? "Pause" : "Play";
    });
    $("btn-restart").addEventListener("click", () => {
      state.t = 0;
      if (state.showingMp4) {
        $("mp4-player").currentTime = 0;
      }
    });
    $("btn-toggle-source").addEventListener("click", () => {
      if (state.showingMp4) {
        showLiveCanvas();
      } else if ($("mp4-player").src) {
        showMp4($("mp4-player").src);
      }
    });
    $("ramp-select").addEventListener("change", (e) => {
      state.ramp = e.target.value;
      state.customRamp = "";
      $("ramp-custom").value = "";
    });
    $("ramp-custom").addEventListener("input", (e) => {
      state.customRamp = e.target.value;
    });
    $("speed-slider").addEventListener("input", (e) => {
      state.speed = Number(e.target.value);
      $("speed-val").textContent = `${state.speed.toFixed(2).replace(/\.00$/, ".0")}×`;
    });
    $("density-slider").addEventListener("input", (e) => {
      state.density = Number(e.target.value);
      $("density-val").textContent = `${state.density.toFixed(2).replace(/\.00$/, ".0")}×`;
    });
    $("msg-input").addEventListener("input", (e) => {
      state.message = e.target.value;
      updateHud();
    });
    $("sender-input").addEventListener("input", (e) => {
      state.sender = e.target.value;
      updateHud();
    });
    $("btn-create-share").addEventListener("click", generateShareLink);
    $("btn-quick-share").addEventListener("click", () => {
      generateShareLink();
      $("btn-create-share").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("btn-copy-share").addEventListener("click", async () => {
      const url = $("share-url").value;
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        $("share-feedback").textContent = "Copied!";
      } catch (_) {
        $("share-url").select();
      }
    });
    $("btn-gift-view").addEventListener("click", () => setGiftMode(true));
    $("btn-exit-gift").addEventListener("click", () => setGiftMode(false));
    $("btn-record").addEventListener("click", toggleRecordWebm);
    $("btn-render-mp4").addEventListener("click", startMp4Render);

    // Custom image upload
    const input = $("image-input");
    const dz = $("dropzone");
    input.addEventListener("change", (e) => handleFileUpload(e.target.files[0]));
    ["dragenter", "dragover"].forEach((ev) => {
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.add("dragover");
      });
    });
    ["dragleave", "drop"].forEach((ev) => {
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.classList.remove("dragover");
      });
    });
    dz.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files[0];
      if (file) handleFileUpload(file);
    });

    // Pointer tilt interaction
    canvas.addEventListener("pointerdown", (e) => {
      state.dragging = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
    });
    window.addEventListener("pointermove", (e) => {
      if (!state.dragging) return;
      state.yaw += (e.clientX - state.lastX) * 0.008;
      state.pitch = Math.max(-0.9, Math.min(0.9, state.pitch + (e.clientY - state.lastY) * 0.006));
      state.lastX = e.clientX;
      state.lastY = e.clientY;
    });
    window.addEventListener("pointerup", () => {
      state.dragging = false;
    });

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        state.playing = !state.playing;
        $("btn-play").textContent = state.playing ? "Pause" : "Play";
      }
    });
  }

  async function init() {
    bindEvents();
    const [epRes, thRes, raRes, hlRes] = await Promise.all([
      fetch("/api/episodes").then((r) => r.json()),
      fetch("/api/themes").then((r) => r.json()),
      fetch("/api/ramps").then((r) => r.json()),
      fetch("/api/health").then((r) => r.json()),
    ]);
    state.episodes = epRes.episodes || [];
    state.themes = thRes.themes || [];
    state.ramps = raRes.ramps || [];
    state.engineAvailable = Boolean(hlRes.engine && hlRes.engine.available);

    const pill = $("engine-pill");
    if (state.engineAvailable) {
      pill.textContent = "OpenGL MP4 Ready";
      pill.className = "pill pill-ok";
    } else {
      pill.textContent = "Browser Mode (No GL)";
      pill.className = "pill pill-warn";
      pill.title = (hlRes.engine && hlRes.engine.reason) || "";
      $("render-note").textContent = (hlRes.engine && hlRes.engine.reason) || "";
    }

    // Check if opened from /share/<id> or query params
    const match = location.pathname.match(/^\/share\/([a-zA-Z0-9_-]+)$/);
    if (match) {
      try {
        const sr = await fetch(`/api/shares/${match[1]}`);
        if (sr.ok) {
          const sdata = await sr.json();
          applyConfig(sdata.config, true);
        }
      } catch (_) {}
    } else {
      const qs = new URLSearchParams(location.search);
      if (qs.has("ep") || qs.has("theme") || qs.has("msg")) {
        applyConfig({
          episode: qs.get("ep"),
          theme: qs.get("theme"),
          ramp: qs.get("ramp"),
          speed: qs.get("speed"),
          density: qs.get("density"),
          message: qs.get("msg"),
          sender: qs.get("from"),
          image_id: qs.get("img"),
        }, qs.get("view") === "gift");
      }
    }

    // Sync controls with restored state
    $("speed-slider").value = state.speed;
    $("speed-val").textContent = `${state.speed.toFixed(2).replace(/\.00$/, ".0")}×`;
    $("density-slider").value = state.density;
    $("density-val").textContent = `${state.density.toFixed(2).replace(/\.00$/, ".0")}×`;
    $("msg-input").value = state.message;
    $("sender-input").value = state.sender;
    $("ramp-custom").value = state.customRamp;

    renderRampOptions();
    renderEpisodeGrid();
    renderThemeSwatches();
    applyAccent();
    updateHud();
    requestAnimationFrame(loop);
  }

  init().catch((err) => {
    console.error("FORM//FLUX init error:", err);
  });
})();
