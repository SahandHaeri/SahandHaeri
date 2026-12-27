const state = {
  config: null,
  projects: null,
  tbd: null,
  resume: null,
  lightMode: false,
  gameActive: false,
  gameLoopId: null,
  artLoopId: null,
  cursorRafId: null,
  eggTimer: null,
  typewriterTimer: null,
  tickerTimer: null,
  tickerIndex: 0,
  coverCache: new Map(),
  cursorHookFn: null,
};

const esc = (v = "") =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const inlineFormat = (txt = "") =>
  esc(txt)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\*)([^*]+?)\*(?!\*)/g, "$1<em>$2</em>");

const normalizeAssetPath = (src) => {
  if (!src) return null;
  const trimmed = String(src).trim();
  if (trimmed.startsWith("data:")) return trimmed;
  if (/^[a-zA-Z]:\\/.test(trimmed) || trimmed.startsWith("file://")) return null;
  return trimmed.replaceAll("\\", "/").split("?")[0].replace(/^\.\//, "");
};

const toWebPath = (src) => {
  if (!src) return null;
  const trimmed = String(src).trim();
  if (trimmed.startsWith("data:")) return trimmed;
  const norm = normalizeAssetPath(trimmed);
  return norm ? `./${norm}` : null;
};

async function loadJson(path, fallback = null) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) {
    if (fallback !== null) return fallback;
    throw new Error(`Failed ${path}`);
  }
  return res.json();
}

function probeImage(src) {
  const clean = toWebPath(src);
  if (!clean) return Promise.resolve(null);
  if (state.coverCache.has(clean)) return Promise.resolve(state.coverCache.get(clean));
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { state.coverCache.set(clean, clean); resolve(clean); };
    img.onerror = () => { state.coverCache.set(clean, null); resolve(null); };
    img.src = clean;
  });
}

async function resolveCover(item) {
  if (item.showCover === false) return null;
  const slugs = [...new Set([item.slug, item.id, item.id?.split("-")[0]].filter(Boolean))];
  const files = ["cover.jpg", "cover.png", "cover.webp", "1.png", "1.jpg", "1.webp"];
  for (const slug of slugs) {
    for (const file of files) {
      const hit = await probeImage(`./assets/projects/${slug}/${file}`);
      if (hit) return hit;
    }
  }
  return item.featuredImage ? await probeImage(item.featuredImage) : null;
}

function applyFavicon() {
  const fav = (state.config?.favicon || "").trim();
  if (!fav) return;
  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  const lower = fav.toLowerCase();
  if (fav.startsWith("<svg")) {
    link.type = "image/svg+xml";
    link.href = "data:image/svg+xml," + encodeURIComponent(fav);
  } else if (lower.endsWith(".png") || lower.startsWith("data:image/png")) {
    link.type = "image/png"; link.href = fav;
  } else if (lower.endsWith(".webp") || lower.startsWith("data:image/webp")) {
    link.type = "image/webp"; link.href = fav;
  } else if (lower.endsWith(".ico")) {
    link.type = "image/x-icon"; link.href = fav;
  } else if (lower.endsWith(".svg")) {
    link.type = "image/svg+xml"; link.href = fav;
  } else {
    link.removeAttribute("type"); link.href = fav;
  }
}

function applyThemeConfig() {
  const cfg = state.config || {};
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const pal = cfg.theme?.[mode] || {};
  const tc = pal.textColors || {};
  const root = document.documentElement.style;
  const setVar = (k, v) => (v ? root.setProperty(k, v) : root.removeProperty(k));
  setVar("--bg", pal.bg);
  setVar("--panel", pal.panel);
  setVar("--line", pal.line);
  setVar("--ink", tc.body || pal.text);
  setVar("--muted", tc.muted || pal.muted);
  setVar("--accent", tc.accent || pal.accent);
  setVar("--color-name", cfg.hero?.style?.color || tc.name || tc.body);
  setVar("--color-role", tc.role || tc.accent);
  setVar("--color-bio", tc.bio || tc.muted);
  setVar("--color-typewriter", tc.typewriter || tc.body);
  setVar("--color-hw", tc.hwStrip || tc.muted);
  setVar("--color-headings", tc.headings || tc.body);
}

