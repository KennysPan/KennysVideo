// Alt + arrows navigate episodes. Playback keys are handled on the player itself.
function handleKeyboardShortcuts(e) {
    if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented || controlsLocked ||
        e.target?.closest?.('input,textarea,select,[contenteditable="true"]') || document.querySelector('dialog[open]')) return;
    const direction = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (direction && currentEpisodes[currentEpisodeIndex + direction]) {
        e.preventDefault();
        playEpisode(currentEpisodeIndex + direction);
        dp?.showFeedback?.(episodeLabel(currentEpisodeIndex));
    }
}

function progressKey() {
    return 'videoProgress_' + encodeURIComponent(currentVideoUrl);
}

function readSavedPosition(duration) {
    if (!Number.isFinite(duration)) return 0;
    const valid = position => Number.isFinite(position) && position > 0 && position < duration - 2;
    const url = new URL(location.href);
    const explicit = Number(url.searchParams.get('position'));
    // Consume a history link once so reload and retry use the latest local progress.
    if (url.searchParams.has('position')) {
        url.searchParams.delete('position');
        history.replaceState(history.state, '', url);
    }
    if (valid(explicit)) return explicit;
    try {
        const saved = localStorage.getItem(progressKey()) || localStorage.getItem('videoProgress_' + currentVideoUrl);
        const position = JSON.parse(saved)?.position;
        if (position >= 5 && valid(position)) return position;
    } catch { /* A malformed legacy entry must not prevent playback. */ }
    return 0;
}

function saveCurrentProgress() {
    if (!dp?.video || !mediaReady || !currentVideoUrl) return;
    const {duration, currentTime, ended} = dp.video;
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(currentTime)) return;
    const position = videoHasEnded || ended || currentTime >= duration - 2 ? 0 : currentTime;
    const timestamp = Date.now();
    try {
        if (position > 0) {
            localStorage.setItem(progressKey(), JSON.stringify({position, duration, timestamp}));
        } else {
            localStorage.removeItem(progressKey());
            localStorage.removeItem('videoProgress_' + currentVideoUrl);
        }
        const params = new URLSearchParams(location.search);
        const sourceName = params.get('source') || '';
        const sourceCode = params.get('source_code') || '';
        const link = new URLSearchParams({
            url: currentVideoUrl, title: currentVideoTitle, source: sourceName,
            source_code: sourceCode, index: currentEpisodeIndex
        });
        const item = {
            title: currentVideoTitle, url: 'player.html?' + link, directVideoUrl: currentVideoUrl,
            episodeIndex: currentEpisodeIndex, episodes: currentEpisodes, episodeNames: currentEpisodeNames,
            playbackPosition: position, duration, timestamp, sourceName, sourceCode
        };
        const entries = readStoredArray(localStorage.getItem('viewingHistory'));
        const recent = entries.filter(entry => entry && entry.title !== currentVideoTitle).slice(0, 49);
        localStorage.setItem('viewingHistory', JSON.stringify([item, ...recent]));
    } catch (error) { console.warn('保存观看记录失败', error); }
}

function setupLongPressSpeedControl() {
    if (!dp || !dp.video) return;
    const player = dp;
    const video = player.video;
    const playerElement = document.getElementById('player');
    if (!playerElement) return;
    const surface = playerElement.querySelector?.('.dplayer-video-wrap');
    let longPressTimer = null;
    let originalPlaybackRate = 1.0;
    let isLongPress = false;
    let touchOrigin = null;
    const locked = () => document.getElementById('playerContainer')?.classList.contains('controls-locked');
    const cancelLongPress = () => {
        if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
        if (isLongPress) {
            video.playbackRate = originalPlaybackRate;
            isLongPress = false;
            player.touchControls?.setBoost(false);
        }
        touchOrigin = null;
    };
    playerElement.addEventListener('player-gesture-start', cancelLongPress);

    const start = e => {
        cancelLongPress();
        if (video.paused || video.ended || locked() || e.touches.length !== 1) return;
        if (surface && !surface.contains(e.target)) return;
        if (e.target?.closest('button,a,input,select,textarea,dialog,.dplayer-controller')) return;
        const touch = e.touches[0];
        touchOrigin = {id:touch.identifier, x:touch.clientX, y:touch.clientY};
        longPressTimer = setTimeout(() => {
            longPressTimer = null;
            if (!touchOrigin || video.paused || locked()) { cancelLongPress(); return; }
            originalPlaybackRate = video.playbackRate;
            isLongPress = true;
            video.playbackRate = 3;
            if (player.touchControls) player.touchControls.setBoost(true);
            else player.showFeedback?.('3 倍速');
        }, 500);
    };
    const move = e => {
        if (!touchOrigin) return;
        const touch = [...e.touches].find(item => item.identifier === touchOrigin.id);
        if (locked() || e.touches.length !== 1 || !touch || Math.hypot(touch.clientX - touchOrigin.x, touch.clientY - touchOrigin.y) >= 12) cancelLongPress();
        else if (isLongPress) e.preventDefault();
    };
    // Capture on the ancestor before the sliding surface stops propagation.
    const end = event => {
        if (isLongPress && event.cancelable) event.preventDefault();
        cancelLongPress();
    };
    for (const [type, listener] of [['touchstart',start],['touchmove',move],['touchend',end],['touchcancel',end]]) {
        playerElement.addEventListener(type, listener, {capture:true, passive:type === 'touchstart'});
    }
    video.addEventListener('pause', cancelLongPress);
    video.addEventListener('emptied', cancelLongPress);
    window.addEventListener('blur', cancelLongPress);
    const visibility = () => { if (document.hidden) cancelLongPress(); };
    document.addEventListener('visibilitychange', visibility);
    player.on('destroy', () => {
        cancelLongPress();
        for (const [type, listener] of [['touchstart',start],['touchmove',move],['touchend',end],['touchcancel',end]]) playerElement.removeEventListener(type, listener, true);
        playerElement.removeEventListener('player-gesture-start', cancelLongPress);
        video.removeEventListener('pause', cancelLongPress);
        video.removeEventListener('emptied', cancelLongPress);
        window.removeEventListener('blur', cancelLongPress);
        document.removeEventListener('visibilitychange', visibility);
    });
}

let controlsLocked = false;
function toggleControlsLock() {
    controlsLocked = !controlsLocked;
    const container = document.getElementById('playerContainer');
    container.classList.toggle('controls-locked', controlsLocked);
    const label = controlsLocked ? '解锁控制' : '锁定控制';
    for (const id of ['lockToggle', 'mobileLockToggle']) {
        const button = document.getElementById(id);
        if (!button) continue;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-pressed', String(controlsLocked));
        button.classList.toggle('active', controlsLocked);
        const path = button.querySelector('svg path');
        if (path) path.setAttribute('d', (controlsLocked ? 'M8 10V7a4 4 0 0 1 8 0v3' : 'M8 10V7a4 4 0 0 1 8 0') +
            ' M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M12 14v3');
    }
    const text = document.getElementById('mobileLockText');
    if (text) text.textContent = controlsLocked ? '解锁' : '锁定';
    dp?.container.dispatchEvent(new Event('player-lock-change'));
}
