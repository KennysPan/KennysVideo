// Only a visible, playing video should hold the browser's screen wake lock.
(() => {
    if (!navigator.wakeLock?.request) return;
    let activeVideo;
    let lock;
    let pending = false;
    const shouldHold = () => !document.hidden && activeVideo && !activeVideo.paused && !activeVideo.ended;

    async function sync() {
        if (!shouldHold()) {
            const previous = lock;
            lock = null;
            if (previous) await previous.release().catch(() => {});
            return;
        }
        if (pending || lock) return;
        pending = true;
        try {
            const acquired = await navigator.wakeLock.request('screen');
            if (!shouldHold()) {
                await acquired.release();
                return;
            }
            lock = acquired;
            acquired.addEventListener('release', () => {
                if (lock === acquired) lock = null;
            }, {once:true});
        } catch { /* Battery saver or a browser policy may deny the request. */ }
        finally { pending = false; }
    }

    document.addEventListener('playing', event => {
        if (event.target.tagName !== 'VIDEO') return;
        activeVideo = event.target;
        sync();
    }, true);
    for (const name of ['pause', 'ended', 'emptied']) {
        document.addEventListener(name, event => {
            if (event.target === activeVideo) sync();
        }, true);
    }
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', () => { activeVideo = null; sync(); });
})();
