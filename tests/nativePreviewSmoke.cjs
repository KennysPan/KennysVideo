// Exercise the preview's embedded player with the same local fixture as the Android test.
// The player never requests a real video and the feedback dialog is closed without sending.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
    const root = path.resolve(__dirname, '..');
    const socket = net.createServer();
    await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
    const port = socket.address().port;
    await new Promise(resolve => socket.close(resolve));
    const exe = process.argv[2] ? path.resolve(process.argv[2]) :
        path.join(root, 'src-tauri/target/x86_64-pc-windows-msvc/release/app.exe');
    assert(fs.existsSync(path.join(root, 'dist-android/fixture.m3u8')), 'Generate the local fixture as in playerExperience.cjs');
    const instance = spawn(exe, [], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio`,
            WEBVIEW2_USER_DATA_FOLDER: path.join(root, 'src-tauri/target/qa-player-preview-profile')
        }
    });
    let log = '';
    instance.stdout.on('data', chunk => { log += chunk.toString(); });
    instance.stderr.on('data', chunk => { log += chunk.toString(); });
    let browser;
    try {
        let ready = false;
        const endpoint = `http://127.0.0.1:${port}`;
        for (let attempt = 0; attempt < 100; attempt++) {
            if (instance.exitCode !== null) throw Error(`Preview exited ${instance.exitCode}: ${log.slice(-1000)}`);
            try { if ((await fetch(endpoint + '/json/version')).ok) { ready = true; break; } } catch {}
            await new Promise(resolve => setTimeout(resolve, 300));
        }
        assert(ready, 'Preview WebView2 debugging endpoint unavailable');
        browser = await chromium.connectOverCDP(endpoint);
        let page;
        for (let attempt = 0; attempt < 50 && !page; attempt++) {
            page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
            if (!page) await new Promise(resolve => setTimeout(resolve, 150));
        }
        assert(page, 'Expected real Tauri document');
        page.setDefaultTimeout(10000);
        await page.waitForFunction(() => typeof openBugReport === 'function' && document.readyState === 'complete');
        if (await page.locator('#acceptDisclaimerBtn').isVisible()) {
            await page.locator('#acceptDisclaimerBtn').click();
            await page.locator('#sponsorshipDialog .sponsorship-close').click();
        }
        await page.locator('[data-page="settings"]').click();
        await page.locator('#page-settings').waitFor({ state: 'visible' });
        await page.getByRole('button', { name: '反馈 BUG', exact: true }).click();
        assert(await page.getByRole('button', { name: '发送报告', exact: true }).isEnabled());
        await page.locator('#bugReportDialog [data-dismiss]').click();
        assert.equal(await page.locator('[data-page="sources"]').count(), 0);
        const fixture = 'https://watch.test';
        await page.route(fixture + '/**', route => {
            const name = new URL(route.request().url()).pathname.slice(1);
            if (!/^fixture(?:\d+\.ts|\.m3u8)$/.test(name)) return route.abort();
            return route.fulfill({
                headers: {'Access-Control-Allow-Origin': '*'},
                contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
                path: path.join(root, 'dist-android', name)
            });
        });
        const episodes = [fixture + '/fixture.m3u8?ep=0', fixture + '/fixture.m3u8?ep=1'];
        const params = new URLSearchParams({title:'本地播放器测试', url:episodes[0], episodes:JSON.stringify(episodes)});
        await page.goto(new URL('player.html?' + params, page.url()).href);
        await page.locator('#playerAdNotice[open] button').click();
        await page.waitForFunction(() => mediaReady && dp.video.currentTime > 0);
        await page.evaluate(() => { dp.pause(); dp.seek(5); });
        await page.waitForFunction(() => dp.video.paused && !dp.video.seeking && Math.abs(dp.video.currentTime - 5) < .5);
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() => Math.abs(dp.video.currentTime - 10) < .5);
        await page.keyboard.press('m');
        assert(await page.evaluate(() => dp.video.muted));
        assert.equal(await page.locator('.player-desktop-action').filter({hasText:'选集'}).count(), 1);
        await page.evaluate(() => { dp.speed(1.25); dp.openPanel('episodes'); });
        await page.locator('.playback-episodes button').nth(1).click();
        await page.waitForFunction(() => currentEpisodeIndex === 1 && mediaReady && dp.video.currentTime > 0);
        assert(await page.evaluate(() => dp.video.playbackRate === 1.25 && dp.video.muted));
        await page.screenshot({ path: path.join(root, 'dist-windows/KennysVideo-player-preview-native.png') });
        console.log('PASS compiled Windows preview: isolated WebView2, feedback dialog, local HLS, seek, mute, episode switch and speed.');
    } finally {
        if (browser) await browser.close().catch(() => {});
        instance.kill();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
