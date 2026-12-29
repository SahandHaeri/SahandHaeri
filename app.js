const state = {
  config: null,
  projects: null,
  tbd: null,
  resume: null,
  lightMode: false,
  activeLogId: null,
  gameActive: false,
  gameLoopId: null,
  heroArtLoopId: null,
  heroArtCarouselTimer: null,
  heroArtFadeTimer: null,
  heroArtIndex: 0,
  eggTimer: null,
  typewriterTimer: null,
  sectionPages: new Map(),
  archiveCache: new Map(),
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

const normalizeHex = (v = "") => {
  const s = String(v || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return "#" + [...s.slice(1)].map((c) => c + c).join("").toLowerCase();
  }
  return "";
};

const relativeLuminance = (hex) => {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const toLin = (c) => {
    const v = parseInt(c, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = toLin(norm.slice(1, 3));
  const g = toLin(norm.slice(3, 5));
  const b = toLin(norm.slice(5, 7));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Mirrors the hero header's light-mode safety while preserving explicit overrides.
const resolveThemedColor = ({
  darkColor = "",
  lightColor = "",
  fallbackVar = "var(--ink)",
  lockInLight = false,
  mode = "dark",
  kind = "text",
}) => {
  const darkHex = normalizeHex(darkColor);
  const lightHex = normalizeHex(lightColor);
  if (mode === "crt") return fallbackVar;
  if (mode === "dark") return darkHex || fallbackVar;
  if (lockInLight && darkHex) return darkHex;
  if (lightHex) return lightHex;
  if (!darkHex) return fallbackVar;
  const lum = relativeLuminance(darkHex);
  if (lum === null) return fallbackVar;
  if (kind === "border") return lum > 0.65 ? "var(--line)" : darkHex;
  return lum > 0.52 ? fallbackVar : darkHex;
};

const normalizeAssetPath = (src) => {
  if (!src) return null;
  const trimmed = String(src).trim();
  if (trimmed.startsWith("data:")) return trimmed;
  if (/^[a-zA-Z]:\\/.test(trimmed) || trimmed.startsWith("file://")) return null;
  return trimmed.replaceAll("\\", "/").split("?")[0].replace(/^\.\//, "");
};

const toWebPath = (src) => {
  const trimmed = String(src || "").trim();
  if (trimmed.startsWith("data:")) return trimmed;
  const norm = normalizeAssetPath(trimmed);
  return norm ? `./${norm}` : null;
};

const sanitizeSvg = (svg = "", sizePx = 16) => {
  const raw = String(svg).trim();
  if (!raw.startsWith("<svg") || /<script|on\w+=/i.test(raw)) return "";
  const px = Math.max(12, Math.min(48, Number(sizePx) || 16));
  const hasViewBox = /viewBox=/i.test(raw);
  return raw
    .replace(/\s+(width|height)="[^"]*"/gi, "")
    .replace("<svg", `<svg width="${px}" height="${px}" fill="currentColor" aria-hidden="true"${hasViewBox ? "" : ` viewBox="0 0 ${px} ${px}"`}`);
};

const PIN_SVG = `<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M9.828.722a.5.5 0 0 1 .354.146l4.95 4.95a.5.5 0 0 1-.707.707l-.71-.71-3.17 3.17a6 6 0 0 1-1.58 1.07l-2.31 1.05a.5.5 0 0 1-.66-.66l1.05-2.31a6 6 0 0 1 1.07-1.58l3.17-3.17-.71-.71a.5.5 0 0 1 .146-.854Z"/></svg>`;

const renderMarkdownLog = (md = "", heroSrc = "") => {
  const lines = String(md).split(/\r?\n/);
  const out = [];
  let inList = false;
  let skippedCoverLine = false;
  const heroKey = normalizeAssetPath(heroSrc);
  const seenImgs = new Set(heroKey ? [heroKey] : []);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) { out.push("</ol>"); inList = false; }
      continue;
    }
    const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      if (inList) { out.push("</ol>"); inList = false; }
      const rawAlt = (imgMatch[1] || "").trim();
      const altLower = rawAlt.toLowerCase();
      const norm = normalizeAssetPath(imgMatch[2]);
      const web = toWebPath(imgMatch[2]);
      if (!skippedCoverLine && heroKey && (altLower === "cover" || norm === heroKey)) {
        skippedCoverLine = true;
        continue;
      }
      if (norm && seenImgs.has(norm)) continue;
      if (norm) seenImgs.add(norm);
      const isSlotLabel = ["cover", "middle", "middle picture", "bottom", "bottom picture"].includes(altLower);
      const captionText = isSlotLabel ? "" : rawAlt;
      if (web) {
        out.push(
          `<figure class="log-figure"><img class="log-hero-img" src="${esc(web)}" alt="${esc(captionText || rawAlt)}" />${
            captionText ? `<figcaption class="meta">${inlineFormat(captionText)}</figcaption>` : ""
          }</figure>`
        );
      }
      continue;
    }
    if (line.startsWith("### ")) {
      if (inList) { out.push("</ol>"); inList = false; }
      out.push(`<h3>${inlineFormat(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      if (inList) { out.push("</ol>"); inList = false; }
      out.push(`<h2>${inlineFormat(line.slice(3))}</h2>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inList) { out.push('<ol class="log-steps">'); inList = true; }
      out.push(`<li>${inlineFormat(line.replace(/^\d+\.\s+/, ""))}</li>`);
    } else {
      if (inList) { out.push("</ol>"); inList = false; }
      out.push(`<p>${inlineFormat(line)}</p>`);
    }
  }
  if (inList) out.push("</ol>");
  return out.join("");
};

const cfgLabels = () => state.config?.labels || {};

const getSectionActionConfig = (secId, fallbackUrl = "", fallbackLabel = "") => {
  const cfg = state.config?.sectionActions?.[secId];
  if (cfg && typeof cfg === "object") {
    const mode = ["grid", "link", "downloader"].includes(cfg.mode) ? cfg.mode : (cfg.url ? "link" : "grid");
    const files = Array.isArray(cfg.files) ? cfg.files.filter((f) => f && f.url) : [];
    return {
      label: (cfg.label || fallbackLabel || (mode === "downloader" ? "Downloads" : "Explore more")).trim(),
      mode,
      url: (cfg.url || fallbackUrl || "").trim(),
      files,
    };
  }
  if (fallbackUrl) {
    return { label: (fallbackLabel || cfgLabels().exploreAll || "Explore more →").trim(), mode: "link", url: fallbackUrl.trim(), files: [] };
  }
  return null;
};

const getSectionCarouselConfig = (secId) => {
  const cfg = state.config?.sectionCarousel?.[secId] || {};
  let showcaseCount = 2;
  if (cfg.showcaseCount !== undefined) {
    showcaseCount = Math.max(0, Math.min(2, Number(cfg.showcaseCount) || 0));
  } else if (cfg.showcaseTopTwo === false) {
    showcaseCount = 0;
  }
  return {
    limit: Math.max(1, Math.min(24, Number(cfg.limit ?? 4) || 4)),
    showcaseCount,
    showViewMore: cfg.showViewMore !== false,
  };
};

const getSectionDescription = (secId, fallback = "") => {
  if (secId === "tbd" && state.tbd?.description) return String(state.tbd.description);
  const fromCfg = state.config?.sectionDescriptions?.[secId];
  if (typeof fromCfg === "string" && fromCfg.trim()) return fromCfg.trim();
  return String(fallback || "").trim();
};

const getActiveCrtGame = () => {
  const cfg = state.config?.crtGame || {};
  const games = Array.isArray(cfg.games) ? cfg.games : [];
  const active = games.find((g) => g && g.id === cfg.activeGameId) || null;
  return {
    buttonLabel: (cfg.buttonLabel || "CRT Game").trim(),
    stageTitle: (cfg.stageTitle || "CHAIN DRIFT DODGE (Left/Right or A/D)").trim(),
    phosphorColor: /^#[0-9a-fA-F]{6}$/.test(cfg.phosphorColor || "") ? cfg.phosphorColor : "#7dff9e",
    showRepo: cfg.showRepo !== false,
    active,
    games,
  };
};

const ICONS = {
  github: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.34c-2.22.48-2.69-1.07-2.69-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>`,
  linkedin: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M1.78 1h12.44A.78.78 0 0 1 15 1.78v12.44a.78.78 0 0 1-.78.78H1.78A.78.78 0 0 1 1 14.22V1.78A.78.78 0 0 1 1.78 1ZM5.14 6.2H3.16V12.6h1.98V6.2ZM4.15 3.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm8.69 5.56c0-1.86-1-2.72-2.33-2.72-1.07 0-1.55.59-1.82 1V6.2H6.71c.03.56 0 6.4 0 6.4h1.98V9.03c0-.19.01-.38.07-.52.16-.38.51-.78 1.11-.78.78 0 1.1.6 1.1 1.47V12.6h1.98V8.86Z"/></svg>`,
  vsco: `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="2.1"/></svg>`,
};

async function loadJson(path, fallback = null) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) {
    if (fallback !== null) return fallback;
    throw new Error(`Failed ${path} (${res.status})`);
  }
  return res.json();
}

