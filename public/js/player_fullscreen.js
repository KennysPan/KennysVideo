// Use the desktop window for native fullscreen, not WebView-only fullscreen.
function setupPlayerFullscreen(player) {
    const invoke = window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
    const native = typeof invoke === 'function';
    let active = false;
    let pending = Promise.resolve();
    const android = window.KENNYS_PLATFORM === 'android';
    // DPlayer only installs its inactivity timer on desktop; enable it for
    // Android fullscreen as well. Touching the controller starts a new timer.
    const restartAutoHide = () => {
        if (android && active && !player.touchControls) player.controller.setAutoHide?.();
    };
    if (android) {
        player.container.addEventListener('click', restartAutoHide);
        player.on('play', restartAutoHide);
        player.on('destroy', () => player.container.removeEventListener('click', restartAutoHide));
    }

    function updateLayout(fullscreen) {
        active = fullscreen;
        document.body.classList.toggle('dplayer-custom-fullscreen-mode', fullscreen);
        if (native) player.container.classList.toggle('dplayer-fulled', fullscreen);
        requestAnimationFrame(() => {
            player.resize();
            player.controller.show();
            restartAutoHide();
        });
    }

    if (!native) {
        // DPlayer owns browser fullscreen. Do not issue a second request on the document.
        player.on('fullscreen', () => updateLayout(true));
        player.on('fullscreen_cancel', () => updateLayout(false));
        player.on('webfullscreen', () => updateLayout(true));
        player.on('webfullscreen_cancel', () => updateLayout(false));
        return;
    }

    function setFullscreen(fullscreen) {
        // Serialize quick clicks so native and player states cannot finish out of order.
        pending = pending.then(async () => {
            if (active === fullscreen) return;
            await invoke('set_player_fullscreen', { fullscreen });
            updateLayout(fullscreen);
            player.events.trigger(fullscreen ? 'fullscreen' : 'fullscreen_cancel');
        }).catch(error => {
            console.error('无法切换桌面全屏:', error);
            player.notice('无法切换全屏，请重试');
        });
        return pending;
    }

    player.fullScreen.isFullScreen = () => active;
    player.fullScreen.request = () => setFullscreen(true);
    player.fullScreen.cancel = () => setFullscreen(false);

    const onKeyDown = event => {
        if (event.key === 'Escape' && active && !document.querySelector('dialog[open]')) {
            event.preventDefault();
            setFullscreen(false);
        }
    };
    document.addEventListener('keydown', onKeyDown);
    const onAndroidBack = () => { if (active) setFullscreen(false); };
    document.addEventListener('kennysvideo-android-back', onAndroidBack);
    player.on('destroy', () => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('kennysvideo-android-back', onAndroidBack);
        // Only final teardown leaves the native window's fullscreen mode.
        document.body.classList.remove('dplayer-custom-fullscreen-mode');
        invoke('set_player_fullscreen', { fullscreen: false }).catch(console.error);
    });
}
