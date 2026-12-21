const previewPieces = {
  0: ["♜", "", "", "", "", "", "♜", ""],
  1: ["", "♟", "", "♟", "", "", "♚", "♟"],
  2: ["", "", "♟", "", "", "♟", "", ""],
  3: ["♟", "", "", "♙", "", "", "", ""],
  4: ["", "", "♙", "", "♙", "", "", "♘"],
  5: ["", "", "", "", "♘", "", "", ""],
  6: ["♙", "♙", "", "♙", "", "♙", "♙", ""],
  7: ["♖", "", "", "", "♔", "", "", "♖"]
};

const board = document.querySelector("#preview-board");
for (let row = 0; row < 8; row += 1) {
  for (let col = 0; col < 8; col += 1) {
    const square = document.createElement("span");
    square.className = (row + col) % 2 === 0 ? "light" : "dark";
    const piece = previewPieces[row][col];
    if (piece) {
      square.textContent = piece;
      square.classList.add("white");
      if (piece === "♟" || piece === "♜" || piece === "♚") square.classList.add("black");
    }
    if (row === 5 && col === 4) square.classList.add("highlight");
    board.appendChild(square);
  }
}

const weekNames = ["M", "T", "W", "T", "F", "S", "S"];
const week = document.querySelector("#week");
weekNames.forEach((name, index) => {
  const day = document.createElement("div");
  day.className = "day" + (index < 6 ? " done" : "") + (index === 6 ? " today" : "");
  day.innerHTML = `<i></i><span>${name}</span>`;
  week.appendChild(day);
});

const chart = document.querySelector("#chart");
[36, 52, 44, 68, 58, 76, 62].forEach((height, index) => {
  const wrap = document.createElement("div");
  wrap.className = "bar-wrap";
  wrap.innerHTML = `<i class="bar" style="height:${height}%"></i><small>${weekNames[index]}</small>`;
  chart.appendChild(wrap);
});

const toast = document.querySelector("#toast");
let toastTimer;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

const usernameInput = document.querySelector("#lichess-username");
const usernameField = document.querySelector(".username-field");
const profileName = document.querySelector(".profile strong");
const savedUsername = localStorage.getItem("echojojo:lichess-username") || "";

if (savedUsername) {
  usernameInput.value = savedUsername;
  profileName.textContent = savedUsername;
}

function getValidUsername() {
  const username = usernameInput.value.trim();
  const valid = /^[a-zA-Z0-9_-]{2,30}$/.test(username);
  usernameField.classList.toggle("invalid", !valid);
  return valid ? username : null;
}

usernameInput.addEventListener("input", () => {
  getValidUsername();
});

usernameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    document.querySelector("#sync-button").click();
  }
});

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    if (!item.dataset.view) return;
    document.querySelectorAll(".nav-item").forEach((nav) => nav.classList.remove("active"));
    item.classList.add("active");
    showToast(`${item.dataset.view} view selected`);
  });
});

document.querySelector("#start-puzzle").addEventListener("click", () => {
  showToast("Loading today's tactic...");
});

document.querySelector("#sync-button").addEventListener("click", (event) => {
  const username = getValidUsername();
  if (!username) {
    showToast("Enter a valid Lichess username");
    usernameInput.focus();
    return;
  }

  const button = event.currentTarget;
  button.disabled = true;
  button.innerHTML = '<span class="sync-icon">↻</span> Syncing...';
  localStorage.setItem("echojojo:lichess-username", username);
  profileName.textContent = username;
  fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, limit: 50, format: "all" }),
  })
    .then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sync failed");
      showToast(`Synced ${result.importedGames} game(s), ${result.skippedGames} already stored across all formats`);
    })
    .catch((error) => showToast(error instanceof Error ? error.message : "Sync failed"))
    .finally(() => {
    button.disabled = false;
    button.innerHTML = '<span class="sync-icon">↻</span> Sync all games';
    });
});

document.querySelectorAll(".weakness-row").forEach((row) => {
  row.addEventListener("click", () => showToast(`Opening ${row.dataset.topic} exercises`));
});
