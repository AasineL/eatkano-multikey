const MODE_NORMAL = 1, MODE_ENDLESS = 2, MODE_PRACTICE = 3, MODE_STAIRCASE = 4, MODE_TRIANGLE = 5;
const MODE_TRIPLE_JACK = 6, MODE_CONTINUOUS_JACK = 7, MODE_FALLING = 8;

(function (w) {
    'use strict';
    const defaults = {4: 'dfjk', 5: 'dfjkl', 6: 'sdfjkl'};
    const memory = {};
    function readSetting(key, fallback) {
        try { return localStorage.getItem('eatkano.' + key) ?? fallback; }
        catch (_) { return memory[key] ?? fallback; }
    }
    function store(key, value) {
        memory[key] = String(value);
        try { localStorage.setItem('eatkano.' + key, String(value)); } catch (_) { /* Session fallback. */ }
    }
    const lang = /^zh\b/i.test(navigator.language) ? 'zh' : /^ja\b/i.test(navigator.language) ? 'ja' : 'en';
    const version = document.querySelector('meta[name="game-version"]')?.content || 'local';
    const I18N = $.ajax({url: './static/i18n/' + lang + '.json?v=' + encodeURIComponent(version), dataType: 'json', async: false}).responseJSON || {};
    $('[data-i18n]').each(function () { $(this).text(I18N[this.dataset.i18n] || this.textContent); });
    $('[data-placeholder-i18n]').each(function () { $(this).attr('placeholder', I18N[this.dataset.placeholderI18n]); });
    $('html').attr('lang', I18N.lang || lang);

    const modeLabels = {
        [MODE_NORMAL]: 'normal', [MODE_ENDLESS]: 'endless', [MODE_PRACTICE]: 'practice',
        [MODE_STAIRCASE]: 'staircase', [MODE_TRIANGLE]: 'triangle', [MODE_TRIPLE_JACK]: 'triple-jack',
        [MODE_CONTINUOUS_JACK]: 'continuous-jack', [MODE_FALLING]: 'falling'
    };
    let lanes = Number(readSetting('lanes', 4));
    if (![4, 5, 6].includes(lanes)) lanes = 4;
    let mode = Number(readSetting('mode', MODE_NORMAL));
    if (!modeLabels[mode]) mode = MODE_NORMAL;
    let duration = Number(readSetting('duration', 20));
    if (!Number.isInteger(duration) || duration < 1 || duration > 3600) duration = 20;
    let soundMode = readSetting('sound', 'on');
    const keysets = {};
    function validKeys(value, count) {
        return typeof value === 'string' && value.length === count && /^[a-z0-9]+$/.test(value) && new Set(value).size === count;
    }
    for (const count of [4, 5, 6]) {
        const saved = readSetting('keys.' + count, defaults[count]).toLowerCase();
        keysets[count] = validKeys(saved, count) ? saved : defaults[count];
    }
    let body, board, panel, layers, blockSize;
    let targets = [], targetIndex = 0, score = 0;
    let playing = false, over = false, welcome = true;
    let startedAt = 0, endedAt = 0, deadline = 0, clock = null, resultTimer = null;
    let generation = 0;
    const pressed = new Set();
    const badTimers = new Map();
    const FALL_TRAVEL = 1500, FALL_INTERVAL = 200, FALL_WINDOW = 140;
    const FALL_ACCELERATION = 0.02 / 1000, FALL_MAX_SPEED = 5;
    function validFallSpeed(value) {
        return value >= 0.5 && value <= FALL_MAX_SPEED && Number.isInteger(value * 10);
    }
    let fallSpeed = Number(readSetting('fallSpeed', 1));
    if (!validFallSpeed(fallSpeed)) fallSpeed = 1;
    let fallAccelerate = readSetting('fallAccelerate', 'false') === 'true';
    let fallField, fallGuides, fallNotes, fallLine, fallLineY, fallEnd;
    let falling = [], fallNext = 0, fallLastColumn = -1, missed = 0, fallFrame = null, fallPausedAt = null;

    function playSound(id) {
        if (soundMode === 'on' && w.createjs && createjs.Sound) createjs.Sound.play(id);
    }
    function timedMode() { return mode === MODE_NORMAL; }
    function modeText() { return I18N[modeLabels[mode]]; }
    // Keep each pattern's progress across recycled layers; reset it for a new round.
    let stairStep = 0, stairDirection = 1;
    let triangleStep = 0, triangleOuter = 0, triangleCenter = 1;
    let tripleStep = 0, tripleColumn = -1, continuousColumn = -1;
    function nextColumn() {
        if (mode === MODE_STAIRCASE) {
            if (stairStep === 0) stairDirection = Math.random() < 0.5 ? 1 : -1;
            const col = stairDirection === 1 ? stairStep : lanes - 1 - stairStep;
            stairStep = (stairStep + 1) % lanes;
            return col;
        }
        if (mode === MODE_TRIANGLE) {
            if (triangleStep === 0) {
                const pair = Math.floor(Math.random() * (lanes - 1));
                triangleOuter = Math.random() < 0.5 ? pair : pair + 1;
                triangleCenter = triangleOuter === pair ? pair + 1 : pair;
            }
            const col = triangleStep === 1 ? triangleCenter : triangleOuter;
            triangleStep = (triangleStep + 1) % 3;
            return col;
        }
        if (mode === MODE_TRIPLE_JACK) {
            if (tripleStep === 0) {
                // Exclude the previous lane so groups stay exactly three notes long.
                tripleColumn = tripleColumn < 0 ? Math.floor(Math.random() * lanes)
                    : (tripleColumn + 1 + Math.floor(Math.random() * (lanes - 1))) % lanes;
            }
            tripleStep = (tripleStep + 1) % 3;
            return tripleColumn;
        }
        if (mode === MODE_CONTINUOUS_JACK) {
            if (continuousColumn < 0) continuousColumn = Math.floor(Math.random() * lanes);
            return continuousColumn;
        }
        return Math.floor(Math.random() * lanes);
    }
    function updateHints() {
        $('#mode').text(modeText());
        $('#key-hint').text(lanes + 'K · ' + keysets[lanes].toUpperCase().split('').join(' · '));
        $('#lane-select button').each(function () {
            const active = Number(this.dataset.lanes) === lanes;
            this.classList.toggle('active', active);
            this.setAttribute('aria-pressed', String(active));
        });
        const hint = document.getElementById('lane-keys');
        hint.replaceChildren();
        for (const key of keysets[lanes]) {
            const span = document.createElement('span');
            span.textContent = key.toUpperCase();
            hint.appendChild(span);
        }
    }
    function buildBoard() {
        for (const layer of layers || []) layer.remove();
        fallField.style.setProperty('--fall-lanes', lanes);
        fallGuides.replaceChildren(...Array.from({length: lanes}, () => document.createElement('span')));
        layers = [0, 1].map(index => {
            const layer = document.createElement('div');
            layer.id = 'GameLayer' + (index + 1);
            layer.className = 'GameLayer';
            for (let row = 0; row < 10; row++) {
                for (let col = 0; col < lanes; col++) {
                    const cell = document.createElement('div');
                    cell.className = 'block' + (col ? ' bl' : '');
                    layer.appendChild(cell);
                }
            }
            board.appendChild(layer);
            return layer;
        });
    }
    function layout() {
        if (!body) return;
        blockSize = body.getBoundingClientRect().width / lanes;
        body.style.height = window.innerHeight + 'px';
        if (mode === MODE_FALLING) {
            fallLineY = fallLine.offsetTop;
            if (playing && !over) drawFalling(fallDistance(fallElapsed()));
            return;
        }
        for (const layer of layers) {
            Array.from(layer.children).forEach((cell, index) => {
                Object.assign(cell.style, {left: (index % lanes) * blockSize + 'px', bottom: Math.floor(index / lanes) * blockSize + 'px', width: blockSize + 'px', height: blockSize + 'px'});
            });
            layer.style.transform = 'translate3d(0,' + layer.rowOffset * blockSize + 'px,0)';
        }
    }
    function fallElapsed(now = performance.now()) {
        return playing ? Math.max(0, (over ? endedAt : (fallPausedAt ?? now)) - startedAt) : 0;
    }
    function fallSpeedAt(time) {
        return fallAccelerate ? Math.min(FALL_MAX_SPEED, fallSpeed + FALL_ACCELERATION * time) : fallSpeed;
    }
    // Integrate the speed ramp so all on-screen notes accelerate smoothly, with no position jumps.
    function fallDistance(time) {
        if (!fallAccelerate) return time * fallSpeed;
        const ramp = Math.min(time, (FALL_MAX_SPEED - fallSpeed) / FALL_ACCELERATION);
        return ramp * (fallSpeed + fallSpeedAt(ramp)) / 2 + (time - ramp) * FALL_MAX_SPEED;
    }
    function drawFalling(distance) {
        for (const note of falling) {
            const y = fallLineY * (1 + (distance - note.distance) / FALL_TRAVEL);
            note.cell.style.transform = 'translate3d(0,' + y + 'px,0) translateY(-50%)';
        }
    }
    function advanceFalling(now) {
        const time = fallElapsed(now);
        const distance = fallDistance(time);
        while (falling.length && time >= falling[0].at + FALL_WINDOW) {
            falling.shift().cell.remove();
            missed++;
        }
        // Skip expired, never-rendered notes in one step after a delayed frame.
        if (time >= fallNext + FALL_WINDOW) {
            const skipped = Math.floor((time - fallNext - FALL_WINDOW) / FALL_INTERVAL) + 1;
            missed += skipped;
            fallNext += skipped * FALL_INTERVAL;
        }
        let dueDistance = fallDistance(fallNext);
        while (dueDistance <= distance + FALL_TRAVEL + 1e-7) {
            // Adjacent hit windows overlap, so consecutive notes must use different lanes.
            const col = fallLastColumn < 0 ? nextColumn()
                : (fallLastColumn + 1 + Math.floor(Math.random() * (lanes - 1))) % lanes;
            fallLastColumn = col;
            const cell = document.createElement('div');
            cell.className = 'fall-note t1';
            cell.dataset.lane = col;
            cell.style.left = (100 * col / lanes) + '%';
            fallNotes.appendChild(cell);
            falling.push({at: fallNext, distance: dueDistance, col, cell});
            fallNext += FALL_INTERVAL;
            dueDistance = fallDistance(fallNext);
        }
        drawFalling(distance);
        updatePanel(now);
    }
    function stopFallingFrame() {
        if (fallFrame !== null) cancelAnimationFrame(fallFrame);
        fallFrame = null;
    }
    function fallingTick() {
        fallFrame = null;
        if (!playing || over || document.hidden || fallPausedAt !== null) return;
        advanceFalling(performance.now());
        fallFrame = requestAnimationFrame(fallingTick);
    }
    function startFalling() {
        playing = true;
        startedAt = performance.now();
        // Even at the slowest start, the first note reaches the line before the ramp caps.
        const acceleration = fallAccelerate ? FALL_ACCELERATION : 0;
        fallNext = 2 * FALL_TRAVEL / (fallSpeed + Math.sqrt(fallSpeed ** 2 + 2 * acceleration * FALL_TRAVEL));
        fallEnd.hidden = false;
        if (document.hidden) fallPausedAt = startedAt;
        else fallingTick();
    }
    function onVisibilityChange() {
        if (mode !== MODE_FALLING) { tick(); return; }
        if (!playing || over) return;
        const now = performance.now();
        if (document.hidden) {
            if (fallPausedAt === null) fallPausedAt = now;
            stopFallingFrame();
        } else if (fallPausedAt !== null) {
            startedAt += now - fallPausedAt;
            fallPausedAt = null;
            fallingTick();
        }
    }
    function hitFalling(col) {
        if (!playing || document.hidden || fallPausedAt !== null) return;
        const now = performance.now();
        advanceFalling(now);
        const time = fallElapsed(now);
        const index = falling.findIndex(note => note.col === col && Math.abs(time - note.at) <= FALL_WINDOW);
        const hit = index !== -1;
        fallGuides.children[col].animate?.(
            [{backgroundColor: hit ? '#64cfaa99' : '#f47a7499'}, {backgroundColor: 'transparent'}], 160);
        playSound(hit ? 'tap' : 'err');
        if (!hit) return;
        falling.splice(index, 1)[0].cell.remove();
        score++;
        updatePanel(now);
    }
    function clearBad(cell) {
        clearTimeout(badTimers.get(cell));
        badTimers.delete(cell);
        cell.classList.remove('bad');
    }
    function fillLayer(layer, first) {
        // Recycling is synchronous: no stale delayed transform/display callback can affect a new round.
        for (const cell of layer.children) {
            clearBad(cell);
            cell.className = 'block' + (Array.prototype.indexOf.call(layer.children, cell) % lanes ? ' bl' : '');
        }
        for (let row = first ? 1 : 0; row < 10; row++) {
            const col = nextColumn();
            const cell = layer.children[row * lanes + col];
            cell.classList.add('t' + (Math.floor(Math.random() * 5) + 1));
            targets.push({cell, col, row, layer});
        }
    }
    function clearTimers() {
        stopFallingFrame();
        clearInterval(clock);
        clearTimeout(resultTimer);
        clock = resultTimer = null;
        for (const timer of badTimers.values()) clearTimeout(timer);
        badTimers.clear();
    }
    function restart() {
        generation++;
        clearTimers();
        targets = [];
        targetIndex = score = 0;
        falling = [];
        fallNext = missed = 0;
        fallLastColumn = -1;
        fallPausedAt = null;
        fallNotes.replaceChildren();
        for (const lane of fallGuides.children) for (const effect of lane.getAnimations?.() || []) effect.cancel();
        stairStep = 0;
        triangleStep = 0;
        tripleStep = 0;
        tripleColumn = continuousColumn = -1;
        playing = over = false;
        startedAt = endedAt = deadline = 0;
        board.classList.remove('flash');
        $('#GameScoreLayer').hide();
        const auto = mode === MODE_FALLING;
        body.classList.toggle('falling-mode', auto);
        fallField.hidden = !auto || welcome;
        fallEnd.hidden = true;
        if (!auto) {
            layers[0].rowOffset = 0;
            layers[1].rowOffset = -10;
            fillLayer(layers[0], true);
            fillLayer(layers[1], false);
        }
        layout();
        updatePanel();
    }
    function elapsed() {
        if (mode === MODE_FALLING) return fallElapsed() / 1000;
        return startedAt ? Math.max(0, ((endedAt || performance.now()) - startedAt) / 1000) : 0;
    }
    function cps() { const seconds = elapsed(); return seconds > 0 ? score / seconds : 0; }
    function updatePanel(now = performance.now()) {
        if (mode === MODE_FALLING) {
            const time = fallElapsed(now);
            const text = Math.floor(time / 1000) + 's  ·  ' + I18N.score + ' ' + score + '  ·  ' + I18N.missed + ' ' + missed + '  ·  ' + fallSpeedAt(time).toFixed(2) + '×';
            if (panel.textContent !== text) panel.textContent = text;
        } else if (timedMode()) {
            panel.textContent = over && endedAt >= deadline && deadline ? I18N['time-up'] : 'TIME:' + (playing ? Math.max(0, Math.ceil((deadline - performance.now()) / 1000)) : duration);
        } else if (mode === MODE_ENDLESS) {
            panel.textContent = 'CPS:' + (elapsed() < 2 ? (I18N.calculating || '…') : cps().toFixed(2));
        } else panel.textContent = 'SCORE:' + score;
    }
    function tick() {
        if (!playing || over) return;
        if (timedMode() && performance.now() >= deadline) {
            finish(true);
            return;
        }
        updatePanel();
    }
    function finish(timeout, now = performance.now()) {
        if (over) return;
        const auto = mode === MODE_FALLING;
        if (auto) fallEnd.hidden = true;
        over = true;
        endedAt = timeout ? deadline : now;
        stopFallingFrame();
        clearInterval(clock);
        clock = null;
        updatePanel();
        if (auto) { showScore(); return; }
        if (timeout) { board.classList.add('flash'); playSound('end'); }
        const round = generation;
        resultTimer = setTimeout(() => {
            if (round !== generation) return;
            board.classList.remove('flash');
            showScore();
        }, 800);
    }
    function showScore() {
        const rate = cps();
        const result = mode === MODE_ENDLESS ? rate : score;
        const auto = mode === MODE_FALLING;
        const bestKey = 'best.' + lanes + '.' + mode + '.' + (auto ? 'unlimited.' + fallSpeed + '.' + fallAccelerate : duration);
        const stored = Number(readSetting(bestKey, 0));
        const best = Math.max(Number.isFinite(stored) ? stored : 0, result);
        store(bestKey, best);
        const level = rate <= 5 ? 1 : rate <= 8 ? 2 : rate <= 10 ? 3 : rate <= 15 ? 4 : 5;
        $('#GameScoreLayer-text').text(I18N[auto ? 'fall-result' : 'text-level-' + level]);
        $('#result-context').text(lanes + 'K · ' + modeText() + ' · ' + (auto ? Math.floor(elapsed()) : duration) + 's');
        $('#cps').text(rate.toFixed(2));
        $('#score').text(score);
        $('#missed').text(missed);
        document.getElementById('GameScoreLayer-missed').hidden = mode !== MODE_FALLING;
        $('#best').text(mode === MODE_ENDLESS ? best.toFixed(2) : best);
        $('#GameScoreLayer-score').toggle(mode !== MODE_ENDLESS);
        $('#GameScoreLayer').show();
        $('#replay').focus();
    }
    function hit(col) {
        if (welcome || over || col < 0 || col >= lanes) return;
        if (mode === MODE_FALLING) { hitFalling(col); return; }
        if (playing && timedMode() && performance.now() >= deadline) { finish(true); return; }
        const target = targets[targetIndex];
        if (!target) return;
        if (col !== target.col) {
            if (!playing) return;
            playSound('err');
            const wrong = target.layer.children[target.row * lanes + col];
            clearBad(wrong);
            wrong.classList.add('bad');
            if ([MODE_PRACTICE, MODE_STAIRCASE, MODE_TRIANGLE, MODE_TRIPLE_JACK, MODE_CONTINUOUS_JACK].includes(mode)) {
                const round = generation;
                badTimers.set(wrong, setTimeout(() => {
                    if (round === generation) clearBad(wrong);
                }, 500));
            } else finish(false);
            return;
        }
        if (!playing) {
            playing = true;
            startedAt = performance.now();
            deadline = startedAt + duration * 1000;
            clock = setInterval(tick, 50);
        }
        playSound('tap');
        target.cell.className = target.cell.className.replace(/\bt([1-5])\b/, 'tt$1');
        score++;
        targetIndex++;
        for (const layer of layers) {
            layer.rowOffset++;
            if (layer.rowOffset > 10) {
                layer.rowOffset = -9;
                fillLayer(layer, false);
            }
            layer.style.transform = 'translate3d(0,' + layer.rowOffset * blockSize + 'px,0)';
        }
        if (targetIndex >= 20) { targets.splice(0, targetIndex); targetIndex = 0; }
        updatePanel();
    }
    function pointer(e) {
        if (e.button !== undefined && e.button !== 0) return;
        const point = e.touches ? e.touches[0] : e;
        if (!point) return;
        const rect = body.getBoundingClientRect();
        const x = point.clientX - rect.left;
        const y = point.clientY - rect.top;
        // Zero is a valid coordinate; intervals are left-inclusive/right-exclusive.
        if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) return;
        if (e.cancelable) e.preventDefault();
        hit(Math.floor(x / blockSize));
    }
    w.init = function () {
        body = document.getElementById('gameBody');
        board = document.getElementById('GameLayerBG');
        panel = document.getElementById('GameTimeLayer');
        fallField = document.getElementById('fall-field');
        fallGuides = document.getElementById('fall-guides');
        fallNotes = document.getElementById('fall-notes');
        fallLine = document.getElementById('fall-line');
        fallEnd = document.getElementById('fall-end');
        fallEnd.addEventListener('click', () => {
            if (mode !== MODE_FALLING || welcome || !playing || over || document.hidden || fallPausedAt !== null) return;
            const now = performance.now();
            advanceFalling(now);
            finish(false, now);
        });
        buildBoard();
        for (const count of [4, 5, 6]) $('#keyboard-' + count).val(keysets[count]);
        $('#gameTime').val(duration);
        $('#fall-speed').val(fallSpeed);
        $('#fall-accelerate').prop('checked', fallAccelerate);
        $('#title').val(readSetting('title', ''));
        if ($('#title').val()) document.title = $('#title').val();
        $('#sound').text(I18N[soundMode === 'on' ? 'sound-on' : 'sound-off']);
        if (w.createjs && createjs.Sound) {
            for (const id of ['err', 'end', 'tap']) createjs.Sound.registerSound('./static/music/' + id + '.mp3', id);
        }
        if (w.PointerEvent) board.addEventListener('pointerdown', pointer);
        else {
            board.addEventListener('touchstart', pointer, {passive: false});
            board.addEventListener('mousedown', pointer);
        }
        document.addEventListener('keydown', e => {
            if (welcome || over || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
            const key = e.key.toLowerCase();
            const col = keysets[lanes].indexOf(key);
            if (key.length !== 1 || col < 0) return;
            e.preventDefault();
            if (e.repeat || pressed.has(key)) return;
            pressed.add(key);
            hit(col);
        });
        document.addEventListener('keyup', e => pressed.delete(e.key.toLowerCase()));
        w.addEventListener('blur', () => pressed.clear());
        w.addEventListener('resize', layout);
        document.addEventListener('visibilitychange', onVisibilityChange);
        updateHints();
        restart();
    };
    w.changeLanes = function (count) {
        if (!welcome || ![4, 5, 6].includes(count)) return;
        lanes = count;
        store('lanes', lanes);
        clearTimers();
        buildBoard();
        updateHints();
        restart();
    };
    w.changeMode = function (value) {
        if (!welcome || !Number.isInteger(value) || !modeLabels[value]) return;
        mode = value;
        store('mode', mode);
        updateHints();
        restart();
    };
    w.readyBtn = function () { welcome = false; $('#welcome').hide(); w.replayBtn(); };
    w.replayBtn = function () {
        restart();
        if (!welcome && mode === MODE_FALLING) startFalling();
    };
    w.backBtn = function () { welcome = true; restart(); $('#welcome').show(); };
    w.show_setting = function () { $('#btn_group,#desc,#lane-options').hide(); $('#setting').show(); };
    w.show_btn = function () { $('#setting').hide(); $('#btn_group,#desc,#lane-options').show(); };
    w.changeSoundMode = function () {
        soundMode = soundMode === 'on' ? 'off' : 'on';
        store('sound', soundMode);
        $('#sound').text(I18N[soundMode === 'on' ? 'sound-on' : 'sound-off']);
    };
    w.save_cookie = function () {
        const next = {};
        for (const count of [4, 5, 6]) {
            const value = $('#keyboard-' + count).val().toLowerCase();
            if (!validKeys(value, count)) {
                $('#settings-error').text((I18N['invalid-keys'] || 'Invalid keys:') + ' ' + count + 'K');
                $('#keyboard-' + count).focus();
                return false;
            }
            next[count] = value;
        }
        const time = Number($('#gameTime').val());
        if (!Number.isInteger(time) || time < 1 || time > 3600) {
            $('#settings-error').text(I18N['invalid-time']);
            $('#gameTime').focus();
            return false;
        }
        const speed = Number($('#fall-speed').val());
        if (!validFallSpeed(speed)) {
            $('#settings-error').text(I18N['invalid-fall-speed']);
            $('#fall-speed').focus();
            return false;
        }
        for (const count of [4, 5, 6]) { keysets[count] = next[count]; store('keys.' + count, next[count]); }
        duration = time;
        fallSpeed = speed;
        fallAccelerate = $('#fall-accelerate').prop('checked');
        store('duration', duration);
        store('fallSpeed', fallSpeed);
        store('fallAccelerate', fallAccelerate);
        const title = $('#title').val().trim();
        store('title', title);
        document.title = title || I18N['eat-kano'];
        $('#settings-error').text('');
        updateHints();
        restart();
        w.show_btn();
        return true;
    };
    const beforeStyle = document.createElement('style'), afterStyle = document.createElement('style');
    document.head.append(beforeStyle, afterStyle);
    function image(inputId, style, selector) {
        const file = document.getElementById(inputId).files[0];
        if (!file || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = () => { style.textContent = selector + '{background-image:url(' + JSON.stringify(reader.result) + ');}'; };
        reader.readAsDataURL(file);
    }
    w.getClickBeforeImage = () => document.getElementById('click-before-image').click();
    w.getClickAfterImage = () => document.getElementById('click-after-image').click();
    w.saveClickBeforeImage = () => image('click-before-image', beforeStyle, '.t1,.t2,.t3,.t4,.t5');
    w.saveClickAfterImage = () => image('click-after-image', afterStyle, '.tt1,.tt2,.tt3,.tt4,.tt5');
})(window);
