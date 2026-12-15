const SUPABASE_URL = "https://izswewzehvfafiahuyzo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_eYdGqkN36VhhOe4UFCtQxw_L54jXmGi";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let allPosts = [];
let selectedTag = "Semua";

// Tema Baca (Sepia / Light / Dark)
window.setTheme = (theme) => {
  document.body.classList.remove("theme-sepia", "theme-light", "theme-dark");
  document.body.classList.add(`theme-${theme}`);
  localStorage.setItem("garden_theme", theme);
};
setTheme(localStorage.getItem("garden_theme") || "sepia");

// Utilitas Format & Estimasi Waktu Baca
const formatDateID = (iso) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

const estimateReadTime = (text) => {
  const words = (text || "").trim().split(/\s+/).length;
  return `${Math.max(1, Math.ceil(words / 200))} mnt baca`;
};

const escapeHTML = (str) =>
  str.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

// Inisialisasi & Auth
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

// Ambil & Render Daftar Tulisan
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
  container.innerHTML = tags.map((tag) => `
    <button onclick="filterByTag('${tag}')"
      class="px-3 py-1 rounded-full border transition ${selectedTag === tag
        ? "bg-amber-700 text-white border-amber-700 font-medium"
        : "card-surface opacity-75 hover:opacity-100"}">
      ${tag}
    </button>
  `).join("");
}

window.filterByTag = (tag) => {
  selectedTag = tag;
  renderTagFilters();
  renderPostList();
};

function renderPostList() {
  const container = document.getElementById("posts-container");
  const filtered = selectedTag === "Semua"
    ? allPosts
    : allPosts.filter((p) => p.tag === selectedTag);

  if (filtered.length === 0) {
    container.innerHTML = `<p class="text-xs opacity-60 py-8 text-center">Belum ada tulisan di kategori ini.</p>`;
    return;
  }

  container.innerHTML = filtered.map((post) => {
    const excerpt = post.content.replace(/\n+/g, " ").slice(0, 130) + (post.content.length > 130 ? "..." : "");
    return `
      <div class="card-surface border rounded-2xl p-4 space-y-2">
        <div class="flex items-center justify-between text-[11px] opacity-65">
          <div class="flex items-center gap-2">
            <span class="font-semibold">${escapeHTML(post.tag || "Esai")}</span>
            <span>•</span>
            <span>${formatDateID(post.created_at)}</span>
            ${!post.is_published ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 font-semibold">Draft</span>` : ""}
          </div>
          <span>${estimateReadTime(post.content)}</span>
        </div>

        <h3 onclick="openPost('${post.id}')"
          class="font-serif-book text-lg font-semibold leading-snug cursor-pointer hover:underline">
          ${escapeHTML(post.title)}
        </h3>

        <p onclick="openPost('${post.id}')" class="text-xs opacity-75 leading-relaxed cursor-pointer">
          ${escapeHTML(excerpt)}
        </p>

        ${currentUser ? `
          <div class="pt-2 border-t border-current/10 flex items-center gap-3 text-[11px]">
            <button onclick="editPost('${post.id}')" class="text-amber-600 font-medium">Edit</button>
            <button onclick="deletePost('${post.id}')" class="text-rose-500 font-medium">Hapus</button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");
}

// Mode Baca Penuh & Routing URL (#post=id)
window.openPost = (id) => {
  window.location.hash = `post=${id}`;
};

function handleHashRoute() {
  const hash = window.location.hash;
  const listView = document.getElementById("list-view");
  const readerView = document.getElementById("reader-view");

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

    listView.classList.add("hidden");
    readerView.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    readerView.classList.add("hidden");
    listView.classList.remove("hidden");
  }
}

document.getElementById("back-to-list").addEventListener("click", () => {
  history.pushState("", document.title, window.location.pathname + window.location.search);
  handleHashRoute();
});

document.getElementById("site-title").addEventListener("click", () => {
  history.pushState("", document.title, window.location.pathname + window.location.search);
  handleHashRoute();
});

document.getElementById("share-post-btn").addEventListener("click", async () => {
  const btn = document.getElementById("share-post-btn");
  await navigator.clipboard.writeText(window.location.href);
  btn.textContent = "✓ Link Tersalin";
  setTimeout(() => (btn.textContent = "🔗 Salin Link"), 1500);
});

// Simpan, Edit & Hapus Tulisan
document.getElementById("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const id = document.getElementById("post-id").value;
  const payload = {
    user_id: currentUser.id,
    title: document.getElementById("post-title").value.trim(),
    tag: document.getElementById("post-tag").value,
    is_published: document.getElementById("post-status").value === "true",
    content: document.getElementById("post-content").value.trim()
  };

  const btn = document.getElementById("save-post-btn");
  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  const { error } = id
    ? await db.from("posts").update(payload).eq("id", id)
    : await db.from("posts").insert(payload);

  btn.disabled = false;
  btn.textContent = "Simpan & Terbitkan";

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

  document.getElementById("post-id").value = post.id;
  document.getElementById("post-title").value = post.title;
  document.getElementById("post-tag").value = post.tag || "Esai";
  document.getElementById("post-status").value = String(post.is_published);
  document.getElementById("post-content").value = post.content;

  document.getElementById("editor-heading").textContent = "✏️ Edit Tulisan";
  document.getElementById("save-post-btn").textContent = "Simpan Perubahan";
  document.getElementById("cancel-edit-btn").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

function resetEditor() {
  document.getElementById("post-id").value = "";
  document.getElementById("post-title").value = "";
  document.getElementById("post-content").value = "";
  document.getElementById("editor-heading").textContent = "✍️ Tulis Baru";
  document.getElementById("save-post-btn").textContent = "Simpan & Terbitkan";
  document.getElementById("cancel-edit-btn").classList.add("hidden");
}

document.getElementById("cancel-edit-btn").addEventListener("click", resetEditor);

window.deletePost = async (id) => {
  if (!confirm("Hapus tulisan ini permanen?")) return;
  await db.from("posts").delete().eq("id", id);
  await loadPosts();
};

// Modal Login
const loginModal = document.getElementById("login-modal");
document.getElementById("open-login-btn").addEventListener("click", () => loginModal.classList.remove("hidden"));
document.getElementById("close-login-btn").addEventListener("click", () => loginModal.classList.add("hidden"));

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
