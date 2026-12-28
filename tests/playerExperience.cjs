// Full app + DPlayer + local HLS, no requests to providers or the feedback server.
// Reuses the same short local fixture as androidNativeSmoke.cjs.
// Generate a fixture, if needed, from the project root with:
// ffmpeg -f lavfi -i testsrc2=size=480x270:rate=24 -t 32 -c:v libx264 -g 48 -f hls -hls_time 2 -hls_list_size 0 dist-android/fixture.m3u8
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../public');
const out = path.resolve(__dirname, '../dist-android');
const fixture = path.join(out, 'fixture.m3u8');
const base = 'https://watch.test';
const episodes = Array.from({length:24}, (_, i) => base + '/fixture.m3u8?ep=' + i + '&q=a%2Fb');
const names = episodes.map((_, i) => '第 ' + (i + 1) + ' 集');
names[4] = '第 5 集 · 特别篇';
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.jpg':'image/jpeg',
    '.png':'image/png', '.svg':'image/svg+xml', '.m3u8':'application/vnd.apple.mpegurl', '.ts':'video/mp2t'};
const errors = [];
async function openPlayer(browser, android) {
    const page = await browser.newPage({
        viewport:android ? {width:390,height:844} : {width:1100,height:760},
        ...(android ? {hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36'} : {})
    });
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => { errors.push(error.message); console.error('Page error:', error.stack); });
    page.on('console', msg => { if (msg.type() === 'error') console.log('Console:', msg.text().slice(0, 140)); });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        const name = url.pathname.slice(1);
        const file = path.join(/^fixture(?:\d+\.ts|\.m3u8)$/.test(name) ? out : root, name);
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status:404, body:'Not found'});
        await route.fulfill({contentType:types[path.extname(file)] || 'text/plain', body:fs.readFileSync(file)});
    });
    await page.addInitScript(({episodes,names}) => {
        const controls = window.nativeControls = {volume:.5,brightness:.5,volume_fixed:false};
        window.fullscreenCalls = [];
        window.playerEvents = [];
        for (const name of ['touchstart','touchend','touchcancel','ratechange','click','close','blur','pause']) {
            document.addEventListener(name, event => {
                playerEvents.push([name,event.target.dataset?.action || event.target.className,event.touches?.length,document.querySelector('video')?.playbackRate]);
                if (playerEvents.length > 14) playerEvents.shift();
            }, true);
        }
        window.__TAURI_INTERNALS__ = {invoke:async (name,args) => {
            if (name === 'set_player_fullscreen') { fullscreenCalls.push(args.fullscreen); return; }
            if (name === 'get_player_controls') {
                await new Promise(r=>setTimeout(r,12));
                return {...controls};
            }
            if (name === 'set_player_control') {
                await new Promise(r=>setTimeout(r,12));
                controls[args.control] = args.value;
                return {value:args.value};
            }
        }};
        localStorage.setItem('currentEpisodes', JSON.stringify(episodes));
        localStorage.setItem('currentEpisodeNames', JSON.stringify(names));
        if (!sessionStorage.initialized) {
            sessionStorage.initialized = 'yes';
            localStorage.setItem('videoProgress_' + encodeURIComponent(episodes[0]), JSON.stringify({position:8}));
        }
    }, {episodes,names});
    const params = new URLSearchParams({title:'远方的来信',url:episodes[0],index:'0',source:'本地测试'});
    await page.goto(base + '/player.html?' + params);
    await page.locator('#playerAdNotice button').click();
    try {
        await page.waitForFunction(() => document.querySelector('video')?.currentTime >= 8 && !dp.video.paused);
    } catch (error) {
        console.log(await page.evaluate(() => ({error:document.getElementById('error-message').textContent,
            html:document.querySelector('#player').className,ready:dp?.video.readyState,time:dp?.video.currentTime})));
        throw error;
    }
    await page.locator('.player-resume button').click();
    await page.waitForFunction(() => dp.video.currentTime < 2);
    await page.evaluate(() => { dp.pause(); dp.video.currentTime = 6; window.firstVideo = dp.video; });
    await page.waitForFunction(() => !dp.video.seeking);
    return page;
}