function probeImage(src) {
  const clean = toWebPath(src);
  if (!clean) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(clean);
    img.onerror = () => resolve(null);
    img.src = clean.startsWith("data:") ? clean : `${clean}?v=${Date.now()}`;
  });
}

function extractMarkdownCover(item) {
  const md = item?.log?.markdown;
  if (typeof md !== "string") return null;
  const m = md.match(/^!\[(.*?)\]\((.*?)\)/m);
  return m ? m[2] : null;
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
  const mdCover = extractMarkdownCover(item);
  if (mdCover) {
    const hit = await probeImage(mdCover);
    if (hit) return hit;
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
  } else if (lower.endsWith(".svg") || fav.startsWith("data:image/svg+xml")) {
    link.type = "image/svg+xml";
    link.href = fav;
  } else if (lower.endsWith(".png") || fav.startsWith("data:image/png")) {
    link.type = "image/png";
    link.href = fav;
  } else if (lower.endsWith(".webp") || fav.startsWith("data:image/webp")) {
    link.type = "image/webp";
    link.href = fav;
  } else if (lower.endsWith(".gif") || fav.startsWith("data:image/gif")) {
    link.type = "image/gif";
    link.href = fav;
  } else if (lower.endsWith(".ico")) {
    link.type = "image/x-icon";
    link.href = fav;
  } else {
    link.removeAttribute("type");
    link.href = fav;
  }
}

function applyThemeConfig() {
  const cfg = state.config || {};
  const crt = getActiveCrtGame();
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const pal = cfg.theme?.[mode] || {};
  const tc = pal.textColors || {};
  const hero = cfg.hero || {};
  const lockInLight = Boolean(hero.lockColorInLight);
  const allowCustomHero = mode !== "light" || lockInLight;
  const root = document.documentElement.style;
  const setVar = (k, v) => (v ? root.setProperty(k, v) : root.removeProperty(k));

  setVar("--crt-phosphor", crt.phosphorColor);
  setVar("--bg", pal.bg);
  setVar("--panel", pal.panel);
  setVar("--line", pal.line);
  setVar("--ink", state.gameActive ? crt.phosphorColor : (tc.body || pal.text));
  setVar("--muted", tc.muted || pal.muted);
  setVar("--accent", state.gameActive ? crt.phosphorColor : (tc.accent || pal.accent));
  setVar("--color-name", (allowCustomHero && hero.nameColor) ? hero.nameColor : (tc.name || pal.nameColor || (mode === "light" ? "#0b0d10" : tc.body)));
  setVar("--color-role", (allowCustomHero && hero.roleColor) ? hero.roleColor : (tc.role || tc.accent));
  setVar("--color-bio", (allowCustomHero && hero.bioColor) ? hero.bioColor : (tc.bio || tc.muted));
  setVar("--color-typewriter", (allowCustomHero && hero.typewriterColor) ? hero.typewriterColor : (tc.typewriter || tc.body));
  setVar("--color-hw", (allowCustomHero && hero.hwColor) ? hero.hwColor : (tc.hwStrip || tc.muted));
  setVar("--color-headings", tc.headings || tc.body);
  setVar("--color-nav", tc.nav || tc.muted);
  setVar("--color-nav-active", tc.navActive || tc.accent);
}

function applyHeroStyle(s = {}) {
  const root = document.documentElement.style;
  if (s.font) root.setProperty("--hero-font", s.font);
  if (s.sizeRem) root.setProperty("--hero-size", `${s.sizeRem}rem`);
  if (s.weight) root.setProperty("--hero-weight", String(s.weight));
  root.setProperty("--hero-style", s.italic ? "italic" : "normal");
  if (s.maxWidthPx) root.setProperty("--hero-maxw", `${Number(s.maxWidthPx)}px`);
  if (s.minHeightPx != null) root.setProperty("--hero-min-h", `${Number(s.minHeightPx)}px`);
  if (s.padY != null) root.setProperty("--hero-pad-y", `${Number(s.padY)}px`);
  if (s.padX != null) root.setProperty("--hero-pad-x", `${Number(s.padX)}px`);
  if (s.artWidthPx) root.setProperty("--hero-art-w", `${Number(s.artWidthPx)}px`);
}

function renderHeroName() {
  const el = document.getElementById("owner-name");
  if (!el) return;
  const hero = state.config?.hero || {};
  const ownerText = String(state.config?.owner || "");
  const charColors = Array.isArray(hero.nameCharColors) ? hero.nameCharColors : [];
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const lockInLight = Boolean(hero.lockColorInLight);
  if (charColors.length && mode !== "crt") {
    el.innerHTML = [...ownerText].map((ch, i) => {
      const col = resolveThemedColor({ darkColor: charColors[i], fallbackVar: "", lockInLight, mode, kind: "text" });
      return col ? `<span style="color:${esc(col)};">${esc(ch)}</span>` : esc(ch);
    }).join("");
    return;
  }
  el.textContent = ownerText;
}

function getHeroArtSlides(cfg) {
  const base = {
    mode: cfg.mode || "ascii",
    mediaUrl: cfg.mediaUrl || "",
    ascii: cfg.ascii || state.config?.cornerWidget?.ascii || "",
    particleStyle: cfg.particleStyle || "dots",
    particleDensity: cfg.particleDensity || 20,
    customGlyphs: cfg.customGlyphs || "",
    alt: cfg.alt || "Hero artwork",
  };
  const items = Array.isArray(cfg.items) ? cfg.items.filter((it) => it && (it.mediaUrl || it.ascii || it.mode === "particles")) : [];
  if (items.length) return items.map((it) => ({ ...base, ...it }));
  return [base];
}

