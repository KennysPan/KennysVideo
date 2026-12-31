// DPlayer Handler Logic

function setupPlayerBrandPlaceholder(player) {
    const brand = document.createElement('div');
    brand.className = 'player-brand-placeholder';
    brand.setAttribute('aria-hidden', 'true');
    brand.innerHTML = '<img src="image/kennys-logo.png" alt=""><div><strong>KennysVideo</strong><small>自由观影，畅享精彩</small></div>';
    player.container.appendChild(brand);
    const hide = () => { brand.hidden = true; };
    player.on('loadeddata', hide);
    player.on('playing', hide);
    if (player.video.readyState >= 2) hide();
    return brand;
}

// Keep one video element across episodes. The generation protects against
// delayed source resolution and HLS callbacks from a previous selection.
let playbackLoadGeneration = 0;
let loadingTimer;
let readyGeneration = 0;

function failPlayback(message) {
    clearTimeout(loadingTimer);
    dp?.pause();
    dp?.container.querySelector('.player-resume')?.remove();
    showError(message);
}

function attachHls(video) {
    const generation = playbackLoadGeneration;
    if (!Hls.isSupported()) {
        if (video.canPlayType('application/vnd.apple.mpegurl')) return;
        throw new Error('当前设备无法播放此视频格式，请切换视频源');
    }
    const hlsConfig = {
        debug: false,
        loader: adFilteringEnabled ? CustomHlsJsLoader : Hls.DefaultConfig.loader,
        enableWorker: true, lowLatencyMode: false, backBufferLength: 90,
        maxBufferLength: 30, maxMaxBufferLength: 60, maxBufferSize: 30 * 1000 * 1000,
        maxBufferHole: 0.5, fragLoadingMaxRetry: 2, fragLoadingMaxRetryTimeout: 8000,
        fragLoadingTimeOut: 15000, manifestLoadingTimeOut: 10000, levelLoadingTimeOut: 10000,
        fragLoadingRetryDelay: 1000, manifestLoadingMaxRetry: 1, manifestLoadingRetryDelay: 1000,
        levelLoadingMaxRetry: 2, levelLoadingRetryDelay: 1000, startLevel: -1,
        // Keep bandwidth in reserve on slow links and require more headroom to upgrade.
        abrEwmaDefaultEstimate: 500000, abrBandWidthFactor: 0.8, abrBandWidthUpFactor: 0.6,
        abrMaxWithRealBitrate: true, stretchShortVideoTrack: true, appendErrorMaxRetry: 5,
        liveSyncDurationCount: 3, liveDurationInfinity: false
    };
    const hls = currentHls = new Hls(hlsConfig);
    const notifyQuality = () => {
        if (generation === playbackLoadGeneration && hls === currentHls) {
            video.dispatchEvent(new Event('player-quality-change'));
        }
    };
    hls.on(Hls.Events.MANIFEST_PARSED, notifyQuality);
    hls.on(Hls.Events.LEVELS_UPDATED, notifyQuality);
    hls.on(Hls.Events.LEVEL_SWITCHED, notifyQuality);
    let recoveredMedia = false;
    let recoveredNetwork = false;
    hls.on(Hls.Events.ERROR, (_, error) => {
        if (!error.fatal || generation !== playbackLoadGeneration || hls !== currentHls) return;
        if (error.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMedia) {
            recoveredMedia = true;
            hls.recoverMediaError();
        } else if (error.type === Hls.ErrorTypes.NETWORK_ERROR && !recoveredNetwork && mediaReady) {
            recoveredNetwork = true;
            hls.startLoad(video.currentTime);
        } else {
            failPlayback(error.type === Hls.ErrorTypes.NETWORK_ERROR
                ? '视频源连接失败，请检查网络或切换视频源'
                : '视频解码失败，请重试或切换视频源');
        }
    });
    hls.loadSource(video.src);
    hls.attachMedia(video);
}