async function mobile(page) {
    const shot = name => page.screenshot({path:path.join(out, 'player-preview-' + name + '.png')});
    for (const width of [320,360,390,430]) {
        await page.setViewportSize({width,height:844});
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'portrait overflow at ' + width);
        const bounds = await page.locator('#player').boundingBox();
        assert(Math.abs(bounds.height - width * 9 / 16) <= 1, JSON.stringify(bounds));
        if (width === 390 || width === 320) await shot('phone-' + width);
    }
    await page.locator('[data-action="fullscreen"]').tap();
    await page.waitForFunction(() => document.body.classList.contains('dplayer-custom-fullscreen-mode'));
    await page.setViewportSize({width:844,height:390});
    await page.evaluate(() => document.documentElement.style.setProperty('--android-cutout-left','32px'));
    const rail = await page.locator('.touch-timeline').boundingBox();
    assert(rail.x >= 51 && Math.abs(rail.x * 2 + rail.width - 844) < 1, JSON.stringify(rail));
    await shot('landscape');
    await page.locator('[data-action="speed"]').tap();
    await page.locator('.playback-speeds').getByText('1.5×', {exact:true}).tap();
    assert.equal(await page.evaluate(() => dp.video.playbackRate), 1.5);
    await page.waitForTimeout(1100);
    await page.evaluate(() => dp.play());
    await page.waitForFunction(() => !dp.video.paused);
    const client = await page.context().newCDPSession(page);
    const touch = (type,x,y) => client.send('Input.dispatchTouchEvent', {type,
        touchPoints:x === undefined ? [] : [{x,y,id:1}]});
    const drag = async (x,y,toX,toY,hold=false,abort=false) => {
        await touch('touchStart',x,y);
        if (hold) {
            await page.waitForFunction(() => dp.video.playbackRate === 3);
            assert(await page.locator('.touch-boost').isVisible());
        }
        await touch('touchMove',toX,toY);
        await touch(abort?'touchCancel':'touchEnd');
        assert.equal(await page.evaluate(() => dp.video.playbackRate),1.5,'unexpected rate after swipe');
    };
    await drag(172,204,172,142,true);
    await page.waitForFunction(() => nativeControls.brightness > .6);
    await drag(620,203,620,264,true);
    await page.waitForFunction(() => nativeControls.volume < .4);
    for (let i = 0; i < 5; i++) {
        await drag(170,196,170,233);
        await drag(170,233,170,196);
        await drag(645,196,645,159);
        await drag(645,159,645,196);
    }
    await page.waitForTimeout(200);
    const native = await page.evaluate(() => nativeControls);
    assert(Math.abs(native.volume - (.5 - 61/390*1.2)) < .02 && Math.abs(native.brightness - (.5 + 62/390*1.2)) < .02, JSON.stringify(native));
    await touch('touchStart',160,160);
    await page.waitForFunction(() => dp.video.playbackRate === 3);
    await touch('touchCancel');
    assert.equal(await page.evaluate(() => dp.video.playbackRate),1.5);
    await page.evaluate(() => { dp.pause(); dp.video.currentTime = 6; });
    await page.waitForFunction(() => !dp.video.seeking);
    await drag(350,142,410,142,false,true);
    assert.equal(await page.evaluate(() => dp.video.currentTime),6);
    await touch('touchStart',350,142);
    await touch('touchMove',410,142);
    assert.equal(await page.evaluate(() => dp.video.currentTime),6, 'swipe should preview without seeking');
    await touch('touchEnd');
    await page.waitForFunction(() => dp.video.currentTime > 14);
    await page.touchscreen.tap(172,155);
    await page.touchscreen.tap(172,155);
    await page.waitForFunction(() => dp.video.currentTime < 6);
    await page.touchscreen.tap(620,155);
    await page.touchscreen.tap(620,155);
    await page.waitForFunction(() => dp.video.currentTime > 14);
    await page.evaluate(() => dp.touchControls.reveal());
    const mid = rail.y + rail.height / 2;
    await touch('touchStart',rail.x + 0.2 * rail.width, mid);
    await touch('touchMove',rail.x + 0.6 * rail.width, mid);
    await touch('touchEnd');
    await page.waitForFunction(() => Math.abs(dp.video.currentTime / dp.video.duration - 0.6) < .02);
    const lockedTime = await page.evaluate(() => dp.video.currentTime);
    await page.locator('[data-action="lock"]').tap();
    await drag(350,142,410,142);
    assert.equal(await page.evaluate(() => dp.video.currentTime),lockedTime);
    assert(await page.evaluate(() => handleAndroidBack()));
    assert(await page.evaluate(() => !controlsLocked && dp.fullScreen.isFullScreen()));
    await page.locator('[data-action="display"]').tap();
    await page.getByText('裁剪铺满',{exact:true}).tap();
    assert.equal(await page.evaluate(() => dp.video.style.objectFit),'cover');
    await page.getByText('适应屏幕',{exact:true}).tap();
    await page.evaluate(() => handleAndroidBack());
    await page.locator('[data-action="episodes"]').tap();
    await shot('episodes');
    await page.locator('.playback-episodes button').nth(4).tap();
    await page.waitForFunction(() => currentEpisodeIndex === 4 && mediaReady && dp.video.currentTime > 0);
    assert(await page.evaluate(() => dp.video === firstVideo && dp.fullScreen.isFullScreen() && dp.video.playbackRate === 1.5 && dp.video.currentTime < 4));
    assert(await page.evaluate(() => JSON.parse(localStorage.viewingHistory)[0].episodeIndex === 4));
    assert.deepEqual(await page.evaluate(() => fullscreenCalls),[false,true]);
    console.log('PASS real HLS, mobile layout, fullscreen, hold → swipe, 20 consecutive swipes, double taps, timeline, lock, display and episodes.');
}

