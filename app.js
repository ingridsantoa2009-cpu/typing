const DB_NAME = "meuPlayerDB";
const DB_VERSION = 1;

let db;
let tracks = [];
let currentTrackId = null;
let currentUrl = null;
let shuffle = false;
let repeat = false;
let activePlaylistId = null;

const $ = id => document.getElementById(id);
const audio = $("audio");

function openDB() {

    return new Promise((resolve, reject) => {

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {

            const database = request.result;

            if (!database.objectStoreNames.contains("tracks")) {
                database.createObjectStore("tracks", {
                    keyPath: "id"
                });
            }

            if (!database.objectStoreNames.contains("playlists")) {
                database.createObjectStore("playlists", {
                    keyPath: "id"
                });
            }

        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);

    });

}

function storeRequest(storeName, mode, action) {

    return new Promise((resolve, reject) => {

        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = action(store);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);

    });

}

const getAllTracks = () =>
    storeRequest("tracks", "readonly", s => s.getAll());

const saveTrack = track =>
    storeRequest("tracks", "readwrite", s => s.put(track));

const deleteTrack = id =>
    storeRequest("tracks", "readwrite", s => s.delete(id));

const getAllPlaylists = () =>
    storeRequest("playlists", "readonly", s => s.getAll());

const savePlaylist = playlist =>
    storeRequest("playlists", "readwrite", s => s.put(playlist));


function notify(message) {

    $("toast").textContent = message;
    $("toast").classList.add("show");

    setTimeout(() => {
        $("toast").classList.remove("show");
    }, 2600);

}


function escapeHTML(value = "") {

    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[character]));

}


function formatTime(seconds) {

    if (!Number.isFinite(seconds)) return "0:00";

    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60)
        .toString()
        .padStart(2, "0");

    return `${minutes}:${remaining}`;

}


function trackTitle(fileName) {

    return fileName
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim() || "Faixa sem título";

}


function sortTracks(list) {

    return [...list].sort((a, b) => b.addedAt - a.addedAt);

}


function trackRow(track, index) {

    return `
        <div class="track-row" data-track-row="${track.id}">

            <span class="track-number">${index + 1}</span>

            <div class="track-main">

                <div class="track-cover">♫</div>

                <div>
                    <strong>${escapeHTML(track.title)}</strong>
                    <span>${escapeHTML(track.artist)}</span>
                </div>

            </div>

            <span class="track-album">
                Disponível offline
            </span>

            <button
                class="icon-btn ${track.favorite ? "liked" : ""}"
                data-favorite="${track.id}"
            >
                ${track.favorite ? "♥" : "♡"}
            </button>

            <button class="row-play" data-play="${track.id}">
                ▶
            </button>

        </div>
    `;

}


function renderTrackList(targetId, list, emptyId) {

    $(targetId).innerHTML = list
        .map((track, index) => trackRow(track, index))
        .join("");

    if (emptyId) {
        $(emptyId).style.display = list.length ? "none" : "block";
    }

}


function renderHome() {

    const recent = sortTracks(tracks).slice(0, 8);

    $("recentGrid").innerHTML = recent.map(track => `

        <article class="music-card" data-card-play="${track.id}">

            <div class="cover">♫</div>

            <strong>${escapeHTML(track.title)}</strong>

            <span>${escapeHTML(track.artist)}</span>

        </article>

    `).join("");

    $("homeEmpty").style.display =
        tracks.length ? "none" : "block";

}


async function renderPlaylists() {

    const lists = await getAllPlaylists();

    $("playlistList").innerHTML = lists.map(playlist => `

        <button
            class="playlist-item"
            data-open-playlist="${playlist.id}"
        >
            ${escapeHTML(playlist.name)}
        </button>

    `).join("");

}


async function refresh() {

    tracks = sortTracks(await getAllTracks());

    renderHome();

    renderTrackList(
        "libraryTracks",
        tracks,
        "libraryEmpty"
    );

    renderTrackList(
        "favoriteTracks",
        tracks.filter(track => track.favorite),
        "favoritesEmpty"
    );

    await renderPlaylists();

    if (activePlaylistId) {
        await showPlaylist(activePlaylistId);
    }

    if (currentTrackId) {

        const current = tracks.find(
            track => track.id === currentTrackId
        );

        if (current) {
            $("currentFavorite").textContent =
                current.favorite ? "♥" : "♡";
        }

    }

}


