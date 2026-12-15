const SUPABASE_URL = "https://izswewzehvfafiahuyzo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_eYdGqkN36VhhOe4UFCtQxw_L54jXmGi";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let allPosts = [];
let activePost = null;
let selectedTag = "Semua";
let searchQuery = "";
let readerFontScale = Number(localStorage.getItem("garden_font_scale")) || 1;
let quoteCardStyle = "sepia";
let selectedCoverFile = null;

// ==========================================
// 1. TEMA BACA & UKURAN HURUF
// ==========================================
window.setTheme = (theme) => {
  document.body.classList.remove("theme-sepia", "theme-light", "theme-dark");
  document.body.classList.add(`theme-${theme}`);
  localStorage.setItem("garden_theme", theme);

  ["sepia", "light", "dark"].forEach((t) => {
    const btn = document.getElementById(`btn-theme-${t}`);
    if (!btn) return;
    if (t === theme) {
      btn.classList.add("scale-125", "ring-2", "ring-amber-600/60");
    } else {
      btn.classList.remove("scale-125", "ring-2", "ring-amber-600/60");
    }
  });
};
setTheme(localStorage.getItem("garden_theme") || "sepia");

function applyReaderFontSize() {
  const bodyEl = document.getElementById("reader-body");
  if (!bodyEl) return;
  const basePx = window.innerWidth >= 640 ? 18.5 : 17;
  bodyEl.style.fontSize = `${Math.round(basePx * readerFontScale)}px`;
}

document.getElementById("font-smaller-btn").addEventListener("click", () => {
  readerFontScale = Math.max(0.88, Number((readerFontScale - 0.08).toFixed(2)));
  localStorage.setItem("garden_font_scale", readerFontScale);
  applyReaderFontSize();
});

document.getElementById("font-larger-btn").addEventListener("click", () => {
  readerFontScale = Math.min(1.28, Number((readerFontScale + 0.08).toFixed(2)));
  localStorage.setItem("garden_font_scale", readerFontScale);
  applyReaderFontSize();
});

// ==========================================
// 2. AMBIENT SUARA RINTIK HUJAN (WEB AUDIO API)
// ==========================================
let audioCtx = null;
let rainGain = null;
let isRaining = false;

function toggleAmbientRain() {
  const btn = document.getElementById("toggle-rain-btn");
  const dot = document.getElementById("rain-status-dot");

  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContext();

    const bufferSize = 2 * audioCtx.sampleRate;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 2.8;
    }

    const whiteNoise = audioCtx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 650;

    rainGain = audioCtx.createGain();
    rainGain.gain.value = 0.0001;

    whiteNoise.connect(filter);
    filter.connect(rainGain);
    rainGain.connect(audioCtx.destination);
    whiteNoise.start(0);
  }

  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }

  isRaining = !isRaining;
  const now = audioCtx.currentTime;
  if (isRaining) {
    rainGain.gain.exponentialRampToValueAtTime(0.14, now + 0.6);
    btn.classList.add("border-amber-600/50", "text-accent");
    dot.classList.remove("hidden");
  } else {
    rainGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    btn.classList.remove("border-amber-600/50", "text-accent");
    dot.classList.add("hidden");
  }
}

document.getElementById("toggle-rain-btn").addEventListener("click", toggleAmbientRain);

// ==========================================
// 3. KOMPRESI & UPLOAD FOTO SAMPUL (SUPABASE STORAGE)
// ==========================================
const coverFileInput = document.getElementById("cover-file-input");
const coverPreviewBox = document.getElementById("cover-preview-box");
const coverPreviewImg = document.getElementById("cover-preview-img");
const removeCoverBtn = document.getElementById("remove-cover-btn");
const coverPickerLabel = document.getElementById("cover-picker-label");

coverFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  selectedCoverFile = file;
  const objectUrl = URL.createObjectURL(file);
  coverPreviewImg.src = objectUrl;
  coverPreviewBox.classList.remove("hidden");
  removeCoverBtn.classList.remove("hidden");
  coverPickerLabel.textContent = "Ganti Foto Sampul";
});

removeCoverBtn.addEventListener("click", () => {
  selectedCoverFile = null;
  coverFileInput.value = "";
  document.getElementById("existing-cover-url").value = "";
  document.getElementById("post-cover-caption").value = "";
  coverPreviewImg.src = "";
  coverPreviewBox.classList.add("hidden");
  removeCoverBtn.classList.add("hidden");
  coverPickerLabel.textContent = "Tambah Foto Sampul (Opsional)";
});

