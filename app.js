// Replace with your n8n GET webhook URL
const N8N_ENDPOINT = "https://n8n-sbs.enoone.org/webhook/mil-leaderboard";
const REFRESH_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 4500;

const state = {
  lastData: null,
  sortKey: "rank",
  sortDir: "asc",
  isFetching: false,
  isReconnecting: false,
};

const SORT_ARROW_SVG = {
  asc: '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 3.5L12.5 8.5H3.5L8 3.5Z" fill="currentColor"/></svg>',
  desc: '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 12.5L3.5 7.5H12.5L8 12.5Z" fill="currentColor"/></svg>',
  none: '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 3L11.5 6.5H4.5L8 3ZM8 13L4.5 9.5H11.5L8 13Z" fill="currentColor"/></svg>',
};

const AVATAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<circle cx="12" cy="8.5" r="4" stroke="currentColor" stroke-width="1.8"/>' +
  '<path d="M5 19.5C5.9 16.2 8.7 14.5 12 14.5C15.3 14.5 18.1 16.2 19 19.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
  "</svg>";

const LEGEND_ICONS = {
  first_millionaire:
    '<svg class="legend-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<path d="M7 4H17V9C17 11.7614 14.7614 14 12 14C9.23858 14 7 11.7614 7 9V4Z" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M7 6H4.5C4.5 8.5 5.5 10 7 10M17 6H19.5C19.5 8.5 18.5 10 17 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M12 14V18M8.5 20H15.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    "</svg>",
  no_reroll_millionaire:
    '<svg class="legend-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<path d="M12 3L19 6.5V12C19 16.5 15.8 19.8 12 21C8.2 19.8 5 16.5 5 12V6.5L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<path d="M9 12L11.2 14.2L15.5 9.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>",
  first_fail_q14:
    '<svg class="legend-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<path d="M12 3L14.6 8.4L20.5 9.2L16.2 13.4L17.2 19.3L12 16.5L6.8 19.3L7.8 13.4L3.5 9.2L9.4 8.4L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
    "</svg>",
};

const DEFAULT_LEGEND_ICON = LEGEND_ICONS.first_fail_q14;

const dom = {
  pageTitle: document.getElementById("page-title"),
  pageSubtitle: document.getElementById("page-subtitle"),
  timeframeBadge: document.getElementById("timeframe-badge"),
  statusBadge: document.getElementById("status-badge"),
  statusText: document.getElementById("status-text"),
  emptyState: document.getElementById("empty-state"),
  emptyText: document.getElementById("empty-text"),
  podiumSection: document.getElementById("podium-section"),
  championLabel: document.getElementById("champion-label"),
  podiumCards: {
    1: document.querySelector('.podium-card[data-rank="1"]'),
    2: document.querySelector('.podium-card[data-rank="2"]'),
    3: document.querySelector('.podium-card[data-rank="3"]'),
  },
  legendsSection: document.getElementById("legends-section"),
  legendsTitle: document.getElementById("legends-title"),
  legendsGrid: document.getElementById("legends-grid"),
  tableSection: document.getElementById("table-section"),
  tableBody: document.getElementById("table-body"),
  sortHeaders: Array.from(document.querySelectorAll(".leaderboard-table thead th")),
  sortButtons: Array.from(document.querySelectorAll(".sort-btn")),
  footerTagline: document.getElementById("footer-tagline"),
  footerUpdated: document.getElementById("footer-updated"),
  footerUpdatedLabel: document.getElementById("footer-updated-label"),
  footerUpdatedTime: document.getElementById("footer-updated-time"),
};

