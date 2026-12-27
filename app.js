const state = {
  config: null,
  projects: null,
  tbd: null,
  resume: null,
  lightMode: false,
  activeLogId: null,
  gameActive: false,
  gameLoopId: null,
  cornerLoopId: null,
  cursorRafId: null,
  eggTimer: null,
  typewriterTimer: null,
  coverCache: new Map(),
  cursorEvent: "idle",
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
  if (/^[a-zA-Z]:\\/.test(trimmed) || trimmed.startsWith("file://")) return null;
  return trimmed.replaceAll("\\", "/").split("?")[0].replace(/^\.\//, "");
};

const toWebPath = (src) => {
  const norm = normalizeAssetPath(src);
  return norm ? `./${norm}` : null;
};

const renderMarkdownLog = (md = "", heroSrc = "") => {
  const lines = String(md).split(/\r?\n/);
  const out = [];
  let inList = false, skippedCoverLine = false;
  const heroKey = normalizeAssetPath(heroSrc);
  const seenImgs = new Set(heroKey ? [heroKey] : []);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (inList) { out.push("</ol>"); inList = false; } continue; }
    const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      if (inList) { out.push("</ol>"); inList = false; }
      const alt = (imgMatch[1] || "").trim().toLowerCase();
      const norm = normalizeAssetPath(imgMatch[2]), web = toWebPath(imgMatch[2]);
      if (!skippedCoverLine && heroKey && (alt === "cover" || norm === heroKey)) { skippedCoverLine = true; continue; }
      if (norm && seenImgs.has(norm)) continue;
      if (norm) seenImgs.add(norm);
      if (web) out.push(`<figure class="log-figure"><img class="log-hero-img" src="${esc(web)}" alt="${esc(imgMatch[1] || "")}" />${imgMatch[1] ? `<figcaption class="meta">${esc(imgMatch[1])}</figcaption>` : ""}</figure>`);
      continue;
    }
    if (line.startsWith("### ")) out.push(`<h3>${inlineFormat(line.slice(4))}</h3>`);
    else if (line.startsWith("## ")) out.push(`<h2>${inlineFormat(line.slice(3))}</h2>`);
    else if (/^\d+\.\s+/.test(line)) { if (!inList) { out.push('<ol class="log-steps">'); inList = true; } out.push(`<li>${inlineFormat(line.replace(/^\d+\.\s+/, ""))}</li>`); }
    else { if (inList) { out.push("</ol>"); inList = false; } out.push(`<p>${inlineFormat(line)}</p>`); }
  }
  if (inList) out.push("</ol>");
  return out.join("");
};

const cfgLabels = () => state.config?.labels || {};

