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

const inlineBold = (txt = "") =>
  esc(txt).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

const ICONS = {
  github: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.34c-2.22.48-2.69-1.07-2.69-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></svg>`,
  linkedin: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.78 1h12.44A.78.78 0 0 1 15 1.78v12.44a.78.78 0 0 1-.78.78H1.78A.78.78 0 0 1 1 14.22V1.78A.78.78 0 0 1 1.78 1ZM5.14 6.2H3.16V12.6h1.98V6.2ZM4.15 3.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm8.69 5.56c0-1.86-1-2.72-2.33-2.72-1.07 0-1.55.59-1.82 1V6.2H6.71c.03.56 0 6.4 0 6.4h1.98V9.03c0-.19.01-.38.07-.52.16-.38.51-.78 1.11-.78.78 0 1.1.6 1.1 1.47V12.6h1.98V8.86Z"/></svg>`,
  vsco: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="2.1"/></svg>`,
  instagram: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3.4"/><circle cx="8" cy="8" r="2.7"/><circle cx="11.5" cy="4.5" r="0.8" fill="currentColor" stroke="none"/></svg>`,
};

function normalizeAssetPath(src) {
  if (!src) return null;
  const trimmed = String(src).trim();
  if (/^[a-zA-Z]:\\/.test(trimmed) || trimmed.startsWith("file://")) {
    return null;
  }
  return trimmed.replaceAll("\\", "/");
}

async function loadJson(path, fallback = null) {
  try {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) {
      if (fallback !== null) return fallback;
      throw new Error(`Failed to load ${path} (${res.status})`);
    }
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
  const files = [
    "cover.jpg", "cover.png", "cover.webp",
    "1.png", "1.jpg", "1.webp",
    "01.png", "01.jpg", "01.webp",
  ];
  for (const slug of slugs) {
    for (const file of files) {
      const hit = await probeImage(`./assets/projects/${slug}/${file}`);
      if (hit) return hit;
    }
  }
  return item.featuredImage ? await probeImage(item.featuredImage) : null;
}

function applyHeroStyle(s = {}) {
  const root = document.documentElement.style;
  if (s.font) root.setProperty("--hero-font", s.font);
  if (s.sizeRem) root.setProperty("--hero-size", `${s.sizeRem}rem`);
  if (s.weight) root.setProperty("--hero-weight", String(s.weight));
  root.setProperty("--hero-style", s.italic ? "italic" : "normal");
  if (s.color) root.setProperty("--hero-color", s.color);
}

function startTypewriter(phrases = [], ms = 45) {
  const el = document.getElementById("typewriter");
  if (!el || !Array.isArray(phrases) || !phrases.length) return;
  clearInterval(state.typewriterTimer);
  let pi = 0;
  let ci = 0;
  let deleting = false;

  state.typewriterTimer = setInterval(() => {
    const phrase = phrases[pi] || "";
    ci += deleting ? -1 : 1;
    el.textContent = phrase.slice(0, Math.max(0, ci));
    if (!deleting && ci >= phrase.length + 18) deleting = true;
    if (deleting && ci <= 0) {
      deleting = false;
      pi = (pi + 1) % phrases.length;
    }
  }, Math.max(18, Number(ms) || 45));
}

function allItems() {
  return [
    ...(state.projects?.sections || []).flatMap((s) => s.items || []),
    ...(state.tbd?.entries || []),
  ];
}