function mountHeroArtSlide(slot, slide, animateIn = false) {
  cancelAnimationFrame(state.heroArtLoopId);
  const mode = slide.mode || "ascii";
  const src = toWebPath(slide.mediaUrl);

  let innerHtml = "";
  if ((mode === "image" || mode === "gif") && src) {
    innerHtml = `<img src="${esc(src)}" alt="${esc(slide.alt || "Hero artwork")}" />`;
  } else if (mode === "particles") {
    innerHtml = `<canvas id="hero-particle-canvas" width="280" height="180"></canvas>`;
  } else {
    const art = String(slide.ascii || "  .-^-.  \n /  |  \\ \n|--(*)--|\n \\  |  / \n  `-v-'  ");
    innerHtml = `<pre>${esc(art)}</pre>`;
  }

  slot.innerHTML = `<div class="hero-art-stage${animateIn ? " is-fading" : ""}">${innerHtml}</div>`;
  const stage = slot.querySelector(".hero-art-stage");

  if (mode === "particles") {
    const canvas = document.getElementById("hero-particle-canvas");
    const ctx = canvas.getContext("2d");
    const customPool = String(slide.customGlyphs || slide.ascii || "").replace(/\s+/g, "");
    const pool = customPool || (slide.particleStyle === "glyph" ? "✦◈░▒▓+·" : "•");
    const density = Math.max(8, Math.min(34, Number(slide.particleDensity) || 20));
    const rows = Math.max(6, Math.round(density * 0.55));
    const pts = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < density; c++) {
        const bx = ((c + 0.5) / density) * canvas.width;
        const by = ((r + 0.5) / rows) * canvas.height;
        pts.push({ bx, by, x: bx, y: by, ch: pool[(r * density + c) % pool.length] });
      }
    }
    let pointer = { x: -999, y: -999, active: false };
    canvas.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer = { x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width, y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height, active: true };
    });
    canvas.addEventListener("pointerleave", () => { pointer.active = false; });
    const tick = () => {
      const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#7dff9e";
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = accent;
      ctx.font = "10px monospace";
      for (const p of pts) {
        let tx = p.bx, ty = p.by;
        if (pointer.active) {
          const dx = p.bx - pointer.x, dy = p.by - pointer.y, dist = Math.hypot(dx, dy);
          if (dist < 48 && dist > 0.1) { const push = (48 - dist) * 0.55; tx += (dx / dist) * push; ty += (dy / dist) * push; }
        }
        p.x += (tx - p.x) * 0.18;
        p.y += (ty - p.y) * 0.18;
        if (slide.particleStyle === "dots" && !customPool) { ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillText(p.ch, p.x, p.y);
      }
      state.heroArtLoopId = requestAnimationFrame(tick);
    };
    state.heroArtLoopId = requestAnimationFrame(tick);
  }

  if (animateIn && stage) {
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove("is-fading")));
  }
}

function renderHeroArtSlot(animateTransition = false) {
  cancelAnimationFrame(state.heroArtLoopId);
  clearTimeout(state.heroArtCarouselTimer);
  clearTimeout(state.heroArtFadeTimer);
  const slot = document.getElementById("hero-art-slot");
  const hero = document.getElementById("hero");
  const cfg = state.config?.heroArt || {};
  if (!slot || !hero) return;

  if (!cfg.enabled) {
    slot.classList.add("hidden");
    slot.innerHTML = "";
    hero.classList.remove("has-art");
    return;
  }
  slot.classList.remove("hidden");
  hero.classList.add("has-art");

  const slides = getHeroArtSlides(cfg);
  const useCarousel = Boolean(cfg.carousel) && slides.length > 1;
  const idx = useCarousel ? (state.heroArtIndex % slides.length) : 0;
  const slide = slides[idx] || slides[0];

  const prevStage = slot.querySelector(".hero-art-stage");
  if (animateTransition && prevStage) {
    prevStage.classList.add("is-fading");
    state.heroArtFadeTimer = setTimeout(() => {
      mountHeroArtSlide(slot, slide, true);
    }, 260);
  } else {
    mountHeroArtSlide(slot, slide, false);
  }

  if (useCarousel) {
    const interval = Math.max(1200, Number(cfg.intervalMs) || 4200);
    state.heroArtCarouselTimer = setTimeout(() => {
      state.heroArtIndex = (state.heroArtIndex + 1) % slides.length;
      renderHeroArtSlot(true);
    }, interval);
  }
}

function startTypewriter(phrases = [], styleCfg = {}, greetingColors = []) {
  const el = document.getElementById("typewriter");
  const lineEl = el?.closest(".typewriter-line");
  if (!el || !Array.isArray(phrases) || !phrases.length) return;
  clearTimeout(state.typewriterTimer);

  const typeMs = Math.max(16, Number(styleCfg.typeMs ?? styleCfg.typewriterMs) || 45);
  const deleteMs = Math.max(12, Number(styleCfg.deleteMs) || Math.round(typeMs * 0.65));
  const holdMs = Math.max(100, Number(styleCfg.holdMs) || 900);
  const nextDelayMs = Math.max(50, Number(styleCfg.nextDelayMs) || 260);

  const targetBox = lineEl || el;
  const widthPx = Math.max(180, (targetBox.clientWidth || 320) - 24);
  const probe = document.createElement("div");
  const cs = getComputedStyle(targetBox);
  probe.style.cssText = `position:fixed;left:-9999px;top:-9999px;visibility:hidden;width:${widthPx}px;font:${cs.font};line-height:${cs.lineHeight};`;
  probe.textContent = phrases.reduce((a, b) => (b.length > a.length ? b : a), "") + "_";
  document.body.appendChild(probe);
  const reserved = Math.max(38, Math.ceil(probe.getBoundingClientRect().height) + 4);
  targetBox.style.minHeight = `${reserved}px`;
  targetBox.style.overflow = "hidden";
  probe.remove();

  let pi = 0, ci = 0, deleting = false;
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const lockInLight = Boolean(state.config?.hero?.lockColorInLight);
  const applyPhraseColor = (idx) => {
    const custom = Array.isArray(greetingColors) ? greetingColors[idx] : "";
    const resolved = resolveThemedColor({ darkColor: custom, fallbackVar: "", lockInLight, mode, kind: "text" });
    el.style.color = mode === "crt" ? "" : resolved;
  };

  const step = () => {
    const phrase = phrases[pi] || "";
    applyPhraseColor(pi);
    if (!deleting) {
      ci += 1;
      el.textContent = phrase.slice(0, ci);
      if (ci >= phrase.length) { deleting = true; state.typewriterTimer = setTimeout(step, holdMs); return; }
      state.typewriterTimer = setTimeout(step, typeMs);
    } else {
      ci -= 1;
      el.textContent = phrase.slice(0, Math.max(0, ci));
      if (ci <= 0) { deleting = false; pi = (pi + 1) % phrases.length; applyPhraseColor(pi); state.typewriterTimer = setTimeout(step, nextDelayMs); return; }
      state.typewriterTimer = setTimeout(step, deleteMs);
    }
  };
  state.typewriterTimer = setTimeout(step, typeMs);
}

function allItems() {
  return [...(state.projects?.sections || []).flatMap((s) => s.items || []), ...(state.tbd?.entries || [])];
}

