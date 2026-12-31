// Keep the original HLS index when presenting higher resolutions first.
function playbackQualityOptions(levels) {
    const options = levels.map((level, index) => {
        const height = level.height || 0;
        const bitrate = level.bitrate || 0;
        const rate = bitrate ? Math.round(bitrate / 1000) + ' kbps' : '';
        const label = height ? height + 'p' : rate || '档位 ' + (index + 1);
        return {index, height, bitrate, label, rate};
    });
    const labels = options.map(option => option.label);
    for (const item of options) {
        if (labels.indexOf(item.label) === labels.lastIndexOf(item.label)) continue;
        const distinctRate = item.height && item.rate && !options.some(other =>
            other !== item && other.height === item.height && other.rate === item.rate);
        item.label += distinctRate ? ' · ' + item.rate : ' · ' + (item.index + 1);
    }
    if (options.length > 1 && options.every(item => item.bitrate > 0)) {
        const lowest = Math.min(...options.map(item => item.bitrate));
        if (options.some(item => item.bitrate > lowest)) {
            for (const item of options) if (item.bitrate === lowest) item.label += ' · 省流量';
        }
    }
    return options.sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);
}

function selectPlaybackQuality(hls, index) {
    if (!hls || hls !== currentHls || (index !== -1 && !hls.levels[index])) return;
    // Let hls.js switch at the next fragment boundary. -1 restores adaptive streaming.
    if (hls.manualLevel !== index) hls.nextLevel = index;
}

