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
  const username = getValidUsername();
  if (!username) {
    showToast("Enter a Lichess username first");
    return;
  }
  fetch(`/api/players/${encodeURIComponent(username)}/exercises`)
    .then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load exercises");
      if (!result.exercises.length) {
        showToast("Classify a game to generate an exercise");
        return;
      }
      const exercise = result.exercises[0];
      const move = window.prompt(
        `Try the ${exercise.dimension} exercise.\nEnter a UCI move (for example d4f3):`,
      );
      if (!move) return;
      const elapsedMs = 5000;
      const attempt = await fetch(
        `/api/players/${encodeURIComponent(username)}/exercises/${exercise.id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ move, elapsedMs }),
        },
      ).then((response) => response.json());
      showToast(attempt.correct ? "Correct move" : `Not quite — solution: ${attempt.solution}`);
    })
    .catch((error) => showToast(error instanceof Error ? error.message : "Unable to load exercise"));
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
  void loadWeaknesses(username);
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

async function loadWeaknesses(username) {
  if (!username) return;
  try {
    const response = await fetch(
      `/api/players/${encodeURIComponent(username)}/weaknesses`,
    );
    if (!response.ok) return;
    const result = await response.json();
    const list = document.querySelector(".weakness-list");
    if (!list) return;

    if (!result.weaknesses.length) {
      list.innerHTML =
        '<div class="weakness-row"><span class="topic-copy"><strong>No classified moves yet</strong><small>Classify a stored game to build your skill profile.</small></span></div>';
      return;
    }

    list.innerHTML = result.weaknesses.slice(0, 3).map((item) => {
      const evidence = item.sufficientEvidence
        ? `${item.opportunities} opportunities`
        : `${item.opportunities} opportunities · insufficient sample`;
      return `
        <button class="weakness-row" data-topic="${item.dimension}">
          <span class="topic-icon rook">♟</span>
          <span class="topic-copy"><strong>${item.dimension}</strong><small>${item.missed} missed · ${evidence}</small></span>
          <span class="miss-rate"><b>${item.missRate}%</b><small>miss rate</small></span>
          <span class="chevron">›</span>
        </button>`;
    }).join("");

    document.querySelectorAll(".weakness-row").forEach((row) => {
      row.addEventListener("click", () => showToast(`Opening ${row.dataset.topic} exercises`));
    });
  } catch {
    // The static fallback remains visible when the intelligence endpoint is unavailable.
  }
}

if (savedUsername) {
  void loadWeaknesses(savedUsername);
}

const analyzeButton = document.querySelector("#analyze-button");
const engineResult = document.querySelector("#engine-result");
const fenInput = document.querySelector("#fen-input");
const engineDepth = document.querySelector("#engine-depth");

analyzeButton.addEventListener("click", async () => {
  const fen = fenInput.value.trim();
  if (!fen) {
    engineResult.innerHTML = "<span>Enter a FEN position</span>";
    return;
  }

  analyzeButton.disabled = true;
  analyzeButton.textContent = "Analyzing...";
  engineResult.innerHTML = "<span>Stockfish is calculating...</span>";

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fen, depth: Number(engineDepth.value) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Analysis failed");

    const score = result.score.type === "mate"
      ? `Mate ${result.score.value}`
      : `${result.score.value >= 0 ? "+" : ""}${result.score.value / 100}`;
    engineResult.innerHTML =
      `<strong>${result.bestMove || "No move"}</strong>` +
      `<b>${score}</b> · Depth ${result.depth}` +
      `<br><small>${result.principalVariation.slice(0, 6).join(" ")}</small>`;
  } catch (error) {
    engineResult.innerHTML =
      `<span>${error instanceof Error ? error.message : "Analysis failed"}</span>`;
  } finally {
    analyzeButton.disabled = false;
    analyzeButton.innerHTML = "Analyze <span>→</span>";
  }
});

const classifyButton = document.querySelector("#classify-button");
const gameIdInput = document.querySelector("#game-id-input");

classifyButton.addEventListener("click", async () => {
  const gameId = gameIdInput.value.trim();
  if (!gameId) {
    engineResult.innerHTML = "<span>Enter a Lichess game ID</span>";
    return;
  }

  classifyButton.disabled = true;
  classifyButton.textContent = "Classifying...";
  engineResult.innerHTML = "<span>Analyzing first 20 moves...</span>";

  try {
    const response = await fetch(`/api/games/${encodeURIComponent(gameId)}/classify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Classification failed");
    const summary = result.summary
      .filter((item) => item.classification)
      .map((item) => `${item.classification}: ${item.count}`)
      .join(" · ");
    const worst = result.worstMove
      ? `<br><small>Worst: ${result.worstMove.move_san} (${result.worstMove.cp_loss} cp)</small>`
      : "";
    engineResult.innerHTML =
      `<strong>${result.classifiedMoves} moves</strong>` +
      `<b>Classified</b> · Depth ${result.depth}` +
      `<br><small>${summary}</small>${worst}`;
  } catch (error) {
    engineResult.innerHTML =
      `<span>${error instanceof Error ? error.message : "Classification failed"}</span>`;
  } finally {
    classifyButton.disabled = false;
    classifyButton.textContent = "Classify moves";
  }
});

const fullAnalysisButton = document.querySelector("#full-analysis-button");

fullAnalysisButton.addEventListener("click", async () => {
  const gameId = gameIdInput.value.trim();
  if (!gameId) {
    engineResult.innerHTML = "<span>Enter a Lichess game ID</span>";
    return;
  }

  fullAnalysisButton.disabled = true;
  fullAnalysisButton.textContent = "Starting...";

  try {
    const response = await fetch(`/api/games/${encodeURIComponent(gameId)}/analysis-jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ depth: 8, maxPositions: 100 }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to start analysis");

    const jobId = result.job.id;
    engineResult.innerHTML = "<strong>Job queued</strong><small> · analyzing up to 100 plies</small>";

    const poll = setInterval(async () => {
      const statusResponse = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/analysis-jobs/${jobId}`,
      );
      const status = await statusResponse.json();
      if (!statusResponse.ok) {
        clearInterval(poll);
        engineResult.innerHTML = `<span>${status.error || "Status unavailable"}</span>`;
        fullAnalysisButton.disabled = false;
        fullAnalysisButton.textContent = "Start full analysis";
        return;
      }

      engineResult.innerHTML =
        `<strong>${status.status}</strong>` +
        `<small> · ${status.processed_positions}/${status.total_positions} plies</small>`;
      if (status.status === "completed" || status.status === "failed") {
        clearInterval(poll);
        fullAnalysisButton.disabled = false;
        fullAnalysisButton.textContent = "Start full analysis";
        if (status.status === "failed") {
          engineResult.innerHTML = `<span>${status.error || "Analysis failed"}</span>`;
        }
      }
    }, 1500);
  } catch (error) {
    engineResult.innerHTML =
      `<span>${error instanceof Error ? error.message : "Unable to start analysis"}</span>`;
    fullAnalysisButton.disabled = false;
    fullAnalysisButton.textContent = "Start full analysis";
  }
});
