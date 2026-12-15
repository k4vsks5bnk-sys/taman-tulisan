const SUPABASE_URL = "https://izswewzehvfafiahuyzo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_eYdGqkN36VhhOe4UFCtQxw_L54jXmGi";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let allPosts = [];
let selectedTag = "Semua";
let searchQuery = "";
let readerFontScale = Number(localStorage.getItem("garden_font_scale")) || 1;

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
// 2. UTILITAS FORMAT & PROGRESS BAR BACA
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
  const pct = Math.round((scrolled / totalScrollable) * 100);
  progressBar.style.width = `${pct}%`;
});

// ==========================================
// 3. INISIALISASI & AUTENTIKASI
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
  } else {
    writerPanel.classList.add("hidden");
    openLoginBtn.classList.remove("hidden");
  }
  renderPostList();
}

// ==========================================
// 4. MUAT DATA, PENCARIAN & RENDER BERANDA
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

// Kontrol Pencarian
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

  // Tampilkan kartu sorotan khusus untuk tulisan pertama saat di tab "Semua" & tanpa pencarian
  const showFeatured = selectedTag === "Semua" && !searchQuery && filtered.length > 0;
  const featuredPost = showFeatured ? filtered[0] : null;
  const regularPosts = showFeatured ? filtered.slice(1) : filtered;

  if (featuredPost) {
    const fExcerpt = featuredPost.content.replace(/\n+/g, " ").slice(0, 175) +
      (featuredPost.content.length > 175 ? "..." : "");

    featuredSlot.innerHTML = `
      <article class="editorial-card editorial-card-hover rounded-3xl p-5 sm:p-6 space-y-3.5 relative overflow-hidden animate-fade-up">
        <div class="flex items-center justify-between text-[11px]">
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-full bg-accent-soft text-accent font-semibold">
              ✦ Terbaru • ${escapeHTML(featuredPost.tag || "Esai")}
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
      </article>
    `;
  } else {
    featuredSlot.innerHTML = "";
  }

  container.innerHTML = regularPosts.map((post) => {
    const excerpt = post.content.replace(/\n+/g, " ").slice(0, 135) + (post.content.length > 135 ? "..." : "");
    return `
      <article class="editorial-card editorial-card-hover rounded-2xl p-4 sm:p-5 space-y-2.5 animate-fade-up">
        <div class="flex items-center justify-between text-[11px] text-muted">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-accent">${escapeHTML(post.tag || "Esai")}</span>
            <span>•</span>
            <span>${formatDateID(post.created_at)}</span>
            ${!post.is_published ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 font-semibold">Draft</span>` : ""}
          </div>
          <span>${estimateReadTime(post.content)}</span>
        </div>

        <h3 onclick="openPost('${post.id}')"
          class="font-editorial text-xl font-medium leading-snug cursor-pointer hover:opacity-80 transition">
          ${escapeHTML(post.title)}
        </h3>

        <p onclick="openPost('${post.id}')" class="text-xs text-muted leading-relaxed cursor-pointer">
          ${escapeHTML(excerpt)}
        </p>

        ${currentUser ? `
          <div class="pt-2.5 border-t border-theme flex items-center gap-4 text-[11px]">
            <button onclick="editPost('${post.id}')" class="text-accent font-medium">Edit</button>
            <button onclick="deletePost('${post.id}')" class="text-rose-500 font-medium">Hapus</button>
          </div>
        ` : ""}
      </article>
    `;
  }).join("");
}

// ==========================================
// 5. MODE BACA PENUH (#post=id)
// ==========================================
window.openPost = (id) => {
  window.location.hash = `post=${id}`;
};

function goBackHome() {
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

    document.getElementById("reader-tag").textContent = post.tag || "Esai";
    document.getElementById("reader-date").textContent = formatDateID(post.created_at);
    document.getElementById("reader-readtime").textContent = estimateReadTime(post.content);
    document.getElementById("reader-title").textContent = post.title;

    const paragraphs = post.content
      .split(/\n\s*\n/)
      .map((p) => `<p>${escapeHTML(p.trim()).replace(/\n/g, "<br>")}</p>`)
      .join("");
    document.getElementById("reader-body").innerHTML = paragraphs;

    applyReaderFontSize();
    heroHeader.classList.add("hidden");
    listView.classList.add("hidden");
    readerView.classList.remove("hidden");
    progressWrap.classList.remove("hidden");
    document.getElementById("reading-progress-bar").style.width = "0%";
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    readerView.classList.add("hidden");
    progressWrap.classList.add("hidden");
    heroHeader.classList.remove("hidden");
    listView.classList.remove("hidden");
  }
}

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
// 6. STUDIO PENULIS (SIMPAN, EDIT & HAPUS)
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

  const id = document.getElementById("post-id").value;
  const payload = {
    user_id: currentUser.id,
    title: document.getElementById("post-title").value.trim(),
    tag: document.getElementById("post-tag").value,
    is_published: document.getElementById("post-status").value === "true",
    content: contentTextarea.value.trim()
  };

  const btn = document.getElementById("save-post-btn");
  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  const { error } = id
    ? await db.from("posts").update(payload).eq("id", id)
    : await db.from("posts").insert(payload);

  btn.disabled = false;
  btn.textContent = "Terbitkan Tulisan";

  if (error) {
    alert("Gagal menyimpan: " + error.message);
  } else {
    resetEditor();
    await loadPosts();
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
  contentTextarea.value = post.content;
  updateLiveWordStats();

  document.getElementById("editor-heading").textContent = "Mengedit Tulisan";
  document.getElementById("save-post-btn").textContent = "Simpan Perubahan";
  document.getElementById("cancel-edit-btn").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

function resetEditor() {
  document.getElementById("post-id").value = "";
  document.getElementById("post-title").value = "";
  contentTextarea.value = "";
  updateLiveWordStats();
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
// 7. MODAL LOGIN PENULIS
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
  }
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await db.auth.signOut();
  await loadPosts();
});

init();
