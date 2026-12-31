const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function load(box, file) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8'), box, {filename:file});
}

function startup(initial) {
    const store = new Map(Object.entries(initial));
    const box = vm.createContext({
        localStorage:{getItem:key => store.get(key) ?? null, setItem:(key,value) => store.set(key,String(value))},
        window:{addEventListener(){}}, document:{addEventListener(){}}
    });
    for (const file of ['config','app_globals','app_init']) load(box, 'js/' + file + '.js');
    const sources = JSON.parse(store.get('selectedAPIs'));
    assert.equal(vm.runInContext('JSON.stringify(selectedAPIs)', box), JSON.stringify(sources));
    return {sources, enabled:store.get('doubanEnabled'), sites:box};
}
test('first render includes every normal built-in source and enables Douban', () => {
    const {sources, enabled, sites} = startup({customAPIs:'[{"name":"example"}]'});
    assert.equal(enabled,'true');
    assert.deepEqual(sources,Object.entries(vm.runInContext('API_SITES',sites))
        .filter(([,site]) => !site.adult).map(([key]) => key));
});
test('preserve explicit settings, including no selected sources', () => {
    for (const sources of [[],['bfzy','custom_0']]) {
        const saved = startup({doubanEnabled:'false',selectedAPIs:JSON.stringify(sources)});
        assert.equal(saved.enabled,'false');
        assert.deepEqual(saved.sources,sources);
    }
});
test('quality choices preserve stream indexes, low bitrate label and automatic mode', t => {
    const box = vm.createContext({setTimeout,clearTimeout,setInterval,clearInterval,performance,URL,
        console,navigator:{userAgent:'test'},location:{href:'https://watch.test/'}});
    box.self = box.window = box;
    load(box,'libs/hls.min.js');
    load(box,'js/player_controls.js');
    const hls = box.currentHls = new box.Hls({autoStartLoad:false});
    t.after(() => hls.destroy());
    // Provide parsed fixtures without making any media requests.
    hls.levelController._levels = [360,720,720].map((height,i) => ({
        height,bitrate:[350000,1000000,1500000][i],attrs:{},url:['https://watch.test/' + i]
    }));
    const choices = box.playbackQualityOptions(hls.levels);
    assert.deepEqual(Array.from(choices, x => x.index),[2,1,0]);
    assert.match(choices[2].label,/360p · 省流量/);
    assert.notEqual(choices[0].label,choices[1].label);
    assert.equal(hls.autoLevelEnabled,true);
    for (const choice of choices) {
        box.selectPlaybackQuality(hls,choice.index);
        assert.equal(hls.manualLevel,choice.index);
    }
    box.selectPlaybackQuality(hls,99);
    assert.equal(hls.manualLevel,0);
    box.selectPlaybackQuality(hls,-1);
    assert.equal(hls.autoLevelEnabled,true);
    box.currentHls = null;
    box.selectPlaybackQuality(hls,1);
    assert.equal(hls.manualLevel,-1);
});