const ICONS = {
  github: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.34c-2.22.48-2.69-1.07-2.69-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>`,
  linkedin: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.78 1h12.44A.78.78 0 0 1 15 1.78v12.44a.78.78 0 0 1-.78.78H1.78A.78.78 0 0 1 1 14.22V1.78A.78.78 0 0 1 1.78 1ZM5.14 6.2H3.16V12.6h1.98V6.2ZM4.15 3.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm8.69 5.56c0-1.86-1-2.72-2.33-2.72-1.07 0-1.55.59-1.82 1V6.2H6.71c.03.56 0 6.4 0 6.4h1.98V9.03c0-.19.01-.38.07-.52.16-.38.51-.78 1.11-.78.78 0 1.1.6 1.1 1.47V12.6h1.98V8.86Z"/></svg>`,
  vsco: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="2.1"/></svg>`,
};

async function loadJson(path, fallback = null) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) { if (fallback !== null) return fallback; throw new Error(`Failed ${path}`); }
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
  for (const slug of slugs) for (const file of files) { const hit = await probeImage(`./assets/projects/${slug}/${file}`); if (hit) return hit; }
  return item.featuredImage ? await probeImage(item.featuredImage) : null;
}

function applyFavicon() {
  const fav = (state.config?.favicon || "").trim();
  if (!fav) return;
  let link = document.querySelector('link[rel="icon"]');
  if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
  const lower = fav.toLowerCase();
  if (fav.startsWith("<svg")) { link.type = "image/svg+xml"; link.href = "data:image/svg+xml," + encodeURIComponent(fav); }
  else if (lower.endsWith(".png") || lower.startsWith("data:image/png")) { link.type = "image/png"; link.href = fav; }
  else if (lower.endsWith(".webp") || lower.startsWith("data:image/webp")) { link.type = "image/webp"; link.href = fav; }
  else if (lower.endsWith(".ico")) { link.type = "image/x-icon"; link.href = fav; }
  else if (lower.endsWith(".svg")) { link.type = "image/svg+xml"; link.href = fav; }
  else { link.removeAttribute("type"); link.href = fav; }
}

function applyThemeConfig() {
  const cfg = state.config || {};
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const pal = cfg.theme?.[mode] || {}, tc = pal.textColors || {}, root = document.documentElement.style;
  const setVar = (k, v) => (v ? root.setProperty(k, v) : root.removeProperty(k));
  setVar("--bg", pal.bg); setVar("--panel", pal.panel); setVar("--line", pal.line);
  setVar("--ink", tc.body || pal.text); setVar("--muted", tc.muted || pal.muted); setVar("--accent", tc.accent || pal.accent);
  setVar("--color-name", cfg.hero?.style?.color || tc.name || tc.body); setVar("--color-role", tc.role || tc.accent); setVar("--color-bio", tc.bio || tc.muted);
  setVar("--color-typewriter", tc.typewriter || tc.body); setVar("--color-hw", tc.hwStrip || tc.muted); setVar("--color-headings", tc.headings || tc.body);
}

function applyHeroFrameless() {
  const frameless = Boolean(state.config?.hero?.frameless);
  const hero = document.querySelector("header.hero, .hero-box, #site-header") || document.getElementById("owner-name")?.closest("header, section, div");
  if (!hero) return;
  hero.style.border = frameless ? "none" : "";
  hero.style.background = frameless ? "transparent" : "";
  hero.style.boxShadow = frameless ? "none" : "";
  hero.style.paddingInline = frameless ? "4px" : "";
}

function applyProceduralPattern() {
  const cfg = state.config || {}, patId = cfg.bgPattern || (cfg.showGrid === false ? "none" : "grid");
  let layer = document.getElementById("pattern-layer");
  if (!layer) { layer = document.createElement("div"); layer.id = "pattern-layer"; layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:0;opacity:0.22;"; document.body.prepend(layer); }
  const custom = (cfg.patterns || []).find((p) => p.id === patId);
  if (patId === "none") { layer.style.backgroundImage = "none"; return; }
  if (custom?.type === "svg" && custom.code) { layer.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(custom.code)}")`; layer.style.backgroundSize = "96px 96px"; return; }
  if (custom?.type === "ascii" && custom.code) { const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="90"><text x="4" y="16" fill="currentColor" font-family="monospace" font-size="11">${esc(custom.code.slice(0, 64))}</text></svg>`; layer.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`; layer.style.backgroundSize = "140px 90px"; return; }
  if (patId === "scanlines") { layer.style.backgroundImage = "repeating-linear-gradient(to bottom, rgba(255,255,255,0.08) 0 1px, transparent 1px 4px)"; layer.style.backgroundSize = "100% 4px"; }
  else if (patId === "topography") { const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" fill="none" stroke="rgba(160,180,200,0.35)" stroke-width="1"><path d="M0 40 Q 45 0 90 40 T 180 40 M0 110 Q 60 70 120 110 T 180 110"/></svg>`; layer.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`; layer.style.backgroundSize = "180px 180px"; }
  else if (patId === "circuit-dots") { layer.style.backgroundImage = "radial-gradient(rgba(160,180,200,0.45) 1px, transparent 1px)"; layer.style.backgroundSize = "20px 20px"; }
  else { layer.style.backgroundImage = "linear-gradient(to right, rgba(160,180,200,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(160,180,200,0.12) 1px, transparent 1px)"; layer.style.backgroundSize = "32px 32px"; }
}

