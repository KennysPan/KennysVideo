// One player per page. Changing the source keeps fullscreen, controls and speed intact.
let playerPageStarted = false;
function startPlayerPage() {
    if (playerPageStarted || !isPasswordVerified()) return;
    playerPageStarted = true;
    initializePageContent();
}

document.addEventListener('DOMContentLoaded', startPlayerPage);
document.addEventListener('passwordVerified', startPlayerPage);

function readStoredArray(value) {
    try {
        const result = JSON.parse(value);
        return Array.isArray(result) ? result : [];
    } catch { return []; }
}

async function initializePageContent() {
    const url = new URL(window.location.href);
    const params = url.searchParams;
    // Older history entries sometimes contain a second player URL.
    if (params.get('url')?.includes('player.html?')) {
        const nested = new URLSearchParams(params.get('url').split(/player\.html\?/).pop());
        if (nested.get('url')) {
            params.set('url', nested.get('url'));
            for (const key of ['position', 'index', 'title', 'source', 'source_code']) {
                if (!params.has(key) && nested.has(key)) params.set(key, nested.get(key));
            }
            history.replaceState(history.state, '', url);
        }
    }
    currentVideoUrl = params.get('url') || '';
    currentVideoTitle = params.get('title') || localStorage.getItem('currentVideoTitle') || '未知视频';
    currentEpisodes = readStoredArray(params.get('episodes') || localStorage.getItem('currentEpisodes'));
    currentEpisodeNames = readStoredArray(localStorage.getItem('currentEpisodeNames'));
    const index = Number(params.get('index'));
    currentEpisodeIndex = Number.isInteger(index) && index >= 0 && index < currentEpisodes.length ? index : 0;
    // A direct link must never continue into a different show's cached list.
    if (currentEpisodes[currentEpisodeIndex] !== currentVideoUrl) {
        const matched = currentEpisodes.indexOf(currentVideoUrl);
        if (matched >= 0) currentEpisodeIndex = matched;
        else {
            currentEpisodes = currentVideoUrl ? [currentVideoUrl] : [];
            currentEpisodeNames = [];
            currentEpisodeIndex = 0;
        }
    }
    episodesReversed = localStorage.getItem('episodesReversed') === 'true';
    adFilteringEnabled = localStorage.getItem(PLAYER_CONFIG.adFilteringStorage) !== 'false';
    autoplayEnabled = localStorage.getItem('autoplayEnabled') !== 'false';
    const autoplay = document.getElementById('autoplayToggle');
    autoplay.checked = autoplayEnabled;
    autoplay.addEventListener('change', () => {
        autoplayEnabled = autoplay.checked;
        localStorage.setItem('autoplayEnabled', String(autoplayEnabled));
    });

    document.body.classList.toggle('standalone-video', currentEpisodes.length === 1);
    const episodeName = String(currentEpisodeNames[0] || '').trim();
    document.getElementById('singleVideoTitle').textContent =
        episodeName && episodeName !== currentVideoTitle ? episodeName : '正片';
    document.getElementById('singleVideoSource').textContent = params.get('source') || '';
    document.title = currentVideoTitle + ' - KennysVideo';
    document.getElementById('videoTitle').textContent = currentVideoTitle;
    updateEpisodeInfo();
    renderEpisodes();
    updateButtonStates();
    updateOrderButton();
    if (!currentVideoUrl) {
        showError('无效的视频链接');
        return;
    }

    const notice = document.getElementById('playerAdNotice');
    await new Promise(resolve => {
        notice.addEventListener('close', resolve, {once: true});
        notice.showModal();
    });
    window.resetPlayerPageTop?.();
    document.addEventListener('keydown', handleKeyboardShortcuts);
    window.addEventListener('pagehide', saveCurrentProgress);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) saveCurrentProgress();
    });
    document.getElementById('retryPlayback').addEventListener('click', () => {
        saveCurrentProgress();
        initPlayer(currentVideoUrl);
    });
    initPlayer(currentVideoUrl);
}

function playEpisode(index) {
    if (!Number.isInteger(index) || !currentEpisodes[index]) return;
    if (index === currentEpisodeIndex && mediaReady && !videoHasEnded && !dp.video.error) return;
    saveCurrentProgress();
    currentEpisodeIndex = index;
    currentVideoUrl = currentEpisodes[index];
    const url = new URL(window.location.href);
    url.searchParams.set('index', index);
    url.searchParams.set('url', currentVideoUrl);
    url.searchParams.delete('position');
    history.replaceState(history.state, '', url);
    initPlayer(currentVideoUrl);
    updateEpisodeInfo();
    updateButtonStates();
    renderEpisodes();
}

function playPreviousEpisode() { playEpisode(currentEpisodeIndex - 1); }
function playNextEpisode() { playEpisode(currentEpisodeIndex + 1); }

function copyLinks() {
    const urlParams = new URLSearchParams(window.location.search);
    const linkUrl = urlParams.get('url') || '';
    if (linkUrl !== '') {
        navigator.clipboard.writeText(linkUrl)
            .then(() => { if(typeof showToast === 'function') showToast('播放链接已复制', 'success'); })
            .catch(err => { if(typeof showToast === 'function') showToast('复制失败，请检查浏览器权限', 'error'); });
    }
}

function toggleEpisodeOrder() {
    episodesReversed = !episodesReversed;
    localStorage.setItem('episodesReversed', episodesReversed);
    if(typeof renderEpisodes === 'function') renderEpisodes();
    if(typeof updateOrderButton === 'function') updateOrderButton();
}