function renderHeader() {
  const c = state.config || {};
  document.title = `${c.owner || "Portfolio"} — Portfolio`;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val || "";
  };

  setText("owner-name", c.owner);
  setText("owner-role", c.role);
  setText("owner-bio", c.hero?.bio);
  setText("hw-strip", c.hwStrip);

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
    socialsEl.innerHTML = socials
      .map((s) => {
        const key = String(s.key || s.label || "").toLowerCase();
        const icon = ICONS[key] || "";
        return `<a class="social-link" href="${esc(s.url)}" target="_blank" rel="noreferrer">${icon}<span>${esc(s.label || key)}</span></a>`;
      })
      .join("");
  }

  const tbdLabel = c.tbdTab?.label || "TBDNAME";
  const anchors = [
    ...(c.sections || []).map((s) => ({ id: s.id, label: s.title })),
    ...(state.projects?.sections || []).map((s) => ({ id: s.id, label: s.title })),
  ];
  const uniqueAnchors = [];
  const seen = new Set();
  for (const a of [...anchors, { id: "experience", label: "Work Experience" }, { id: "resume", label: "Resume" }, { id: "tbd", label: tbdLabel }]) {
    if (a?.id && !seen.has(a.id)) {
      seen.add(a.id);
      uniqueAnchors.push(a);
    }
  }
  const jumpEl = document.getElementById("jump-links");
  if (jumpEl) {
    jumpEl.innerHTML = uniqueAnchors
      .map((a) => `<a href="#${esc(a.id)}">${esc(a.label)}</a>`)
      .join("");
  }

  const gc = c.gameCredit || {};
  const creditEl = document.getElementById("game-credit");
  if (creditEl) {
    creditEl.innerHTML =
      `<span class="badge">${esc(gc.badge || "Computer Graphics · 20/20")}</span>` +
      `<span>${esc(gc.title || "2D Avoider Game")} — ${esc(gc.note || "")}</span>` +
      (gc.repoUrl ? `<a href="${esc(gc.repoUrl)}" target="_blank" rel="noreferrer">Repo</a>` : "");
  }

  const footerEl = document.getElementById("footer");
  if (footerEl) {
    footerEl.innerHTML = [
      c.links?.github ? `<a href="${esc(c.links.github)}" target="_blank" rel="noreferrer">GitHub</a>` : "",
      c.links?.linkedin ? `<a href="${esc(c.links.linkedin)}" target="_blank" rel="noreferrer">LinkedIn</a>` : "",
      c.links?.vsco ? `<a href="${esc(c.links.vsco)}" target="_blank" rel="noreferrer">VSCO</a>` : "",
      c.links?.email ? `<a href="mailto:${esc(c.links.email)}">${esc(c.links.email)}</a>` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
}

async function openLogPage(itemId, updateHash = true) {
  const item = allItems().find((x) => x.id === itemId);
  if (!item) return;
  state.activeLogId = itemId;
  if (updateHash) location.hash = `log=${encodeURIComponent(itemId)}`;

  const cover = await resolveCover(item);
  const log = item.log || {};
  let contentHtml = "";

  if (Array.isArray(log.blocks) && log.blocks.length) {
    const rendered = await Promise.all(
      log.blocks.map(async (b) => {
        if (b.type === "heading") {
          return b.text ? `<h2>${esc(b.text)}</h2>` : "";
        }
        if (b.type === "text") {
          return b.text ? `<p>${inlineBold(b.text)}</p>` : "";
        }
        if (b.type === "image") {
          const img = await probeImage(b.src);
          if (!img) return "";
          return `
            <figure class="log-figure">
              <img class="log-hero-img" src="${esc(img)}" alt="${esc(b.caption || item.title)}" />
              ${b.caption ? `<figcaption class="meta">${esc(b.caption)}</figcaption>` : ""}
            </figure>
          `;
        }
        if (b.type === "steps" && Array.isArray(b.items)) {
          return `<ol class="log-steps">${b.items.map((st) => `<li>${inlineBold(st)}</li>`).join("")}</ol>`;
        }
        if (b.type === "gallery" && Array.isArray(b.images)) {
          const imgs = (await Promise.all(b.images.map((src) => probeImage(src)))).filter(Boolean);
          if (!imgs.length) return "";
          return `<div class="log-gallery">${imgs
            .map((img) => `<img class="log-hero-img" src="${esc(img)}" alt="${esc(item.title)}" />`)
            .join("")}</div>`;
        }
        return "";
      })
    );
    contentHtml = rendered.join("");
  } else {
    // Fallback for existing log.sections[] entries
    const sectionsHtml = await Promise.all(
      (log.sections || []).map(async (s) => {
        const img = s.image ? await probeImage(s.image) : null;
        const steps = Array.isArray(s.steps) && s.steps.length
          ? `<ol class="log-steps">${s.steps.map((st) => `<li>${inlineBold(st)}</li>`).join("")}</ol>`
          : "";
        return `
          ${s.heading ? `<h2>${esc(s.heading)}</h2>` : ""}
          ${s.body ? `<p>${inlineBold(s.body)}</p>` : ""}
          ${img ? `<img class="log-hero-img" src="${esc(img)}" alt="${esc(s.heading || item.title)}" />` : ""}
          ${s.bodyAfter ? `<p>${inlineBold(s.bodyAfter)}</p>` : ""}
          ${steps}
        `;
      })
    );
    contentHtml = sectionsHtml.join("");
  }

  const page = document.getElementById("log-view");
  const chrome = document.getElementById("site-chrome");
  if (!page || !chrome) return;

  chrome.classList.add("hidden");
  page.classList.remove("hidden");
  page.innerHTML = `
    <button class="btn" id="back-to-site" type="button">← Back to portfolio</button>
    <p class="meta" style="margin-top:14px;">${esc(item.status || "Project Log")}</p>
    <h1>${esc(item.title)}</h1>
    ${log.subtitle ? `<p class="bio">${esc(log.subtitle)}</p>` : ""}
    ${cover ? `<img class="log-hero-img" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""}
    ${contentHtml || `<p>${inlineBold(item.summary || "")}</p>`}
    ${item.repoUrl ? `<p style="margin-top:20px;"><a class="btn primary" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">Open repository →</a></p>` : ""}
  `;

  document.getElementById("back-to-site")?.addEventListener("click", closeLogPage);
  window.scrollTo({ top: 0, behavior: "instant" });
}

function closeLogPage() {
  state.activeLogId = null;
  if (location.hash.startsWith("#log=")) history.replaceState(null, "", "#");
  const page = document.getElementById("log-view");
  const chrome = document.getElementById("site-chrome");
  if (page) {
    page.classList.add("hidden");
    page.innerHTML = "";
  }
  if (chrome) chrome.classList.remove("hidden");
}

async function renderCards(items) {
  const cards = await Promise.all(
    (items || []).map(async (item) => {
      const cover = await resolveCover(item);
      const kind = item.kind || "static";
      const style = item.cardStyle || {};
      const borderCss = style.borderColor ? `--card-border:${esc(style.borderColor)};` : "";
      const summaryHtml = style.boldSummary ? `<strong>${esc(item.summary || "")}</strong>` : esc(item.summary || "");
      const hasPeek = Boolean(item.details || item.log?.subtitle);
      const canPeek = kind === "expand" && hasPeek;

      const actionButtons = [];
      if (kind === "expand" && hasPeek) {
        actionButtons.push(`<button class="btn" data-expand="${esc(item.id)}" type="button">Details</button>`);
      }
      if (kind === "log") {
        actionButtons.push(`<button class="btn primary" data-log="${esc(item.id)}" type="button">Open project log</button>`);
      }
      if (item.repoUrl) {
        actionButtons.push(`<a class="btn" href="${esc(item.repoUrl)}" target="_blank" rel="noreferrer">Repo</a>`);
      }

      const peek = canPeek ? `<div class="card-peek">${inlineBold(item.details)}</div>` : "";
      const customStyle = [
        borderCss,
        style.font ? `font-family:${esc(style.font)};` : "",
        style.color ? `color:${esc(style.color)};` : "",
      ].join("");

      return `
        <article class="card" data-can-peek="${canPeek ? "1" : "0"}" style="${customStyle}">
          ${cover ? `<img class="card-cover" src="${esc(cover)}" alt="${esc(item.title)}" />` : ""}
          <div class="card-head">
            <h3>${esc(item.title)}</h3>
            <span class="badge">${esc(item.status || "")}</span>
          </div>
          ${item.summary ? `<p>${summaryHtml}</p>` : ""}
          ${peek}
          ${actionButtons.length ? `<div class="card-actions">${actionButtons.join("")}</div>` : ""}
        </article>
      `;
    })
  );
  return `<div class="cards-grid">${cards.join("")}</div>`;
}

function renderExperienceSection() {
  const fallback = [
    { period: "2026 — Present", role: "Role Placeholder", org: "Organization / Lab", note: "Edit in data/resume.json." },
    { period: "YYYY — YYYY", role: "Teaching / Research Slot", org: "Institution", note: "Edit in data/resume.json." },
  ];
  const rows = (state.resume?.experience?.length ? state.resume.experience : fallback)
    .map(
      (e) => `
        <div class="exp-row">
          <span class="exp-period">${esc(e.period || e.time || "TBD")}</span>
          <div>
            <h3 class="exp-role">${esc(e.role || "")}</h3>
            <div class="exp-org">${esc(e.org || "")}</div>
            <p class="meta">${esc(e.notes || e.note || "")}</p>
          </div>
          <span class="badge">${esc(e.tag || "Entry")}</span>
        </div>
      `
    )
    .join("");

  return `
    <div class="sec-head" id="experience">
      <h2>Work Experience</h2>
      <span class="meta">Editable in data/resume.json</span>
    </div>
    <div class="exp-list">${rows}</div>
  `;
}

function renderResumeSection() {
  const r = state.resume || {};
  const edu = (r.education || [])
    .map((e) => `<p><strong>${esc(e.school)}</strong> — ${esc(e.degree)} <span class="meta">(${esc(e.period)})</span><br />${esc(e.notes || "")}</p>`)
    .join("");
  return `
    <div class="sec-head" id="resume">
      <h2>Resume & Details</h2>
      ${r.pdfUrl ? `<a class="sec-action" href="${esc(r.pdfUrl)}" download>Download PDF →</a>` : ""}
    </div>
    <div class="cards-grid">
      <article class="card"><h3>Summary</h3><p>${esc(r.summary || "")}</p></article>
      <article class="card"><h3>Education</h3>${edu || `<p class="meta">Add entries in data/resume.json.</p>`}</article>
    </div>
  `;
}

async function renderSinglePage() {
  const view = document.getElementById("view");
  if (!view) return;
  const sections = state.projects?.sections || [];

  const projectBlocks = await Promise.all(
    sections.map(async (sec) => {
      const linkHref = sec.items?.find((i) => i.repoUrl)?.repoUrl || "";
      return `
        <div class="sec-head" id="${esc(sec.id)}">
          <h2>${esc(sec.title)}</h2>
          ${linkHref ? `<a class="sec-action" href="${esc(linkHref)}" target="_blank" rel="noreferrer">Explore all →</a>` : ""}
        </div>
        ${await renderCards(sec.items)}
      `;
    })
  );

  const tbd = state.tbd || {};
  const tbdLabel = state.config?.tbdTab?.label || "TBDNAME";
  const quotes = (tbd.quotes || [])
    .map((q) => `<blockquote class="quote-box">“${esc(q.text)}” <span class="meta">— ${esc(q.context || "")}</span></blockquote>`)
    .join("");
  const tbdBlock = `
    <div class="sec-head" id="tbd">
      <h2>${esc(tbdLabel)}</h2>
      <span class="meta">${esc(state.config?.tbdTab?.subtitle || "")}</span>
    </div>
    ${quotes}
    ${await renderCards(tbd.entries || [])}
  `;

  view.innerHTML = `${projectBlocks.join("")}${renderExperienceSection()}${renderResumeSection()}${tbdBlock}`;

  view.querySelectorAll("[data-expand]").forEach((btn) => {
    btn.addEventListener("click", () => btn.closest(".card")?.classList.toggle("peek-open"));
  });

  view.querySelectorAll("[data-log]").forEach((btn) => {
    btn.addEventListener("click", () => openLogPage(btn.dataset.log));
  });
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

  let px = canvas.width / 2;
  let score = 0;
  let frame = 0;
  const drops = [];

  const tick = () => {
    if (!state.gameActive) {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      return;
    }
    frame += 1;
    if (keys.has("arrowleft") || keys.has("a")) px -= 6;
    if (keys.has("arrowright") || keys.has("d")) px += 6;
    px = Math.max(18, Math.min(canvas.width - 18, px));

    if (frame % 24 === 0) {
      drops.push({ x: 20 + Math.random() * (canvas.width - 40), y: -8, v: 2.5 + Math.min(4, score * 0.08) });
    }

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--bg").trim() || "#0d0f12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#dce2d5";
    ctx.fillRect(px - 16, canvas.height - 24, 32, 10);

    for (let i = drops.length - 1; i >= 0; i -= 1) {
      const d = drops[i];
      d.y += d.v;
      ctx.fillRect(d.x - 5, d.y - 5, 10, 10);
      if (Math.abs(d.x - px) < 20 && d.y > canvas.height - 32 && d.y < canvas.height - 12) {
        score = 0;
        drops.length = 0;
        scoreEl.textContent = "Score: 0 (reset)";
        break;
      }
      if (d.y > canvas.height + 12) {
        drops.splice(i, 1);
        score += 1;
        scoreEl.textContent = `Score: ${score}`;
      }
    }
    state.gameLoopId = requestAnimationFrame(tick);
  };
  state.gameLoopId = requestAnimationFrame(tick);
}

function setGameMode(on) {
  state.gameActive = on;
  document.body.classList.toggle("crt-phosphor", on);
  document.body.classList.toggle("game-focus", on);
  const btn = document.getElementById("game-toggle");
  const stage = document.getElementById("game-stage");
  if (btn) btn.setAttribute("aria-pressed", String(on));
  if (stage) stage.classList.toggle("hidden", !on);
  cancelAnimationFrame(state.gameLoopId);
  if (on) {
    stage?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    startMiniGame();
  }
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
  const btn = document.getElementById("theme-toggle");
  if (btn) {
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "Dark Mode" : "Light Mode";
  }
  if (showEgg) showThemeEgg(on ? "Let there be light!" : "We all hate eye strain");
}

function updateMatDimming() {
  const scrollY = window.scrollY;
  const fadeSpan = Number(state.config?.bgFadeMaxScroll) || 900;
  const ratio = Math.max(0, 1 - scrollY / fadeSpan);

  const bgFloor = state.gameActive ? 0.25 : 0.45;
  const bgDim = bgFloor + (1 - bgFloor) * ratio;
  document.documentElement.style.setProperty("--bg-dim", bgDim.toFixed(3));

  const mat = document.querySelector(".mat-header-grid");
  if (!mat || state.config?.showGrid === false) return;
  const floor = state.gameActive ? 0.1 : 0.28;
  const ceiling = state.gameActive ? 0.25 : 1;
  mat.style.opacity = String(floor + (ceiling - floor) * ratio);
}

let lastWheelPeek = 0;
window.addEventListener("scroll", updateMatDimming, { passive: true });
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#log=")) {
    openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  } else if (state.activeLogId) {
    closeLogPage();
  }
});

document.getElementById("view")?.addEventListener("wheel", (e) => {
  const now = Date.now();
  if (now - lastWheelPeek < 160) return;
  const card = e.target.closest(".card[data-can-peek='1']");
  if (!card) return;
  if (e.deltaY > 14) {
    card.classList.add("peek-open");
    lastWheelPeek = now;
  }
  if (e.deltaY < -20) {
    card.classList.remove("peek-open");
    lastWheelPeek = now;
  }
}, { passive: true });

async function applyDropInBackground() {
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
  state.config = config;
  state.projects = projects;
  state.tbd = tbd;
  state.resume = resume;

  setLightMode(state.lightMode, false);
  document.body.classList.toggle("no-grid", state.config?.showGrid === false);
  renderHeader();
  await applyDropInBackground();
  await renderSinglePage();
  updateMatDimming();

  if (location.hash.startsWith("#log=")) {
    await openLogPage(decodeURIComponent(location.hash.slice(5)), false);
  }

  document.getElementById("theme-toggle")?.addEventListener("click", () => setLightMode(!state.lightMode, true));
  document.getElementById("game-toggle")?.addEventListener("click", () => setGameMode(!state.gameActive));
}

init().catch((err) => {
  const view = document.getElementById("view");
  if (view) {
    view.innerHTML = `<article class="card"><h3>Load Error</h3><p class="meta">${esc(err.message)}</p></article>`;
  }
});
window.addEventListener("DOMContentLoaded", () => {
  const syncNameColor = () => {
    const h1 = document.getElementById("owner-name") || document.querySelector("h1");
    if (!h1) return;
    if (document.body.classList.contains("light-mode")) {
      h1.style.setProperty("color", "#0b0d10", "important");
      document.documentElement.style.setProperty("--hero-color", "#0b0d10");
    } else {
      h1.style.removeProperty("color");
      document.documentElement.style.removeProperty("--hero-color");
    }
  };
  syncNameColor();
  new MutationObserver(syncNameColor).observe(document.body, { attributes: true, attributeFilter: ["class"] });
});
window.addEventListener("DOMContentLoaded", () => {
  const TARGET_URL = "https://github.com/SahandHaeri";
  const fixLinks = () => {
    document.querySelectorAll("a.sec-action").forEach((a) => {
      if (/explore/i.test(a.textContent || "")) a.href = TARGET_URL;
    });
  };
  fixLinks();
  const view = document.getElementById("view");
  if (view) new MutationObserver(fixLinks).observe(view, { childList: true, subtree: true });
});
window.addEventListener("DOMContentLoaded", async () => {
  try {
    const res = await fetch("./data/site.config.json", { cache: "no-store" });
    if (!res.ok) return;
    const cfg = await res.json();
    const links = cfg.sectionLinks || {};
    const label = (cfg.labels && cfg.labels.exploreAll) || "";

    const applyConfigLinks = () => {
      document.querySelectorAll("section[id], div[id]").forEach((sec) => {
        const action = sec.querySelector("a.sec-action");
        if (!action) return;
        const key = sec.id.replace(/^sec-/, "");
        if (links[key]) action.href = links[key];
        if (label) action.textContent = label;
      });
    };

    applyConfigLinks();
    const view = document.getElementById("view");
    if (view) {
      new MutationObserver(applyConfigLinks).observe(view, { childList: true, subtree: true });
    }
  } catch (_) {}
});