function createPlayer(source) {
    const theme = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim();
    const player = dp = new DPlayer({
        container: document.getElementById('player'),
        autoplay: false, theme: theme || '#38bdf8', preload: 'auto', loop: false, lang: 'zh-cn',
        hotkey: false, mutex: true, volume: 0.7, screenshot: true,
        airplay: true, chromecast: true, playbackSpeed: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3],
        contextmenu: [
            {text: '关于 KennysVideo', link: 'https://github.com/KennysPan/KennysVideo'},
            {text: '问题反馈', click: () => openBugReport()}
        ],
        video: {...source, customType: {hls: attachHls}}
    });
    const video = player.video;
    video.playsInline = true;
    const brand = setupPlayerBrandPlaceholder(player);
    player.container.append(document.getElementById('loading'), document.getElementById('error'));
    const loaded = () => {
        if (readyGeneration !== playbackLoadGeneration || video.readyState < 2) return;
        clearTimeout(loadingTimer);
        brand.hidden = true;
        document.getElementById('loading').style.display = 'none';
        document.getElementById('error').style.display = 'none';
    };
    let lastSave = 0;
    player.on('loadedmetadata', () => {
        if (readyGeneration !== playbackLoadGeneration || video.readyState < 1) return;
        if (mediaReady) return;
        mediaReady = true;
        lastSave = Date.now();
        const position = readSavedPosition(video.duration);
        if (position > 0) {
            video.currentTime = position;
            showPositionRestoreHint(player, position);
        }
        saveCurrentProgress();
    });
    player.on('loadeddata', loaded);
    player.on('playing', () => {
        videoHasEnded = false;
        loaded();
    });
    player.on('pause', saveCurrentProgress);
    player.on('seeked', () => {
        if (video.paused && !video.ended) saveCurrentProgress();
    });
    player.on('timeupdate', () => {
        if (!mediaReady || video.paused || Date.now() - lastSave < 5000) return;
        lastSave = Date.now();
        saveCurrentProgress();
    });
    const updateVideoSize = () => {
        if (currentEpisodes.length === 1 && video.videoWidth && video.videoHeight) {
            document.getElementById('singleVideoSize').textContent = video.videoWidth + ' × ' + video.videoHeight;
        }
    };
    video.addEventListener('loadedmetadata', updateVideoSize);
    video.addEventListener('resize', updateVideoSize);
    player.on('ended', () => {
        if (!mediaReady || videoHasEnded || player.setting.loop || video.loop || !video.ended) return;
        videoHasEnded = true;
        saveCurrentProgress();
        if (autoplayEnabled && currentEpisodeIndex + 1 < currentEpisodes.length) playNextEpisode();
        else player.controller.show();
    });
    player.on('error', () => {
        if (readyGeneration === playbackLoadGeneration && !currentHls && video.error) {
            failPlayback('视频无法播放，请重试或切换视频源');
        }
    });
    player.on('destroy', () => {
        clearTimeout(loadingTimer);
        ++playbackLoadGeneration;
        currentHls?.destroy();
        currentHls = null;
    });

    setupPlayerFullscreen(player);
    setupPlayerControls(player);
    setupLongPressSpeedControl();
    setupPlayerInteractions(player);
}

async function initPlayer(videoUrl) {
    if (!videoUrl) return;
    const generation = ++playbackLoadGeneration;
    mediaReady = false;
    videoHasEnded = false;
    clearTimeout(loadingTimer);
    if (dp) {
        dp.container.dispatchEvent(new Event('player-source-change'));
        dp.pause();
        currentHls?.destroy();
        currentHls = null;
        dp.video.removeAttribute('src');
        dp.video.load();
        dp.bar.set('played', 0, 'width');
        dp.bar.set('loaded', 0, 'width');
        dp.container.querySelector('.player-brand-placeholder').hidden = false;
        dp.container.querySelector('.dplayer-notice')?.classList.remove('dplayer-notice-show');
    }
    document.getElementById('error').style.display = 'none';
    const loading = document.getElementById('loading');
    const message = document.getElementById('loadingMessage');
    message.textContent = '';
    loading.style.display = 'flex';
    loadingTimer = setTimeout(() => {
        message.textContent = '加载较慢，可尝试其他视频源';
    }, 10000);

    try {
        const url = await resolvePlaybackSource(videoUrl);
        if (generation !== playbackLoadGeneration) return;
        const source = {url, type: /\.mp4(?:[?#]|$)/i.test(url) ? 'normal' : 'hls'};
        readyGeneration = generation;
        if (dp) dp.switchVideo(source);
        else createPlayer(source);
        // Selecting a video starts it even if automatic next-episode playback is off.
        dp.play();
    } catch (error) {
        if (generation !== playbackLoadGeneration) return;
        failPlayback(error.message || '视频地址加载失败，请切换视频源');
    }
}

class CustomHlsJsLoader extends Hls.DefaultConfig.loader {
    constructor(config) {
        super(config);
        const load = this.load.bind(this);
        this.load = function(context, config, callbacks) {
            if (context.type === 'manifest' || context.type === 'level') {
                const onSuccess = callbacks.onSuccess;
                callbacks.onSuccess = function(response, stats, context) {
                    if (response.data && typeof response.data === 'string') {
                        response.data = filterAdsFromM3U8(response.data, true);
                    }
                    return onSuccess(response, stats, context);
                };
            }
            load(context, config, callbacks);
        };
    }
}

function filterAdsFromM3U8(m3u8Content, strictMode = false) {
    if (!m3u8Content) return '';
    const lines = m3u8Content.split('\n');
    const filteredLines = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.includes('#EXT-X-DISCONTINUITY')) {
            filteredLines.push(line);
        }
    }
    return filteredLines.join('\n');
}