function applyBackgroundLayers() {
  const cfg = state.config || {};
  const bg = toWebPath(cfg.bgImage);
  const root = document.documentElement.style;
  root.setProperty("--bg-photo", bg ? `url("${bg}")` : "none");
  const baseDim = Math.max(0, Math.min(0.96, Number(cfg.bgDim ?? 0.72)));
  root.setProperty("--bg-dim", String(baseDim));

  const patId = cfg.bgPattern || (cfg.showGrid === false ? "none" : "grid");
  const layer = document.getElementById("pattern-layer");
  if (!layer) return;
  const custom = (cfg.patterns || []).find((p) => p.id === patId);
  if (patId === "none") layer.style.backgroundImage = "none";
  else if (custom?.type === "svg" && custom.code) {
    layer.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(custom.code)}")`;
    layer.style.backgroundSize = "96px 96px";
  } else if (patId === "scanlines") {
    layer.style.backgroundImage = "repeating-linear-gradient(to bottom, rgba(255,255,255,0.08) 0 1px, transparent 1px 4px)";
    layer.style.backgroundSize = "100% 4px";
  } else if (patId === "circuit-dots") {
    layer.style.backgroundImage = "radial-gradient(rgba(160,180,200,0.45) 1px, transparent 1px)";
    layer.style.backgroundSize = "20px 20px";
  } else {
    layer.style.backgroundImage =
      "linear-gradient(to right, rgba(160,180,200,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(160,180,200,0.12) 1px, transparent 1px)";
    layer.style.backgroundSize = "32px 32px";
  }
}

function bindScrollDimFade() {
  const update = () => {
    const maxScroll = Math.max(120, Number(state.config?.bgFadeMaxScroll) || 900);
    const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    document.documentElement.style.setProperty("--bg-fade", String((1 - ratio * 0.65).toFixed(3)));
  };
  window.addEventListener("scroll", update, { passive: true });
  update();
}

function startTopbarTicker() {
  clearInterval(state.tickerTimer);
  const ticker = state.config?.topbarTicker || {};
  const texts = (Array.isArray(ticker.items) ? ticker.items : []).map((s) => String(s || "").trim()).filter(Boolean);
  const list = texts.length ? texts : (state.tbd?.quotes || []).map((q) => q.text).filter(Boolean);
  const el = document.getElementById("topbar-ticker-text");
  if (!el) return;
  if (!list.length) { el.textContent = state.config?.role || ""; return; }

  const styleCfg = ticker.style || {};
  if (styleCfg.color) el.style.color = styleCfg.color;
  if (styleCfg.fontSize) el.style.fontSize = styleCfg.fontSize;
  el.style.fontStyle = styleCfg.italic ? "italic" : "normal";

  const show = () => { el.textContent = list[state.tickerIndex % list.length]; };
  show();
  if (list.length > 1 && ticker.rotate !== false) {
    const ms = Math.max(1500, Number(ticker.intervalMs) || 5500);
    state.tickerTimer = setInterval(() => { state.tickerIndex += 1; show(); }, ms);
  }
  document.getElementById("topbar-ticker")?.addEventListener("click", () => {
    state.tickerIndex += 1;
    show();
  });
}

function startTypewriter(phrases = [], styleCfg = {}) {
  const el = document.getElementById("typewriter");
  if (!el || !Array.isArray(phrases) || !phrases.length) return;
  clearTimeout(state.typewriterTimer);
  const typeMs = Math.max(18, Number(styleCfg.typeMs) || 45);
  const deleteMs = Math.max(14, Number(styleCfg.deleteMs) || 28);
  const holdMs = Math.max(200, Number(styleCfg.holdMs) || 1200);
  const nextDelayMs = Math.max(80, Number(styleCfg.nextDelayMs) || 260);
  let pi = 0, ci = 0, deleting = false;
  const step = () => {
    const phrase = phrases[pi] || "";
    if (!deleting) {
      ci += 1;
      el.textContent = phrase.slice(0, ci);
      if (ci >= phrase.length) { deleting = true; state.typewriterTimer = setTimeout(step, holdMs); return; }
      state.typewriterTimer = setTimeout(step, typeMs);
    } else {
      ci -= 1;
      el.textContent = phrase.slice(0, Math.max(0, ci));
      if (ci <= 0) { deleting = false; pi = (pi + 1) % phrases.length; state.typewriterTimer = setTimeout(step, nextDelayMs); return; }
      state.typewriterTimer = setTimeout(step, deleteMs);
    }
  };
  state.typewriterTimer = setTimeout(step, typeMs);
}

