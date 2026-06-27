// Tetris 게임 엔진 — window.TetrisGame.start() / .stop() 으로 제어.
// 인증/승인 통과 후 게임 화면이 보일 때 start() 가 호출된다.
(() => {
  const COLS = 10, ROWS = 20, CELL = 30;

  let ctx, nctx, hctx;
  let board, nextCv, holdCv;
  let elScore, elLevel, elLines, overlay, ovTitle, ovText, startBtn;

  let grid, current, nextType, holdType, canHold;
  let score, level, lines, dropInterval, dropTimer, lastTime;
  let running = false, paused = false, rafId = null;
  let bag = [];
  let bound = false;

  const SHAPES = {
    I: { color: '#3cc6e0', cells: [[1,1,1,1]] },
    O: { color: '#f0d23c', cells: [[1,1],[1,1]] },
    T: { color: '#b04ce0', cells: [[0,1,0],[1,1,1]] },
    S: { color: '#4ce06c', cells: [[0,1,1],[1,1,0]] },
    Z: { color: '#e0504c', cells: [[1,1,0],[0,1,1]] },
    J: { color: '#4c6ce0', cells: [[1,0,0],[1,1,1]] },
    L: { color: '#e0944c', cells: [[0,0,1],[1,1,1]] },
  };
  const TYPES = Object.keys(SHAPES);

  function newBag() {
    const b = [...TYPES];
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
  }
  function nextFromBag() {
    if (bag.length === 0) bag = newBag();
    return bag.pop();
  }

  function rotate(cells) {
    const h = cells.length, w = cells[0].length;
    const out = Array.from({ length: w }, () => Array(h).fill(0));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        out[x][h - 1 - y] = cells[y][x];
    return out;
  }

  function spawn(type) {
    const shape = SHAPES[type];
    const cells = shape.cells.map(r => [...r]);
    return { type, color: shape.color, cells,
      x: Math.floor((COLS - cells[0].length) / 2), y: 0 };
  }

  function collide(piece, ox = 0, oy = 0, cells = piece.cells) {
    for (let y = 0; y < cells.length; y++)
      for (let x = 0; x < cells[y].length; x++) {
        if (!cells[y][x]) continue;
        const nx = piece.x + x + ox, ny = piece.y + y + oy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && grid[ny][nx]) return true;
      }
    return false;
  }

  function merge(piece) {
    piece.cells.forEach((row, y) => row.forEach((v, x) => {
      if (v) { const ny = piece.y + y; if (ny >= 0) grid[ny][piece.x + x] = piece.color; }
    }));
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every(c => c)) {
        grid.splice(y, 1); grid.unshift(Array(COLS).fill(0)); cleared++; y++;
      }
    }
    if (cleared) {
      score += [0, 100, 300, 500, 800][cleared] * level;
      lines += cleared;
      const newLevel = Math.floor(lines / 10) + 1;
      if (newLevel !== level) { level = newLevel; dropInterval = Math.max(80, 1000 - (level - 1) * 80); }
      updateStats();
    }
  }

  function updateStats() {
    elScore.textContent = score; elLevel.textContent = level; elLines.textContent = lines;
  }

  function tryRotate() {
    const rotated = rotate(current.cells);
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!collide(current, dx, 0, rotated)) { current.cells = rotated; current.x += dx; return; }
    }
  }

  function hardDrop() {
    let d = 0; while (!collide(current, 0, d + 1)) d++;
    current.y += d; score += d * 2; lockPiece();
  }

  function lockPiece() { merge(current); clearLines(); canHold = true; spawnNext(); }

  function spawnNext() {
    current = spawn(nextType); nextType = nextFromBag(); drawNext();
    if (collide(current)) gameOver();
  }

  function doHold() {
    if (!canHold) return;
    if (holdType === null) { holdType = current.type; spawnNext(); }
    else {
      const t = holdType; holdType = current.type; current = spawn(t);
      if (collide(current)) { gameOver(); return; }
    }
    canHold = false; drawHold();
  }

  function step(dir) { if (!collide(current, dir, 0)) current.x += dir; }

  function softDrop() {
    if (!collide(current, 0, 1)) { current.y++; score += 1; } else { lockPiece(); }
    dropTimer = 0; updateStats();
  }

  function drawCell(c, x, y, color, size = CELL) {
    c.fillStyle = color; c.fillRect(x * size, y * size, size, size);
    c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x * size, y * size, size, size * 0.16);
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1;
    c.strokeRect(x * size + 0.5, y * size + 0.5, size - 1, size - 1);
  }

  function drawBoard() {
    ctx.clearRect(0, 0, board.width, board.height);
    ctx.strokeStyle = 'rgba(255,255,255,.04)';
    for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, board.height); ctx.stroke(); }
    for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(board.width, y * CELL); ctx.stroke(); }
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (grid[y][x]) drawCell(ctx, x, y, grid[y][x]);
    if (current) {
      let gd = 0; while (!collide(current, 0, gd + 1)) gd++;
      current.cells.forEach((row, y) => row.forEach((v, x) => {
        if (v) { ctx.fillStyle = 'rgba(255,255,255,.12)';
          ctx.fillRect((current.x + x) * CELL, (current.y + y + gd) * CELL, CELL, CELL); }
      }));
      current.cells.forEach((row, y) => row.forEach((v, x) => {
        if (v && current.y + y >= 0) drawCell(ctx, current.x + x, current.y + y, current.color);
      }));
    }
  }

  function drawMini(c, cv, type) {
    c.clearRect(0, 0, cv.width, cv.height);
    if (!type) return;
    const shape = SHAPES[type], cells = shape.cells, size = 22;
    const w = cells[0].length * size, h = cells.length * size;
    const ox = (cv.width - w) / 2, oy = (cv.height - h) / 2;
    cells.forEach((row, y) => row.forEach((v, x) => {
      if (v) {
        c.fillStyle = shape.color; c.fillRect(ox + x * size, oy + y * size, size, size);
        c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(ox + x * size, oy + y * size, size, size * 0.16);
        c.strokeStyle = 'rgba(0,0,0,.35)'; c.strokeRect(ox + x * size + 0.5, oy + y * size + 0.5, size - 1, size - 1);
      }
    }));
  }
  const drawNext = () => drawMini(nctx, nextCv, nextType);
  const drawHold = () => drawMini(hctx, holdCv, holdType);

  function loop(time) {
    if (!running || paused) return;
    const dt = time - lastTime; lastTime = time; dropTimer += dt;
    if (dropTimer >= dropInterval) {
      if (!collide(current, 0, 1)) current.y++; else lockPiece();
      dropTimer = 0;
    }
    drawBoard();
    rafId = requestAnimationFrame(loop);
  }

  function newGame() {
    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    score = 0; level = 1; lines = 0; dropInterval = 1000; dropTimer = 0;
    holdType = null; canHold = true; bag = newBag(); nextType = nextFromBag();
    spawnNext(); updateStats(); drawHold();
    overlay.classList.add('hidden');
    running = true; paused = false; lastTime = performance.now();
    cancelAnimationFrame(rafId); rafId = requestAnimationFrame(loop);
  }

  function gameOver() {
    running = false; cancelAnimationFrame(rafId);
    ovTitle.textContent = '게임 오버';
    ovText.textContent = `점수 ${score} · 라인 ${lines} · 레벨 ${level}`;
    startBtn.textContent = '다시 시작';
    overlay.classList.remove('hidden');
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    if (paused) {
      cancelAnimationFrame(rafId);
      ovTitle.textContent = '일시정지'; ovText.textContent = 'P 를 눌러 계속';
      startBtn.textContent = '계속하기'; overlay.classList.remove('hidden');
    } else {
      overlay.classList.add('hidden'); lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }

  function onKey(e) {
    if (e.key === 'p' || e.key === 'P') { togglePause(); return; }
    if (!running || paused) return;
    switch (e.key) {
      case 'ArrowLeft': step(-1); break;
      case 'ArrowRight': step(1); break;
      case 'ArrowDown': softDrop(); break;
      case 'ArrowUp': case 'x': case 'X': tryRotate(); break;
      case ' ': e.preventDefault(); hardDrop(); break;
      case 'Shift': case 'c': case 'C': doHold(); break;
      default: return;
    }
    drawBoard();
  }

  let touchStart = null;
  function onTouchStart(e) {
    const t = e.touches[0]; touchStart = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(e) {
    if (!touchStart || !running || paused) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx < 20 && ady < 20) {
      const rect = board.getBoundingClientRect();
      if (t.clientX - rect.left < rect.width / 2) step(-1); else step(1);
    } else if (adx > ady) { step(dx > 0 ? 1 : -1); }
    else { if (dy > 0) hardDrop(); else tryRotate(); }
    drawBoard(); touchStart = null;
  }

  function bindOnce() {
    if (bound) return;
    document.addEventListener('keydown', onKey);
    board.addEventListener('touchstart', onTouchStart, { passive: true });
    board.addEventListener('touchend', onTouchEnd, { passive: true });
    startBtn.addEventListener('click', () => {
      if (paused) togglePause(); else newGame();
    });
    bound = true;
  }

  window.TetrisGame = {
    start() {
      board = document.getElementById('board');
      nextCv = document.getElementById('next');
      holdCv = document.getElementById('hold');
      ctx = board.getContext('2d');
      nctx = nextCv.getContext('2d');
      hctx = holdCv.getContext('2d');
      elScore = document.getElementById('score');
      elLevel = document.getElementById('level');
      elLines = document.getElementById('lines');
      overlay = document.getElementById('overlay');
      ovTitle = document.getElementById('ovTitle');
      ovText = document.getElementById('ovText');
      startBtn = document.getElementById('startBtn');
      bindOnce();
      // 시작 안내 오버레이 표시
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
      running = false; paused = false;
      ovTitle.textContent = '테트리스';
      ovText.textContent = '방향키로 이동, 위/X 회전, Space 하드드롭';
      startBtn.textContent = '게임 시작';
      overlay.classList.remove('hidden');
      drawBoard();
    },
    stop() {
      running = false; paused = false; cancelAnimationFrame(rafId);
    },
  };
})();
