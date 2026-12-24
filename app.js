/* Новогодняя «Своя игра» — анимированная веб-версия */
(() => {
  const $ = (id) => document.getElementById(id);
  const QUIZ = window.QUIZ;
  const SCREENS = ["cover", "rules", "board", "question", "splash", "final", "results"];

  const state = {
    roundIdx: 0,
    teams: [
      { name: "Команда 1", score: 0 },
      { name: "Команда 2", score: 0 }
    ],
    played: new Set(),
    current: null,
    revealed: false,
    bets: [500, 500]      // ставка каждой команды в финале — своя
  };

  /* ---------------- navigation ---------------- */
  function show(name) {
    SCREENS.forEach((s) => $("screen-" + s).classList.toggle("active", s === name));
    document.body.dataset.screen = name;
  }

  function setRoundPill() {
    const r = QUIZ.rounds[state.roundIdx];
    $("round-pill").textContent = r ? r.name : "Финал";
  }

  /* ---------------- scores ---------------- */
  function renderScores() {
    const box = $("scores");
    box.innerHTML = "";
    state.teams.forEach((t, i) => {
      const el = document.createElement("div");
      el.className = "team";
      const input = document.createElement("input");
      input.value = t.name;
      input.setAttribute("aria-label", "Название команды");
      input.addEventListener("input", () => { t.name = input.value || "Команда"; save(); });
      const b = document.createElement("b");
      b.textContent = t.score;
      el.append(input, b);
      box.appendChild(el);
    });
  }

  function addPoints(i, delta) {
    state.teams[i].score += delta;
    save();
    renderScores();
    renderScoreActions();
  }

  function renderScoreActions() {
    const v = state.current ? state.current.item.v : 0;
    const build = (host, valueOf) => {
      if (!host) return;
      host.innerHTML = "";
      state.teams.forEach((t, i) => {
        const value = valueOf(i);
        const plus = document.createElement("button");
        plus.className = "score-btn plus";
        plus.textContent = `${t.name} +${value}`;
        plus.disabled = !value;
        plus.onclick = () => { addPoints(i, value); confettiBurst(window.innerWidth / 2, window.innerHeight * 0.3, 26); };
        const minus = document.createElement("button");
        minus.className = "score-btn minus";
        minus.textContent = `${t.name} −${value}`;
        minus.disabled = !value;
        minus.onclick = () => addPoints(i, -value);
        host.append(plus, minus);
      });
    };
    build($("score-actions"), () => v);
    build($("final-scores"), (i) => finalBet(i));
  }

  /* ---------------- board ---------------- */
  function keyOf(ci, v) { return `${state.roundIdx}-${ci}-${v}`; }

  /* рябь от клика по кнопке-клетке */
  function ripple(el, ev) {
    const r = document.createElement("span");
    r.className = "ripple";
    const rect = el.getBoundingClientRect();
    const x = (ev && ev.clientX ? ev.clientX : rect.left + rect.width / 2) - rect.left;
    const y = (ev && ev.clientY ? ev.clientY : rect.top + rect.height / 2) - rect.top;
    r.style.left = x + "px";
    r.style.top = y + "px";
    el.appendChild(r);
    setTimeout(() => r.remove(), 650);
  }

  function renderBoard() {
    const r = QUIZ.rounds[state.roundIdx];
    $("board-title").textContent = `${r.name} · ${r.tag}`;
    const board = $("board");
    board.innerHTML = "";
    r.categories.forEach((cat, ci) => {
      const col = document.createElement("div");
      col.className = "cat";
      col.style.animationDelay = ci * 70 + "ms";
      const title = document.createElement("div");
      title.className = "cat-title";
      title.textContent = cat.name;
      col.appendChild(title);
      cat.items.forEach((item, vi) => {
        const b = document.createElement("button");
        const used = state.played.has(keyOf(ci, item.v));
        b.className = "cell" + (used ? " used" : "");
        b.textContent = item.v;
        b.disabled = used;
        b.style.setProperty("--i", ci * 5 + vi);
        b.setAttribute("aria-label", `${cat.name}, ${item.v}`);
        b.addEventListener("click", (ev) => {
          if (used) return;
          ripple(b, ev);
          openQuestion(ci, item);
        });
        col.appendChild(b);
      });
      board.appendChild(col);
    });
    $("btn-next-round").textContent = state.roundIdx < QUIZ.rounds.length - 1
      ? "Следующий раунд →"
      : "Финал со ставками →";
    updateProgress();
    setRoundPill();
  }

  function updateProgress() {
    const total = 25;
    const used = QUIZ.rounds[state.roundIdx].categories.reduce(
      (acc, cat, ci) => acc + cat.items.filter((it) => state.played.has(keyOf(ci, it.v))).length, 0
    );
    $("board-progress").style.width = (used / total) * 100 + "%";
  }

  /* ---------------- question ---------------- */
  let timerId = null;

  function startTimer(seconds = 60) {
    stopTimer();
    let left = seconds;
    const fill = $("timer-fill");
    const txt = $("timer-text");
    const box = $("timer");
    box.classList.remove("done", "low");
    fill.style.width = "100%";
    txt.textContent = left;
    timerId = setInterval(() => {
      left -= 1;
      txt.textContent = Math.max(left, 0);
      fill.style.width = Math.max((left / seconds) * 100, 0) + "%";
      box.classList.toggle("low", left <= 10 && left > 0);
      if (left <= 0) { box.classList.remove("low"); box.classList.add("done"); stopTimer(); }
    }, 1000);
  }
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

  function openQuestion(ci, item) {
    state.current = { ci, item };
    state.revealed = false;
    state.played.add(keyOf(ci, item.v));
    const cat = QUIZ.rounds[state.roundIdx].categories[ci];
    $("q-cat").textContent = `${QUIZ.rounds[state.roundIdx].name} · ${cat.name}`;
    $("q-value").textContent = item.v;
    const q = $("q-text");
    q.classList.remove("in");
    void q.offsetWidth;
    q.textContent = item.q;
    q.classList.add("in");
    $("a-text").textContent = item.a;
    $("screen-question").classList.remove("revealed");
    $("btn-reveal").disabled = false;
    renderScoreActions();
    show("question");
    startTimer(60);
    updateProgress();
  }

  function reveal() {
    const screen = document.body.dataset.screen;
    if (screen === "final") {
      if (state.revealed) return;
      state.revealed = true;
      revealFinal();
      return;
    }
    if (screen !== "question" || state.revealed) return;
    state.revealed = true;
    $("screen-question").classList.add("revealed");
    $("btn-reveal").disabled = true;
    stopTimer();
    confettiBurst(window.innerWidth / 2, window.innerHeight * 0.55, 60);
  }

  function backToBoard() {
    stopTimer();
    state.current = null;
    state.revealed = false;
    renderBoard();
    show("board");
  }

  /* ---------------- round flow ---------------- */
  function splashThen(idx) {
    const r = QUIZ.rounds[idx];
    $("splash-num").textContent = idx + 1;
    $("splash-title").textContent = r.name;
    $("splash-tag").textContent = r.tag;
    const num = $("splash-num");
    num.style.animation = "none"; void num.offsetWidth; num.style.animation = "";
    show("splash");
    setTimeout(() => { renderBoard(); show("board"); }, 1500);
  }

  function nextRound() {
    if (state.roundIdx < QUIZ.rounds.length - 1) {
      state.roundIdx += 1;
      splashThen(state.roundIdx);
    } else {
      openFinal();
    }
  }

  /* ---------------- final ---------------- */
  /* ставка i-й команды: своя у каждой, не больше накопленных очков */
  function finalBet(i) {
    const v = state.bets[i];
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  function openFinal() {
    state.revealed = false;
    stopTimer();
    $("round-pill").textContent = "Финал";
    const btn = $("btn-final-q");
    if (btn) btn.style.display = "";
    $("final-theme").textContent = QUIZ.final.theme;
    $("final-q").textContent = QUIZ.final.q;
    $("final-a").textContent = QUIZ.final.a;
    $("final-q-wrap").classList.remove("show", "revealed");
    const bets = $("bets");
    bets.innerHTML = "";
    state.bets = state.teams.map((t) => Math.min(500, Math.max(t.score, 100)));
    state.teams.forEach((t, i) => {
      const wrap = document.createElement("label");
      wrap.className = "bet";
      const nm = document.createElement("span");
      nm.textContent = t.name;
      wrap.appendChild(nm);
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = String(Math.max(t.score, 0));
      input.step = "100";
      input.value = state.bets[i];
      input.setAttribute("aria-label", `Ставка: ${t.name}`);
      input.addEventListener("input", () => {
        const v = parseInt(input.value, 10);
        state.bets[i] = Number.isFinite(v) && v > 0 ? v : 0;
        renderScoreActions();
      });
      const hint = document.createElement("small");
      hint.textContent = `из ${t.score}`;
      wrap.append(input, hint);
      bets.appendChild(wrap);
    });
    renderScoreActions();
    show("final");
  }

  function revealFinal() {
    const wrap = $("final-q-wrap");
    wrap.classList.add("show");
    setTimeout(() => wrap.classList.add("revealed"), 60);
    const btn = $("btn-final-q");
    if (btn) btn.style.display = "none";
    setTimeout(() => confettiBurst(window.innerWidth / 2, window.innerHeight * 0.5, 90), 120);
  }

  /* ---------------- results ---------------- */
  function showResults() {
    const sorted = [...state.teams].sort((a, b) => b.score - a.score);
    const medals = ["🥇", "🥈", "🥉", "🏅"];
    const podium = $("podium");
    podium.innerHTML = "";
    sorted.forEach((t, i) => {
      const el = document.createElement("div");
      el.className = "pod" + (i === 0 ? " first" : "");
      el.style.animationDelay = i * 90 + "ms";
      el.innerHTML = `<div class="place">${medals[i] || "🏅"}</div>
        <div class="name">${escapeHtml(t.name)}</div>
        <div class="pts">${t.score}</div>`;
      podium.appendChild(el);
    });
    show("results");
    setTimeout(() => confettiBurst(window.innerWidth / 2, window.innerHeight * 0.4, 120), 200);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* ---------------- persistence ---------------- */
  function save() {
    try {
      localStorage.setItem("quizly-teams", JSON.stringify(state.teams));
    } catch (e) {}
  }
  function load() {
    try {
      const raw = localStorage.getItem("quizly-teams");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === 2) state.teams = parsed;
      }
    } catch (e) {}
  }

  /* ---------------- effects ---------------- */
  const snowCanvas = $("snow");
  const sctx = snowCanvas.getContext("2d");
  let flakes = [];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function sizeSnow() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    snowCanvas.width = innerWidth * dpr;
    snowCanvas.height = innerHeight * dpr;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round((innerWidth * innerHeight) / 26000);
    flakes = Array.from({ length: Math.min(count, 130) }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: Math.random() * 2.2 + 0.7,
      vy: Math.random() * 0.55 + 0.18,
      vx: Math.random() * 0.28 - 0.14,
      o: Math.random() * 0.5 + 0.25,
      phase: Math.random() * Math.PI * 2
    }));
  }

  function drawSnow(t) {
    sctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const f of flakes) {
      f.y += f.vy;
      f.x += f.vx + Math.sin((t / 1800) + f.phase) * 0.28;
      if (f.y > innerHeight + 6) { f.y = -6; f.x = Math.random() * innerWidth; }
      if (f.x < -6) f.x = innerWidth + 6;
      if (f.x > innerWidth + 6) f.x = -6;
      sctx.beginPath();
      sctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sctx.fillStyle = `rgba(246, 238, 218, ${f.o})`;
      sctx.fill();
    }
    if (!reduceMotion) requestAnimationFrame(drawSnow);
  }

  if (reduceMotion) { sctx.clearRect(0, 0, innerWidth, innerHeight); }
  else { sizeSnow(); requestAnimationFrame(drawSnow); }
  addEventListener("resize", sizeSnow);

  const cc = $("confetti");
  const cctx = cc.getContext("2d");
  let parts = [];
  function sizeConfetti() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cc.width = innerWidth * dpr;
    cc.height = innerHeight * dpr;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizeConfetti();
  addEventListener("resize", sizeConfetti);

  const COLORS = ["#f4ead3", "#d9b877", "#c8a760", "#d8402c", "#9fd8af", "#fff6e2"];
  function confettiBurst(x, y, n = 50) {
    if (reduceMotion) return;
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = Math.random() * 8 + 2.5;
      parts.push({
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 2,
        life: 1,
        size: Math.random() * 5 + 2.5,
        color: COLORS[(Math.random() * COLORS.length) | 0],
        rot: Math.random() * Math.PI,
        vr: Math.random() * 0.2 - 0.1
      });
    }
    if (!animating) { animating = true; requestAnimationFrame(stepConfetti); }
  }

  let animating = false;
  function stepConfetti() {
    cctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life > 0);
    for (const p of parts) {
      p.vy += 0.16;
      p.vx *= 0.995;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.009;
      p.rot += p.vr;
      cctx.save();
      cctx.translate(p.x, p.y);
      cctx.rotate(p.rot);
      cctx.globalAlpha = Math.max(p.life, 0);
      cctx.fillStyle = p.color;
      cctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.6);
      cctx.restore();
    }
    if (parts.length) requestAnimationFrame(stepConfetti);
    else { animating = false; cctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  /* ---------------- wiring ---------------- */
  $("btn-start").addEventListener("click", () => { state.roundIdx = 0; splashThen(0); });
  $("btn-rules").addEventListener("click", () => show("rules"));
  $("btn-rules-back").addEventListener("click", () => { renderBoard(); show("board"); });
  $("btn-reveal").addEventListener("click", reveal);
  $("btn-board").addEventListener("click", backToBoard);
  $("btn-home").addEventListener("click", () => {
    stopTimer();
    if (document.body.dataset.screen === "cover") return;
    renderBoard();
    show("board");
  });
  $("btn-next-round").addEventListener("click", nextRound);
  $("btn-final-q").addEventListener("click", reveal);
  $("btn-restart").addEventListener("click", () => {
    state.teams = state.teams.map((t) => ({ name: t.name, score: 0 }));
    state.played.clear();
    state.roundIdx = 0;
    state.revealed = false;
    state.bets = [500, 500];
    renderScores();
    setRoundPill();
    show("cover");
  });
  $("btn-full").addEventListener("click", toggleFullscreen);
  const btnResults = $("btn-results");
  if (btnResults) btnResults.addEventListener("click", showResults);

  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  addEventListener("keydown", (e) => {
    const s = document.body.dataset.screen;
    if (e.key === " " || e.key === "Enter") {
      if (s === "question" || s === "final") { e.preventDefault(); reveal(); }
      if (s === "cover") { e.preventDefault(); $("btn-start").click(); }
      return;
    }
    if (e.key === "Escape") {
      if (s === "rules") { renderBoard(); show("board"); }
      else if (s === "question") backToBoard();
      else if (s === "final" || s === "results") { renderBoard(); show("board"); }
      return;
    }
    if (e.key.toLowerCase() === "f") toggleFullscreen();
    if (e.key === "ArrowRight" && s === "board") nextRound();
  });

  /* ---------------- boot ---------------- */
  load();
  renderScores();
  setRoundPill();
  renderBoard();
  show("cover");
})();