function startTypewriter(phrases = [], styleCfg = {}) {
  const el = document.getElementById("typewriter");
  if (!el || !Array.isArray(phrases) || !phrases.length) return;
  clearTimeout(state.typewriterTimer);
  const typeMs = Math.max(16, Number(styleCfg.typeMs ?? styleCfg.typewriterMs) || 45), deleteMs = Math.max(12, Number(styleCfg.deleteMs) || Math.round(typeMs * 0.65)), holdMs = Math.max(100, Number(styleCfg.holdMs) || 900), nextDelayMs = Math.max(50, Number(styleCfg.nextDelayMs) || 260);
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;left:-9999px;top:-9999px;visibility:hidden;width:${el.clientWidth || 300}px;font:${getComputedStyle(el).font};line-height:${getComputedStyle(el).lineHeight};`;
  probe.textContent = phrases.reduce((a, b) => (b.length > a.length ? b : a), "");
  document.body.appendChild(probe);
  el.style.minHeight = `${Math.max(28, Math.ceil(probe.getBoundingClientRect().height))}px`;
  el.style.overflow = "hidden";
  probe.remove();
  let pi = 0, ci = 0, deleting = false;
  const step = () => {
    const phrase = phrases[pi] || "";
    if (!deleting) { ci += 1; el.textContent = phrase.slice(0, ci); if (ci >= phrase.length) { deleting = true; state.typewriterTimer = setTimeout(step, holdMs); return; } state.typewriterTimer = setTimeout(step, typeMs); }
    else { ci -= 1; el.textContent = phrase.slice(0, Math.max(0, ci)); if (ci <= 0) { deleting = false; pi = (pi + 1) % phrases.length; state.typewriterTimer = setTimeout(step, nextDelayMs); return; } state.typewriterTimer = setTimeout(step, deleteMs); }
  };
  state.typewriterTimer = setTimeout(step, typeMs);
}

function renderHeroName() {
  const el = document.getElementById("owner-name");
  if (!el) return;
  const segs = state.config?.hero?.nameSegments;
  el.innerHTML = Array.isArray(segs) && segs.length
    ? segs.map((s) => `<span style="${s.color ? `color:${esc(s.color)};` : ""}">${esc(s.text || "")}</span>`).join("")
    : esc(state.config?.owner || "");
}

function renderCornerWidget() {
  const cfg = state.config?.cornerWidget || {};
  document.getElementById("bench-corner")?.remove();
  cancelAnimationFrame(state.cornerLoopId);
  if (cfg.enabled === false) return;

  const placement = cfg.placement || "header";
  const box = document.createElement("aside");
  box.id = "bench-corner";
  const baseArt = String(cfg.ascii || " .::.:.. \n :*#%#*:\n #%@@@%#\n *%@%@#*\n  :*#*:  ");
  const lines = baseArt.split(/\r?\n/);
  const maxCols = Math.max(6, ...lines.map((l) => l.length));
  const fontPx = Math.max(7, Math.min(12, Math.floor(210 / maxCols)));

  if (placement === "floating") {
    box.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:40;max-width:min(280px,calc(100vw - 24px));background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 10px;box-shadow:0 8px 24px rgba(0,0,0,.35);";
  } else {
    box.style.cssText = "flex:0 1 auto;min-width:150px;max-width:100%;background:transparent;border:1px dashed var(--line);border-radius:10px;padding:8px 10px;align-self:center;";
  }
  box.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:0.68rem;color:var(--muted);"><span>${esc(cfg.title || "BENCH // SWIRL")}</span><button id="corner-toggle" type="button" style="background:none;border:0;color:inherit;cursor:pointer;">_</button></div><pre id="corner-art" style="margin:6px 0 0;font-size:${fontPx}px;line-height:1.08;overflow:auto;max-width:100%;touch-action:none;user-select:none;"></pre>`;

  const heroHost = document.getElementById("hero-corner-slot") || document.getElementById("owner-name")?.parentElement;
  if (placement === "header" && heroHost) {
    if (heroHost.id !== "hero-corner-slot") {
      heroHost.style.display = "flex";
      heroHost.style.flexWrap = "wrap";
      heroHost.style.gap = "16px";
      heroHost.style.alignItems = "center";
      heroHost.style.justifyContent = "space-between";
    }
    heroHost.appendChild(box);
  } else {
    document.body.appendChild(box);
  }

  const pre = document.getElementById("corner-art");
  let mx = 0.5, swirl = 0, collapsed = false;
  const setPt = (cx) => { const r = box.getBoundingClientRect(); mx = (cx - r.left) / Math.max(1, r.width); swirl = 1; };
  box.addEventListener("pointermove", (e) => setPt(e.clientX));
  box.addEventListener("touchmove", (e) => { const t = e.touches?.[0]; if (t) setPt(t.clientX); }, { passive: true });
  document.getElementById("corner-toggle")?.addEventListener("click", () => { collapsed = !collapsed; pre.classList.toggle("hidden", collapsed); });

  const tick = () => {
    if (!collapsed && pre) {
      swirl = Math.max(0, swirl - 0.015);
      const shift = Math.round(Math.sin(performance.now() * 0.002 + mx * 6) * (1 + swirl * 3));
      pre.textContent = lines.map((line, i) => {
        if (!line.length) return "";
        const n = ((i % 2 === 0 ? shift : -shift) % line.length + line.length) % line.length;
        return line.slice(n) + line.slice(0, n);
      }).join("\n");
    }
    state.cornerLoopId = requestAnimationFrame(tick);
  };
  state.cornerLoopId = requestAnimationFrame(tick);
}

