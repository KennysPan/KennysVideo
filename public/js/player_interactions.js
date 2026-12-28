// Gesture recognition is scoped to the video surface, never the timeline or buttons.
function setupPlayerInteractions(player) {
    const android = window.KENNYS_PLATFORM === 'android';
    const invoke = window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
    const root = player.container;
    const surface = root.querySelector('.dplayer-video-wrap');
    const video = player.video;
    const locked = () => !!document.querySelector('#playerContainer.controls-locked');
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const feedback = document.createElement('div');
    feedback.className = 'player-input-feedback';
    feedback.hidden = true;
    feedback.setAttribute('role', 'status');
    const label = document.createElement('span');
    const meter = document.createElement('span');
    meter.className = 'player-feedback-meter';
    feedback.append(label, meter);
    root.append(feedback);
    let hideTimer, destroyed = false;
    function show(message, fraction) {
        if (destroyed) return;
        clearTimeout(hideTimer);
        label.textContent = message;
        meter.hidden = !Number.isFinite(fraction);
        if (!meter.hidden) meter.style.setProperty('--fraction', clamp(fraction, 0, 1));
        feedback.hidden = false;
        hideTimer = setTimeout(() => { feedback.hidden = true; }, 1000);
    }
    player.showFeedback = show;
    function seekable() { return Number.isFinite(video.duration) && video.duration > 0; }
    function seekTo(time, origin, preview = false) {
        if (!seekable()) { show('当前视频暂不支持快进快退'); return null; }
        const target = clamp(time, 0, Math.max(0, video.duration - 0.1));
        const delta = Math.round(target - origin);
        const clock = typeof formatTime === 'function' ? formatTime : value => Math.floor(value) + ' 秒';
        show((delta >= 0 ? '快进 ' : '后退 ') + Math.abs(delta) + ' 秒 · ' +
            clock(target) + ' / ' + clock(video.duration), target / video.duration);
        if (!preview) player.seek(target);
        return target;
    }
    const ignored = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"]';
    function keydown(event) {
        if (android || locked() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
            event.shiftKey || event.isComposing || event.target?.closest?.(ignored) || document.querySelector('dialog[open]')) return;
        const key = event.key.toLowerCase();
        if (!['arrowleft','arrowright','arrowup','arrowdown',' ','k','j','l','f','m'].includes(key)) return;
        if (key === ' ' && event.target?.closest('button,a,[role="button"]')) return;
        event.preventDefault();
        if ([' ', 'k', 'm', 'f'].includes(key) && event.repeat) return;
        if (key === ' ' || key === 'k') { player.toggle(); return; }
        if (key === 'f') { player.fullScreen.toggle(); return; }
        if (key === 'm') {
            video.muted = !video.muted;
            player.switchVolumeIcon?.();
            show(video.muted ? '已静音' : '已取消静音');
            return;
        }
        const delta = {arrowright: 5, arrowleft: -5, j: -10, l: 10}[key];
        if (delta) {
            seekTo(video.currentTime + delta, video.currentTime);
        } else {
            const value = clamp((video.muted ? 0 : video.volume) + (key === 'arrowup' ? 0.05 : -0.05), 0, 1);
            player.volume(value, true, true);
            show('音量 ' + Math.round(value * 100) + '%', value);
        }
    }
    document.addEventListener('keydown', keydown);

    let gesture = null, suppressClickUntil = 0, controlGeneration = 0;
    let tapTimer, firstTap;
    let webBrightness = 0.7;
    // Serialize reads with writes so rapid swipes start at the preceding final
    // value. Collapse pending moves instead of flooding the Android bridge.
    let controlsQueue = Promise.resolve();
    function verticalHint(state, value) {
        if (state.cancelled || state.generation !== controlGeneration || (gesture && gesture !== state)) return;
        show((state.kind === 'brightness' ? '亮度 ' : '音量 ') + Math.round(value * 100) + '%', value);
    }
    function adjust(state) {
        if (state.pending) return;
        state.pending = true;
        controlsQueue = controlsQueue.then(async () => {
            if (destroyed || state.cancelled || state.generation !== controlGeneration) return;
            if (!state.settings) {
                state.settings = invoke ? await invoke('get_player_controls') : {brightness:webBrightness, volume_fixed:true};
                if (state.settings.volume_fixed) state.settings.volume = video.muted ? 0 : video.volume;
            }
            if (destroyed || state.cancelled || state.generation !== controlGeneration) return;
            const control = state.kind;
            const value = clamp(state.settings[control] + state.delta, control === 'brightness' ? 0.02 : 0, 1);
            state.pending = false;
            verticalHint(state, value);
            if (control === 'volume' && state.settings.volume_fixed) {
                player.volume(value, true, true);
            } else if (invoke) {
                if (control === 'volume' && (video.muted || video.volume !== 1)) player.volume(1, true, true);
                const result = await invoke('set_player_control', {control, value});
                if (!state.pending && Number.isFinite(result?.value)) verticalHint(state, result.value);
            } else {
                // A browser can change only the video image, not system brightness.
                webBrightness = value;
                video.style.filter = 'brightness(' + (value / 0.7) + ')';
            }
        }).catch(() => {
            state.pending = false;
            if (!destroyed && !state.cancelled && state.generation === controlGeneration) show('调节失败，请稍后重试');
        });
    }
    if (android && invoke) {
        controlsQueue = invoke('get_player_controls').then(settings => {
            if (!settings.volume_fixed && !destroyed) player.volume(1, true, true);
        }).catch(() => {});
    }
    function cancelTap() {
        clearTimeout(tapTimer);
        firstTap = null;
    }
    function cancelGesture() {
        controlGeneration++;
        if (gesture) gesture.cancelled = true;
        gesture = null;
        cancelTap();
        root.dispatchEvent(new Event('player-gesture-start'));
        feedback.hidden = true;
    }
    function tap(state) {
        const ui = player.touchControls;
        if (!ui) return;
        if (locked()) { ui.reveal(); return; }
        const ratio = (state.x - state.rect.left) / Math.max(1, state.rect.width);
        const zone = ratio < 0.35 ? -1 : ratio > 0.65 ? 1 : 0;
        if (firstTap && firstTap.zone === zone && Math.hypot(firstTap.x - state.x, firstTap.y - state.y) < 64) {
            cancelTap();
            if (zone === 0) player.toggle();
            else seekTo(video.currentTime + zone * 10, video.currentTime);
            return;
        }
        cancelTap();
        firstTap = {x:state.x, y:state.y, zone};
        tapTimer = setTimeout(() => { firstTap = null; ui.toggle(); }, 260);
    }
    const interactive = target => target?.closest('button,a,input,select,textarea,.dplayer-controller,.dplayer-setting,.dplayer-contextmenu,.dplayer-bar-wrap');
    const start = event => {
        if (event.touches.length !== 1 || interactive(event.target)) { cancelGesture(); return; }
        const touch = event.touches[0], rect = surface.getBoundingClientRect();
        gesture = {generation:controlGeneration, id:touch.identifier, x:touch.clientX, y:touch.clientY, rect, startTime:video.currentTime,
            started:Date.now(), side:touch.clientX < rect.left + rect.width / 2 ? 'brightness' : 'volume', kind:null};
    };
    function updateGesture(state, touch) {
        if (touch.clientX === state.lastX && touch.clientY === state.lastY) return;
        state.lastX = touch.clientX;
        state.lastY = touch.clientY;
        const dx = touch.clientX - state.x, dy = touch.clientY - state.y;
        if (!state.kind) {
            if (Math.hypot(dx, dy) < 12) return;
            state.moved = true;
            cancelTap();
            if (locked()) return;
            if (Math.abs(dx) > Math.abs(dy) * 1.15) state.kind = 'seek';
            else if (Math.abs(dy) > Math.abs(dx) * 1.15) state.kind = state.side;
            else return;
            root.dispatchEvent(new Event('player-gesture-start'));
        }
        if (state.kind === 'seek') {
            state.target = seekTo(state.startTime + dx / Math.max(1, state.rect.width) * 120, state.startTime, true);
        } else {
            state.delta = -dy / Math.max(1, state.rect.height) * 1.2;
            adjust(state);
        }
    }
    const move = event => {
        const state = gesture;
        if (!state) return;
        const touch = event.touches[0];
        if (event.touches.length !== 1 || touch.identifier !== state.id) { cancelGesture(); return; }
        updateGesture(state, touch);
        if (!state.kind) return;
        if (event.cancelable) event.preventDefault();
        event.stopImmediatePropagation();
    };
    const end = event => {
        const state = gesture;
        if (event.type === 'touchcancel') { cancelGesture(); return; }
        if (!state) return;
        // Android may coalesce or skip the last move. Commit the actual lift
        // position once, and never interpret a multi-finger release as a tap.
        const last = event.changedTouches?.[0];
        if (event.touches.length || (last && last.identifier !== state.id)) { cancelGesture(); return; }
        if (last && !locked()) updateGesture(state, last);
        gesture = null;
        const tapAllowed = !state.moved && !event.defaultPrevented && Date.now() - state.started < 500;
        if (state.kind || player.touchControls) {
            if (event.cancelable) event.preventDefault();
            event.stopImmediatePropagation();
            suppressClickUntil = Date.now() + 500;
        }
        if (!locked() && state.kind === 'seek' && Number.isFinite(state.target)) player.seek(state.target);
        else if (tapAllowed) tap(state);
    };
    const click = event => {
        if (interactive(event.target)) return;
        if (locked() || player.touchControls || Date.now() < suppressClickUntil) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (Date.now() >= suppressClickUntil) player.touchControls?.toggle();
        }
    };
    const doubleClick = event => {
        if (!android && !locked() && !interactive(event.target)) player.fullScreen.toggle();
    };
    const visibility = () => { if (document.hidden) cancelGesture(); };
    const listeners = [
        [root, 'player-lock-change', cancelGesture], [root, 'player-source-change', cancelGesture],
        [window, 'blur', cancelGesture], [document, 'visibilitychange', visibility],
        [surface, 'click', click], [surface, 'dblclick', doubleClick]
    ];
    if (surface && android) {
        surface.classList.add('player-touch-surface');
        listeners.push([surface, 'touchstart', start], [surface, 'touchmove', move],
            [surface, 'touchend', end], [surface, 'touchcancel', end]);
    }
    for (const [target, type, listener] of listeners) {
        target?.addEventListener(type, listener, {capture:target !== window, passive:type === 'touchstart'});
    }
    player.on('destroy', () => {
        destroyed = true;
        cancelGesture();
        clearTimeout(hideTimer);
        document.removeEventListener('keydown', keydown);
        for (const [target, type, listener] of listeners) target?.removeEventListener(type, listener, target !== window);
        feedback.remove();
        if (android && invoke) invoke('set_player_control', {control:'brightness', value:-1}).catch(() => {});
    });
}