function orderedSectionEntries() {
  const c = state.config || {};
  const tbdLabel = c.tbdTab?.label || "Art & Misc";
  const metaMap = new Map();
  for (const s of (state.projects?.sections || [])) metaMap.set(s.id, { id: s.id, title: s.title, kind: "project", section: s });
  metaMap.set("experience", { id: "experience", title: "Work Experience", kind: "experience" });
  metaMap.set("resume", { id: "resume", title: "Resume & Details", navLabel: "Resume", kind: "resume" });
  metaMap.set("tbd", { id: "tbd", title: tbdLabel, kind: "tbd" });

  const result = [], seen = new Set();
  for (const id of (Array.isArray(c.sectionOrder) ? c.sectionOrder : [])) {
    if (metaMap.has(id) && !seen.has(id)) { seen.add(id); result.push(metaMap.get(id)); }
  }
  for (const [id, entry] of metaMap.entries()) {
    if (!seen.has(id)) { seen.add(id); result.push(entry); }
  }
  return result;
}

function renderNewsBars() {
  const hwEl = document.getElementById("hw-strip");
  const newsEl = document.getElementById("news-bars");
  const cfg = state.config || {};
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const lockInLight = Boolean(cfg.hero?.lockColorInLight);

  if (hwEl) {
    const hidden = Boolean(cfg.hwStripHidden) || !String(cfg.hwStrip || "").trim();
    hwEl.classList.toggle("hidden", hidden);
    hwEl.textContent = cfg.hwStrip || "";
  }
  if (newsEl) {
    const rawBars = (Array.isArray(cfg.newsBars) ? cfg.newsBars : []).filter(
      (b) => b && b.visible !== false && String(b.text || "").trim()
    );
    const ordered = rawBars
      .map((b, idx) => ({ b, idx }))
      .sort((a, b) => ((b.b.pinned ? 1 : 0) - (a.b.pinned ? 1 : 0)) || (a.idx - b.idx))
      .map((e) => e.b);

    newsEl.innerHTML = ordered.map((b) => {
      const col = resolveThemedColor({
        darkColor: b.color,
        lightColor: b.lightColor,
        fallbackVar: "var(--ink)",
        lockInLight,
        mode,
        kind: "text",
      });
      const style = mode === "crt" ? "" : ` style="color:${esc(col)};"`;
      const pinBadge = b.pinned ? `<span class="pin-pill">${PIN_SVG}<span>PINNED</span></span>` : "";
      const labelHtml = b.title ? `<strong class="news-label">${esc(b.title)}</strong>` : "";
      const dateHtml = b.date ? `<span class="news-date">${esc(b.date)}</span>` : "";
      return `
        <div class="hw-strip news-row"${style}>
          <div class="news-main">
            ${pinBadge}
            ${labelHtml}
            <span class="news-text">${inlineFormat(b.text)}</span>
          </div>
          ${dateHtml}
        </div>
      `;
    }).join("");
  }
}

function renderSocials() {
  const socials = (Array.isArray(state.config?.socials) ? state.config.socials : []).filter(
    (s) => s && (String(s.url || "").trim() || String(s.handle || s.label || "").trim())
  );
  const el = document.getElementById("socials");
  if (!el) return;
  el.innerHTML = socials.map((s) => {
    const kind = s.kind === "id" ? "id" : "link";
    const key = String(s.key || s.label || "").toLowerCase();
    const px = Math.max(12, Math.min(36, Number(s.iconHeight ?? s.sizePx) || 16));
    const logoType = s.logoType || (s.imageUrl ? "image" : (s.svg ? "svg" : "preset"));
    const imgSrc = toWebPath(s.imageUrl || "");
    const defaultInvert = logoType === "image" ? "none" : "dark";
    const invertMode = ["dark", "always", "none"].includes(s.invertMode) ? s.invertMode : defaultInvert;
    const invClass = invertMode === "always" ? " invert-always" : invertMode === "dark" ? " invert-in-dark" : "";

    let iconHtml = "";
    if (logoType === "image" && imgSrc) {
      iconHtml = `<img class="social-icon-img${invClass}" src="${esc(imgSrc)}" alt="" style="height:${px}px;" />`;
    } else if (s.svg) {
      iconHtml = sanitizeSvg(s.svg, px).replace("<svg ", `<svg class="${invClass.trim()}" `);
    } else if (ICONS[key]) {
      iconHtml = ICONS[key].replace('width="16" height="16"', `width="${px}" height="${px}"`);
      if (invClass) iconHtml = iconHtml.replace("<svg ", `<svg class="${invClass.trim()}" `);
    } else if (s.icon) {
      iconHtml = `<span>${esc(s.icon)}</span>`;
    }

    const text = String(s.label || s.handle || key).trim();
    if (kind === "id" || !String(s.url || "").trim()) {
      return `<span class="social-link social-id-chip">${iconHtml}<span>${esc(text)}</span></span>`;
    }
    return `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noreferrer">${iconHtml}<span>${esc(text)}</span></a>`;
  }).join("");
}

function renderGameCredit() {
  const c = state.config || {};
  const crt = getActiveCrtGame();
  const gc = crt.active || c.gameCredit || {};
  const creditEl = document.getElementById("game-credit");
  const titleEl = document.getElementById("game-title-label");
  const toggleBtn = document.getElementById("game-toggle");
  if (toggleBtn) toggleBtn.textContent = crt.buttonLabel;
  if (titleEl) titleEl.textContent = crt.active ? (crt.active.title || crt.stageTitle) : crt.stageTitle;
  if (creditEl) {
    const repoUrl = gc.repoUrl || c.gameCredit?.repoUrl || "";
    const repoLabel = gc.repoLabel || c.gameCredit?.repoLabel || "Repo";
    creditEl.innerHTML =
      `<span class="badge">${esc(gc.badge || c.gameCredit?.badge || "Computer Graphics")}</span>` +
      `<span>${esc(gc.title || c.gameCredit?.title || "2D Avoider Game")} — ${esc(gc.note || c.gameCredit?.note || "")}</span>` +
      (crt.showRepo && repoUrl ? `<a href="${esc(repoUrl)}" target="_blank" rel="noreferrer">${esc(repoLabel)}</a>` : "");
  }
}