async function importFiles(fileList) {

    const files = [...fileList].filter(file =>
        file.type.startsWith("audio/") ||
        /\.mp3$/i.test(file.name)
    );

    if (!files.length) {
        notify("Selecione arquivos de áudio, de preferência MP3.");
        return;
    }

    let added = 0;

    for (const file of files) {

        const id = crypto.randomUUID();

        await saveTrack({

            id,

            title: trackTitle(file.name),

            artist: "Artista desconhecido",

            album: "Minha biblioteca",

            fileName: file.name,

            blob: file,

            favorite: false,

            downloaded: true,

            addedAt: Date.now() + added

        });

        added++;

    }

    $("fileInput").value = "";

    await refresh();

    notify(
        `${added} música(s) adicionada(s) e disponível(is) offline.`
    );

}


function findTrack(id) {

    return tracks.find(track => track.id === id);

}


async function playTrack(id) {

    const track = findTrack(id);

    if (!track) return;

    if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
    }

    currentUrl = URL.createObjectURL(track.blob);

    audio.src = currentUrl;

    currentTrackId = id;

    $("currentTitle").textContent = track.title;

    $("currentArtist").textContent = track.artist;

    $("currentFavorite").textContent =
        track.favorite ? "♥" : "♡";

    try {

        await audio.play();

        $("playBtn").textContent = "Ⅱ";

    } catch (error) {

        notify("Não foi possível reproduzir esta faixa.");

    }

}


function togglePlay() {

    if (!audio.src) {

        if (tracks.length) {
            playTrack(tracks[0].id);
        } else {
            notify("Adicione músicas à sua biblioteca primeiro.");
        }

        return;

    }

    if (audio.paused) {
        audio.play();
    } else {
        audio.pause();
    }

}


async function nextTrack(direction = 1) {

    if (!tracks.length) return;

    let index = tracks.findIndex(
        track => track.id === currentTrackId
    );

    if (shuffle && tracks.length > 1) {

        let next;

        do {
            next = Math.floor(Math.random() * tracks.length);
        } while (next === index);

        index = next;

    } else {

        index = (index + direction + tracks.length) % tracks.length;

    }

    await playTrack(tracks[index].id);

}


async function toggleFavorite(id) {

    const track = findTrack(id);

    if (!track) return;

    track.favorite = !track.favorite;

    await saveTrack(track);

    await refresh();

}


async function createPlaylist() {

    const name = prompt("Qual será o nome da playlist?");

    if (!name || !name.trim()) return;

    const playlist = {

        id: crypto.randomUUID(),

        name: name.trim(),

        trackIds: [],

        createdAt: Date.now()

    };

    await savePlaylist(playlist);

    await renderPlaylists();

    notify("Playlist criada.");

}


async function showPlaylist(id) {

    activePlaylistId = id;

    const lists = await getAllPlaylists();

    const playlist = lists.find(
        item => item.id === id
    );

    if (!playlist) return;

    $("playlistTitle").textContent = playlist.name;

    const selected = playlist.trackIds
        .map(trackId => findTrack(trackId))
        .filter(Boolean);

    renderTrackList(
        "playlistTracks",
        selected,
        "playlistEmpty"
    );

    showView("playlist");

}


async function addToPlaylist(trackId) {

    const lists = await getAllPlaylists();

    if (!lists.length) {
        notify("Crie uma playlist primeiro.");
        return;
    }

    const choice = prompt(
        "Digite o número da playlist:\n" +
        lists.map((playlist, index) =>
            `${index + 1}. ${playlist.name}`
        ).join("\n")
    );

    const index = Number(choice) - 1;

    if (!Number.isInteger(index) || !lists[index]) return;

    const playlist = lists[index];

    if (!playlist.trackIds.includes(trackId)) {
        playlist.trackIds.push(trackId);
    }

    await savePlaylist(playlist);

    notify("Música adicionada à playlist.");

}


async function removeTrack(id) {

    const track = findTrack(id);

    if (!track) return;

    if (!confirm(`Remover "${track.title}" deste aplicativo?`)) {
        return;
    }

    if (currentTrackId === id) {

        audio.pause();
        audio.removeAttribute("src");
        audio.load();

        if (currentUrl) {
            URL.revokeObjectURL(currentUrl);
        }

        currentUrl = null;
        currentTrackId = null;

        $("currentTitle").textContent = "Escolha uma música";
        $("currentArtist").textContent = "Sua biblioteca";
        $("playBtn").textContent = "▶";

    }

    await deleteTrack(id);

    const lists = await getAllPlaylists();

    for (const playlist of lists) {

        playlist.trackIds = playlist.trackIds.filter(
            trackId => trackId !== id
        );

        await savePlaylist(playlist);

    }

    await refresh();

    notify("Música removida do aplicativo.");

}