async function continuous(page) {
    await page.evaluate(() => {
        dp.pause();
        dp.video.currentTime = 10;
        window.focusedEpisode = document.getElementById('episode-4');
    });
    await page.waitForFunction(() => Math.abs(JSON.parse(localStorage.viewingHistory)[0].playbackPosition - 10) < .1);
    await page.evaluate(() => { dp.video.currentTime = dp.video.duration - .35; dp.play(); });
    await page.waitForFunction(() => currentEpisodeIndex === 5 && mediaReady && dp.video.currentTime > 0.1);
    assert(await page.evaluate(() => dp.video.playbackRate === 1.5 && dp.video === firstVideo && dp.fullScreen.isFullScreen()));
    assert(await page.evaluate(() => focusedEpisode === document.getElementById('episode-4') && document.getElementById('episode-5').classList.contains('episode-active')));
    assert(await page.evaluate(() => !localStorage.getItem('videoProgress_' + encodeURIComponent(currentEpisodes[4]))));
    await page.evaluate(() => {
        document.querySelector('#autoplayToggle').click();
        dp.video.currentTime = dp.video.duration - .35;
        dp.play();
    });
    await page.waitForFunction(() => videoHasEnded);
    assert.equal(await page.evaluate(() => currentEpisodeIndex), 5);
    await page.evaluate(() => {playEpisode(3);playEpisode(1);playEpisode(0);});
    await page.waitForFunction(() => currentEpisodeIndex === 0 && mediaReady && !dp.video.paused);
    assert(await page.evaluate(() => dp.video.currentTime > 5 && dp.video === firstVideo && dp.video.playbackRate === 1.5));
    await page.evaluate(() => { dp.pause(); window.handleAndroidBack(); });
    await page.waitForFunction(() => !dp.fullScreen.isFullScreen());
    await page.evaluate(() => {
        currentEpisodes[1] = location.origin + '/missing.mp4';
        playEpisode(1);
    });
    await page.waitForFunction(() => document.querySelector('#error').style.display === 'flex');
    await page.evaluate(() => { currentVideoUrl = currentEpisodes[2]; });
    await page.locator('#retryPlayback').tap();
    await page.waitForFunction(() => mediaReady && dp.video.currentTime > 0 && !dp.video.paused);
    assert(await page.locator('#error').isHidden());
    console.log('PASS end/next, no autoplay when disabled, rapid switching, per-episode resume and retry.');
}

async function webSingle(page) {
    await page.addInitScript(() => { window.addEventListener('DOMContentLoaded', () => { delete window.__TAURI_INTERNALS__; }); });
    const media = base + '/fixture.m3u8?standalone=true';
    const query = new URLSearchParams({url:media, title:'单片测试', source:'本地播放', position:'7'});
    await page.setViewportSize({width:360,height:760});
    await page.goto(base + '/player.html?' + query);
    await page.locator('#playerAdNotice button').click();
    await page.waitForFunction(() => mediaReady && dp.video.currentTime >= 7);
    assert(await page.evaluate(() => !window.__TAURI_INTERNALS__ && currentEpisodes.length === 1 &&
        !new URL(location.href).searchParams.has('position') && formatTime(3723) === '1:02:03'));
    for (const selector of ['.episode-nav','.episode-autoplay','.episode-order','.episode-list-container']) {
        assert(await page.locator(selector).isHidden(), 'standalone films hide ' + selector);
    }
    await page.locator('.player-resume button').click();
    await page.evaluate(() => dp.pause());
    await page.locator('[data-action="speed"]').tap();
    const panel = await page.locator('.playback-panel').boundingBox();
    assert(panel.x >= -1 && panel.x + panel.width <= 361 && panel.y > 0, JSON.stringify(panel));
    await page.locator('.playback-speeds').getByText('1.25×',{exact:true}).tap();
    assert.equal(await page.evaluate(() => dp.video.playbackRate),1.25);
    const box = await page.locator('#player').boundingBox();
    const client = await page.context().newCDPSession(page);
    for (const x of [80,280]) {
        const send = (type,y) => client.send('Input.dispatchTouchEvent', {type,touchPoints:y ? [{x,y,id:2}] : []});
        await send('touchStart',box.y + 62);
        await send('touchMove',box.y + 106);
        await send('touchEnd');
    }
    assert(await page.evaluate(() => dp.video.volume < .7 && dp.video.style.filter.includes('brightness') &&
        dp.video.playbackRate === 1.25 && !dp.video.muted && dp.video.paused));
    await page.screenshot({path:path.join(out,'player-preview-web-phone.png')});
    console.log('PASS web-only controls, single film, consumed resume link, portrait drawer and browser-only brightness and volume.');
}

