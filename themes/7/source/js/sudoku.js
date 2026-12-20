/* ======================================
   數獨 9x9 — 隨機關卡、唯一解、中等+ 難度
   純前端，無外部依賴
   ====================================== */
(function () {
    'use strict';

    var boardEl = document.getElementById('sudoku-board');
    if (!boardEl) return; // 只在數獨頁執行

    var keysEl = document.getElementById('sudoku-keys');
    var levelEl = document.getElementById('sudoku-level');
    var newBtn = document.getElementById('sudoku-new');
    var hintBtn = document.getElementById('sudoku-hint');
    var noteBtn = document.getElementById('sudoku-note');
    var eraseBtn = document.getElementById('sudoku-erase');
    var checkBtn = document.getElementById('sudoku-check');
    var timeEl = document.getElementById('sudoku-time');
    var fillEl = document.getElementById('sudoku-fill');
    var diffEl = document.getElementById('sudoku-diff');
    var msgEl = document.getElementById('sudoku-msg');
    var hintsEl = document.getElementById('sudoku-hints');

    // 各難度目標提示數（越少越難）；挖洞時在不破壞唯一解的前提下盡量逼近
    var LEVELS = {
        easy:       { clues: 42, label: '簡單',   hints: 5 },
        medium:     { clues: 36, label: '中等',   hints: 4 },
        'medium-plus': { clues: 31, label: '中等+', hints: 3 },
        hard:       { clues: 27, label: '困難',   hints: 2 }
    };

    var puzzle = [];     // 題目給定數字（0 = 空格）
    var solution = [];   // 完整解
    var values = [];     // 玩家目前填入
    var notes = [];      // 每格候選數 bitmask（bit1..bit9）
    var locked = [];     // 提示填入的格子，不可再改
    var selected = -1;
    var noteMode = false;
    var hintsLeft = 0;
    var seconds = 0;
    var timerId = null;
    var running = false;
    var solved = false;

    // ---------- 工具 ----------
    function shuffle(arr) {
        for (var i = arr.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
    }

    function boxIndex(i) {
        var r = Math.floor(i / 9), c = i % 9;
        return Math.floor(r / 3) * 3 + Math.floor(c / 3);
    }

    // ---------- 解數獨（最多數到 limit 個解） ----------
    function countSolutions(grid, limit) {
        var rows = new Array(9).fill(0);
        var cols = new Array(9).fill(0);
        var boxes = new Array(9).fill(0);
        var empties = [];
        for (var i = 0; i < 81; i++) {
            var v = grid[i];
            if (v === 0) { empties.push(i); continue; }
            var bit = 1 << (v - 1);
            var b = boxIndex(i), r = Math.floor(i / 9), c = i % 9;
            if ((rows[r] | cols[c] | boxes[b]) & bit) return 0;
            rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
        }
        var count = 0;

        function dfs() {
            if (count >= limit) return;
            var best = -1, bestMask = 0, bestCount = 10;
            for (var k = 0; k < empties.length; k++) {
                var idx = empties[k];
                if (grid[idx] !== 0) continue;
                var rr = Math.floor(idx / 9), cc = idx % 9, bb = boxIndex(idx);
                var used = rows[rr] | cols[cc] | boxes[bb];
                var mask = (~used) & 0x1FF;
                var cnt = 0;
                for (var m = mask; m; m &= (m - 1)) cnt++;
                if (cnt === 0) return;
                if (cnt < bestCount) {
                    bestCount = cnt; best = idx; bestMask = mask;
                    if (cnt === 1) break;
                }
            }
            if (best === -1) { count++; return; }
            var br = Math.floor(best / 9), bc = best % 9, bx = boxIndex(best);
            for (var mm = bestMask; mm; mm &= (mm - 1)) {
                var bit2 = mm & -mm;
                var vv = 1;
                while ((1 << vv) !== bit2 && vv < 9) vv++;
                rows[br] |= bit2; cols[bc] |= bit2; boxes[bx] |= bit2;
                grid[best] = vv;
                dfs();
                grid[best] = 0;
                rows[br] ^= bit2; cols[bc] ^= bit2; boxes[bx] ^= bit2;
                if (count >= limit) return;
            }
        }
        dfs();
        return count;
    }

    // ---------- 生成完整解 ----------
    function fullGrid() {
        var g = new Array(81).fill(0);
        var rows = new Array(9).fill(0);
        var cols = new Array(9).fill(0);
        var boxes = new Array(9).fill(0);

        function fill(pos) {
            if (pos === 81) return true;
            var r = Math.floor(pos / 9), c = pos % 9, b = boxIndex(pos);
            var nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
            for (var n = 0; n < 9; n++) {
                var v = nums[n], bit = 1 << (v - 1);
                if ((rows[r] | cols[c] | boxes[b]) & bit) continue;
                rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
                g[pos] = v;
                if (fill(pos + 1)) return true;
                rows[r] ^= bit; cols[c] ^= bit; boxes[b] ^= bit;
                g[pos] = 0;
            }
            return false;
        }
        fill(0);
        return g;
    }

    // ---------- 挖洞成題（保證唯一解） ----------
    function makePuzzle(targetClues) {
        var best = null;
        for (var attempt = 0; attempt < 8; attempt++) {
            var sol = fullGrid();
            var puz = sol.slice();
            var order = shuffle(Array.from({ length: 81 }, function (_, i) { return i; }));
            var clues = 81;
            for (var k = 0; k < order.length && clues > targetClues; k++) {
                var idx = order[k];
                var backup = puz[idx];
                puz[idx] = 0;
                if (countSolutions(puz, 2) !== 1) {
                    puz[idx] = backup; // 會破壞唯一解，放回去
                } else {
                    clues--;
                }
            }
            if (!best || clues < best.clues) best = { puzzle: puz, solution: sol, clues: clues };
            if (clues <= targetClues) break;
        }
        return best;
    }

    // ---------- 渲染 ----------
    function buildCells() {
        boardEl.innerHTML = '';
        for (var i = 0; i < 81; i++) {
            var cell = document.createElement('div');
            cell.className = 'sudoku-cell';
            cell.setAttribute('role', 'gridcell');
            if (i % 9 === 2 || i % 9 === 5) cell.classList.add('col-' + (i % 9 + 1));
            if (i % 9 === 8) cell.classList.add('col-8');
            var r = Math.floor(i / 9);
            if (r === 2 || r === 5) cell.classList.add('row-' + (r + 1));
            if (r === 8) cell.classList.add('row-8');
            cell.dataset.i = i;
            boardEl.appendChild(cell);
        }
        boardEl.addEventListener('click', function (e) {
            var cell = e.target.closest('.sudoku-cell');
            if (!cell) return;
            selectCell(parseInt(cell.dataset.i, 10));
        });
    }

    function buildKeys() {
        keysEl.innerHTML = '';
        for (var n = 1; n <= 9; n++) {
            (function (num) {
                var b = document.createElement('button');
                b.type = 'button';
                b.textContent = num;
                b.addEventListener('click', function () { inputNumber(num); });
                keysEl.appendChild(b);
            })(n);
        }
        var clear = document.createElement('button');
        clear.type = 'button';
        clear.textContent = '清除';
        clear.style.fontSize = '13px';
        clear.addEventListener('click', eraseCell);
        keysEl.appendChild(clear);
    }

    function render() {
        var selVal = selected >= 0 ? values[selected] : 0;
        var selBox = selected >= 0 ? boxIndex(selected) : -1;
        var selRow = selected >= 0 ? Math.floor(selected / 9) : -1;
        var selCol = selected >= 0 ? selected % 9 : -1;

        for (var i = 0; i < 81; i++) {
            var cell = boardEl.children[i];
            var v = values[i];
            // class
            cell.className = 'sudoku-cell';
            if (i % 9 === 2 || i % 9 === 5) cell.classList.add('col-' + (i % 9 + 1));
            if (i % 9 === 8) cell.classList.add('col-8');
            var r = Math.floor(i / 9);
            if (r === 2 || r === 5) cell.classList.add('row-' + (r + 1));
            if (r === 8) cell.classList.add('row-8');

            if (puzzle[i] !== 0) cell.classList.add('given');
            if (selected >= 0 && i !== selected &&
                (Math.floor(i / 9) === selRow || i % 9 === selCol || boxIndex(i) === selBox)) {
                cell.classList.add('peer');
            }
            if (selVal > 0 && v === selVal && i !== selected) cell.classList.add('same');
            if (i === selected) cell.classList.add('selected');
            if (v > 0 && v !== solution[i]) cell.classList.add('error');

            // 內容
            if (v > 0) {
                cell.textContent = v;
            } else if (notes[i] > 0) {
                var notesBox = document.createElement('div');
                notesBox.className = 'notes';
                for (var n = 1; n <= 9; n++) {
                    var s = document.createElement('span');
                    s.textContent = (notes[i] & (1 << (n - 1))) ? n : '';
                    notesBox.appendChild(s);
                }
                cell.innerHTML = '';
                cell.appendChild(notesBox);
            } else {
                cell.textContent = '';
            }
        }

        var filled = 0;
        for (var j = 0; j < 81; j++) if (values[j] > 0) filled++;
        fillEl.textContent = '已完成 ' + filled + ' / 81';
        hintsEl.textContent = '提示 ' + hintsLeft + ' 次';
    }

    function setMsg(text, kind) {
        msgEl.textContent = text;
        msgEl.className = 'sudoku-msg' + (kind ? ' ' + kind : '');
    }

    // ---------- 操作 ----------
    function selectCell(i) {
        selected = i;
        render();
    }

    function inputNumber(num) {
        if (selected < 0 || solved) return;
        if (puzzle[selected] !== 0 || locked[selected]) {
            setMsg('這格是題目或提示，不能修改', 'bad');
            return;
        }
        startTimer();
        if (noteMode) {
            notes[selected] ^= (1 << (num - 1));
        } else {
            values[selected] = num;
            notes[selected] = 0;
        }
        render();
        checkWin();
    }

    function eraseCell() {
        if (selected < 0 || solved) return;
        if (puzzle[selected] !== 0 || locked[selected]) {
            setMsg('這格是題目或提示，不能清除', 'bad');
            return;
        }
        startTimer();
        values[selected] = 0;
        notes[selected] = 0;
        render();
    }

    function toggleNote() {
        noteMode = !noteMode;
        noteBtn.textContent = '筆記：' + (noteMode ? '開' : '關');
        setMsg(noteMode ? '筆記模式：輸入數字為候選標記' : '筆記模式已關閉');
    }

    function useHint() {
        if (solved) return;
        if (hintsLeft <= 0) { setMsg('提示次數已用盡', 'bad'); return; }
        var idx = selected;
        if (idx < 0 || values[idx] === solution[idx]) {
            // 找一個尚未填對的格子
            for (var i = 0; i < 81; i++) {
                if (values[i] !== solution[i]) { idx = i; break; }
            }
        }
        if (idx < 0) return;
        startTimer();
        values[idx] = solution[idx];
        notes[idx] = 0;
        locked[idx] = true;
        hintsLeft--;
        selected = idx;
        render();
        setMsg('已填入一個正確數字', 'ok');
        checkWin();
    }

    function checkBoard() {
        if (solved) return;
        var wrong = 0;
        for (var i = 0; i < 81; i++) {
            if (values[i] > 0 && values[i] !== solution[i]) wrong++;
        }
        if (wrong === 0) setMsg('目前為止正確無誤', 'ok');
        else setMsg('發現 ' + wrong + ' 個錯誤（已標紅）', 'bad');
        render();
    }

    function checkWin() {
        for (var i = 0; i < 81; i++) {
            if (values[i] !== solution[i]) return;
        }
        solved = true;
        stopTimer();
        setMsg('恭喜完成！用時 ' + fmtTime(seconds), 'ok');
    }

    // ---------- 計時 ----------
    function fmtTime(s) {
        var m = Math.floor(s / 60);
        var ss = s % 60;
        return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
    }
    function startTimer() {
        if (running || solved) return;
        running = true;
        timerId = setInterval(function () {
            seconds++;
            timeEl.textContent = '時間 ' + fmtTime(seconds);
        }, 1000);
    }
    function stopTimer() {
        running = false;
        if (timerId) { clearInterval(timerId); timerId = null; }
    }

    // ---------- 新遊戲 ----------
    function newGame() {
        stopTimer();
        var level = LEVELS[levelEl.value] || LEVELS['medium-plus'];
        var gen = makePuzzle(level.clues);
        puzzle = gen.puzzle;
        solution = gen.solution;
        values = puzzle.slice();
        notes = new Array(81).fill(0);
        locked = new Array(81).fill(false);
        selected = -1;
        noteMode = false;
        noteBtn.textContent = '筆記：關';
        hintsLeft = level.hints;
        seconds = 0;
        solved = false;
        timeEl.textContent = '時間 00:00';
        diffEl.textContent = '難度 ' + level.label + '（' + gen.clues + ' 個提示）';
        setMsg('新關卡已產生，祝你玩得愉快', 'ok');
        render();
    }

    // ---------- 鍵盤 ----------
    document.addEventListener('keydown', function (e) {
        if (!boardEl.isConnected) return;
        var tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'select' || tag === 'textarea') return;

        if (e.key >= '1' && e.key <= '9') { e.preventDefault(); inputNumber(parseInt(e.key, 10)); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); eraseCell(); return; }
        if (e.key === 'n' || e.key === 'N') { e.preventDefault(); toggleNote(); return; }
        if (e.key === 'h' || e.key === 'H') { e.preventDefault(); useHint(); return; }

        var r = selected >= 0 ? Math.floor(selected / 9) : 0;
        var c = selected >= 0 ? selected % 9 : 0;
        var moved = true;
        if (e.key === 'ArrowUp') r = (r + 8) % 9;
        else if (e.key === 'ArrowDown') r = (r + 1) % 9;
        else if (e.key === 'ArrowLeft') c = (c + 8) % 9;
        else if (e.key === 'ArrowRight') c = (c + 1) % 9;
        else moved = false;
        if (moved) { e.preventDefault(); selectCell(r * 9 + c); }
    });

    // ---------- 綁定 ----------
    newBtn.addEventListener('click', newGame);
    hintBtn.addEventListener('click', useHint);
    noteBtn.addEventListener('click', toggleNote);
    eraseBtn.addEventListener('click', eraseCell);
    checkBtn.addEventListener('click', checkBoard);
    levelEl.addEventListener('change', newGame);

    buildCells();
    buildKeys();
    newGame();
})();