// Both interfaces share playback preferences and episode selection.
function setupPlayerControls(player) {
    const root = player.container;
    const video = player.video;
    const android = window.KENNYS_PLATFORM === 'android';
    const panel = document.createElement('dialog');
    panel.className = 'playback-panel';
    panel.setAttribute('aria-labelledby', 'playbackPanelTitle');
    panel.innerHTML = '<header><h3 id="playbackPanelTitle"></h3><button type="button" aria-label="关闭">' +
        playerIcon('close') + '</button></header><div class="playback-panel-body"></div>';
    const content = panel.lastElementChild;
    root.append(panel);
    const close = () => panel.close();
    panel.querySelector('button').addEventListener('click', close);
    // DPlayer registers a document-level Escape handler even with hotkeys off.
    panel.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
    });
    panel.addEventListener('click', event => {
        if (event.target !== panel) return;
        const box = panel.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
    });
    panel.addEventListener('close', () => player.touchControls?.reveal());

    // Only an explicit speed choice changes the normal rate. The hold gesture
    // uses playbackRate temporarily and never changes defaultPlaybackRate.
    player.speed = rate => {
        const value = Number(rate);
        if (!player.options.playbackSpeed.includes(value)) return;
        root.dispatchEvent(new Event('player-gesture-start'));
        video.defaultPlaybackRate = value;
        video.playbackRate = value;
    };
    const modes = {contain:'适应屏幕', cover:'裁剪铺满', fill:'拉伸铺满'};
    let mode = localStorage.getItem('dplayer-video-mode');
    if (!Object.prototype.hasOwnProperty.call(modes, mode)) mode = 'contain';
    let offset = Math.max(-50, Math.min(50, parseInt(localStorage.getItem('dplayer-video-offset-y'), 10) || 0));
    function fit() {
        video.style.objectFit = mode;
        video.style.objectPosition = mode === 'cover' ? '50% ' + (50 + offset) + '%' : '50% 50%';
    }
    fit();

    function grid(className) {
        const element = document.createElement('div');
        element.className = 'playback-choices ' + className;
        content.append(element);
        return element;
    }
    function choice(parent, label, selected, action) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-pressed', String(selected));
        button.addEventListener('click', () => {
            parent.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
            button.setAttribute('aria-pressed', 'true');
            action();
        });
        parent.append(button);
    }
    function addSwitch(label, checked, onChange) {
        const row = document.createElement('label');
        row.className = 'playback-switch';
        row.textContent = label;
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.addEventListener('change', () => onChange(input.checked));
        row.append(input);
        content.append(row);
    }
    function refreshQuality() {
        const status = content.querySelector('.playback-quality-status');
        if (!status) return;
        const hls = currentHls;
        const levels = hls?.levels || [];
        const group = content.querySelector('.playback-quality');
        const height = video.videoHeight || levels[hls?.currentLevel]?.height || (levels.length === 1 && levels[0].height);
        const resolution = height ? height + 'p' : '';
        const multi = levels.length > 1;
        const selected = multi ? hls.manualLevel : -1;
        if (!multi) {
            status.textContent = !height && !video.readyState ? '正在读取画质…' :
                [resolution, '当前片源不支持切换'].filter(Boolean).join(' · ');
        } else {
            status.textContent = [resolution && '当前 ' + resolution, selected === -1 ? '自动随网速调整' : '已手动选档'].filter(Boolean).join(' · ');
        }
        const options = multi ? playbackQualityOptions(levels) : [];
        const key = JSON.stringify(options);
        if (group.dataset.options !== key) {
            group.dataset.options = key;
            group.replaceChildren();
            if (multi) {
                options.unshift({index:-1, label:'自动'});
                for (const {index, label} of options) {
                    choice(group, label, selected === index, () => {
                        selectPlaybackQuality(hls, index);
                        refreshQuality();
                    });
                    group.lastElementChild.dataset.level = String(index);
                }
            }
        }
        for (const button of group.children) {
            button.setAttribute('aria-pressed', String(Number(button.dataset.level) === selected));
        }
    }
    for (const event of ['player-quality-change', 'loadedmetadata', 'resize']) {
        video.addEventListener(event, () => { if (panel.open) refreshQuality(); });
    }
    function showQuality() {
        const status = document.createElement('div');
        status.className = 'playback-quality-status';
        status.setAttribute('role', 'status');
        content.append(status);
        const quality = grid('playback-quality');
        quality.setAttribute('role', 'group');
        quality.setAttribute('aria-label', '画质');
        refreshQuality();
    }
    function showDisplaySettings() {
        const group = grid('playback-modes');
        const adjust = document.createElement('label');
        adjust.className = 'playback-offset';
        adjust.hidden = mode !== 'cover';
        adjust.innerHTML = '<span>垂直位置</span><input type="range" min="-50" max="50" step="10"><output></output>';
        const slider = adjust.querySelector('input');
        slider.value = offset;
        const output = adjust.querySelector('output');
        output.value = offset + '%';
        slider.addEventListener('input', () => {
            offset = Number(slider.value);
            output.value = offset + '%';
            localStorage.setItem('dplayer-video-offset-y', output.value);
            fit();
        });
        content.append(adjust);
        for (const [key, label] of Object.entries(modes)) {
            choice(group, label, key === mode, () => {
                mode = key;
                localStorage.setItem('dplayer-video-mode', mode);
                fit();
                adjust.hidden = mode !== 'cover';
            });
        }
        if (currentEpisodes.length > 1) {
            addSwitch('自动连播', autoplayEnabled, checked => {
                const autoplay = document.getElementById('autoplayToggle');
                autoplay.checked = checked;
                autoplay.dispatchEvent(new Event('change'));
            });
        }
        if (android) {
            addSwitch('单集循环', player.setting.loop, checked => { player.setting.loop = checked; });
            const help = document.createElement('button');
            help.className = 'playback-show-help';
            help.textContent = '查看手势说明';
            help.addEventListener('click', () => player.openPanel('help'));
            content.append(help);
        }
    }
    function showInstructions() {
        const rows = android ? [
            ['轻点画面', '显示或隐藏控制栏'],
            ['双击左侧 / 右侧', '后退 / 快进 10 秒'],
            ['双击中央', '播放或暂停'],
            ['按住画面', '临时 3 倍速，松手恢复'],
            ['左右滑动', '预览进度，松手跳转'],
            ['左侧上下滑动', '调节亮度'],
            ['右侧上下滑动', '调节音量'],
            ['锁屏后轻点', '显示解锁按钮']
        ] : [
            ['空格 / K', '播放或暂停'],
            ['← / →', '后退 / 快进 5 秒'],
            ['J / L', '后退 / 快进 10 秒'],
            ['↑ / ↓', '调节音量'],
            ['M', '切换静音'],
            ['F / 双击画面', '切换全屏'],
            ['Alt + ← / →', '上一集 / 下一集']
        ];
        const list = document.createElement('dl');
        for (const [key, action] of rows) {
            const dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = key;
            dd.textContent = action;
            list.append(dt, dd);
        }
        content.append(list);
    }
    player.openPanel = kind => {
        if (controlsLocked) return;
        root.dispatchEvent(new Event('player-gesture-start'));
        content.replaceChildren();
        const titles = {speed:'播放速度', episodes:'选集 · 共 ' + currentEpisodes.length + ' 集',
            quality:'画质', display:'播放设置', help:android ? '手势说明' : '快捷键'};
        panel.querySelector('h3').textContent = titles[kind];
        if (kind === 'speed') {
            const group = grid('playback-speeds');
            for (const speed of player.options.playbackSpeed) {
                choice(group, speed === 1 ? '1× 正常' : speed + '×', video.defaultPlaybackRate === speed, () => {
                    player.speed(speed);
                    close();
                    player.showFeedback('播放速度 ' + speed + '×');
                });
            }
        } else if (kind === 'episodes') {
            const group = grid('playback-episodes');
            currentEpisodes.forEach((_, i) => {
                const index = episodesReversed ? currentEpisodes.length - i - 1 : i;
                choice(group, episodeLabel(index), index === currentEpisodeIndex, () => {
                    close();
                    playEpisode(index);
                });
            });
        } else if (kind === 'quality') showQuality();
        else if (kind === 'display') showDisplaySettings();
        else showInstructions();
        if (!panel.open) panel.showModal();
        content.scrollTop = 0;
        if (kind === 'episodes') {
            content.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'center'});
        }
    };
    root.addEventListener('player-source-change', () => { if (panel.open) close(); });
    if (android) setupTouchControls(player);
    else {
        const toolbar = root.querySelector('.dplayer-icons-right');
        for (const [kind, text] of [['episodes','选集'], ['display','画面'], ['quality','画质']]) {
            if (kind === 'episodes' && currentEpisodes.length < 2) continue;
            const button = document.createElement('button');
            button.className = 'player-desktop-action';
            button.dataset.action = kind;
            button.textContent = text;
            button.addEventListener('click', () => player.openPanel(kind));
            toolbar?.prepend(button);
        }
    }
}