function renderHero() {
  const c = state.config || {};
  document.title = c.siteTitle || `${c.owner || "Portfolio"} — Portfolio`;
  applyFavicon();
  applyThemeConfig();
  applyBackgroundLayers();
  startTopbarTicker();

  const hero = document.getElementById("hero-box");
  if (hero) {
    const mode = c.hero?.mode || (c.hero?.frameless ? "frameless" : "card");
    hero.className = `hero mode-${mode}`;
  }

  const nameEl = document.getElementById("owner-name");
  if (nameEl) {
    const segs = c.hero?.nameSegments;
    nameEl.innerHTML = Array.isArray(segs) && segs.length
      ? segs.map((s) => `<span class="name-seg" style="${s.color ? `color:${esc(s.color)};` : ""}">${esc(s.text || "")}</span>`).join("")
      : esc(c.owner || "");
  }

  const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v || ""; };
  setText("owner-role", c.role);
  setText("owner-bio", c.hero?.bio);
  setText("hw-strip", c.hwStrip);
  startTypewriter(c.hero?.greetings, c.hero?.style || {});

  const socialsEl = document.getElementById("socials");
  if (socialsEl) {
    socialsEl.innerHTML = (c.socials || [])
      .filter((s) => s?.url)
      .map((s) => `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noreferrer">${esc(s.label || s.key)}</a>`)
      .join("");
  }

  const footerEl = document.getElementById("footer");
  if (footerEl) {
    const f = c.footer || {};
    const links = (f.links || []).filter((l) => l?.label && l?.url).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noreferrer">${esc(l.label)}</a>`).join(" · ");
    footerEl.innerHTML = `<div class="footer-hero"><span class="badge">${esc(f.mark || "© 2026")}</span> <strong>${esc(f.title || c.owner || "")}</strong>${f.tagline ? `<p>${esc(f.tagline)}</p>` : ""}${f.note ? `<p class="meta">${esc(f.note)}</p>` : ""}${links ? `<div class="footer-links">${links}</div>` : ""}</div>`;
  }
}