async function mp4RoundTrip(page) {
    // A short, silent clip encoded from canvas keeps this test independent of providers.
    const bytes = await page.evaluate(async () => {
        const type = 'video/mp4;codecs=avc1.42001F';
        if (!MediaRecorder.isTypeSupported(type)) return null;
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(15);
        const recorder = new MediaRecorder(stream,{mimeType:type});
        const chunks = [];
        const complete = new Promise((resolve,reject) => {
            recorder.ondataavailable = event => chunks.push(event.data);
            recorder.onstop = resolve;
            recorder.onerror = reject;
        });
        recorder.start();
        for (let i=0; i<20; i++) {
            ctx.fillStyle = i%2 ? '#112537' : '#183d57';
            ctx.fillRect(0,0,320,180);
            ctx.fillStyle = '#53d7de';
            ctx.fillRect(i*12,60,56,56);
            await new Promise(resolve => setTimeout(resolve,68));
        }
        recorder.stop();
        await complete;
        stream.getTracks().forEach(track => track.stop());
        return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
    });
    if (!bytes) { console.log('SKIP MP4 fixture encoder not available in this browser'); return; }
    await page.route(base + '/clip.mp4*', route => route.fulfill({contentType:'video/mp4',body:Buffer.from(bytes)}));
    await page.evaluate(() => {
        document.querySelector('#autoplayToggle').checked = false;
        document.querySelector('#autoplayToggle').dispatchEvent(new Event('change'));
        currentEpisodes[2] = location.origin + '/clip.mp4?source=local';
        dp.speed(1.25);
        playEpisode(2);
    });
    await page.waitForFunction(() => mediaReady && dp.video.videoWidth === 320 && dp.video.currentTime > .05);
    assert(await page.evaluate(() => !currentHls && dp.video === firstVideo && dp.video.playbackRate === 1.25));
    await page.evaluate(() => playEpisode(1));
    await page.waitForFunction(() => currentHls && mediaReady && dp.video.currentTime > 0);
    assert(await page.evaluate(() => dp.video === firstVideo && dp.video.playbackRate === 1.25));
    console.log('PASS HLS → MP4 → HLS keeps player and manual speed.');
}

async function desktop(page) {
    await page.screenshot({path:path.join(out,'player-preview-desktop.png')});
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => dp.video.currentTime),11);
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => dp.video.currentTime),1);
    await page.keyboard.press('m');
    assert(await page.evaluate(() => dp.video.muted));
    await page.keyboard.press('f');
    await page.waitForFunction(() => dp.fullScreen.isFullScreen());
    await page.getByRole('button',{name:'选集',exact:true}).click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert(await page.evaluate(() => dp.fullScreen.isFullScreen()));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !dp.fullScreen.isFullScreen());
    await page.keyboard.press('Alt+ArrowRight');
    await page.waitForFunction(() => currentEpisodeIndex === 1 && mediaReady && dp.video.currentTime > 0);
    assert(await page.evaluate(() => dp.video === firstVideo && dp.video.muted));
    console.log('PASS desktop keyboard, panel, Escape hierarchy, next and mute preservation.');
}

(async () => {
    assert(fs.existsSync(fixture),'Missing HLS fixture. See generation command at top of test.');
    const browser = await chromium.launch({channel:'msedge', headless:true});
    let page;
    try {
        page = await openPlayer(browser,true);
        await mobile(page);
        await continuous(page);
        await webSingle(page);
        await page.close();
        page = await openPlayer(browser,false);
        await desktop(page);
        await mp4RoundTrip(page);
        assert.deepEqual(errors, []);
    } catch (error) {
        if (page && !page.isClosed()) {
            await page.screenshot({path:path.join(out,'player-preview-failure.png')});
            console.error(await page.evaluate(() => ({episode:currentEpisodeIndex,mediaReady,rate:dp?.video.playbackRate,
                time:dp?.video.currentTime,paused:dp?.video.paused,settings:nativeControls,events:playerEvents,locked:controlsLocked,panel:document.querySelector('dialog[open]')?.textContent,controls:document.querySelector('.touch-controls')?.className})));
        }
        throw error;
    } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