function renderHeader() {
  const c = state.config || {};
  document.title = c.siteTitle || `${c.owner || "Portfolio"} — Portfolio`;
  applyFavicon();
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || ""; };
  renderHeroName();
  setText("owner-role", c.role);
  setText("owner-bio", c.hero?.bio);
  renderNewsBars();
  applyThemeConfig();
  applyHeroStyle(c.hero?.style);
  renderHeroArtSlot(false);
  startTypewriter(c.hero?.greetings, c.hero?.style || {}, c.hero?.greetingColors || []);
  renderSocials();
  renderGameCredit();

  const jumpEl = document.getElementById("jump-links");
  if (jumpEl) jumpEl.innerHTML = orderedSectionEntries().map((e) => `<a href="#${esc(e.id)}">${esc(e.navLabel || e.title)}</a>`).join("");

  const footerEl = document.getElementById("footer");
  if (footerEl) {
    const f = c.footer || {};
    const align = ["left", "center", "right"].includes(f.align) ? f.align : "center";
    const flexAlign = align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
    document.documentElement.style.setProperty("--footer-align", flexAlign);
    document.documentElement.style.setProperty("--footer-text-align", align);
    footerEl.classList.toggle("footer-plain", f.boxed === false);

    const links = Array.isArray(f.links) ? f.links.filter((l) => l && typeof l === "object" && l.label && l.url) : [];
    const linksHtml = links.length ? `<div class="footer-links">${links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noreferrer">${esc(l.label)}</a>`).join(" · ")}</div>` : "";
    const hasContent = f.mark || f.title || f.tagline || f.note || linksHtml;
    footerEl.innerHTML = hasContent
      ? `<div class="footer-hero">${f.mark ? `<span class="badge">${esc(f.mark)}</span>` : ""}${f.title ? `<strong class="footer-title">${esc(f.title)}</strong>` : ""}${f.tagline ? `<p class="footer-tagline">${esc(f.tagline)}</p>` : ""}${f.note ? `<p class="meta footer-note">${esc(f.note)}</p>` : ""}${linksHtml}</div>`
      : "";
  }
}

async function openLogPage(itemId, updateHash = true) {
  const item = allItems().find((x) => x.id === itemId);
  if (!item) return;
  state.activeLogId = itemId;
  if (updateHash) location.hash = `log=${encodeURIComponent(itemId)}`;
  const cover = await resolveCover(item);
  const log = item.log || {};
  const labels = cfgLabels();
  const contentHtml = typeof log.markdown === "string" && log.markdown.trim() ? renderMarkdownLog(log.markdown, cover || "") : `<p>${inlineFormat(item.summary || "")}</p>`;
  const page = document.getElementById("log-view");
  const chrome = document.getElementById("site-chrome");
  if (!page || !chrome) return;
  chrome.classList.add("hidden");
  page.classList.remove("hidden");
  page.innerHTML = `
    <button class="btn" id="back-to-site" type="button">${esc(labels.backToSite || "← Back to portfolio")}</button>
    <p class="meta" style="margin-top:14px;">${esc(item.status || "Project Log")}</p>
    <h1>${esc(item.title)}</h1>
    ${log.subtitle ? `<p class="bio">${inlineFormat(log.subtitle)}</p>` : ""}
    ${cover ? `<img class="log-hero-img" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""}
    ${contentHtml}
    ${item.repoUrl ? `<p style="margin-top:20px;"><a class="btn primary" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">${esc(labels.openRepo || "Open repository →")}</a></p>` : ""}
  `;
  document.getElementById("back-to-site")?.addEventListener("click", closeLogPage);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function closeLogPage() {
  state.activeLogId = null;
  if (location.hash.startsWith("#log=")) history.replaceState(null, "", "#");
  document.getElementById("log-view")?.classList.add("hidden");
  document.getElementById("site-chrome")?.classList.remove("hidden");
}

function orderShowcaseItems(items = []) {
  return [...items].map((item, idx) => ({ item, idx })).sort((a, b) => ((b.item?.pinned ? 1 : 0) - (a.item?.pinned ? 1 : 0)) || (a.idx - b.idx)).map((e) => e.item);
}

async function buildCardsHtml(items, opts = {}) {
  const labels = cfgLabels();
  const list = items || [];
  const mode = state.gameActive ? "crt" : state.lightMode ? "light" : "dark";
  const lockInLight = Boolean(state.config?.hero?.lockColorInLight);
  const showcaseCount = opts.page === 0 ? Math.max(0, Math.min(2, Number(opts.showcaseCount ?? (opts.showcaseTopTwo ? 2 : 0)) || 0)) : 0;
  const effectiveShowcase = showcaseCount === 2 && list.length < 2 ? (list.length === 1 ? 1 : 0) : showcaseCount;
  const useShowcase = effectiveShowcase > 0 && list.length >= effectiveShowcase;
  const showcaseClass = useShowcase ? (effectiveShowcase === 1 ? " has-showcase showcase-one" : " has-showcase showcase-two") : "";

  const cards = await Promise.all(list.map(async (item, idx) => {
    const cover = item._cover !== undefined ? item._cover : await resolveCover(item);
    const kind = item.kind || "static";
    const style = item.cardStyle || {};
    const canPeek = kind === "expand" && Boolean(item.details || item.log?.subtitle);
    const btns = [
      canPeek && `<button class="btn" data-expand="${esc(item.id)}" type="button">${esc(labels.details || "Details")}</button>`,
      kind === "log" && `<button class="btn primary" data-log="${esc(item.id)}" type="button">${esc(labels.openLog || "Open project log")}</button>`,
      item.repoUrl && `<a class="btn" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">${esc(labels.repo || "Repo")}</a>`,
    ].filter(Boolean).join("");
    const textCol = resolveThemedColor({
      darkColor: style.color,
      lightColor: style.lightColor,
      fallbackVar: "var(--ink)",
      lockInLight,
      mode,
      kind: "text",
    });
    const borderCol = resolveThemedColor({
      darkColor: style.borderColor,
      lightColor: style.lightBorderColor,
      fallbackVar: "var(--line)",
      lockInLight,
      mode,
      kind: "border",
    });
    const customStyle = [
      `--card-border:${esc(borderCol)};`,
      mode === "crt" ? "" : `color:${esc(textCol)};`,
    ].filter(Boolean).join("");
    return `<article class="card${useShowcase && idx < effectiveShowcase ? " showcase-card" : ""}" data-item-id="${esc(item.id)}" data-can-peek="${canPeek ? "1" : "0"}" style="${customStyle}">${
      cover ? `<img class="card-cover" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""
    }<div class="card-head"><h3>${esc(item.title)}</h3><span class="badge">${esc(item.status || "")}</span></div>${
      item.summary ? `<p>${inlineFormat(item.summary)}</p>` : ""
    }${canPeek ? `<div class="card-peek">${inlineFormat(item.details)}</div>` : ""}${btns ? `<div class="card-actions">${btns}</div>` : ""}</article>`;
  }));
  return `<div class="cards-grid${showcaseClass}">${cards.join("")}</div>`;
}

function openStartMenuIndex(title, options = {}) {
  const mode = options.mode === "downloader" ? "downloader" : "grid";
  const items = Array.isArray(options.items) ? options.items : [];
  const files = Array.isArray(options.files) ? options.files : [];
  document.getElementById("start-menu-index")?.remove();
  const backdrop = document.createElement("div");
  backdrop.id = "start-menu-index";
  backdrop.className = "start-index-backdrop";
  const gridHtml = mode === "downloader"
    ? (files.length ? files.map((f) => {
        const href = toWebPath(f.url) || f.url;
        const fileName = f.name || decodeURIComponent(String(f.url).split("/").pop() || "file");
        const ext = (fileName.split(".").pop() || "FILE").toUpperCase();
        return `<article class="start-index-item"><span class="start-index-file-ext">${esc(ext)}</span><strong style="font-size:0.9rem;overflow-wrap:anywhere;">${esc(fileName)}</strong>${f.note ? `<p class="meta" style="margin:0;font-size:0.78rem;">${esc(f.note)}</p>` : ""}<div style="margin-top:auto;"><a class="btn primary" href="${esc(href)}" download="${esc(fileName)}">Download</a></div></article>`;
      }).join("") : `<p class="meta">No files configured for this downloader yet.</p>`)
    : (items.length ? items.map((it) => {
        const kind = it.kind || "static";
        const hasPeek = kind === "expand" && Boolean(it.details || it.log?.subtitle);
        const actionHtml = kind === "log" ? `<button class="btn primary" data-idx-log="${esc(it.id)}" type="button">Open Log</button>` : hasPeek ? `<button class="btn" data-idx-expand="${esc(it.id)}" type="button">Details</button>` : it.repoUrl ? `<a class="btn" href="${esc(it.repoUrl)}" target="_blank" rel="noreferrer">Repo</a>` : `<span class="meta" style="font-size:0.75rem;">Static entry</span>`;
        return `<article class="start-index-item">${it._cover ? `<img src="${esc(it._cover)}" alt="${esc(it.title)}" />` : ""}<div style="display:flex;justify-content:space-between;gap:6px;align-items:baseline;"><strong style="font-size:0.9rem;">${esc(it.title)}</strong><span class="badge">${esc(kind)}</span></div><p class="meta" style="margin:0;font-size:0.78rem;">${esc(it.summary || it.details || "")}</p><div style="margin-top:auto;">${actionHtml}</div></article>`;
      }).join("") : `<p class="meta">No entries in this section.</p>`);
  backdrop.innerHTML = `<div class="start-index-panel" role="dialog" aria-modal="true" aria-label="${esc(title)} index"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid var(--line);padding-bottom:10px;"><div><strong>${esc(title)}</strong><span class="meta"> — ${mode === "downloader" ? "File Downloader" : "Index Grid"} (${mode === "downloader" ? files.length + " files" : items.length + " entries"})</span></div><button class="btn" id="close-start-menu" type="button">Close</button></div><div class="start-index-grid">${gridHtml}</div></div>`;
  document.body.appendChild(backdrop);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop || e.target.id === "close-start-menu") backdrop.remove(); });
  backdrop.querySelectorAll("[data-idx-log]").forEach((b) => b.addEventListener("click", () => { backdrop.remove(); openLogPage(b.dataset.idxLog); }));
  backdrop.querySelectorAll("[data-idx-expand]").forEach((b) => b.addEventListener("click", () => {
    const targetId = b.dataset.idxExpand;
    backdrop.remove();
    const card = document.querySelector(`.card[data-item-id="${CSS.escape(targetId)}"]`);
    if (card) { card.classList.add("peek-open"); card.scrollIntoView({ behavior: "smooth", block: "center" }); }
  }));
}