function compressImageToBlob(file, maxWidth = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      let width = img.width;
      let height = img.height;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Gagal mengompresi gambar."));
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => reject(new Error("File gambar tidak dapat dibaca."));
    img.src = url;
  });
}

async function uploadCoverImage(file) {
  const compressedBlob = await compressImageToBlob(file, 1400, 0.82);
  const filePath = `${currentUser.id}/${Date.now()}.jpg`;

  const { error: uploadError } = await db.storage
    .from("post-covers")
    .upload(filePath, compressedBlob, {
      contentType: "image/jpeg",
      upsert: false
    });

  if (uploadError) throw uploadError;

  const { data } = db.storage.from("post-covers").getPublicUrl(filePath);
  return data.publicUrl;
}

// ==========================================
// 4. FORMAT SASTRA RINGAN & UTILITAS
// ==========================================
const formatDateID = (iso) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

const countWords = (text) => {
  const clean = (text || "").trim();
  return clean ? clean.split(/\s+/).length : 0;
};

const estimateReadTime = (text) => {
  const words = countWords(text);
  return `${Math.max(1, Math.ceil(words / 200))} mnt baca`;
};

const escapeHTML = (str) =>
  (str || "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));

function formatInlineMarkdown(escapedText) {
  return escapedText
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>");
}

function renderLiteraryContent(rawText) {
  return (rawText || "")
    .split(/\n\s*\n/)
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (trimmed === "---" || trimmed === "***") {
        return `<div class="py-3 text-center tracking-[0.6em] text-muted text-sm select-none">* * *</div>`;
      }
      if (trimmed.startsWith(">")) {
        const quoteClean = escapeHTML(trimmed.replace(/^>\s?/gm, ""));
        return `<blockquote>${formatInlineMarkdown(quoteClean).replace(/\n/g, "<br>")}</blockquote>`;
      }
      const safe = escapeHTML(trimmed);
      return `<p>${formatInlineMarkdown(safe).replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

function stripMarkdownForExcerpt(rawText) {
  return (rawText || "")
    .replace(/^>\s?/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/---/g, "")
    .replace(/\n+/g, " ")
    .trim();
}

window.insertFormat = (prefix, suffix) => {
  const ta = document.getElementById("post-content");
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const selected = ta.value.substring(start, end) || "teks";
  ta.setRangeText(`${prefix}${selected}${suffix}`, start, end, "select");
  ta.focus();
  updateLiveWordStats();
};

window.insertLinePrefix = (prefix) => {
  const ta = document.getElementById("post-content");
  const start = ta.selectionStart;
  ta.setRangeText(`\n${prefix}`, start, start, "end");
  ta.focus();
};

window.insertDivider = () => {
  const ta = document.getElementById("post-content");
  const start = ta.selectionStart;
  ta.setRangeText(`\n\n---\n\n`, start, start, "end");
  ta.focus();
};

window.addEventListener("scroll", () => {
  const readerView = document.getElementById("reader-view");
  const progressBar = document.getElementById("reading-progress-bar");
  if (!readerView || readerView.classList.contains("hidden")) return;

  const rect = readerView.getBoundingClientRect();
  const totalScrollable = readerView.offsetHeight - window.innerHeight * 0.65;
  if (totalScrollable <= 0) {
    progressBar.style.width = "100%";
    return;
  }
  const scrolled = Math.min(Math.max(-rect.top, 0), totalScrollable);
  progressBar.style.width = `${Math.round((scrolled / totalScrollable) * 100)}%`;
});

// ==========================================
// 5. INISIALISASI & AUTENTIKASI
// ==========================================
async function init() {
  const { data: { session } } = await db.auth.getSession();
  updateAuthUI(session?.user || null);

  db.auth.onAuthStateChange((_event, session) => {
    updateAuthUI(session?.user || null);
  });

  await loadPosts();
  handleHashRoute();
  window.addEventListener("hashchange", handleHashRoute);
}

function updateAuthUI(user) {
  currentUser = user;
  const writerPanel = document.getElementById("writer-panel");
  const openLoginBtn = document.getElementById("open-login-btn");

  if (user) {
    writerPanel.classList.remove("hidden");
    openLoginBtn.classList.add("hidden");
    loadPendingMarginNotes();
  } else {
    writerPanel.classList.add("hidden");
    openLoginBtn.classList.remove("hidden");
  }
  renderPostList();
}

// ==========================================
// 6. MUAT DATA, PENCARIAN & RENDER BERANDA
// ==========================================
async function loadPosts() {
  const { data, error } = await db
    .from("posts")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }
  allPosts = data || [];
  renderTagFilters();
  renderPostList();
}

function renderTagFilters() {
  const tags = ["Semua", "Esai", "Cerita", "Refleksi", "Catatan"];
  const container = document.getElementById("tag-filters");
  container.innerHTML = tags.map((tag) => {
    const active = selectedTag === tag;
    return `
      <button onclick="filterByTag('${tag}')"
        class="px-3.5 py-1.5 rounded-full transition shrink-0 ${active
          ? "bg-accent text-white font-semibold shadow-xs"
          : "editorial-card text-muted hover:opacity-100"}">
        ${tag}
      </button>
    `;
  }).join("");
}

window.filterByTag = (tag) => {
  selectedTag = tag;
  renderTagFilters();
  renderPostList();
};

document.getElementById("random-post-btn").addEventListener("click", () => {
  const published = allPosts.filter((p) => p.is_published);
  const pool = published.length > 0 ? published : allPosts;
  if (pool.length === 0) return;

  const candidates = activePost && pool.length > 1
    ? pool.filter((p) => p.id !== activePost.id)
    : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  openPost(chosen.id);
});

const searchDrawer = document.getElementById("search-drawer");
const searchInput = document.getElementById("search-input");
const clearSearchBtn = document.getElementById("clear-search-btn");

document.getElementById("toggle-search-btn").addEventListener("click", () => {
  const isHidden = searchDrawer.classList.contains("hidden");
  if (isHidden) {
    searchDrawer.classList.remove("hidden");
    searchInput.focus();
  } else {
    searchDrawer.classList.add("hidden");
  }
});

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  clearSearchBtn.classList.toggle("hidden", !searchQuery);
  renderPostList();
});

clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchQuery = "";
  clearSearchBtn.classList.add("hidden");
  renderPostList();
});

function renderPostList() {
  const featuredSlot = document.getElementById("featured-post-slot");
  const container = document.getElementById("posts-container");
  const countLabel = document.getElementById("post-count-label");

  const filtered = allPosts.filter((p) => {
    const matchTag = selectedTag === "Semua" || p.tag === selectedTag;
    const matchQuery = !searchQuery ||
      (p.title || "").toLowerCase().includes(searchQuery) ||
      (p.content || "").toLowerCase().includes(searchQuery);
    return matchTag && matchQuery;
  });

  countLabel.textContent = `${filtered.length} tulisan`;

  if (filtered.length === 0) {
    featuredSlot.innerHTML = "";
    container.innerHTML = `
      <div class="editorial-card rounded-2xl p-10 text-center space-y-1.5">
        <p class="font-editorial italic text-base text-muted">Belum ada tulisan yang cocok.</p>
        <p class="text-xs text-muted opacity-75">Coba pilih kategori lain atau mulai tulis catatan baru.</p>
      </div>
    `;
    return;
  }

  const showFeatured = selectedTag === "Semua" && !searchQuery && filtered.length > 0;
  const pinnedPost = showFeatured ? filtered.find((p) => p.is_pinned) : null;
  const featuredPost = showFeatured ? (pinnedPost || filtered[0]) : null;
  const regularPosts = featuredPost
    ? filtered.filter((p) => p.id !== featuredPost.id)
    : filtered;

  if (featuredPost) {
    const cleanText = stripMarkdownForExcerpt(featuredPost.content);
    const fExcerpt = cleanText.slice(0, 175) + (cleanText.length > 175 ? "..." : "");
    const badgeLabel = featuredPost.is_pinned ? "📌 Disematkan" : "✦ Terbaru";

    featuredSlot.innerHTML = `
      <article class="editorial-card editorial-card-hover rounded-3xl overflow-hidden relative animate-fade-up">
        ${featuredPost.cover_url ? `
          <div onclick="openPost('${featuredPost.id}')" class="cursor-pointer overflow-hidden border-b border-theme">
            <img src="${escapeHTML(featuredPost.cover_url)}" alt="${escapeHTML(featuredPost.title)}"
              class="w-full h-52 sm:h-64 object-cover transition-transform duration-500 hover:scale-[1.02]" />
          </div>
        ` : ""}

        <div class="p-5 sm:p-6 space-y-3.5">
          <div class="flex items-center justify-between text-[11px]">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-full bg-accent-soft text-accent font-semibold">
                ${badgeLabel} • ${escapeHTML(featuredPost.tag || "Esai")}
              </span>
              ${!featuredPost.is_published ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 font-semibold">Draft</span>` : ""}
            </div>
            <span class="text-muted">${estimateReadTime(featuredPost.content)}</span>
          </div>

          <h2 onclick="openPost('${featuredPost.id}')"
            class="font-editorial text-2xl sm:text-[28px] font-medium leading-[1.24] cursor-pointer hover:opacity-80 transition">
            ${escapeHTML(featuredPost.title)}
          </h2>

          <p onclick="openPost('${featuredPost.id}')"
            class="text-xs sm:text-[13px] text-muted leading-relaxed cursor-pointer">
            ${escapeHTML(fExcerpt)}
          </p>

          <div class="pt-2 flex items-center justify-between text-xs">
            <button onclick="openPost('${featuredPost.id}')" class="font-semibold text-accent inline-flex items-center gap-1 hover:underline">
              <span>Baca selengkapnya</span>
              <span>→</span>
            </button>
            <span class="text-[11px] text-muted">${formatDateID(featuredPost.created_at)}</span>
          </div>

          ${currentUser ? `
            <div class="pt-3 border-t border-theme flex items-center gap-4 text-[11px]">
              <button onclick="editPost('${featuredPost.id}')" class="text-accent font-semibold">Edit Tulisan</button>
              <button onclick="deletePost('${featuredPost.id}')" class="text-rose-500 font-semibold">Hapus</button>
            </div>
          ` : ""}
        </div>
      </article>
    `;
  } else {
    featuredSlot.innerHTML = "";
  }

  container.innerHTML = regularPosts.map((post) => {
    const cleanText = stripMarkdownForExcerpt(post.content);
    const excerpt = cleanText.slice(0, 125) + (cleanText.length > 125 ? "..." : "");
    return `
      <article class="editorial-card editorial-card-hover rounded-2xl p-4 sm:p-5 space-y-2.5 animate-fade-up">
        <div class="flex items-start justify-between gap-3.5">
          <div class="space-y-2 flex-1 min-w-0">
            <div class="flex items-center justify-between text-[11px] text-muted">
              <div class="flex items-center gap-2">
                ${post.is_pinned ? `<span class="text-accent font-semibold">📌</span>` : ""}
                <span class="font-semibold text-accent">${escapeHTML(post.tag || "Esai")}</span>
                <span>•</span>
                <span>${formatDateID(post.created_at)}</span>
                ${!post.is_published ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 font-semibold">Draft</span>` : ""}
              </div>
              ${!post.cover_url ? `<span>${estimateReadTime(post.content)}</span>` : ""}
            </div>

            <h3 onclick="openPost('${post.id}')"
              class="font-editorial text-xl font-medium leading-snug cursor-pointer hover:opacity-80 transition">
              ${escapeHTML(post.title)}
            </h3>

            <p onclick="openPost('${post.id}')" class="text-xs text-muted leading-relaxed cursor-pointer">
              ${escapeHTML(excerpt)}
            </p>
          </div>

          ${post.cover_url ? `
            <img onclick="openPost('${post.id}')" src="${escapeHTML(post.cover_url)}" alt="${escapeHTML(post.title)}"
              class="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-theme shrink-0 cursor-pointer mt-1" />
          ` : ""}
        </div>

        ${currentUser ? `
          <div class="pt-2.5 border-t border-theme flex items-center justify-between text-[11px]">
            <div class="flex items-center gap-4">
              <button onclick="editPost('${post.id}')" class="text-accent font-medium">Edit</button>
              <button onclick="deletePost('${post.id}')" class="text-rose-500 font-medium">Hapus</button>
            </div>
            ${post.cover_url ? `<span class="text-muted">${estimateReadTime(post.content)}</span>` : ""}
          </div>
        ` : ""}
      </article>
    `;
  }).join("");
}

// ==========================================
// 7. MODE BACA PENUH (#post=id)
// ==========================================
window.openPost = (id) => {
  window.location.hash = `post=${id}`;
};

function goBackHome() {
  activePost = null;
  history.pushState("", document.title, window.location.pathname + window.location.search);
  handleHashRoute();
}

function handleHashRoute() {
  const hash = window.location.hash;
  const heroHeader = document.getElementById("hero-header");
  const listView = document.getElementById("list-view");
  const readerView = document.getElementById("reader-view");
  const progressWrap = document.getElementById("reading-progress-wrap");

  if (hash.startsWith("#post=")) {
    const id = hash.replace("#post=", "");
    const post = allPosts.find((p) => p.id === id);
    if (!post) return;

    activePost = post;
    document.getElementById("reader-tag").textContent = post.tag || "Esai";
    document.getElementById("reader-date").textContent = formatDateID(post.created_at);
    document.getElementById("reader-readtime").textContent = estimateReadTime(post.content);
    document.getElementById("reader-title").textContent = post.title;

    // Tampilkan Foto Sampul Editorial & Caption Puitis jika ada
    const coverWrap = document.getElementById("reader-cover-wrap");
    const coverImg = document.getElementById("reader-cover-img");
    const coverCap = document.getElementById("reader-cover-caption");

    if (post.cover_url) {
      coverImg.src = post.cover_url;
      coverImg.alt = post.title;
      coverWrap.classList.remove("hidden");
      if (post.cover_caption && post.cover_caption.trim()) {
        coverCap.textContent = post.cover_caption.trim();
        coverCap.classList.remove("hidden");
      } else {
        coverCap.classList.add("hidden");
      }
    } else {
      coverWrap.classList.add("hidden");
      coverImg.src = "";
    }

    document.getElementById("reader-body").innerHTML = renderLiteraryContent(post.content);

    applyReaderFontSize();
    renderRelatedPosts(post);
    loadApprovedMarginNotes(post.id);

    heroHeader.classList.add("hidden");
    listView.classList.add("hidden");
    readerView.classList.remove("hidden");
    progressWrap.classList.remove("hidden");
    document.getElementById("reading-progress-bar").style.width = "0%";
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    activePost = null;
    readerView.classList.add("hidden");
    progressWrap.classList.add("hidden");
    heroHeader.classList.remove("hidden");
    listView.classList.remove("hidden");
  }
}

function renderRelatedPosts(currentPost) {
  const section = document.getElementById("related-posts-section");
  const grid = document.getElementById("related-posts-grid");
  const others = allPosts.filter((p) => p.id !== currentPost.id && p.is_published);

  if (others.length === 0) {
    section.classList.add("hidden");
    return;
  }

  const sameTag = others.filter((p) => p.tag === currentPost.tag);
  const diffTag = others.filter((p) => p.tag !== currentPost.tag);
  const picks = [...sameTag, ...diffTag].slice(0, 2);

  section.classList.remove("hidden");
  grid.innerHTML = picks.map((p) => `
    <div onclick="openPost('${p.id}')"
      class="editorial-card editorial-card-hover rounded-2xl p-4 space-y-1.5 cursor-pointer">
      <div class="flex items-center justify-between text-[10px] text-muted">
        <span class="font-semibold text-accent">${escapeHTML(p.tag || "Esai")}</span>
        <span>${estimateReadTime(p.content)}</span>
      </div>
      <h4 class="font-editorial text-base font-medium leading-snug line-clamp-2">${escapeHTML(p.title)}</h4>
      <p class="text-[11px] text-muted">${formatDateID(p.created_at)}</p>
    </div>
  `).join("");
}

// Catatan Pinggir Pembaca
async function loadApprovedMarginNotes(postId) {
  const listEl = document.getElementById("approved-notes-list");
  listEl.innerHTML = "";

  const { data, error } = await db
    .from("margin_notes")
    .select("*")
    .eq("post_id", postId)
    .eq("is_approved", true)
    .order("created_at", { ascending: false });

  if (error || !data || data.length === 0) return;

  listEl.innerHTML = data.map((n) => `
    <div class="editorial-card rounded-2xl px-4 py-3 space-y-1">
      <div class="flex items-center justify-between text-[11px]">
        <span class="font-semibold text-accent">${escapeHTML(n.sender_name || "Pembaca")}</span>
        <span class="text-muted">${formatDateID(n.created_at)}</span>
      </div>
      <p class="font-editorial text-sm leading-relaxed">${escapeHTML(n.message)}</p>
    </div>
  `).join("");
}

document.getElementById("margin-note-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activePost) return;

  const sender = document.getElementById("note-sender").value.trim() || "Pembaca";
  const message = document.getElementById("note-message").value.trim();
  const feedback = document.getElementById("note-feedback");
  const btn = document.getElementById("send-note-btn");

  if (!message) return;
  btn.disabled = true;

  const { error } = await db.from("margin_notes").insert({
    post_id: activePost.id,
    sender_name: sender,
    message,
    is_approved: false
  });

  btn.disabled = false;
  if (error) {
    feedback.textContent = "Gagal mengirim catatan.";
  } else {
    document.getElementById("note-message").value = "";
    feedback.textContent = "✓ Terkirim! Akan tampil setelah disetujui penulis.";
    if (currentUser) loadPendingMarginNotes();
    setTimeout(() => (feedback.textContent = ""), 3500);
  }
});

async function loadPendingMarginNotes() {
  const box = document.getElementById("pending-notes-box");
  const listEl = document.getElementById("pending-notes-list");

  const { data, error } = await db
    .from("margin_notes")
    .select("*")
    .eq("is_approved", false)
    .order("created_at", { ascending: false });

  if (error || !data || data.length === 0) {
    box.classList.add("hidden");
    return;
  }

  box.classList.remove("hidden");
  listEl.innerHTML = data.map((n) => {
    const targetPost = allPosts.find((p) => p.id === n.post_id);
    return `
      <div class="border border-theme rounded-xl p-2.5 text-xs space-y-1.5">
        <div class="flex items-center justify-between text-[11px] text-muted">
          <span><strong class="text-accent">${escapeHTML(n.sender_name)}</strong> di <em>${escapeHTML(targetPost?.title || "Tulisan")}</em></span>
          <div class="flex items-center gap-2">
            <button type="button" onclick="approveMarginNote('${n.id}')" class="text-emerald-500 font-semibold">Setujui</button>
            <button type="button" onclick="deleteMarginNote('${n.id}')" class="text-rose-500 font-semibold">Hapus</button>
          </div>
        </div>
        <p class="font-editorial text-sm">${escapeHTML(n.message)}</p>
      </div>
    `;
  }).join("");
}

window.approveMarginNote = async (id) => {
  await db.from("margin_notes").update({ is_approved: true }).eq("id", id);
  await loadPendingMarginNotes();
  if (activePost) loadApprovedMarginNotes(activePost.id);
};

window.deleteMarginNote = async (id) => {
  await db.from("margin_notes").delete().eq("id", id);
  await loadPendingMarginNotes();
};

document.getElementById("back-to-list").addEventListener("click", goBackHome);
document.getElementById("bottom-back-btn").addEventListener("click", goBackHome);
document.getElementById("brand-home-btn").addEventListener("click", goBackHome);

async function copyCurrentPostLink(btnEl) {
  const original = btnEl.innerHTML;
  await navigator.clipboard.writeText(window.location.href);
  btnEl.innerHTML = `<span>✓ Link Tersalin</span>`;
  setTimeout(() => (btnEl.innerHTML = original), 1600);
}

document.getElementById("share-post-btn").addEventListener("click", function () {
  copyCurrentPostLink(this);
});
document.getElementById("bottom-share-btn").addEventListener("click", function () {
  copyCurrentPostLink(this);
});

// ==========================================
// 8. GENERATOR KARTU KUTIPAN (CANVAS STORY PNG)
// ==========================================
const quoteModal = document.getElementById("quote-modal");
const quoteSelect = document.getElementById("quote-paragraph-select");
const quoteTextarea = document.getElementById("quote-custom-text");

function openQuoteMaker() {
  if (!activePost) return;
  const paragraphs = activePost.content
    .split(/\n\s*\n/)
    .map((p) => stripMarkdownForExcerpt(p))
    .filter((p) => p.length > 12 && p !== "* * *");

  quoteSelect.innerHTML = paragraphs.map((p, i) => `
    <option value="${i}">Paragraf ${i + 1}: ${escapeHTML(p.slice(0, 48))}...</option>
  `).join("");

  quoteTextarea.value = (paragraphs[0] || activePost.title).slice(0, 260);
  quoteModal.classList.remove("hidden");
  drawQuoteCanvas();
}

document.getElementById("open-quote-maker-btn").addEventListener("click", openQuoteMaker);
document.getElementById("bottom-quote-btn").addEventListener("click", openQuoteMaker);
document.getElementById("close-quote-modal").addEventListener("click", () => quoteModal.classList.add("hidden"));

quoteSelect.addEventListener("change", (e) => {
  if (!activePost) return;
  const paragraphs = activePost.content
    .split(/\n\s*\n/)
    .map((p) => stripMarkdownForExcerpt(p))
    .filter((p) => p.length > 12 && p !== "* * *");
  quoteTextarea.value = (paragraphs[Number(e.target.value)] || "").slice(0, 260);
  drawQuoteCanvas();
});

quoteTextarea.addEventListener("input", drawQuoteCanvas);

window.setQuoteCardStyle = (style) => {
  quoteCardStyle = style;
  drawQuoteCanvas();
};

function wrapCanvasText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawQuoteCanvas() {
  const canvas = document.getElementById("quote-canvas");
  if (!canvas || !activePost) return;
  const ctx = canvas.getContext("2d");
  const W = 1080;
  const H = 1920;

  const palettes = {
    sepia: { bg: "#f6f1e7", card: "#efe8d8", text: "#231f1a", muted: "#6b6156", accent: "#9a5b25" },
    dark: { bg: "#111113", card: "#1a1a1e", text: "#f2f2f5", muted: "#9898a3", accent: "#e09f5a" },
    amber: { bg: "#2e1a0e", card: "#3a2213", text: "#f8ebd7", muted: "#cbb294", accent: "#e5a663" }
  };
  const pal = palettes[quoteCardStyle] || palettes.sepia;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = pal.card;
  ctx.beginPath();
  ctx.roundRect(96, 280, W - 192, H - 560, 48);
  ctx.fill();

  ctx.fillStyle = pal.accent;
  ctx.font = "600 140px Georgia, serif";
  ctx.fillText("“", 165, 450);

  ctx.fillStyle = pal.text;
  ctx.font = "400 54px Georgia, serif";
  const quoteText = quoteTextarea.value.trim() || activePost.title;
  const lines = wrapCanvasText(ctx, quoteText, W - 340).slice(0, 12);
  let y = 530;
  lines.forEach((line) => {
    ctx.fillText(line, 170, y);
    y += 82;
  });

  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(170, H - 460);
  ctx.lineTo(290, H - 460);
  ctx.stroke();

  ctx.fillStyle = pal.text;
  ctx.font = "600 36px sans-serif";
  const titleLines = wrapCanvasText(ctx, activePost.title, W - 340).slice(0, 2);
  let ty = H - 395;
  titleLines.forEach((tl) => {
    ctx.fillText(tl, 170, ty);
    ty += 48;
  });

  ctx.fillStyle = pal.muted;
  ctx.font = "400 30px sans-serif";
  ctx.fillText(`Ruang Tulis • ${activePost.tag || "Esai"}`, 170, H - 315);
}

document.getElementById("download-quote-btn").addEventListener("click", () => {
  const canvas = document.getElementById("quote-canvas");
  const link = document.createElement("a");
  link.download = `kutipan-${Date.now()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
});

// ==========================================
// 9. STUDIO PENULIS (SIMPAN, EDIT & HAPUS)
// ==========================================
const contentTextarea = document.getElementById("post-content");
const liveWordStats = document.getElementById("live-word-stats");

function updateLiveWordStats() {
  const words = countWords(contentTextarea.value);
  const mins = Math.max(1, Math.ceil(words / 200));
  liveWordStats.textContent = `${words} kata • ${mins} mnt baca`;
}
contentTextarea.addEventListener("input", updateLiveWordStats);

document.getElementById("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const btn = document.getElementById("save-post-btn");
  btn.disabled = true;

  try {
    let finalCoverUrl = document.getElementById("existing-cover-url").value || null;
    if (selectedCoverFile) {
      btn.textContent = "Mengunggah foto...";
      finalCoverUrl = await uploadCoverImage(selectedCoverFile);
    }

    btn.textContent = "Menyimpan...";
    const id = document.getElementById("post-id").value;
    const isPinned = document.getElementById("post-pinned").checked;
    const coverCaption = finalCoverUrl
      ? document.getElementById("post-cover-caption").value.trim()
      : null;

    const payload = {
      user_id: currentUser.id,
      title: document.getElementById("post-title").value.trim(),
      tag: document.getElementById("post-tag").value,
      is_published: document.getElementById("post-status").value === "true",
      is_pinned: isPinned,
      cover_url: finalCoverUrl,
      cover_caption: coverCaption || null,
      content: contentTextarea.value.trim()
    };

    if (isPinned) {
      await db.from("posts").update({ is_pinned: false }).eq("user_id", currentUser.id);
    }

    const { error } = id
      ? await db.from("posts").update(payload).eq("id", id)
      : await db.from("posts").insert(payload);

    if (error) throw error;

    resetEditor();
    await loadPosts();
  } catch (err) {
    alert("Gagal menyimpan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = document.getElementById("post-id").value ? "Simpan Perubahan" : "Terbitkan Tulisan";
  }
});

window.editPost = (id) => {
  const post = allPosts.find((p) => p.id === id);
  if (!post) return;

  goBackHome();
  document.getElementById("post-id").value = post.id;
  document.getElementById("post-title").value = post.title;
  document.getElementById("post-tag").value = post.tag || "Esai";
  document.getElementById("post-status").value = String(post.is_published);
  document.getElementById("post-pinned").checked = Boolean(post.is_pinned);
  contentTextarea.value = post.content;
  updateLiveWordStats();

  selectedCoverFile = null;
  coverFileInput.value = "";
  if (post.cover_url) {
    document.getElementById("existing-cover-url").value = post.cover_url;
    document.getElementById("post-cover-caption").value = post.cover_caption || "";
    coverPreviewImg.src = post.cover_url;
    coverPreviewBox.classList.remove("hidden");
    removeCoverBtn.classList.remove("hidden");
    coverPickerLabel.textContent = "Ganti Foto Sampul";
  } else {
    document.getElementById("existing-cover-url").value = "";
    document.getElementById("post-cover-caption").value = "";
    coverPreviewImg.src = "";
    coverPreviewBox.classList.add("hidden");
    removeCoverBtn.classList.add("hidden");
    coverPickerLabel.textContent = "Tambah Foto Sampul (Opsional)";
  }

  document.getElementById("editor-heading").textContent = "Mengedit Tulisan";
  document.getElementById("save-post-btn").textContent = "Simpan Perubahan";
  document.getElementById("cancel-edit-btn").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

function resetEditor() {
  document.getElementById("post-id").value = "";
  document.getElementById("post-title").value = "";
  document.getElementById("post-pinned").checked = false;
  contentTextarea.value = "";
  updateLiveWordStats();

  selectedCoverFile = null;
  coverFileInput.value = "";
  document.getElementById("existing-cover-url").value = "";
  document.getElementById("post-cover-caption").value = "";
  coverPreviewImg.src = "";
  coverPreviewBox.classList.add("hidden");
  removeCoverBtn.classList.add("hidden");
  coverPickerLabel.textContent = "Tambah Foto Sampul (Opsional)";

  document.getElementById("editor-heading").textContent = "Studio Menulis";
  document.getElementById("save-post-btn").textContent = "Terbitkan Tulisan";
  document.getElementById("cancel-edit-btn").classList.add("hidden");
}

document.getElementById("cancel-edit-btn").addEventListener("click", resetEditor);

window.deletePost = async (id) => {
  if (!confirm("Hapus tulisan ini secara permanen?")) return;
  await db.from("posts").delete().eq("id", id);
  await loadPosts();
};

// ==========================================
// 10. MODAL LOGIN PENULIS
// ==========================================
const loginModal = document.getElementById("login-modal");
document.getElementById("open-login-btn").addEventListener("click", () => loginModal.classList.remove("hidden"));
document.getElementById("close-login-btn").addEventListener("click", () => loginModal.classList.add("hidden"));
loginModal.addEventListener("click", (e) => {
  if (e.target === loginModal) loginModal.classList.add("hidden");
});

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const errEl = document.getElementById("login-error");

  errEl.classList.add("hidden");
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    errEl.textContent = "Gagal masuk: " + error.message;
    errEl.classList.remove("hidden");
  } else {
    loginModal.classList.add("hidden");
    await loadPosts();
    await loadPendingMarginNotes();
  }
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await db.auth.signOut();
  await loadPosts();
});

init();
