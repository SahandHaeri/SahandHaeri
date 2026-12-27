const state = {
  config: null,
  projects: null,
  tbd: null,
  resume: null,
  lightMode: localStorage.getItem("theme") === "light",
  activeLogId: null,
  gameActive: false,
  gameLoopId: null,
  eggTimer: null,
  typewriterTimer: null,
};

const esc = (v = "") =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// Supports **bold** and *italic*
const inlineFormat = (txt = "") =>
  esc(txt)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*(?!\*)([^*]+?)\*(?!\*)/g, "$1<em>$2</em>");

const renderMarkdownLog = (md = "") => {
  const lines = String(md).split(/\r?\n/);
  const out = [];
  let inList = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) { out.push("</ol>"); inList = false; }
      continue;
    }
    const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      if (inList) { out.push("</ol>"); inList = false; }
      const src = normalizeAssetPath(imgMatch[2]);
      if (src) out.push(`<figure class="log-figure"><img class="log-hero-img" src="${esc(src)}" alt="${esc(imgMatch[1] || "")}" />${imgMatch[1] ? `<figcaption class="meta">${esc(imgMatch[1])}</figcaption>` : ""}</figure>`);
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

const ICONS = {
  github: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.34c-2.22.48-2.69-1.07-2.69-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>`,
  linkedin: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.78 1h12.44A.78.78 0 0 1 15 1.78v12.44a.78.78 0 0 1-.78.78H1.78A.78.78 0 0 1 1 14.22V1.78A.78.78 0 0 1 1.78 1ZM5.14 6.2H3.16V12.6h1.98V6.2ZM4.15 3.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm8.69 5.56c0-1.86-1-2.72-2.33-2.72-1.07 0-1.55.59-1.82 1V6.2H6.71c.03.56 0 6.4 0 6.4h1.98V9.03c0-.19.01-.38.07-.52.16-.38.51-.78 1.11-.78.78 0 1.1.6 1.1 1.47V12.6h1.98V8.86Z"/></svg>`,
  vsco: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="2.1"/></svg>`,
};

function normalizeAssetPath(src) {
  if (!src) return null;
  const trimmed = String(src).trim();
  if (/^[a-zA-Z]:\\/.test(trimmed) || trimmed.startsWith("file://")) return null;
  return trimmed.replaceAll("\\", "/");
}

async function loadJson(path, fallback = null) {
  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) return fallback !== null ? fallback : Promise.reject(new Error(`Failed ${path} (${res.status})`));
    return await res.json();
  } catch (err) {
    if (fallback !== null) return fallback;
    throw err;
  }
}

function probeImage(src) {
  const clean = normalizeAssetPath(src);
  if (!clean) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(clean);
    img.onerror = () => resolve(null);
    img.src = `${clean}${clean.includes("?") ? "&" : "?"}v=${Date.now()}`;
  });
}

async function resolveCover(item) {
  if (item.showCover === false) return null;
  const slugs = [...new Set([item.slug, item.id, item.id?.split("-")[0]].filter(Boolean))];
  const files = ["cover.jpg", "cover.png", "cover.webp", "1.png", "1.jpg", "1.webp", "01.png", "01.jpg", "01.webp"];
  for (const slug of slugs) {
    for (const file of files) {
      const hit = await probeImage(`./assets/projects/${slug}/${file}`);
      if (hit) return hit;
    }
  }
  return item.featuredImage ? await probeImage(item.featuredImage) : null;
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
  setVar("--color-name", cfg.hero?.style?.color || tc.name || pal.nameColor || tc.body);
  setVar("--color-role", tc.role || tc.accent);
  setVar("--color-bio", tc.bio || tc.muted);
  setVar("--color-typewriter", tc.typewriter || tc.body);
  setVar("--color-hw", tc.hwStrip || tc.muted);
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
}

function startTypewriter(phrases = [], ms = 45) {
  const el = document.getElementById("typewriter");
  if (!el || !Array.isArray(phrases) || !phrases.length) return;
  clearInterval(state.typewriterTimer);
  let pi = 0, ci = 0, deleting = false;
  state.typewriterTimer = setInterval(() => {
    const phrase = phrases[pi] || "";
    ci += deleting ? -1 : 1;
    el.textContent = phrase.slice(0, Math.max(0, ci));
    if (!deleting && ci >= phrase.length + 18) deleting = true;
    if (deleting && ci <= 0) { deleting = false; pi = (pi + 1) % phrases.length; }
  }, Math.max(18, Number(ms) || 45));
}

function allItems() {
  return [...(state.projects?.sections || []).flatMap((s) => s.items || []), ...(state.tbd?.entries || [])];
}

function renderHeader() {
  const c = state.config || {};
  document.title = `${c.owner || "Portfolio"} — Portfolio`;
  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || ""; };

  setText("owner-name", c.owner);
  setText("owner-role", c.role);
  setText("owner-bio", c.hero?.bio);
  setText("hw-strip", c.hwStrip);

  applyThemeConfig();
  applyHeroStyle(c.hero?.style);
  startTypewriter(c.hero?.greetings, c.hero?.style?.typewriterMs || 45);

  const defaults = [
    { key: "github", label: "GitHub", url: c.links?.github || "" },
    { key: "linkedin", label: "LinkedIn", url: c.links?.linkedin || "" },
    { key: "vsco", label: "VSCO", url: c.links?.vsco || "" },
  ];
  const socials = (Array.isArray(c.socials) && c.socials.length ? c.socials : defaults).filter((s) => s?.url);
  const socialsEl = document.getElementById("socials");
  if (socialsEl) {
    socialsEl.innerHTML = socials.map((s) => {
      const key = String(s.key || s.label || "").toLowerCase();
      return `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noreferrer">${ICONS[key] || ""}<span>${esc(s.label || key)}</span></a>`;
    }).join("");
  }

  const tbdLabel = c.tbdTab?.label || "Art & Misc";
  const anchors = [...(c.sections || []), ...(state.projects?.sections || [])].map((s) => ({ id: s.id, label: s.title }));
  const seen = new Set();
  const uniqueAnchors = [...anchors, { id: "experience", label: "Work Experience" }, { id: "resume", label: "Resume" }, { id: "tbd", label: tbdLabel }]
    .filter((a) => a?.id && !seen.has(a.id) && seen.add(a.id));

  const jumpEl = document.getElementById("jump-links");
  if (jumpEl) jumpEl.innerHTML = uniqueAnchors.map((a) => `<a href="#${esc(a.id)}">${esc(a.label)}</a>`).join("");

  const gc = c.gameCredit || {};
  const creditEl = document.getElementById("game-credit");
  if (creditEl) {
    creditEl.innerHTML =
      `<span class="badge">${esc(gc.badge || "Computer Graphics")}</span>` +
      `<span>${esc(gc.title || "2D Avoider Game")} — ${esc(gc.note || "")}</span>` +
      (gc.repoUrl ? `<a href="${esc(gc.repoUrl)}" target="_blank" rel="noreferrer">${esc(gc.repoLabel || "Repo")}</a>` : "");
  }

  const footerEl = document.getElementById("footer");
  if (footerEl) {
    footerEl.innerHTML = [
      c.links?.github && `<a href="${esc(c.links.github)}" target="_blank" rel="noreferrer">GitHub</a>`,
      c.links?.linkedin && `<a href="${esc(c.links.linkedin)}" target="_blank" rel="noreferrer">LinkedIn</a>`,
      c.links?.vsco && `<a href="${esc(c.links.vsco)}" target="_blank" rel="noreferrer">VSCO</a>`,
      c.links?.email && `<a href="mailto:${esc(c.links.email)}">${esc(c.links.email)}</a>`,
    ].filter(Boolean).join(" · ");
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
  let contentHtml = "";

  if (typeof log.markdown === "string" && log.markdown.trim()) {
    contentHtml = renderMarkdownLog(log.markdown);
  } else if (Array.isArray(log.blocks) && log.blocks.length) {
    contentHtml = (await Promise.all(log.blocks.map(async (b) => {
      if (b.type === "heading") return b.text ? `<h2>${inlineFormat(b.text)}</h2>` : "";
      if (b.type === "subheading") return b.text ? `<h3>${inlineFormat(b.text)}</h3>` : "";
      if (b.type === "text") return b.text ? `<p>${inlineFormat(b.text)}</p>` : "";
      if (b.type === "image") {
        const img = await probeImage(b.src);
        return img ? `<figure class="log-figure"><img class="log-hero-img" src="${esc(img)}" alt="${esc(b.caption || item.title)}" />${b.caption ? `<figcaption class="meta">${esc(b.caption)}</figcaption>` : ""}</figure>` : "";
      }
      if (b.type === "steps" && Array.isArray(b.items)) return `<ol class="log-steps">${b.items.map((st) => `<li>${inlineFormat(st)}</li>`).join("")}</ol>`;
      if (b.type === "gallery" && Array.isArray(b.images)) {
        const imgs = (await Promise.all(b.images.map(probeImage))).filter(Boolean);
        return imgs.length ? `<div class="log-gallery">${imgs.map((img) => `<img class="log-hero-img" src="${esc(img)}" alt="${esc(item.title)}" />`).join("")}</div>` : "";
      }
      return "";
    }))).join("");
  } else {
    contentHtml = (await Promise.all((log.sections || []).map(async (s) => {
      const img = s.image ? await probeImage(s.image) : null;
      const steps = Array.isArray(s.steps) && s.steps.length ? `<ol class="log-steps">${s.steps.map((st) => `<li>${inlineFormat(st)}</li>`).join("")}</ol>` : "";
      return `${s.heading ? `<h2>${inlineFormat(s.heading)}</h2>` : ""}${s.subheading ? `<h3>${inlineFormat(s.subheading)}</h3>` : ""}${s.body ? `<p>${inlineFormat(s.body)}</p>` : ""}${img ? `<img class="log-hero-img" src="${esc(img)}" alt="${esc(s.heading || item.title)}" />` : ""}${s.bodyAfter ? `<p>${inlineFormat(s.bodyAfter)}</p>` : ""}${steps}`;
    }))).join("");
  }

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
    ${contentHtml || `<p>${inlineFormat(item.summary || "")}</p>`}
    ${item.repoUrl ? `<p style="margin-top:20px;"><a class="btn primary" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">${esc(labels.openRepo || "Open repository →")}</a></p>` : ""}
  `;
  document.getElementById("back-to-site")?.addEventListener("click", closeLogPage);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function closeLogPage() {
  state.activeLogId = null;
  if (location.hash.startsWith("#log=")) history.replaceState(null, "", "#");
  const page = document.getElementById("log-view");
  const chrome = document.getElementById("site-chrome");
  if (page) { page.classList.add("hidden"); page.innerHTML = ""; }
  if (chrome) chrome.classList.remove("hidden");
}

async function renderCards(items) {
  const labels = cfgLabels();
  const cards = await Promise.all((items || []).map(async (item) => {
    const cover = await resolveCover(item);
    const kind = item.kind || "static";
    const style = item.cardStyle || {};
    const hasPeek = Boolean(item.details || item.log?.subtitle);
    const canPeek = kind === "expand" && hasPeek;
    const summaryHtml = style.boldSummary ? `<strong>${esc(item.summary || "")}</strong>` : inlineFormat(item.summary || "");
    const btns = [
      canPeek && `<button class="btn" data-expand="${esc(item.id)}" type="button">${esc(labels.details || "Details")}</button>`,
      kind === "log" && `<button class="btn primary" data-log="${esc(item.id)}" type="button">${esc(labels.openLog || "Open project log")}</button>`,
      item.repoUrl && `<a class="btn" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">${esc(labels.repo || "Repo")}</a>`,
    ].filter(Boolean).join("");
    const customStyle = [
      style.borderColor && `--card-border:${esc(style.borderColor)};`,
      style.font && `font-family:${esc(style.font)};`,
      style.color && `color:${esc(style.color)};`,
    ].filter(Boolean).join("");

    return `<article class="card" data-can-peek="${canPeek ? "1" : "0"}" style="${customStyle}">${cover ? `<img class="card-cover" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""}<div class="card-head"><h3>${esc(item.title)}</h3><span class="badge">${esc(item.status || "")}</span></div>${item.summary ? `<p>${summaryHtml}</p>` : ""}${canPeek ? `<div class="card-peek">${inlineFormat(item.details)}</div>` : ""}${btns ? `<div class="card-actions">${btns}</div>` : ""}</article>`;
  }));
  return `<div class="cards-grid">${cards.join("")}</div>`;
}

function renderExperienceSection() {
  const rows = (state.resume?.experience || []).map((e) => `<div class="exp-row"><span class="exp-period">${esc(e.period || "TBD")}</span><div><h3 class="exp-role">${esc(e.role || "")}</h3><div class="exp-org">${esc(e.org || "")}</div><p class="meta">${esc(e.notes || "")}</p></div><span class="badge">${esc(e.tag || "Entry")}</span></div>`).join("");
  return `<div class="sec-head" id="experience"><h2>Work Experience</h2><span class="meta">data/resume.json</span></div><div class="exp-list">${rows}</div>`;
}

function renderResumeSection() {
  const r = state.resume || {};
  const resumeHref = state.config?.sectionLinks?.resume || r.pdfUrl || "";
  const edu = (r.education || []).map((e) => `<p><strong>${esc(e.school)}</strong> — ${esc(e.degree)} <span class="meta">(${esc(e.period)})</span><br />${esc(e.notes || "")}</p>`).join("");
  return `<div class="sec-head" id="resume"><h2>Resume & Details</h2>${resumeHref ? `<a class="sec-action" href="${esc(resumeHref)}" download>Download PDF →</a>` : ""}</div><div class="cards-grid"><article class="card"><h3>Summary</h3><p>${esc(r.summary || "")}</p></article><article class="card"><h3>Education</h3>${edu || `<p class="meta">Add entries in data/resume.json.</p>`}</article></div>`;
}

async function renderSinglePage() {
  const view = document.getElementById("view");
  if (!view) return;
  const links = state.config?.sectionLinks || {};
  const exploreLabel = cfgLabels().exploreAll || "Explore all →";

  const projectBlocks = (await Promise.all((state.projects?.sections || []).map(async (sec) => {
    const href = links[sec.id] || "";
    return `<div class="sec-head" id="${esc(sec.id)}"><h2>${esc(sec.title)}</h2>${href ? `<a class="sec-action" href="${esc(href)}" target="_blank" rel="noreferrer">${esc(exploreLabel)}</a>` : ""}</div>${await renderCards(sec.items)}`;
  }))).join("");

  const tbd = state.tbd || {};
  const tbdLabel = state.config?.tbdTab?.label || "Art & Misc";
  const quotes = (tbd.quotes || []).map((q) => `<blockquote class="quote-box">“${esc(q.text)}” <span class="meta">— ${esc(q.context || "")}</span></blockquote>`).join("");
  const tbdBlock = `<div class="sec-head" id="tbd"><h2>${esc(tbdLabel)}</h2>${links.tbd ? `<a class="sec-action" href="${esc(links.tbd)}" target="_blank" rel="noreferrer">${esc(exploreLabel)}</a>` : `<span class="meta">${esc(state.config?.tbdTab?.subtitle || "")}</span>`}</div>${quotes}${await renderCards(tbd.entries || [])}`;

  view.innerHTML = `${projectBlocks}${renderExperienceSection()}${renderResumeSection()}${tbdBlock}`;
  view.querySelectorAll("[data-expand]").forEach((b) => b.addEventListener("click", () => b.closest(".card")?.classList.toggle("peek-open")));
  view.querySelectorAll("[data-log]").forEach((b) => b.addEventListener("click", () => openLogPage(b.dataset.log)));
}

function startMiniGame() {
  const canvas = document.getElementById("game-canvas");
  const scoreEl = document.getElementById("game-score");
  if (!canvas || !scoreEl) return;
  const ctx = canvas.getContext("2d");
  const keys = new Set();
  const down = (e) => keys.add(e.key.toLowerCase());
  const up = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);

  let px = canvas.width / 2, score = 0, frame = 0;
  const drops = [];
  const tick = () => {
    if (!state.gameActive) { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); return; }
    frame += 1;
    if (keys.has("arrowleft") || keys.has("a")) px -= 6;
    if (keys.has("arrowright") || keys.has("d")) px += 6;
    px = Math.max(18, Math.min(canvas.width - 18, px));
    if (frame % 24 === 0) drops.push({ x: 20 + Math.random() * (canvas.width - 40), y: -8, v: 2.5 + Math.min(4, score * 0.08) });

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

function setGameMode(on) {
  state.gameActive = on;
  document.body.classList.toggle("crt-phosphor", on);
  document.body.classList.toggle("game-focus", on);
  applyThemeConfig();
  const btn = document.getElementById("game-toggle");
  const stage = document.getElementById("game-stage");
  if (btn) btn.setAttribute("aria-pressed", String(on));
  if (stage) stage.classList.toggle("hidden", !on);
  cancelAnimationFrame(state.gameLoopId);
  if (on) { stage?.scrollIntoView({ behavior: "smooth", block: "nearest" }); startMiniGame(); }
  updateMatDimming();
}

function showThemeEgg(text) {
  const el = document.getElementById("theme-egg");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(state.eggTimer);
  state.eggTimer = setTimeout(() => el.classList.add("hidden"), 1800);
}

function setLightMode(on, showEgg = false) {
  state.lightMode = on;
  localStorage.setItem("theme", on ? "light" : "dark");
  document.body.classList.toggle("light-mode", on);
  applyThemeConfig();
  const btn = document.getElementById("theme-toggle");
  if (btn) { btn.setAttribute("aria-pressed", String(on)); btn.textContent = on ? "Dark Mode" : "Light Mode"; }
  if (showEgg) showThemeEgg(on ? "Let there be light!" : "We all hate eye strain");
}

function updateMatDimming() {
  if (state.config?.bgDim != null) {
    document.documentElement.style.setProperty("--bg-dim", String(state.config.bgDim));
  } else {
    const ratio = Math.max(0, 1 - window.scrollY / (Number(state.config?.bgFadeMaxScroll) || 900));
    const bgFloor = state.gameActive ? 0.25 : 0.45;
    document.documentElement.style.setProperty("--bg-dim", (bgFloor + (1 - bgFloor) * ratio).toFixed(3));
  }
  const ratio = Math.max(0, 1 - window.scrollY / (Number(state.config?.bgFadeMaxScroll) || 900));
  const mat = document.querySelector(".mat-header-grid");
  if (!mat || state.config?.showGrid === false) return;
  const floor = state.gameActive ? 0.1 : 0.28;
  const ceil = state.gameActive ? 0.25 : 1;
  mat.style.opacity = String(floor + (ceil - floor) * ratio);
}

let lastWheelPeek = 0;
window.addEventListener("scroll", updateMatDimming, { passive: true });
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#log=")) openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  else if (state.activeLogId) closeLogPage();
});

document.getElementById("view")?.addEventListener("wheel", (e) => {
  const now = Date.now();
  if (now - lastWheelPeek < 160) return;
  const card = e.target.closest(".card[data-can-peek='1']");
  if (!card) return;
  if (e.deltaY > 14) { card.classList.add("peek-open"); lastWheelPeek = now; }
  if (e.deltaY < -20) { card.classList.remove("peek-open"); lastWheelPeek = now; }
}, { passive: true });

async function applyDropInBackground() {
  const cfgBg = normalizeAssetPath(state.config?.bgImage);
  if (state.config?.bgDim != null) {
    document.documentElement.style.setProperty("--bg-dim", String(state.config.bgDim));
  }
  if (cfgBg) {
    const hit = await probeImage(cfgBg);
    if (hit) {
      document.documentElement.style.setProperty("--bg-photo", `url("${hit}")`);
      document.body.classList.add("has-bg-photo");
      return;
    }
  }
  for (const ext of ["jpg", "png", "webp"]) {
    const hit = await probeImage(`./assets/bg/current.${ext}`);
    if (hit) {
      document.documentElement.style.setProperty("--bg-photo", `url("${hit}")`);
      document.body.classList.add("has-bg-photo");
      return;
    }
  }
  document.body.classList.remove("has-bg-photo");
}

async function init() {
  const [config, projects, tbd, resume] = await Promise.all([
    loadJson("./data/site.config.json"),
    loadJson("./data/projects.json"),
    loadJson("./data/tbdname.json", { quotes: [], entries: [] }),
    loadJson("./data/resume.json", {}),
  ]);
  state.config = config; state.projects = projects; state.tbd = tbd; state.resume = resume;

  setLightMode(state.lightMode, false);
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
```[cite: 11]