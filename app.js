const DB_NAME = "meuPlayerDB";
const DB_VERSION = 1;

let db;
let tracks = [];
let currentTrackId = null;
let currentUrl = null;

let shuffle = false;
let repeat = false;
let activePlaylistId = null;
let libraryFilter = "all";

const $ = id => document.getElementById(id);
const audio = $("audio");

/* BANCO DE DADOS */

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const d = request.result;

      if (!d.objectStoreNames.contains("tracks")) {
        d.createObjectStore("tracks", { keyPath: "id" });
      }

      if (!d.objectStoreNames.contains("playlists")) {
        d.createObjectStore("playlists", { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestStore(name, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const req = fn(tx.objectStore(name));

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const allTracks = () =>
  requestStore("tracks", "readonly", s => s.getAll());

const putTrack = t =>
  requestStore("tracks", "readwrite", s => s.put(t));

const delTrack = id =>
  requestStore("tracks", "readwrite", s => s.delete(id));

const allPlaylists = () =>
  requestStore("playlists", "readonly", s => s.getAll());

const putPlaylist = p =>
  requestStore("playlists", "readwrite", s => s.put(p));

/* FUNÇÕES GERAIS */

function esc(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function toast(msg) {
  $("toast").textContent = msg;
  $("toast").classList.add("show");

  clearTimeout(toast.timer);

  toast.timer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 2500);
}

function titleFromFile(name) {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim() || "Faixa sem título";
}

function timeText(n) {
  if (!Number.isFinite(n)) return "0:00";

  return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
}

function sorted() {
  return [...tracks].sort((a, b) => b.addedAt - a.addedAt);
}

function current() {
  return tracks.find(t => t.id === currentTrackId);
}

/* CAPAS */

function artMarkup(t, cls = "track-art") {
  return `
    <div class="${cls}">
      ${t.coverData
        ? `<img src="${t.coverData}" alt="">`
        : "♫"
      }
    </div>
  `;
}

/* CARTÕES */

function card(t, type = "Álbum") {
  return `
    <article class="album-card" data-play-card="${t.id}">
      ${artMarkup(t, "album-art")}

      <span class="card-type">${type}</span>

      <strong>${esc(t.title)}</strong>

      <span class="card-subtitle">
        ${esc(t.artist || "Artista desconhecido")}
      </span>
    </article>
  `;
}

/* LINHAS DE MÚSICA */

function trackRow(t) {
  return `
    <div class="track-row" data-track="${t.id}">

      ${artMarkup(t)}

      <div class="track-copy">
        <strong>${esc(t.title)}</strong>
        <span>${esc(t.artist || "Artista desconhecido")}</span>
      </div>

      <div class="track-actions">

        <button
          class="${t.favorite ? "liked" : ""}"
          data-fav="${t.id}"
          aria-label="Favoritar"
        >
          ${t.favorite ? "♥" : "♡"}
        </button>

        <button data-menu="${t.id}" aria-label="Mais opções">
          •••
        </button>

        <button data-play="${t.id}" aria-label="Reproduzir">
          ▶
        </button>

      </div>
    </div>
  `;
}

/* RENDERIZAÇÃO */

function renderHorizontal(id, list, type) {
  $(id).innerHTML = list.map(t => card(t, type)).join("");
}

async function render() {
  tracks = sorted();

  const has = tracks.length > 0;

  $("emptyHome").style.display = has ? "none" : "block";
  $("recentSection").style.display = has ? "block" : "none";

  $("quickAccess").innerHTML = tracks
    .slice(0, 4)
    .map(t => `
      <button class="quick-tile" data-play="${t.id}">
        ${artMarkup(t, "quick-art")}
        <span>${esc(t.title)}</span>
      </button>
    `)
    .join("");

  renderHorizontal(
    "mixCards",
    tracks.slice(0, 12),
    "Mix pessoal"
  );

  renderHorizontal(
    "albumCards",
    tracks.slice(0, 12),
    "Álbum"
  );

  renderHorizontal(
    "recommendedCards",
    [...tracks].reverse().slice(0, 12),
    "Para ouvir"
  );

  renderHorizontal(
    "libraryCards",
    tracks.slice(0, 12),
    "Na sua biblioteca"
  );

  $("listeningList").innerHTML = tracks
    .slice(0, 5)
    .map(t => `
      <div class="listening-row" data-play="${t.id}">

        ${artMarkup(t, "listening-art")}

        <div class="listening-copy">
          <strong>${esc(t.title)}</strong>
          <span>${esc(t.artist || "Artista desconhecido")}</span>
        </div>

        <button class="more-button" data-menu="${t.id}">
          •••
        </button>

      </div>
    `)
    .join("");

  renderTracksPage();
  renderFavorites();

  await renderPlaylistNav();

  syncPlayer();
}

/* BIBLIOTECA */

function renderTracksPage() {
  let list = tracks;

  if (libraryFilter === "favorites") {
    list = tracks.filter(t => t.favorite);
  }

  if (libraryFilter === "playlists") {
    allPlaylists().then(ps => {
      $("libraryContent").innerHTML = ps
        .map(p => `
          <button
            class="playlist-entry"
            data-open-playlist="${p.id}"
          >
            ▤　${esc(p.name)}　›
          </button>
        `)
        .join("");

      $("libraryEmpty").style.display =
        ps.length ? "none" : "block";
    });

    return;
  }

  $("libraryContent").innerHTML = list.map(trackRow).join("");

  $("libraryEmpty").style.display =
    list.length ? "none" : "block";
}

/* FAVORITAS */

function renderFavorites() {
  const list = tracks.filter(t => t.favorite);

  $("favoriteTracks").innerHTML =
    list.map(trackRow).join("");

  $("favoritesEmpty").style.display =
    list.length ? "none" : "block";
}

/* PLAYLISTS */

async function renderPlaylistNav() {
  const ps = await allPlaylists();

  if (libraryFilter === "playlists") {
    $("libraryContent").innerHTML = ps
      .map(p => `
        <button
          class="playlist-entry"
          data-open-playlist="${p.id}"
        >
          ▤　${esc(p.name)}　›
        </button>
      `)
      .join("");

    $("libraryEmpty").style.display =
      ps.length ? "none" : "block";
  }
}

/* PLAYER */

function syncPlayer() {
  const t = current();

  const title = t ? t.title : "Escolha uma música";

  const artist = t
    ? (t.artist || "Artista desconhecido")
    : "Sua biblioteca";

  $("currentTitle").textContent = title;
  $("currentArtist").textContent = artist;

  $("desktopTitle").textContent = title;
  $("desktopArtist").textContent = artist;

  $("miniFavorite").textContent =
    t ? (t.favorite ? "♥" : "＋") : "＋";

  $("desktopFavorite").textContent =
    t && t.favorite ? "♥" : "♡";
}

/* IMPORTAÇÃO DE MÚSICAS */

async function importFiles(fileList) {
  const files = [...fileList].filter(f =>
    f.type.startsWith("audio/") ||
    /\.(mp3|m4a|wav|ogg|flac)$/i.test(f.name)
  );

  if (!files.length) {
    toast("Escolha um arquivo de áudio.");
    return;
  }

  let count = 0;

  for (const file of files) {
    await putTrack({
      id: crypto.randomUUID(),
      title: titleFromFile(file.name),
      artist: "Artista desconhecido",
      album: "Minha biblioteca",
      fileName: file.name,
      blob: file,
      favorite: false,
      downloaded: true,
      addedAt: Date.now() + count
    });

    count++;
  }

  [
    "fileInput",
    "emptyFileInput",
    "libraryFileInput"
  ].forEach(id => {
    if ($(id)) $(id).value = "";
  });

  await render();

  toast(`${count} música(s) adicionada(s) à sua biblioteca.`);
}

/* REPRODUZIR */

async function play(id) {
  const t = tracks.find(x => x.id === id);

  if (!t) return;

  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
  }

  currentUrl = URL.createObjectURL(t.blob);

  audio.src = currentUrl;
  currentTrackId = id;

  syncPlayer();

  try {
    await audio.play();

    $("playBtn").textContent = "Ⅱ";
    $("desktopPlay").textContent = "Ⅱ";

  } catch (e) {
    toast("Não foi possível reproduzir esta faixa.");
  }
}

function togglePlay() {
  if (!audio.src) {
    if (tracks.length) {
      play(tracks[0].id);
    } else {
      toast("Adicione músicas primeiro.");
    }

    return;
  }

  if (audio.paused) {
    audio.play();
  } else {
    audio.pause();
  }
}

/* PRÓXIMA E ANTERIOR */

async function next(direction = 1) {
  if (!tracks.length) return;

  let i = tracks.findIndex(t => t.id === currentTrackId);

  if (shuffle && tracks.length > 1) {
    let n;

    do {
      n = Math.floor(Math.random() * tracks.length);
    } while (n === i);

    i = n;

  } else {
    i = (i + direction + tracks.length) % tracks.length;
  }

  play(tracks[i].id);
}

/* FAVORITAR */

async function favorite(id) {
  const t = tracks.find(x => x.id === id);

  if (!t) return;

  t.favorite = !t.favorite;

  await putTrack(t);

  await render();
}

/* CRIAR PLAYLIST */

async function createPlaylist() {
  const name = prompt("Nome da nova playlist:");

  if (!name?.trim()) return;

  await putPlaylist({
    id: crypto.randomUUID(),
    name: name.trim(),
    trackIds: [],
    createdAt: Date.now()
  });

  toast("Playlist criada.");

  libraryFilter = "playlists";

  setLibraryTab("playlists");

  showPage("library");

  await render();
}

/* ADICIONAR MÚSICA À PLAYLIST */

async function addToPlaylist(id) {
  const ps = await allPlaylists();

  if (!ps.length) {
    toast("Crie uma playlist primeiro.");
    return;
  }

  const answer = prompt(
    "Digite o número da playlist:\n" +
    ps.map((p, i) => `${i + 1}. ${p.name}`).join("\n")
  );

  const p = ps[Number(answer) - 1];

  if (!p) return;

  if (!p.trackIds.includes(id)) {
    p.trackIds.push(id);
  }

  await putPlaylist(p);

  toast("Adicionada à playlist.");
}

/* ABRIR PLAYLIST */

async function openPlaylist(id) {
  const ps = await allPlaylists();

  const p = ps.find(x => x.id === id);

  if (!p) return;

  activePlaylistId = id;

  $("playlistTitle").textContent = p.name;

  const list = p.trackIds
    .map(tid => tracks.find(t => t.id === tid))
    .filter(Boolean);

  $("playlistTracks").innerHTML =
    list.map(trackRow).join("");

  $("playlistEmpty").style.display =
    list.length ? "none" : "block";

  showPage("playlist");
}

/* REMOVER MÚSICA */

async function removeTrack(id) {
  const t = tracks.find(x => x.id === id);

  if (!t) return;

  if (!confirm(`Remover "${t.title}" do aplicativo?`)) {
    return;
  }

  if (currentTrackId === id) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();

    currentTrackId = null;

    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
    }

    currentUrl = null;
  }

  await delTrack(id);

  const ps = await allPlaylists();

  for (const p of ps) {
    p.trackIds = p.trackIds.filter(x => x !== id);
    await putPlaylist(p);
  }

  await render();

  toast("Música removida.");
}

/* MENU DA MÚSICA */

async function trackMenu(id) {
  const action = prompt(
    "O que deseja fazer?\n" +
    "1 - Adicionar a uma playlist\n" +
    "2 - Remover do aplicativo"
  );

  if (action === "1") {
    await addToPlaylist(id);
  }

  if (action === "2") {
    await removeTrack(id);
  }
}

/* NAVEGAÇÃO */

function showPage(name) {
  document.querySelectorAll(".page").forEach(p => {
    p.classList.remove("active");
  });

  const page = $(name + "Page");

  if (page) {
    page.classList.add("active");
  }

  document.querySelectorAll(".bottom-item").forEach(b => {
    b.classList.toggle("active", b.dataset.view === name);
  });

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

/* FILTROS DA BIBLIOTECA */

function setLibraryTab(name) {
  libraryFilter = name;

  document.querySelectorAll(".library-tab").forEach(b => {
    b.classList.toggle(
      "active",
      b.dataset.libraryFilter === name
    );
  });

  renderTracksPage();
}

/* BUSCA */

function search(q) {
  const query = q.toLowerCase().trim();

  const found = query
    ? tracks.filter(t =>
        (t.title + " " + t.artist + " " + t.album)
          .toLowerCase()
          .includes(query)
      )
    : [];

  $("searchResults").innerHTML =
    found.map(trackRow).join("");

  $("searchEmpty").style.display =
    found.length ? "none" : "block";
}

/* CLIQUES */

document.addEventListener("click", async e => {

  const view = e.target.closest("[data-view]");

  if (view) {
    showPage(view.dataset.view);
    return;
  }

  const playBtn = e.target.closest("[data-play]");

  if (playBtn) {
    play(playBtn.dataset.play);
    return;
  }

  const cardBtn = e.target.closest("[data-play-card]");

  if (cardBtn) {
    play(cardBtn.dataset.playCard);
    return;
  }

  const fav = e.target.closest("[data-fav]");

  if (fav) {
    favorite(fav.dataset.fav);
    return;
  }

  const menu = e.target.closest("[data-menu]");

  if (menu) {
    trackMenu(menu.dataset.menu);
    return;
  }

  const playlist = e.target.closest("[data-open-playlist]");

  if (playlist) {
    openPlaylist(playlist.dataset.openPlaylist);
    return;
  }

  const row = e.target.closest("[data-track]");

  if (row && !e.target.closest("button")) {
    play(row.dataset.track);
    return;
  }

  const libTab = e.target.closest("[data-library-filter]");

  if (libTab) {
    setLibraryTab(libTab.dataset.libraryFilter);
    return;
  }

  const chip = e.target.closest("[data-filter]");

  if (chip) {
    document.querySelectorAll(".chip").forEach(c => {
      c.classList.remove("selected");
    });

    chip.classList.add("selected");
    return;
  }
});

/* EVENTOS DE IMPORTAÇÃO */

[
  "fileInput",
  "emptyFileInput",
  "libraryFileInput"
].forEach(id => {
  $(id).addEventListener("change", e => {
    importFiles(e.target.files);
  });
});

/* EVENTOS DO PLAYER */

$("searchInput").addEventListener("input", e => {
  search(e.target.value);
});

$("createPlaylistNav").addEventListener(
  "click",
  createPlaylist
);

$("miniFavorite").addEventListener("click", () => {
  if (currentTrackId) favorite(currentTrackId);
});

$("desktopFavorite").addEventListener("click", () => {
  if (currentTrackId) favorite(currentTrackId);
});

$("playBtn").addEventListener("click", togglePlay);

$("desktopPlay").addEventListener("click", togglePlay);

$("prevBtn").addEventListener("click", () => {
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
  } else {
    next(-1);
  }
});

$("nextBtn").addEventListener("click", () => next(1));

$("shuffleBtn").addEventListener("click", () => {
  shuffle = !shuffle;

  $("shuffleBtn").classList.toggle("active", shuffle);

  toast(
    shuffle
      ? "Aleatório ativado"
      : "Aleatório desativado"
  );
});

$("repeatBtn").addEventListener("click", () => {
  repeat = !repeat;

  $("repeatBtn").classList.toggle("active", repeat);

  toast(
    repeat
      ? "Repetição ativada"
      : "Repetição desativada"
  );
});

$("seekBar").addEventListener("input", e => {
  if (audio.duration) {
    audio.currentTime =
      audio.duration * Number(e.target.value) / 1000;
  }
});

$("volumeBar").addEventListener("input", e => {
  audio.volume = Number(e.target.value);
});

/* PLAYLIST */

$("playlistPlay").addEventListener("click", async () => {
  const ps = await allPlaylists();

  const p = ps.find(x => x.id === activePlaylistId);

  if (p?.trackIds.length) {
    play(p.trackIds[0]);
  }
});

$("addPlaylistTrack").addEventListener("click", async () => {

  if (!tracks.length) {
    toast("Adicione músicas à biblioteca primeiro.");
    return;
  }

  const id = prompt(
    "Digite o número da música para adicionar:\n" +
    tracks.map((t, i) => `${i + 1}. ${t.title}`).join("\n")
  );

  const t = tracks[Number(id) - 1];

  if (t) {
    await addToPlaylist(t.id);
  }

  await openPlaylist(activePlaylistId);
});

/* CONTROLES DE ÁUDIO */

audio.volume = 0.8;

audio.addEventListener("play", () => {
  $("playBtn").textContent = "Ⅱ";
  $("desktopPlay").textContent = "Ⅱ";
});

audio.addEventListener("pause", () => {
  $("playBtn").textContent = "▶";
  $("desktopPlay").textContent = "▶";
});

audio.addEventListener("timeupdate", () => {

  const pct = audio.duration
    ? audio.currentTime / audio.duration * 100
    : 0;

  $("currentTime").textContent =
    timeText(audio.currentTime);

  $("duration").textContent =
    timeText(audio.duration);

  $("seekBar").value = Math.round(pct * 10);

  $("miniProgress").style.width = pct + "%";
});

audio.addEventListener("ended", () => {
  if (repeat) {
    audio.currentTime = 0;
    audio.play();
  } else {
    next(1);
  }
});

/* INICIALIZAÇÃO */

(async () => {
  try {
    db = await openDB();

    await render();

    if (
      "serviceWorker" in navigator &&
      location.protocol.startsWith("http")
    ) {
      navigator.serviceWorker
        .register("./service-worker.js")
        .catch(() => {});
    }

  } catch (e) {
    console.error(e);
    toast("Não foi possível carregar sua biblioteca.");
  }
})();