function showView(name) {

    document.querySelectorAll(".view").forEach(view => {
        view.classList.remove("active");
    });

    const target = $(`${name}View`);

    if (target) {
        target.classList.add("active");
    }

    document.querySelectorAll(".nav-btn").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.view === name
        );

    });

}


function runSearch(query) {

    const q = query.toLowerCase().trim();

    const result = q
        ? tracks.filter(track =>
            `${track.title} ${track.artist} ${track.album}`
                .toLowerCase()
                .includes(q)
        )
        : [];

    renderTrackList("searchResults", result);

}


document.addEventListener("click", async event => {

    const play = event.target.closest("[data-play]");
    const card = event.target.closest("[data-card-play]");
    const favorite = event.target.closest("[data-favorite]");
    const playlist = event.target.closest("[data-open-playlist]");
    const nav = event.target.closest("[data-view]");
    const goto = event.target.closest("[data-goto]");

    if (play) {
        await playTrack(play.dataset.play);
        return;
    }

    if (card) {
        await playTrack(card.dataset.cardPlay);
        return;
    }

    if (favorite) {
        await toggleFavorite(favorite.dataset.favorite);
        return;
    }

    if (playlist) {
        await showPlaylist(playlist.dataset.openPlaylist);
        return;
    }

    if (nav) {
        showView(nav.dataset.view);
        return;
    }

    if (goto) {
        showView(goto.dataset.goto);
        return;
    }

    const row = event.target.closest("[data-track-row]");

    if (row && !event.target.closest("button")) {
        await playTrack(row.dataset.trackRow);
    }

});


document.addEventListener("contextmenu", async event => {

    const row = event.target.closest("[data-track-row]");

    if (!row) return;

    event.preventDefault();

    const id = row.dataset.trackRow;

    const action = prompt(
        "Ação para esta música:\n" +
        "1 - Adicionar a uma playlist\n" +
        "2 - Remover do aplicativo"
    );

    if (action === "1") {
        await addToPlaylist(id);
    }

    if (action === "2") {
        await removeTrack(id);
    }

});


$("fileInput").addEventListener("change", event => {
    importFiles(event.target.files);
});

$("heroImportBtn").addEventListener("click", () => {
    $("fileInput").click();
});

$("emptyImportBtn").addEventListener("click", () => {
    $("fileInput").click();
});

$("newPlaylistBtn").addEventListener("click", createPlaylist);

$("searchInput").addEventListener("input", event => {
    runSearch(event.target.value);
});

$("playBtn").addEventListener("click", togglePlay);

$("prevBtn").addEventListener("click", () => {

    if (audio.currentTime > 3) {
        audio.currentTime = 0;
    } else {
        nextTrack(-1);
    }

});

$("nextBtn").addEventListener("click", () => nextTrack(1));

$("shuffleBtn").addEventListener("click", () => {

    shuffle = !shuffle;

    $("shuffleBtn").classList.toggle("active", shuffle);

    notify(
        shuffle
            ? "Modo aleatório ativado."
            : "Modo aleatório desativado."
    );

});


$("repeatBtn").addEventListener("click", () => {

    repeat = !repeat;

    $("repeatBtn").classList.toggle("active", repeat);

    notify(
        repeat
            ? "Repetição ativada."
            : "Repetição desativada."
    );

});


$("currentFavorite").addEventListener("click", () => {

    if (currentTrackId) {
        toggleFavorite(currentTrackId);
    }

});


$("volumeBar").addEventListener("input", event => {
    audio.volume = Number(event.target.value);
});


$("seekBar").addEventListener("input", event => {

    if (audio.duration) {

        audio.currentTime =
            audio.duration * Number(event.target.value) / 1000;

    }

});


audio.volume = 0.8;


audio.addEventListener("play", () => {
    $("playBtn").textContent = "Ⅱ";
});


audio.addEventListener("pause", () => {
    $("playBtn").textContent = "▶";
});


audio.addEventListener("timeupdate", () => {

    $("currentTime").textContent = formatTime(audio.currentTime);

    $("duration").textContent = formatTime(audio.duration);

    $("seekBar").value = audio.duration
        ? Math.round(audio.currentTime / audio.duration * 1000)
        : 0;

});


audio.addEventListener("ended", () => {

    if (repeat) {

        audio.currentTime = 0;
        audio.play();

    } else {

        nextTrack(1);

    }

});


(async function init() {

    try {

        db = await openDB();

        await refresh();

        if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {

            navigator.serviceWorker
                .register("./service-worker.js")
                .catch(console.error);

        }

    } catch (error) {

        console.error(error);

        notify("Não foi possível abrir a biblioteca local.");

    }

})();