function playerIcon(name) {
    const paths = {
        back:'M20 12H4m7-7-7 7 7 7', close:'m6 6 12 12M6 18 18 6',
        play:'M7 4 20 12 7 20Z', pause:'M6 5h3v14H6zM15 5h3v14h-3z',
        next:'M5 5l11 7-11 7zM19 5v14', replay:'M3 4v6h6M4 10a8 8 0 1 1 1 7',
        lock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M12 14v3 M8 10V7a4 4 0 0 1 8 0v3',
        unlock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M12 14v3 M8 10V7a4 4 0 0 1 8 0',
        expand:'M4 9V5h5M15 5h5v4M20 15v4h-5M9 19H4v-4',
        shrink:'M9 4v5H4m11-5v5h5m0 6h-5v5m-6 0v-5H4',
        settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
        boost:'m3 5 9 7-9 7zm10 0 9 7-9 7z'
    };
    const fill = ['play','pause','next','boost'].includes(name) ? 'currentColor' : 'none';
    return '<svg width="24" height="24" viewBox="0 0 24 24" fill="' + fill +
        '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
        paths[name] + '"/></svg>';
}

function setupTouchControls(player) {
    const root = player.container;
    const video = player.video;
    const layer = document.createElement('div');
    layer.className = 'touch-controls';
    layer.innerHTML =
        '<div class="touch-top">' +
            '<button data-action="back" aria-label="退出全屏">' + playerIcon('back') + '</button>' +
            '<span class="touch-title"></span>' +
            '<button data-action="quality">画质</button>' +
            '<button data-action="display" aria-label="播放设置">' + playerIcon('settings') + '</button>' +
        '</div>' +
        '<button class="touch-lock" data-action="lock"></button>' +
        '<button class="touch-center" data-action="play" aria-label="播放">' + playerIcon('play') + '</button>' +
        '<div class="touch-bottom">' +
            '<input class="touch-timeline" type="range" min="0" max="1" step="0.1" value="0" aria-label="播放进度">' +
            '<div class="touch-row">' +
                '<button data-action="play"></button>' +
                '<button data-action="next" aria-label="下一集">' + playerIcon('next') + '</button>' +
                '<span class="touch-time"></span>' +
                '<button data-action="speed" aria-label="播放速度">倍速</button>' +
                '<button data-action="episodes">选集</button>' +
                '<button data-action="fullscreen"></button>' +
            '</div>' +
        '</div>' +
        '<div class="touch-boost" role="status" hidden>' + playerIcon('boost') + '3× 加速中</div>';
    root.append(layer);
    root.classList.add('with-touch-controls');
    const action = name => layer.querySelector('[data-action="' + name + '"]');
    const play = layer.querySelector('.touch-row [data-action="play"]');
    const center = layer.querySelector('.touch-center');
    const boost = layer.querySelector('.touch-boost');
    const clock = layer.querySelector('.touch-time');
    const timeline = layer.querySelector('.touch-timeline');
    let timer, dragId = null, preview = 0;
    const hidden = () => layer.classList.contains('controls-hidden');
    function hide() {
        clearTimeout(timer);
        layer.classList.add('controls-hidden');
    }
    function reveal() {
        clearTimeout(timer);
        layer.classList.remove('controls-hidden');
        if ((!video.paused || controlsLocked) && dragId === null) timer = setTimeout(hide, 3200);
    }
    player.touchControls = {
        reveal,
        toggle() { hidden() || controlsLocked ? reveal() : hide(); },
        setBoost(active) {
            boost.hidden = !active;
            if (active) hide();
        }
    };
    function icon(button, name, title) {
        button.innerHTML = playerIcon(name);
        button.setAttribute('aria-label', title);
    }
    function refreshLayout() {
        const full = document.body.classList.contains('dplayer-custom-fullscreen-mode');
        icon(action('fullscreen'), full ? 'shrink' : 'expand', full ? '退出全屏' : '全屏播放');
        icon(action('lock'), controlsLocked ? 'lock' : 'unlock', controlsLocked ? '解锁控制' : '锁定控制');
        action('lock').setAttribute('aria-pressed', String(controlsLocked));
        layer.querySelector('.touch-title').textContent = currentVideoTitle +
            (currentEpisodes.length > 1 ? ' · ' + episodeLabel(currentEpisodeIndex) : '');
        action('episodes').hidden = currentEpisodes.length < 2;
        action('next').hidden = currentEpisodeIndex + 1 >= currentEpisodes.length;
        reveal();
    }
    function refreshPlay() {
        const ended = video.ended;
        const name = ended ? 'replay' : video.paused ? 'play' : 'pause';
        const title = ended ? '重新播放' : video.paused ? '播放' : '暂停';
        icon(play, name, title);
        icon(center, name, title);
        center.hidden = !video.paused || !mediaReady;
        reveal();
    }
    function refreshSpeed() {
        const speed = video.defaultPlaybackRate;
        action('speed').textContent = speed === 1 ? '倍速' : speed + '×';
        action('speed').setAttribute('aria-label', '播放速度 ' + speed + ' 倍');
    }
    function refreshTime() {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const value = dragId === null ? video.currentTime : preview;
        timeline.disabled = !duration;
        timeline.max = duration || 1;
        timeline.value = value;
        const text = formatTime(value) + ' / ' + (duration ? formatTime(duration) : '––:––');
        if (clock.textContent !== text) {
            clock.textContent = text;
            timeline.setAttribute('aria-valuetext', text);
        }
        layer.style.setProperty('--played', (duration ? value / duration * 100 : 0) + '%');
        const ranges = video.buffered;
        let buffered = 0;
        for (let i = 0; duration && i < ranges.length; i++) {
            if (ranges.start(i) <= value && ranges.end(i) >= value) buffered = ranges.end(i) / duration;
        }
        layer.style.setProperty('--buffered', Math.min(100, buffered * 100) + '%');
    }

    // Pointer capture makes dragging off the thin visible rail safe. A single
    // seek on release avoids rebuffering on every touchmove.
    function move(event) {
        if (event.pointerId !== dragId) return;
        const box = timeline.getBoundingClientRect();
        preview = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * video.duration;
        player.showFeedback(formatTime(preview) + ' / ' + formatTime(video.duration), preview / video.duration);
        refreshTime();
    }
    function finish(commit) {
        if (dragId === null) return;
        const id = dragId;
        dragId = null;
        if (timeline.hasPointerCapture(id)) timeline.releasePointerCapture(id);
        if (commit && mediaReady && !controlsLocked && Number.isFinite(preview)) player.seek(preview);
        layer.classList.remove('scrubbing');
        refreshTime();
        reveal();
    }
    timeline.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || !mediaReady || controlsLocked) return;
        event.preventDefault();
        root.dispatchEvent(new Event('player-gesture-start'));
        clearTimeout(timer);
        dragId = event.pointerId;
        timeline.setPointerCapture(dragId);
        layer.classList.add('scrubbing');
        move(event);
    });
    timeline.addEventListener('pointermove', move);
    timeline.addEventListener('pointerup', event => {
        if (event.pointerId !== dragId) return;
        move(event);
        finish(true);
    });
    timeline.addEventListener('pointercancel', () => finish(false));
    timeline.addEventListener('lostpointercapture', () => finish(false));
    timeline.addEventListener('input', () => {
        if (dragId === null && !controlsLocked) player.seek(timeline.valueAsNumber);
    });
    // Android WebView can drop the compatibility click immediately after a
    // cancelled swipe. Accept a stationary, single-finger tap at touchend and
    // suppress its synthetic click. Keyboard and mouse still use click.
    let pressed = null;
    layer.addEventListener('touchstart', event => {
        const button = event.target.closest('button');
        const touch = event.touches[0];
        pressed = button && event.touches.length === 1
            ? {button, id:touch.identifier, x:touch.clientX, y:touch.clientY} : null;
        if (pressed) clearTimeout(timer);
    }, {passive:true});
    layer.addEventListener('touchmove', event => {
        const point = event.touches[0];
        if (pressed && (event.touches.length !== 1 || Math.hypot(point.clientX - pressed.x, point.clientY - pressed.y) >= 12)) {
            pressed = null;
            reveal();
        }
    }, {passive:true});
    layer.addEventListener('touchcancel', () => { pressed = null; reveal(); });
    layer.addEventListener('touchend', event => {
        const start = pressed;
        pressed = null;
        if (!start || event.touches.length || event.changedTouches[0]?.identifier !== start.id || !event.cancelable) return;
        event.preventDefault();
        start.button.click();
    }, {passive:false});
    layer.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const name = button.dataset.action;
        if (name === 'lock') { toggleControlsLock(); return; }
        if (controlsLocked) return;
        reveal();
        if (name === 'play') player.toggle();
        else if (name === 'back') player.fullScreen.cancel();
        else if (name === 'fullscreen') player.fullScreen.toggle();
        else if (name === 'next') playNextEpisode();
        else player.openPanel(name);
    });
    const preventMenu = event => { event.preventDefault(); event.stopImmediatePropagation(); };
    root.addEventListener('contextmenu', preventMenu, true);
    root.addEventListener('player-lock-change', () => { finish(false); refreshLayout(); });
    root.addEventListener('player-source-change', () => {
        finish(false);
        refreshLayout();
        center.hidden = true;
    });
    for (const event of ['fullscreen', 'fullscreen_cancel', 'webfullscreen', 'webfullscreen_cancel']) {
        player.on(event, refreshLayout);
    }
    for (const event of ['play', 'pause', 'ended', 'loadeddata']) player.on(event, refreshPlay);
    for (const event of ['timeupdate', 'progress', 'durationchange', 'emptied']) video.addEventListener(event, refreshTime);
    video.addEventListener('ratechange', refreshSpeed);
    const cancel = () => finish(false);
    window.addEventListener('blur', cancel);
    player.on('destroy', () => {
        clearTimeout(timer);
        window.removeEventListener('blur', cancel);
        root.removeEventListener('contextmenu', preventMenu, true);
    });
    refreshLayout();
    refreshSpeed();
    refreshTime();
    refreshPlay();
}
