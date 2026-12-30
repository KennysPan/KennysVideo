// Exercise the real search page without contacting providers or using a personal browser profile.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium, devices } = require('playwright');

const root = path.resolve(__dirname, '../public');
const origin = 'https://history.test';
const readHistory = page => page.evaluate(() => JSON.parse(localStorage.getItem('videoSearchHistory')));

async function test(browser, platform) {
    const mobile = platform === 'android';
    const page = await browser.newPage(mobile ? {...devices['Pixel 7'], viewport:{width:360,height:760}} :
        {viewport:{width:1024,height:720}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/web-api/request')
            return route.fulfill({json:{status:200, body:'{"list":[]}', headers:{}}});
        const file = path.resolve(root, '.' + url.pathname);
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.abort();
        if (platform === 'web' && url.pathname === '/index.html') {
            const html = fs.readFileSync(file, 'utf8').replace('<head>', '<head><script src="/js/web_runtime.js"></script>');
            return route.fulfill({contentType:'text/html', body:html});
        }
        return route.fulfill({path:file});
    });
    const entries = [
        {text:'流浪地球',timestamp:Date.now()-100},
        {text:'三体',timestamp:Date.now()-200},
        '旧版记录', {text:'超长关键词'.repeat(10),timestamp:Date.now()-300}
    ];
    await page.addInitScript(({entries,platform})=>{
        sessionStorage.setItem('startupDisclaimerShown','true');
        if (!sessionStorage.getItem('initialized')) {
            sessionStorage.setItem('initialized','yes');
            sessionStorage.setItem('activeTab','search');
            localStorage.setItem('hasInitializedDefaults','true');
            localStorage.setItem('doubanEnabled','false');
            localStorage.setItem('selectedAPIs','["bfzy"]');
            localStorage.setItem('videoSearchHistory', JSON.stringify(entries));
            localStorage.setItem('viewingHistory', '[]');
        }
        if (platform !== 'web') window.__TAURI_INTERNALS__ = {invoke:async cmd =>
            cmd === 'make_http_request' ? {status:200, body:'{"list":[]}'} : false};
    },{entries,platform});
    await page.goto(origin+'/index.html');
    const remove = name => page.getByRole('button',{name:'删除搜索记录「'+name+'」',exact:true});
    const activate = button => mobile ? button.tap() : button.click();
    assert.equal(await page.locator('.search-history-delete').count(),4);
    assert(await page.locator('.search-history-delete').evaluateAll(buttons =>
        buttons.every(button => button.getBoundingClientRect().right <= innerWidth &&
            button.offsetWidth >= (matchMedia('(pointer:coarse)').matches ? 44 : 36))));
    if (process.env.HISTORY_SCREENSHOT_DIR) {
        await page.screenshot({path:path.join(process.env.HISTORY_SCREENSHOT_DIR, platform+'.png'),scale:'css',animations:'disabled'});
    }
    await page.evaluate(()=>{
        window.searchCalls=0;
        const original=window.search;
        window.search=(...args)=>{window.searchCalls++;return original(...args)};
    });
    await page.locator('#searchInput').fill('未提交');
    await activate(remove('三体'));
    assert.equal(await page.evaluate(()=>window.searchCalls),0);
    assert.equal(await page.locator('#searchInput').inputValue(),'未提交');
    assert.deepEqual(await readHistory(page),[entries[0],entries[2],entries[3]]);
    await remove('旧版记录').press('Enter');
    assert.deepEqual(await readHistory(page),[entries[0],entries[3]]);
    await activate(page.getByRole('button',{name:'流浪地球',exact:true}));
    assert.equal(await page.evaluate(()=>window.searchCalls),1);
    assert.equal(await page.locator('#searchInput').inputValue(),'流浪地球');
    await page.locator('#loading').waitFor({state:'hidden'});
    await activate(remove('流浪地球'));
    assert.deepEqual(await readHistory(page),[entries[3]]);
    await page.reload();
    assert.equal(await page.locator('.search-tag').count(),1);
    assert.equal(await page.locator('#searchInput').inputValue(),'');
    // Simulate a return from the player after the results cache was evicted.
    await page.evaluate(()=>{
        sessionStorage.setItem('lastSearchQuery','流浪地球');
        sessionStorage.setItem('lastPageView','searchResults');
        sessionStorage.setItem('restorePlayerSearch','true');
    });
    await page.reload();
    await page.locator('#loading').waitFor({state:'hidden'});
    assert.equal(await page.locator('#searchInput').inputValue(),'流浪地球');
    assert.deepEqual(await readHistory(page),[entries[3]]);
    await activate(remove(entries[3].text));
    assert.equal(await readHistory(page),null);
    assert.equal(await page.locator('#clearHistoryBtn').count(),0);
    await page.evaluate(()=>{saveSearchHistory('甲');saveSearchHistory('乙')});
    await page.evaluate(()=>{
        window.isPasswordProtected=()=>true;
        window.isPasswordVerified=()=>false;
        window.showPasswordModal=()=>{window.passwordRequested=true};
    });
    await activate(remove('乙'));
    assert(await page.evaluate(()=>window.passwordRequested));
    assert.equal((await readHistory(page)).length,2);
    await page.evaluate(()=>{window.isPasswordVerified=()=>true});
    await activate(page.locator('#clearHistoryBtn'));
    assert.equal(await readHistory(page),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem('viewingHistory')),'[]');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',platform,'single delete, legacy entries, keyboard, search, refresh, player return, empty, protection and clear all');
}

(async()=>{
    const browser=await chromium.launch({channel:'msedge',headless:true});
    try {
        const platforms = ['desktop', 'android'];
        if (fs.existsSync(path.join(root, 'js/web_runtime.js'))) platforms.push('web');
        for (const platform of platforms) await test(browser, platform);
    } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