function renderActionControl(secId, actionCfg) {
  if (!actionCfg) return "";
  if (actionCfg.mode === "link" && actionCfg.url) return `<a class="btn sec-action-btn" href="${esc(actionCfg.url)}" target="_blank" rel="noreferrer">${esc(actionCfg.label)}</a>`;
  return `<button class="btn sec-action-btn" data-sec-action="${esc(secId)}" type="button">${esc(actionCfg.label)}</button>`;
}

async function renderShowcaseSection(secId, title, rawItems, prefixHtml = "", fallbackHref = "", fallbackDesc = "") {
  const ordered = orderShowcaseItems(rawItems);
  const withCovers = await Promise.all(ordered.map(async (it) => ({ ...it, _cover: await resolveCover(it) })));
  state.archiveCache.set(secId, { title, items: withCovers });
  const { limit, showcaseCount, showViewMore } = getSectionCarouselConfig(secId);
  const totalPages = Math.max(1, Math.ceil(withCovers.length / limit));
  const page = Math.min(state.sectionPages.get(secId) || 0, totalPages - 1);
  const hasPaging = totalPages > 1;
  const hasOverflow = withCovers.length > limit;
  const shown = withCovers.slice(page * limit, page * limit + limit);
  const actionCfg = getSectionActionConfig(secId, fallbackHref);
  const desc = getSectionDescription(secId, fallbackDesc);
  const controls = [
    hasPaging && `<button class="btn" data-sec-prev="${esc(secId)}" type="button" ${page === 0 ? "disabled" : ""}>◀</button>`,
    hasPaging && `<span class="meta">${page + 1}/${totalPages}</span>`,
    hasPaging && `<button class="btn" data-sec-next="${esc(secId)}" type="button" ${page >= totalPages - 1 ? "disabled" : ""}>▶</button>`,
    hasOverflow && showViewMore && `<button class="btn sec-action-btn" data-sec-more="${esc(secId)}" type="button">View more (${withCovers.length - limit})</button>`,
    renderActionControl(secId, actionCfg),
  ].filter(Boolean).join("");
  return `<section class="sec-block" data-sec-id="${esc(secId)}"><div class="sec-head" id="${esc(secId)}"><h2>${esc(title)}</h2><div class="sec-controls">${controls}</div></div>${desc ? `<blockquote class="quote-box">${inlineFormat(desc)}</blockquote>` : ""}${prefixHtml}<div class="sec-cards-wrap">${await buildCardsHtml(shown, { page, showcaseCount })}</div></section>`;
}

function renderExperienceSection() {
  const rows = (state.resume?.experience || []).map((e) => `
    <div class="exp-row">
      <div class="exp-body">
        <h3 class="exp-role">${esc(e.role || "")}</h3>
        <div class="exp-org">${esc(e.org || "")}</div>
        <p class="meta" style="margin:2px 0 0;">${esc(e.notes || "")}</p>
      </div>
      <div class="exp-meta">
        <span class="badge">${esc(e.tag || "Entry")}</span>
        <span class="exp-period">${esc(e.period || "TBD")}</span>
      </div>
    </div>
  `).join("");
  const note = (state.config?.experienceMeta || "").trim();
  const desc = getSectionDescription("experience");
  return `<section class="sec-block" data-sec-id="experience"><div class="sec-head" id="experience"><h2>Work Experience</h2>${note ? `<span class="meta">${esc(note)}</span>` : ""}</div>${desc ? `<blockquote class="quote-box">${inlineFormat(desc)}</blockquote>` : ""}<div class="exp-list">${rows}</div></section>`;
}

function renderResumeSection() {
  const r = state.resume || {};
  const fallbackHref = state.config?.sectionLinks?.resume || r.pdfUrl || "";
  const fallbackFiles = Array.isArray(r.files) && r.files.length ? r.files : (r.pdfUrl ? [{ name: decodeURIComponent(String(r.pdfUrl).split("/").pop() || "cv.pdf"), url: r.pdfUrl, note: "Primary CV" }] : []);
  const cfg = state.config?.sectionActions?.resume;
  const actionCfg = cfg
    ? { label: (cfg.label || "Download PDF").trim(), mode: cfg.mode || (fallbackFiles.length > 1 ? "downloader" : "link"), url: (cfg.url || fallbackHref || "").trim(), files: Array.isArray(cfg.files) && cfg.files.length ? cfg.files : fallbackFiles }
    : (fallbackFiles.length > 1 ? { label: "Downloads", mode: "downloader", url: fallbackHref, files: fallbackFiles } : (fallbackHref ? { label: "Download PDF →", mode: "link", url: fallbackHref, files: fallbackFiles } : null));
  state.archiveCache.set("resume", { title: "Resume & Details", items: [], files: actionCfg?.files || fallbackFiles });
  const desc = getSectionDescription("resume");
  const edu = (r.education || []).map((e) => `<p><strong>${esc(e.school)}</strong> — ${esc(e.degree)} <span class="meta">(${esc(e.period)})</span><br />${esc(e.notes || "")}</p>`).join("");
  return `<section class="sec-block" data-sec-id="resume"><div class="sec-head" id="resume"><h2>Resume &amp; Details</h2><div class="sec-controls">${renderActionControl("resume", actionCfg)}</div></div>${desc ? `<blockquote class="quote-box">${inlineFormat(desc)}</blockquote>` : ""}<div class="cards-grid"><article class="card"><h3>Summary</h3><p>${esc(r.summary || "")}</p></article><article class="card"><h3>Education</h3>${edu || `<p class="meta">Add entries in data/resume.json.</p>`}</article></div></section>`;
}