function emitCursorEvent(eventName, el = null) {
  state.cursorEvent = eventName;
  const trail = document.getElementById("cursor-trail");
  const cfg = state.config?.cursorTrail || {};
  if (!trail || cfg.enabled === false || cfg.mode === "off") return;

  const rule = (cfg.eventRules || []).find((r) => r?.event === eventName) || {};
  let glyph = rule.glyph || cfg.defaultGlyph || "✦";
  let color = rule.color || cfg.defaultColor || "var(--accent)";
  let scale = eventName === "click" ? 1.35 : 1;
  let tag = rule.label || (cfg.mode === "code" ? eventName : "");

  if (typeof state.cursorHookFn === "function") {
    try {
      const custom = state.cursorHookFn(eventName, el, { lightMode: state.lightMode, gameActive: state.gameActive });
      if (custom && typeof custom === "object") {
        if (custom.glyph) glyph = custom.glyph;
        if (custom.color) color = custom.color;
        if (custom.scale) scale = custom.scale;
        if (custom.label) tag = custom.label;
      }
    } catch (_) {}
  }

  trail.style.color = color;
  trail.style.transform = `translate3d(var(--cx,-100px),var(--cy,-100px),0) translate(-50%,-50%) scale(${scale})`;
  trail.innerHTML = `${cfg.mode === "ring" ? '<span style="display:inline-grid;place-items:center;width:28px;height:28px;border:1px solid currentColor;border-radius:999px;">' : ""}${esc(glyph)}${cfg.mode === "ring" ? "</span>" : ""}${tag ? `<span style="margin-left:4px;font-size:10px;opacity:.85;">${esc(tag)}</span>` : ""}`;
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
  el.style.cssText = "position:fixed;left:0;top:0;z-index:9990;pointer-events:none;font-family:monospace;font-size:14px;transition:transform 80ms ease-out;will-change:transform;";
  document.body.appendChild(el);
  emitCursorEvent("idle");

  let tx = -100, ty = -100, x = -100, y = -100;
  window.addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; }, { passive: true });
  document.addEventListener("mouseover", (e) => {
    const target = e.target.closest("a,button,.card,[data-log],[data-expand]");
    if (target) emitCursorEvent(target.matches(".card") ? "hover-card" : "hover-interactive", target);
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

function allItems() { return [...(state.projects?.sections || []).flatMap((s) => s.items || []), ...(state.tbd?.entries || [])]; }

function renderHeader() {
  const c = state.config || {};
  document.title = c.siteTitle || `${c.owner || "Portfolio"} — Portfolio`;
  applyFavicon(); applyHeroFrameless(); renderHeroName();
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || ""; };
  setText("owner-role", c.role); setText("owner-bio", c.hero?.bio); setText("hw-strip", c.hwStrip);
  applyThemeConfig(); applyProceduralPattern();
  startTypewriter(c.hero?.greetings, c.hero?.style || {});

  const socialsEl = document.getElementById("socials");
  if (socialsEl) socialsEl.innerHTML = (c.socials || []).filter((s) => s?.url).map((s) => `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noreferrer">${ICONS[String(s.key || s.label || "").toLowerCase()] || ""}<span>${esc(s.label || s.key)}</span></a>`).join("");

  const footerEl = document.getElementById("footer");
  if (footerEl) {
    const f = c.footer || {}, links = (f.links || []).filter((l) => l?.label && l?.url).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noreferrer">${esc(l.label)}</a>`).join(" · ");
    footerEl.innerHTML = `<div class="footer-hero"><span class="badge">${esc(f.mark || "© 2026")}</span><strong>${esc(f.title || c.owner || "")}</strong>${f.tagline ? `<p>${esc(f.tagline)}</p>` : ""}${f.note ? `<p class="meta">${esc(f.note)}</p>` : ""}${links ? `<div class="footer-links">${links}</div>` : ""}</div>`;
  }
}

function openArchiveModal(title, items) {
  emitCursorEvent("archive-open");
  document.getElementById("archive-modal")?.remove();
  const modal = document.createElement("div");
  modal.id = "archive-modal";
  modal.style.cssText = "position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:16px;";
  modal.innerHTML = `<div class="card" style="width:min(860px,100%);max-height:85vh;overflow:auto;"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;"><h3 style="margin:0;">${esc(title)} — All Entries (${items.length})</h3><button class="btn" id="close-archive" type="button">Close</button></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;">${items.map((it) => `<article class="card" style="padding:10px;">${it._cover ? `<img src="${esc(it._cover)}" alt="" style="width:100%;height:96px;object-fit:cover;border-radius:6px;margin-bottom:8px;" />` : ""}<div class="meta">${esc(it.date || it.status || "")}</div><strong>${esc(it.title || it.id)}</strong>${it.kind === "log" ? `<div style="margin-top:8px;"><button class="btn" data-archive-log="${esc(it.id)}" type="button">Open Log</button></div>` : ""}</article>`).join("")}</div></div>`;
  document.body.appendChild(modal);
  document.getElementById("close-archive")?.addEventListener("click", () => { modal.remove(); emitCursorEvent("idle"); });
  modal.querySelectorAll("[data-archive-log]").forEach((b) => b.addEventListener("click", () => { modal.remove(); openLogPage(b.dataset.archiveLog); }));
}

async function renderCappedSection(secId, title, items, cap, overflowMode, extraPrefix = "") {
  const ordered = [...(items || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const withCovers = await Promise.all(ordered.map(async (it) => ({ ...it, _cover: await resolveCover(it) })));
  const shown = withCovers.slice(0, cap), extraCount = Math.max(0, withCovers.length - shown.length);
  const cardsHtml = shown.map((item) => {
    const kind = item.kind || "static", canPeek = kind === "expand" && Boolean(item.details || item.log?.subtitle);
    const btns = [canPeek && `<button class="btn" data-expand="${esc(item.id)}" type="button">Details</button>`, kind === "log" && `<button class="btn primary" data-log="${esc(item.id)}" type="button">Open project log</button>`, item.repoUrl && `<a class="btn" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">Repo</a>`].filter(Boolean).join("");
    return `<article class="card" style="${item.cardStyle?.borderColor ? `--card-border:${esc(item.cardStyle.borderColor)};` : ""}${item.cardStyle?.color ? `color:${esc(item.cardStyle.color)};` : ""}">${item._cover ? `<img class="card-cover" src="${esc(item._cover)}" alt="${esc(item.title)}" />` : ""}<div class="card-head"><h3>${esc(item.title)}</h3><span class="badge">${item.pinned ? "Pinned · " : ""}${esc(item.status || "")}</span></div>${item.summary ? `<p>${inlineFormat(item.summary)}</p>` : ""}${canPeek ? `<div class="card-peek">${inlineFormat(item.details)}</div>` : ""}${btns ? `<div class="card-actions">${btns}</div>` : ""}</article>`;
  }).join("");
  const gridClass = overflowMode === "scroll" && extraCount > 0 ? 'style="display:flex;overflow-x:auto;gap:12px;padding-bottom:8px;scroll-snap-type:x mandatory;"' : "";
  const moreBtn = extraCount > 0 ? `<button class="btn" data-open-archive="${esc(secId)}" type="button">View all ${withCovers.length} (${overflowMode === "scroll" ? "Grid" : "+" + extraCount})</button>` : "";
  return { html: `<div class="sec-head" id="${esc(secId)}"><h2>${esc(title)}</h2>${moreBtn}</div>${extraPrefix}<div class="cards-grid" ${gridClass}>${cardsHtml}</div>`, archiveItems: withCovers };
}

async function renderSinglePage() {
  const view = document.getElementById("view");
  if (!view) return;
  const defaultCap = Math.max(1, Number(state.config?.sectionCap) || 4), defaultOverflow = state.config?.sectionOverflow || "scroll", archives = {};
  const secResults = await Promise.all((state.projects?.sections || []).map(async (sec) => { const r = await renderCappedSection(sec.id, sec.title, sec.items, sec.cap ?? defaultCap, sec.overflow ?? defaultOverflow); archives[sec.id] = r.archiveItems; return r.html; }));
  const tbd = state.tbd || {}, quotes = (tbd.quotes || []).map((q) => `<blockquote class="quote-box">“${esc(q.text)}” <span class="meta">— ${esc(q.context || "")}</span></blockquote>`).join("");
  const tbdRes = await renderCappedSection("tbd", state.config?.tbdTab?.label || "Art & Misc", tbd.entries || [], tbd.cap ?? defaultCap, tbd.overflow ?? "grid", quotes);
  archives.tbd = tbdRes.archiveItems;
  const expRows = (state.resume?.experience || []).map((e) => `<div class="exp-row"><span class="exp-period">${esc(e.period || "")}</span><div><h3 class="exp-role">${esc(e.role || "")}</h3><div class="exp-org">${esc(e.org || "")}</div><p class="meta">${esc(e.notes || "")}</p></div><span class="badge">${esc(e.tag || "Entry")}</span></div>`).join("");
  const eduRows = (state.resume?.education || []).map((e) => `<p><strong>${esc(e.school)}</strong> — ${esc(e.degree)} <span class="meta">(${esc(e.period)})</span><br />${esc(e.notes || "")}</p>`).join("");
  view.innerHTML = `${secResults.join("")}<div class="sec-head" id="experience"><h2>Work Experience</h2></div><div class="exp-list">${expRows}</div><div class="sec-head" id="resume"><h2>Resume & Details</h2></div><div class="cards-grid"><article class="card"><h3>Summary</h3><p>${esc(state.resume?.summary || "")}</p></article><article class="card"><h3>Education</h3>${eduRows}</article></div>${tbdRes.html}`;
  view.querySelectorAll("[data-expand]").forEach((b) => b.addEventListener("click", () => b.closest(".card")?.classList.toggle("peek-open")));
  view.querySelectorAll("[data-log]").forEach((b) => b.addEventListener("click", () => openLogPage(b.dataset.log)));
  view.querySelectorAll("[data-open-archive]").forEach((b) => b.addEventListener("click", () => openArchiveModal(b.dataset.openArchive, archives[b.dataset.openArchive] || [])));
}

async function openLogPage(itemId, updateHash = true) {
  const item = allItems().find((x) => x.id === itemId);
  if (!item) return;
  state.activeLogId = itemId;
  if (updateHash) location.hash = `log=${encodeURIComponent(itemId)}`;
  const cover = await resolveCover(item), log = item.log || {}, page = document.getElementById("log-view"), chrome = document.getElementById("site-chrome");
  if (!page || !chrome) return;
  chrome.classList.add("hidden"); page.classList.remove("hidden");
  page.innerHTML = `<button class="btn" id="back-to-site" type="button">${esc(cfgLabels().backToSite || "← Back to portfolio")}</button><p class="meta" style="margin-top:14px;">${esc(item.status || "Project Log")}</p><h1>${esc(item.title)}</h1>${cover ? `<img class="log-hero-img" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""}${log.markdown ? renderMarkdownLog(log.markdown, cover || "") : `<p>${inlineFormat(item.summary || "")}</p>`}`;
  document.getElementById("back-to-site")?.addEventListener("click", () => { state.activeLogId = null; page.classList.add("hidden"); chrome.classList.remove("hidden"); });
  window.scrollTo({ top: 0, behavior: "instant" });
}

function showThemeEgg(text) {
  const el = document.getElementById("theme-egg");
  if (!el) return;
  const egg = state.config?.themeEgg || {};
  if (Math.random() > Math.max(0, Math.min(1, Number(egg.chance ?? 1)))) return;
  el.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);max-width:calc(100vw - 24px);overflow-wrap:anywhere;z-index:95;padding:8px 14px;border-radius:8px;background:var(--panel);border:1px solid var(--line);";
  el.textContent = text; el.classList.remove("hidden");
  clearTimeout(state.eggTimer); state.eggTimer = setTimeout(() => el.classList.add("hidden"), Math.max(300, Number(egg.durationMs ?? 1800)));
}

function setLightMode(on, showEgg = false) {
  state.lightMode = on;
  localStorage.setItem("theme", on ? "light" : "dark");
  document.body.classList.toggle("light-mode", on);
  applyThemeConfig();
  const btn = document.getElementById("theme-toggle");
  if (btn) { btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? "Dark Mode" : "Light Mode"; }
  if (showEgg) { const egg = state.config?.themeEgg || {}; showThemeEgg(on ? (egg.lightText || "Let there be light!") : (egg.darkText || "We all hate eye strain")); }
  emitCursorEvent(on ? "light-on" : "dark-on");
}

function startMiniGame() {
  const canvas = document.getElementById("game-canvas"), scoreEl = document.getElementById("game-score"), stage = document.getElementById("game-stage");
  if (!canvas || !scoreEl) return;
  if (stage && !stage.querySelector(".game-touch-bar")) {
    const bar = document.createElement("div"); bar.className = "game-touch-bar"; bar.style.cssText = "display:flex;gap:10px;margin-top:10px;justify-content:center;";
    bar.innerHTML = `<button class="btn" id="game-left-btn" type="button" style="flex:1;max-width:160px;padding:12px;">◀ Left</button><button class="btn" id="game-right-btn" type="button" style="flex:1;max-width:160px;padding:12px;">Right ▶</button>`;
    canvas.insertAdjacentElement("afterend", bar);
  }
  canvas.style.touchAction = "none";
  const ctx = canvas.getContext("2d"), keys = new Set();
  let touchDir = 0, touchX = null;
  const down = (e) => keys.add(e.key.toLowerCase()), up = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener("keydown", down); window.addEventListener("keyup", up);
  const leftBtn = document.getElementById("game-left-btn"), rightBtn = document.getElementById("game-right-btn");
  const lOn = () => { touchDir = -1; }, rOn = () => { touchDir = 1; }, clr = () => { touchDir = 0; };
  leftBtn?.addEventListener("pointerdown", lOn); rightBtn?.addEventListener("pointerdown", rOn); window.addEventListener("pointerup", clr); window.addEventListener("pointercancel", clr);
  const onTouch = (e) => { const t = e.touches?.[0]; if (!t) return; const r = canvas.getBoundingClientRect(); touchX = ((t.clientX - r.left) / Math.max(1, r.width)) * canvas.width; };
  const onEnd = () => { touchX = null; };
  canvas.addEventListener("touchstart", onTouch, { passive: true }); canvas.addEventListener("touchmove", onTouch, { passive: true }); canvas.addEventListener("touchend", onEnd, { passive: true });
  let px = canvas.width / 2, score = 0, frame = 0; const drops = [];
  const tick = () => {
    if (!state.gameActive) { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); leftBtn?.removeEventListener("pointerdown", lOn); rightBtn?.removeEventListener("pointerdown", rOn); window.removeEventListener("pointerup", clr); window.removeEventListener("pointercancel", clr); canvas.removeEventListener("touchstart", onTouch); canvas.removeEventListener("touchmove", onTouch); canvas.removeEventListener("touchend", onEnd); return; }
    frame += 1;
    if (keys.has("arrowleft") || keys.has("a") || touchDir < 0) px -= 6.5;
    if (keys.has("arrowright") || keys.has("d") || touchDir > 0) px += 6.5;
    if (touchX !== null) px += (touchX - px) * 0.28;
    px = Math.max(18, Math.min(canvas.width - 18, px));
    if (frame % 24 === 0) drops.push({ x: 20 + Math.random() * (canvas.width - 40), y: -8, v: 2.5 + Math.min(4, score * 0.08) });
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--bg").trim() || "#0d0f12"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#dce2d5"; ctx.fillRect(px - 16, canvas.height - 24, 32, 10);
    for (let i = drops.length - 1; i >= 0; i -= 1) { const d = drops[i]; d.y += d.v; ctx.fillRect(d.x - 5, d.y - 5, 10, 10); if (Math.abs(d.x - px) < 20 && d.y > canvas.height - 32 && d.y < canvas.height - 12) { score = 0; drops.length = 0; scoreEl.textContent = "Score: 0 (reset)"; break; } if (d.y > canvas.height + 12) { drops.splice(i, 1); score += 1; scoreEl.textContent = `Score: ${score}`; } }
    state.gameLoopId = requestAnimationFrame(tick);
  };
  state.gameLoopId = requestAnimationFrame(tick);
}

function setGameMode(on) {
  state.gameActive = on;
  document.body.classList.toggle("crt-phosphor", on);
  applyThemeConfig();
  emitCursorEvent(on ? "crt-on" : "idle");
  const stage = document.getElementById("game-stage");
  if (stage) stage.classList.toggle("hidden", !on);
  cancelAnimationFrame(state.gameLoopId);
  if (on && stage) {
    requestAnimationFrame(() => { stage.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => { const r = stage.getBoundingClientRect(); window.scrollTo({ top: Math.max(0, window.scrollY + r.top - Math.max(16, (window.innerHeight - r.height) / 2)), behavior: "smooth" }); }, 260); });
    startMiniGame();
  }
}

async function applyDropInBackground() {
  const cfgBg = toWebPath(state.config?.bgImage);
  if (state.config?.bgDim != null) document.documentElement.style.setProperty("--bg-dim", String(state.config.bgDim));
  if (cfgBg && await probeImage(cfgBg)) { document.documentElement.style.setProperty("--bg-photo", `url("${cfgBg}")`); document.body.classList.add("has-bg-photo"); }
}

async function init() {
  const [config, projects, tbd, resume] = await Promise.all([
    loadJson("./data/site.config.json"),
    loadJson("./data/projects.json"),
    loadJson("./data/tbdname.json", { quotes: [], entries: [] }),
    loadJson("./data/resume.json", { summary: "", pdfUrl: "", experience: [], education: [] }),
  ]);
  state.config = config; state.projects = projects; state.tbd = tbd; state.resume = resume;

  const savedTheme = localStorage.getItem("theme");
  setLightMode(savedTheme ? savedTheme === "light" : config?.defaultTheme === "light", false);

  renderHeader();
  renderCornerWidget();
  initCursorTrail();
  await applyDropInBackground();
  await renderSinglePage();

  if (location.hash.startsWith("#log=")) await openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  document.getElementById("theme-toggle")?.addEventListener("click", () => setLightMode(!state.lightMode, true));
  document.getElementById("game-toggle")?.addEventListener("click", () => setGameMode(!state.gameActive));
}

init().catch((err) => {
  const view = document.getElementById("view");
  if (view) view.innerHTML = `<article class="card"><h3>Load Error</h3><p class="meta">${esc(err.message)}</p></article>`;
});