function formatTime(seconds) {
  const num = Number(seconds);
  if (!Number.isFinite(num) || num < 0) {
    return "00:00";
  }
  const whole = Math.floor(num);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatQuestion(bestQuestion) {
  const num = Number(bestQuestion);
  if (!Number.isFinite(num)) {
    return "0/15";
  }
  return `${num}/15`;
}

function sortPlayers(players) {
  const factor = state.sortDir === "asc" ? 1 : -1;
  const key = state.sortKey;

  return [...players].sort((a, b) => {
    let cmp = 0;

    if (key === "username") {
      cmp = String(a.username ?? "").localeCompare(String(b.username ?? ""), ["ar", "en"], {
        sensitivity: "base",
      });
    } else {
      cmp = (Number(a[key]) || 0) - (Number(b[key]) || 0);
    }

    if (cmp !== 0) {
      return cmp * factor;
    }

    // Tied values always preserve official rank order
    return (Number(a.rank) || 0) - (Number(b.rank) || 0);
  });
}

function renderHeaderAndFooter(meta) {
  if (meta.dir) {
    document.documentElement.dir = meta.dir;
  }
  if (meta.title) {
    document.title = meta.title;
  }

  dom.pageTitle.textContent = meta.title ?? "";
  dom.pageSubtitle.textContent = meta.subtitle ?? "";

  if (meta.timeframe_text) {
    dom.timeframeBadge.textContent = meta.timeframe_text;
    dom.timeframeBadge.hidden = false;
  } else {
    dom.timeframeBadge.hidden = true;
  }

  dom.championLabel.textContent = meta.champion ?? "";
  dom.footerTagline.textContent = meta.tagline ?? "";

  if (meta.last_updated || meta.last_updated_text) {
    dom.footerUpdatedLabel.textContent = meta.last_updated ?? "";
    dom.footerUpdatedTime.textContent = meta.last_updated_text ?? "";
    dom.footerUpdated.hidden = false;
  } else {
    dom.footerUpdated.hidden = true;
  }

  renderStatusBadge(meta);
}

function renderStatusBadge(meta) {
  if (!meta) return;

  dom.statusBadge.hidden = false;
  if (state.isReconnecting) {
    dom.statusBadge.classList.remove("is-live");
    dom.statusBadge.classList.add("is-reconnecting");
    dom.statusText.textContent = meta.reconnecting ?? "";
  } else {
    dom.statusBadge.classList.remove("is-reconnecting");
    dom.statusBadge.classList.add("is-live");
    dom.statusText.textContent = meta.live ?? "";
  }
}

function renderPodium(players) {
  for (const rank of [1, 2, 3]) {
    const card = dom.podiumCards[rank];
    const player = players.find((p) => Number(p.rank) === rank) || players[rank - 1];
    const usernameEl = card.querySelector(".podium-username");
    const scoreEl = card.querySelector(".podium-score");

    if (player) {
      card.classList.remove("is-empty-spot");
      usernameEl.textContent = player.username ?? "—";
      scoreEl.textContent = formatQuestion(player.best_question);
    } else {
      card.classList.add("is-empty-spot");
      usernameEl.textContent = "—";
      scoreEl.textContent = "—";
    }
  }
}

function renderLegends(legends, meta) {
  if (!Array.isArray(legends) || legends.length === 0) {
    dom.legendsSection.hidden = true;
    dom.legendsGrid.replaceChildren();
    return;
  }

  dom.legendsTitle.textContent = meta.legends_title ?? "";
  const fragment = document.createDocumentFragment();

  for (const item of legends) {
    const hasHolder = Boolean(item && item.username);
    const card = document.createElement("article");
    card.className = hasHolder ? "legend-card" : "legend-card is-unclaimed";

    const iconWrap = document.createElement("div");
    iconWrap.className = "legend-icon-wrap";
    iconWrap.innerHTML = LEGEND_ICONS[item.key] || DEFAULT_LEGEND_ICON;

    const body = document.createElement("div");
    body.className = "legend-body";

    const titleEl = document.createElement("div");
    titleEl.className = "legend-title";
    titleEl.textContent = item.title ?? "";
    body.appendChild(titleEl);

    if (hasHolder) {
      const holderRow = document.createElement("div");
      holderRow.className = "legend-holder";

      const miniAvatar = document.createElement("span");
      miniAvatar.className = "legend-mini-avatar";
      miniAvatar.innerHTML = AVATAR_SVG;

      const usernameEl = document.createElement("span");
      usernameEl.className = "legend-username";
      usernameEl.dir = "ltr";
      usernameEl.textContent = item.username;

      holderRow.appendChild(miniAvatar);
      holderRow.appendChild(usernameEl);
      body.appendChild(holderRow);

      if (item.date_text) {
        const dateEl = document.createElement("div");
        dateEl.className = "legend-date";
        dateEl.textContent = item.date_text;
        body.appendChild(dateEl);
      }
    } else {
      const unclaimedEl = document.createElement("div");
      unclaimedEl.className = "legend-unclaimed-text";
      unclaimedEl.textContent = meta.not_yet ?? "";
      body.appendChild(unclaimedEl);
    }

    card.appendChild(iconWrap);
    card.appendChild(body);
    fragment.appendChild(card);
  }

  dom.legendsGrid.replaceChildren(fragment);
  dom.legendsSection.hidden = false;
}

function renderTableHeaders(labels = {}) {
  const labelMap = {
    rank: labels.rank ?? "",
    username: labels.player ?? "",
    best_question: labels.best_question ?? "",
    millions: labels.millions ?? "",
    failed: labels.failed ?? "",
    rerolls_left: labels.rerolls ?? "",
    time_seconds: labels.time ?? "",
  };

  for (const th of dom.sortHeaders) {
    const colKey = th.dataset.col;
    const btn = th.querySelector(".sort-btn");
    const labelEl = btn.querySelector(".col-label");
    const arrowEl = btn.querySelector(".sort-arrow");

    labelEl.textContent = labelMap[colKey] ?? "";

    const isActive = state.sortKey === colKey;
    btn.classList.toggle("is-active", isActive);
    th.setAttribute("aria-sort", isActive ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
    arrowEl.innerHTML = isActive ? SORT_ARROW_SVG[state.sortDir] : SORT_ARROW_SVG.none;
  }
}

function renderTableRows(remainingPlayers) {
  if (remainingPlayers.length === 0) {
    dom.tableSection.hidden = true;
    dom.tableBody.replaceChildren();
    return;
  }

  const sorted = sortPlayers(remainingPlayers);
  const fragment = document.createDocumentFragment();

  for (const player of sorted) {
    const tr = document.createElement("tr");

    // 1. Official Rank
    const rankNum = Number(player.rank) || 0;
    const tdRank = document.createElement("td");
    tdRank.className = "cell-rank";
    if (rankNum >= 1 && rankNum <= 3) {
      const rankPill = document.createElement("span");
      rankPill.className = `table-rank-badge rank-${rankNum}`;
      rankPill.textContent = String(rankNum);
      tdRank.appendChild(rankPill);
    } else {
      tdRank.textContent = String(rankNum);
    }
    tr.appendChild(tdRank);

    // 2. Player username
    const tdPlayer = document.createElement("td");
    tdPlayer.className = "cell-player";
    const playerInner = document.createElement("div");
    playerInner.className = "player-cell-inner";

    const avatar = document.createElement("span");
    avatar.className = "table-avatar";
    avatar.innerHTML = AVATAR_SVG;

    const username = document.createElement("span");
    username.className = "player-username";
    username.dir = "ltr";
    username.textContent = player.username ?? "";

    playerInner.appendChild(avatar);
    playerInner.appendChild(username);
    tdPlayer.appendChild(playerInner);
    tr.appendChild(tdPlayer);

    // 3. Best question
    const tdQuestion = document.createElement("td");
    tdQuestion.className = "cell-question";
    const qPill = document.createElement("span");
    qPill.className = "question-pill";
    qPill.dir = "ltr";
    qPill.textContent = formatQuestion(player.best_question);
    tdQuestion.appendChild(qPill);
    tr.appendChild(tdQuestion);

    // 4. Millions
    const tdMillions = document.createElement("td");
    const millionsVal = Number(player.millions) || 0;
    tdMillions.className = millionsVal > 0 ? "cell-millions has-millions" : "cell-millions";
    tdMillions.textContent = String(millionsVal);
    tr.appendChild(tdMillions);

    // 5. Failed attempts
    const tdFailed = document.createElement("td");
    tdFailed.className = "cell-failed";
    tdFailed.textContent = String(Number(player.failed) || 0);
    tr.appendChild(tdFailed);

    // 6. Rerolls left
    const tdRerolls = document.createElement("td");
    tdRerolls.className = "cell-rerolls";
    tdRerolls.textContent = String(Number(player.rerolls_left) || 0);
    tr.appendChild(tdRerolls);

    // 7. Time
    const tdTime = document.createElement("td");
    tdTime.className = "cell-time";
    tdTime.dir = "ltr";
    tdTime.textContent = formatTime(player.time_seconds);
    tr.appendChild(tdTime);

    fragment.appendChild(tr);
  }

  dom.tableBody.replaceChildren(fragment);
  dom.tableSection.hidden = false;
}

function renderLeaderboard(data) {
  if (!data || typeof data !== "object" || !data.meta) {
    return;
  }

  const meta = data.meta;
  const players = Array.isArray(data.players) ? data.players : [];

  renderHeaderAndFooter(meta);
  renderLegends(data.legends, meta);

  if (players.length === 0) {
    dom.podiumSection.hidden = true;
    dom.tableSection.hidden = true;
    dom.emptyText.textContent = meta.empty ?? "";
    dom.emptyState.hidden = false;
    return;
  }

  dom.emptyState.hidden = true;
  dom.podiumSection.hidden = false;
  renderPodium(players);

  renderTableHeaders(meta.labels);
  renderTableRows(players);
}

function handleSortClick(event) {
  const btn = event.currentTarget;
  const clickedKey = btn.dataset.sort;
  if (!clickedKey) return;

  if (state.sortKey === clickedKey) {
    state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  } else {
    state.sortKey = clickedKey;
    state.sortDir = "desc";
  }

  if (state.lastData) {
    renderTableHeaders(state.lastData.meta?.labels);
    const players = Array.isArray(state.lastData.players) ? state.lastData.players : [];
    renderTableRows(players);
  }
}

async function fetchLeaderboard() {
  if (state.isFetching) return;
  state.isFetching = true;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(N8N_ENDPOINT, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!data || typeof data !== "object" || !data.meta) {
      throw new Error("Invalid payload");
    }

    state.lastData = data;
    state.isReconnecting = false;
    renderLeaderboard(data);
  } catch (_err) {
    state.isReconnecting = true;
    if (state.lastData?.meta) {
      renderStatusBadge(state.lastData.meta);
    }
  } finally {
    clearTimeout(timeoutId);
    state.isFetching = false;
  }
}

for (const btn of dom.sortButtons) {
  btn.addEventListener("click", handleSortClick);
}

fetchLeaderboard();
setInterval(fetchLeaderboard, REFRESH_INTERVAL_MS);