function renderHeroArtSlot() {
  cancelAnimationFrame(state.artLoopId);
  const slot = document.getElementById("hero-art-slot");
  if (!slot) return;
  const cfg = state.config?.cornerWidget || {};
  if (cfg.enabled === false) { slot.classList.add("hidden"); return; }
  slot.classList.remove("hidden");

  const kind = cfg.mediaType || "particles";
  if (kind === "image" || kind === "gif") {
    const src = toWebPath(cfg.mediaUrl || cfg.ascii);
    slot.innerHTML = src ? `<img src="${esc(src)}" alt="${esc(cfg.title || "Art")}" />` : `<span class="meta">Set image/GIF URL</span>`;
    return;
  }

  if (kind === "ascii") {
    const art = String(cfg.ascii || " .::.:.. \n :*#%#*:\n #%@@@%#\n *%@%@#*\n  :*#*:  ");
    const lines = art.split(/\r?\n/);
    const maxCols = Math.max(8, ...lines.map((l) => l.length));
    const px = Math.max(8, Math.min(13, Math.floor(240 / maxCols)));
    slot.innerHTML = `<pre class="hero-art-ascii" style="font-size:${px}px;">${esc(art)}</pre>`;
    return;
  }

  // Gazi-style interactive dotted portrait / wave field
  slot.innerHTML = `<canvas id="gazi-art-canvas" width="260" height="240"></canvas>`;
  const canvas = document.getElementById("gazi-art-canvas");
  const ctx = canvas.getContext("2d");
  let mx = 0.5, my = 0.5, hoverBoost = 0;

  slot.onpointermove = (e) => {
    const r = canvas.getBoundingClientRect();
    mx = (e.clientX - r.left) / Math.max(1, r.width);
    my = (e.clientY - r.top) / Math.max(1, r.height);
    hoverBoost = 1;
  };
  slot.onpointerleave = () => { hoverBoost = 0; };

  const draw = (t) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#4be3b5";
    ctx.fillStyle = accent;
    const rows = 36, cols = 22;
    for (let r = 0; r < rows; r += 1) {
      const ny = r / (rows - 1);
      // Soft silhouette envelope so dots read like a bust/portrait
      const halfWidth = 0.14 + Math.sin(ny * Math.PI) * 0.24 - (ny > 0.78 ? (ny - 0.78) * 0.45 : 0);
      for (let c = 0; c < cols; c += 1) {
        const u = (c / (cols - 1)) * 2 - 1;
        if (Math.abs(u) > 1) continue;
        const x = 130 + u * halfWidth * 240;
        const dist = Math.hypot(x / canvas.width - mx, ny - my);
        const ripple = Math.sin(dist * 24 - t * 0.006) * (3 + hoverBoost * 9);
        const y = 22 + ny * 195 + ripple * Math.exp(-dist * 3.5);
        const size = Math.max(0.8, 2.2 - dist * 1.4 + hoverBoost * 0.9);
        ctx.globalAlpha = Math.max(0.18, Math.min(0.95, 0.78 - Math.abs(u) * 0.45));
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    state.artLoopId = requestAnimationFrame(draw);
  };
  state.artLoopId = requestAnimationFrame(draw);
}

function emitCursorEvent(eventName, el = null) {
  const trail = document.getElementById("cursor-trail");
  const cfg = state.config?.cursorTrail || {};
  if (!trail || cfg.enabled === false || cfg.mode === "off") return;
  const rule = (cfg.eventRules || []).find((r) => r?.event === eventName) || {};
  let glyph = rule.glyph || cfg.defaultGlyph || "✦";
  let color = rule.color || cfg.defaultColor || "var(--accent)";
  let scale = eventName === "click" ? 1.35 : 1;
  if (typeof state.cursorHookFn === "function") {
    try {
      const res = state.cursorHookFn(eventName, el, { lightMode: state.lightMode, gameActive: state.gameActive });
      if (res && typeof res === "object") {
        if (res.glyph) glyph = res.glyph;
        if (res.color) color = res.color;
        if (res.scale) scale = res.scale;
      }
    } catch (_) {}
  }
  trail.style.color = color;
  trail.style.transform = `translate3d(var(--cx,-100px),var(--cy,-100px),0) translate(-50%,-50%) scale(${scale})`;
  trail.textContent = glyph;
}

function initCursorTrail() {
  document.getElementById("cursor-trail")?.remove();
  cancelAnimationFrame(state.cursorRafId);
  const cfg = state.config?.cursorTrail || {};
  if (cfg.enabled === false || cfg.mode === "off") return;
  try { state.cursorHookFn = cfg.hookCode?.trim() ? new Function("eventName", "el", "state", cfg.hookCode) : null; }
  catch (_) { state.cursorHookFn = null; }
  const el = document.createElement("div");
  el.id = "cursor-trail";
  el.style.cssText = "position:fixed;left:0;top:0;z-index:9990;pointer-events:none;font-family:monospace;font-size:15px;will-change:transform;";
  document.body.appendChild(el);
  emitCursorEvent("idle");
  let tx = -100, ty = -100, x = -100, y = -100;
  window.addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; }, { passive: true });
  document.addEventListener("mouseover", (e) => {
    const t = e.target.closest("a,button,.card");
    if (t) emitCursorEvent(t.matches(".card") ? "hover-card" : "hover-interactive", t);
  });
  document.addEventListener("pointerdown", (e) => emitCursorEvent("click", e.target), { passive: true });
  window.addEventListener("pointerup", () => emitCursorEvent("idle"), { passive: true });
  const loop = () => {
    x += (tx - x) * 0.25; y += (ty - y) * 0.25;
    el.style.setProperty("--cx", `${x.toFixed(1)}px`);
    el.style.setProperty("--cy", `${y.toFixed(1)}px`);
    state.cursorRafId = requestAnimationFrame(loop);
  };
  state.cursorRafId = requestAnimationFrame(loop);
}