function bindCardEvents(root) {
  root.querySelectorAll("[data-expand]").forEach((b) => b.addEventListener("click", () => b.closest(".card")?.classList.toggle("peek-open")));
  root.querySelectorAll("[data-log]").forEach((b) => b.addEventListener("click", () => openLogPage(b.dataset.log)));
}

async function renderSinglePage() {
  const view = document.getElementById("view");
  if (!view) return;
  const links = state.config?.sectionLinks || {};
  const tbd = state.tbd || {};
  const quotes = (tbd.quotes || []).map((q) => `<blockquote class="quote-box">“${esc(q.text)}” <span class="meta">— ${esc(q.context || "")}</span></blockquote>`).join("");
  const blocks = [];
  for (const entry of orderedSectionEntries()) {
    if (entry.kind === "project") blocks.push(await renderShowcaseSection(entry.section.id, entry.section.title, entry.section.items || [], "", links[entry.section.id] || "", entry.section.description || ""));
    else if (entry.kind === "experience") blocks.push(renderExperienceSection());
    else if (entry.kind === "resume") blocks.push(renderResumeSection());
    else if (entry.kind === "tbd") blocks.push(await renderShowcaseSection("tbd", entry.title, tbd.entries || [], quotes, links.tbd || "", tbd.description || ""));
  }
  view.innerHTML = blocks.join("");
  bindCardEvents(view);

  view.querySelectorAll("[data-sec-prev]").forEach((btn) => btn.addEventListener("click", () => { const id = btn.dataset.secPrev; state.sectionPages.set(id, Math.max(0, (state.sectionPages.get(id) || 0) - 1)); renderSinglePage(); }));
  view.querySelectorAll("[data-sec-next]").forEach((btn) => btn.addEventListener("click", () => { const id = btn.dataset.secNext; state.sectionPages.set(id, (state.sectionPages.get(id) || 0) + 1); renderSinglePage(); }));
  view.querySelectorAll("[data-sec-more]").forEach((btn) => btn.addEventListener("click", () => { const entry = state.archiveCache.get(btn.dataset.secMore); if (entry) openStartMenuIndex(entry.title, { mode: "grid", items: entry.items }); }));
  view.querySelectorAll("[data-sec-action]").forEach((btn) => btn.addEventListener("click", () => {
    const secId = btn.dataset.secAction;
    const cache = state.archiveCache.get(secId);
    const act = getSectionActionConfig(secId, secId === "resume" ? (state.resume?.pdfUrl || "") : "");
    if (!act) return;
    if (act.mode === "downloader") openStartMenuIndex(cache?.title || secId, { mode: "downloader", files: act.files?.length ? act.files : (cache?.files || []) });
    else openStartMenuIndex(cache?.title || secId, { mode: "grid", items: cache?.items || [] });
  }));

  view.querySelectorAll(".sec-cards-wrap").forEach((wrap) => {
    const secId = wrap.closest(".sec-block")?.dataset.secId;
    if (!secId) return;
    let startX = 0;
    wrap.addEventListener("touchstart", (e) => { startX = e.touches?.[0]?.clientX || 0; }, { passive: true });
    wrap.addEventListener("touchend", (e) => {
      const dx = (e.changedTouches?.[0]?.clientX || 0) - startX;
      const cache = state.archiveCache.get(secId);
      const { limit } = getSectionCarouselConfig(secId);
      if (!cache || cache.items.length <= limit) return;
      const totalPages = Math.ceil(cache.items.length / limit);
      const cur = state.sectionPages.get(secId) || 0;
      if (dx < -55) { state.sectionPages.set(secId, Math.min(totalPages - 1, cur + 1)); renderSinglePage(); }
      else if (dx > 55) { state.sectionPages.set(secId, Math.max(0, cur - 1)); renderSinglePage(); }
    }, { passive: true });
  });
}

function ensureTouchControls(stage, canvas) {
  if (!stage || stage.querySelector(".game-touch-bar")) return;
  const bar = document.createElement("div");
  bar.className = "game-touch-bar";
  bar.style.cssText = "display:flex;gap:10px;margin-top:10px;justify-content:center;";
  bar.innerHTML = `<button class="btn" id="game-left-btn" type="button" style="flex:1;max-width:160px;padding:12px;">◀ Left</button><button class="btn" id="game-right-btn" type="button" style="flex:1;max-width:160px;padding:12px;">Right ▶</button>`;
  canvas.insertAdjacentElement("afterend", bar);
}

function startMiniGame() {
  const canvas = document.getElementById("game-canvas");
  const scoreEl = document.getElementById("game-score");
  const stage = document.getElementById("game-stage");
  const frame = document.getElementById("game-custom-frame");
  const crt = getActiveCrtGame();
  if (!canvas || !scoreEl) return;

  if (crt.active && String(crt.active.html || "").trim()) {
    canvas.classList.add("hidden");
    stage?.querySelector(".game-touch-bar")?.classList.add("hidden");
    if (frame) {
      frame.classList.remove("hidden");
      const phosphor = crt.phosphorColor;
      const wrapped = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#07110b;color:${phosphor};font-family:monospace;overflow:hidden;height:100%;}</style></head><body>${crt.active.html}</body></html>`;
      frame.srcdoc = wrapped;
      scoreEl.textContent = `Mode: ${crt.active.title || "Custom"}`;
    }
    return;
  }

  if (frame) { frame.classList.add("hidden"); frame.srcdoc = ""; }
  canvas.classList.remove("hidden");
  ensureTouchControls(stage, canvas);
  stage?.querySelector(".game-touch-bar")?.classList.remove("hidden");
  canvas.style.touchAction = "none";
  const ctx = canvas.getContext("2d");
  const keys = new Set();
  let touchDir = 0, touchTargetX = null;
  const down = (e) => keys.add(e.key.toLowerCase());
  const up = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener("keydown", down); window.addEventListener("keyup", up);
  const leftBtn = document.getElementById("game-left-btn"), rightBtn = document.getElementById("game-right-btn");
  const setLeftOn = () => { touchDir = -1; }, setRightOn = () => { touchDir = 1; }, clearDir = () => { touchDir = 0; };
  leftBtn?.addEventListener("pointerdown", setLeftOn); rightBtn?.addEventListener("pointerdown", setRightOn);
  window.addEventListener("pointerup", clearDir); window.addEventListener("pointercancel", clearDir);
  const onTouchMove = (e) => { const t = e.touches?.[0]; if (!t) return; const rect = canvas.getBoundingClientRect(); touchTargetX = ((t.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width; };
  const onTouchEnd = () => { touchTargetX = null; };
  canvas.addEventListener("touchstart", onTouchMove, { passive: true }); canvas.addEventListener("touchmove", onTouchMove, { passive: true }); canvas.addEventListener("touchend", onTouchEnd, { passive: true });

  let px = canvas.width / 2, score = 0, frameCount = 0;
  const drops = [];
  const cleanup = () => {
    window.removeEventListener("keydown", down); window.removeEventListener("keyup", up);
    leftBtn?.removeEventListener("pointerdown", setLeftOn); rightBtn?.removeEventListener("pointerdown", setRightOn);
    window.removeEventListener("pointerup", clearDir); window.removeEventListener("pointercancel", clearDir);
    canvas.removeEventListener("touchstart", onTouchMove); canvas.removeEventListener("touchmove", onTouchMove); canvas.removeEventListener("touchend", onTouchEnd);
  };
  const tick = () => {
    if (!state.gameActive) { cleanup(); return; }
    frameCount += 1;
    if (keys.has("arrowleft") || keys.has("a") || touchDir < 0) px -= 6.5;
    if (keys.has("arrowright") || keys.has("d") || touchDir > 0) px += 6.5;
    if (touchTargetX !== null) px += (touchTargetX - px) * 0.28;
    px = Math.max(18, Math.min(canvas.width - 18, px));
    if (frameCount % 24 === 0) drops.push({ x: 20 + Math.random() * (canvas.width - 40), y: -8, v: 2.5 + Math.min(4, score * 0.08) });
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--bg").trim() || "#0d0f12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#dce2d5";
    ctx.fillRect(px - 16, canvas.height - 24, 32, 10);
    for (let i = drops.length - 1; i >= 0; i -= 1) {
      const d = drops[i]; d.y += d.v;
      ctx.fillRect(d.x - 5, d.y - 5, 10, 10);
      if (Math.abs(d.x - px) < 20 && d.y > canvas.height - 32 && d.y < canvas.height - 12) { score = 0; drops.length = 0; scoreEl.textContent = "Score: 0 (reset)"; break; }
      if (d.y > canvas.height + 12) { drops.splice(i, 1); score += 1; scoreEl.textContent = `Score: ${score}`; }
    }
    state.gameLoopId = requestAnimationFrame(tick);
  };
  state.gameLoopId = requestAnimationFrame(tick);
}

function centerGameStage() {
  const stage = document.getElementById("game-stage");
  if (!stage) return;
  requestAnimationFrame(() => {
    stage.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      const rect = stage.getBoundingClientRect();
      const idealTop = window.scrollY + rect.top - Math.max(16, (window.innerHeight - rect.height) / 2);
      if (Math.abs(window.scrollY - idealTop) > 48) window.scrollTo({ top: Math.max(0, idealTop), behavior: "smooth" });
    }, 260);
  });
}