async function renderSections() {
  const view = document.getElementById("view");
  if (!view) return;
  const defaultCap = Math.max(1, Number(state.config?.sectionCap) || 4);
  const secs = await Promise.all((state.projects?.sections || []).map(async (sec) => {
    const items = await Promise.all((sec.items || []).slice(0, sec.cap ?? defaultCap).map(async (it) => ({ ...it, _cover: await resolveCover(it) })));
    return `<div class="sec-head" id="${esc(sec.id)}"><h2>${esc(sec.title)}</h2></div><div class="cards-grid">${items.map((item) => `<article class="card" style="${item.cardStyle?.borderColor ? `--card-border:${esc(item.cardStyle.borderColor)};` : ""}${item.cardStyle?.color ? `color:${esc(item.cardStyle.color)};` : ""}">${item._cover ? `<img class="card-cover" src="${esc(item._cover)}" alt="${esc(item.title)}" />` : ""}<div class="card-head"><h3>${esc(item.title)}</h3><span class="badge">${esc(item.status || "")}</span></div>${item.summary ? `<p>${inlineFormat(item.summary)}</p>` : ""}${item.details ? `<div class="card-peek">${inlineFormat(item.details)}</div><div class="card-actions"><button class="btn" data-expand type="button">Details</button></div>` : ""}</article>`).join("")}</div>`;
  }));
  const expRows = (state.resume?.experience || []).map((e) => `<div class="exp-row"><span class="meta">${esc(e.period || "")}</span><div><h3 class="exp-role">${esc(e.role || "")}</h3><div class="meta">${esc(e.org || "")}</div><p class="meta">${esc(e.notes || "")}</p></div><span class="badge">${esc(e.tag || "Entry")}</span></div>`).join("");
  view.innerHTML = `${secs.join("")}<div class="sec-head" id="experience"><h2>Work Experience</h2></div><div class="exp-list">${expRows}</div>`;
  view.querySelectorAll("[data-expand]").forEach((b) => b.addEventListener("click", () => b.closest(".card")?.classList.toggle("peek-open")));
}

function setLightMode(on) {
  state.lightMode = on;
  localStorage.setItem("theme", on ? "light" : "dark");
  document.body.classList.toggle("light-mode", on);
  applyThemeConfig();
  applyBackgroundLayers();
  const btn = document.getElementById("theme-toggle");
  if (btn) { btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? "Dark Mode" : "Light Mode"; }
  emitCursorEvent(on ? "light-on" : "dark-on");
}

function setGameMode(on) {
  state.gameActive = on;
  document.body.classList.toggle("crt-phosphor", on);
  applyThemeConfig();
  emitCursorEvent(on ? "crt-on" : "idle");
  document.getElementById("game-stage")?.classList.toggle("hidden", !on);
}

async function init() {
  const [config, projects, tbd, resume] = await Promise.all([
    loadJson("./data/site.config.json"),
    loadJson("./data/projects.json"),
    loadJson("./data/tbdname.json", { quotes: [], entries: [] }),
    loadJson("./data/resume.json", { summary: "", pdfUrl: "", experience: [], education: [] }),
  ]);
  state.config = config; state.projects = projects; state.tbd = tbd; state.resume = resume;
  const saved = localStorage.getItem("theme");
  setLightMode(saved ? saved === "light" : config?.defaultTheme === "light");
  renderHero();
  renderHeroArtSlot();
  initCursorTrail();
  bindScrollDimFade();
  await renderSections();
  document.getElementById("theme-toggle")?.addEventListener("click", () => setLightMode(!state.lightMode));
  document.getElementById("game-toggle")?.addEventListener("click", () => setGameMode(!state.gameActive));
}

init().catch((err) => {
  const view = document.getElementById("view");
  if (view) view.innerHTML = `<article class="card"><h3>Load Error</h3><p class="meta">${esc(err.message)}</p></article>`;
});