function setGameMode(on) {
  state.gameActive = on;
  document.body.classList.toggle("crt-phosphor", on);
  document.body.classList.toggle("game-focus", on);
  applyThemeConfig();
  renderHeroName();
  renderNewsBars();
  renderGameCredit();
  startTypewriter(state.config?.hero?.greetings, state.config?.hero?.style || {}, state.config?.hero?.greetingColors || []);
  renderSinglePage();
  document.getElementById("game-toggle")?.setAttribute("aria-pressed", String(on));
  document.getElementById("game-stage")?.classList.toggle("hidden", !on);
  cancelAnimationFrame(state.gameLoopId);
  if (!on) {
    const frame = document.getElementById("game-custom-frame");
    if (frame) { frame.classList.add("hidden"); frame.srcdoc = ""; }
  } else {
    centerGameStage();
    startMiniGame();
  }
  updateMatDimming();
}

function showThemeEgg(text) {
  const el = document.getElementById("theme-egg");
  if (!el || !text) return;
  const eggCfg = state.config?.themeEgg || {};
  if (Math.random() > Math.max(0, Math.min(1, Number(eggCfg.chance ?? 1)))) return;
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(state.eggTimer);
  state.eggTimer = setTimeout(() => el.classList.add("hidden"), Math.max(300, Number(eggCfg.durationMs ?? 1800)));
}

function setLightMode(on, showEgg = false) {
  state.lightMode = on;
  localStorage.setItem("theme", on ? "light" : "dark");
  document.body.classList.toggle("light-mode", on);
  applyThemeConfig();
  renderHeroName();
  renderNewsBars();
  if (state.config?.hero?.greetings) startTypewriter(state.config.hero.greetings, state.config.hero.style || {}, state.config.hero.greetingColors || []);
  if (state.projects) renderSinglePage();
  const btn = document.getElementById("theme-toggle");
  if (btn) { btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? "Dark Mode" : "Light Mode"; }
  if (showEgg) {
    const egg = state.config?.themeEgg || {};
    const txt = on ? egg.lightText : egg.darkText;
    if (txt) showThemeEgg(txt);
  }
}

function updateMatDimming() {
  const ratio = Math.max(0, 1 - window.scrollY / (Number(state.config?.bgFadeMaxScroll) || 900));
  if (state.config?.bgDim != null) document.documentElement.style.setProperty("--bg-dim", String(state.config.bgDim));
  else {
    const bgFloor = state.gameActive ? 0.25 : 0.45;
    document.documentElement.style.setProperty("--bg-dim", (bgFloor + (1 - bgFloor) * ratio).toFixed(3));
  }
  const mat = document.querySelector(".mat-header-grid");
  if (!mat || state.config?.showGrid === false) return;
  const floor = state.gameActive ? 0.1 : 0.28;
  const ceil = state.gameActive ? 0.25 : 1;
  mat.style.opacity = String(floor + (ceil - floor) * ratio);
}

window.addEventListener("scroll", updateMatDimming, { passive: true });
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#log=")) openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  else if (state.activeLogId) closeLogPage();
});

async function applyDropInBackground() {
  const cfgBg = toWebPath(state.config?.bgImage);
  if (state.config?.bgDim != null) document.documentElement.style.setProperty("--bg-dim", String(state.config.bgDim));
  if (cfgBg) {
    const hit = await probeImage(cfgBg);
    if (hit) { document.documentElement.style.setProperty("--bg-photo", `url("${hit}")`); document.body.classList.add("has-bg-photo"); return; }
  }
  for (const ext of ["jpg", "png", "webp"]) {
    const hit = await probeImage(`./assets/bg/current.${ext}`);
    if (hit) { document.documentElement.style.setProperty("--bg-photo", `url("${hit}")`); document.body.classList.add("has-bg-photo"); return; }
  }
  document.body.classList.remove("has-bg-photo");
}

async function init() {
  const [config, projects, tbd, resume] = await Promise.all([
    loadJson("./data/site.config.json"),
    loadJson("./data/projects.json"),
    loadJson("./data/tbdname.json", { quotes: [], entries: [], description: "" }),
    loadJson("./data/resume.json", { summary: "", pdfUrl: "", files: [], experience: [], education: [] }),
  ]);
  state.config = config; state.projects = projects; state.tbd = tbd; state.resume = resume;
  const savedTheme = localStorage.getItem("theme");
  setLightMode(savedTheme ? savedTheme === "light" : config?.defaultTheme === "light", false);
  document.body.classList.toggle("no-grid", state.config?.showGrid === false);
  renderHeader();
  await applyDropInBackground();
  await renderSinglePage();
  updateMatDimming();
  if (location.hash.startsWith("#log=")) await openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  document.getElementById("theme-toggle")?.addEventListener("click", () => setLightMode(!state.lightMode, true));
  document.getElementById("game-toggle")?.addEventListener("click", () => setGameMode(!state.gameActive));
}

init().catch((err) => {
  const view = document.getElementById("view");
  if (view) view.innerHTML = `<article class="card"><h3>Load Error</h3><p class="meta">${esc(err.message)}</p></article>`;
});