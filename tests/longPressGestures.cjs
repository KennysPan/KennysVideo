const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture() {
    const listeners = new Map(), timers = new Map(), destroy = [];
    let nextTimer = 0;
    const target = () => ({
        addEventListener(type, fn, options) { const list=listeners.get(this)||[]; list.push({type,fn,capture:options===true||!!options?.capture}); listeners.set(this,list); },
        removeEventListener(type,fn) {listeners.set(this,(listeners.get(this)||[]).filter(item=>item.type!==type||item.fn!==fn));}
    });
    const root=target(), video=Object.assign(target(),{paused:false,playbackRate:1.5});
    const window=target(), document=Object.assign(target(),{hidden:false,getElementById:id=>id==='player'?root:{classList:{contains:()=>false}},querySelector:()=>null});
    const context={window,document,navigator:{userAgent:'Android'},dp:{video,on:(name,fn)=>{if(name==='destroy') destroy.push(fn);}},showShortcutHint(){},setTimeout:fn=>{const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)};
    vm.createContext(context);
    vm.runInContext(fs.readFileSync('public/js/player_utils.js','utf8')+'\nsetupLongPressSpeedControl();',context);
    function fire(type,points=[{identifier:1,clientX:100,clientY:100}]) {
        const event={touches:points,target:{closest:()=>false},preventDefault(){}};
        for(const item of listeners.get(root)||[]) if(item.type===type)item.fn(event);
    }
    return {video,document,root,listeners,fire,destroy:()=>destroy.forEach(fn=>fn()),tick:()=>{const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());},timers};
}
for(const [name,finish] of [['松手',f=>f.fire('touchend',[])],['取消',f=>f.fire('touchcancel',[])],['滑动',f=>f.fire('touchmove',[{identifier:1,clientX:100,clientY:150}])],['多指',f=>f.fire('touchstart',[{},{}])],['销毁',f=>f.destroy()]]) {
    const f=fixture(); f.fire('touchstart'); f.tick(); assert.equal(f.video.playbackRate,3);
    finish(f); assert.equal(f.video.playbackRate,1.5,name+'恢复用户原倍速');
    f.tick(); assert.equal(f.video.playbackRate,1.5,name+'没有残留计时器');
}
for(const x of [100,800]) {
    const f=fixture(); f.fire('touchstart',[{identifier:1,clientX:x,clientY:100}]);
    f.fire('touchmove',[{identifier:1,clientX:x,clientY:130}]); f.tick();
    assert.equal(f.video.playbackRate,1.5,'亮度/音量滑动不触发长按');
}
const f=fixture();
for(const type of ['touchstart','touchmove','touchend','touchcancel']) assert((f.listeners.get(f.root)||[]).find(item=>item.type===type).capture,'在滑动处理拦截之前接收 '+type);
f.destroy(); assert.equal((f.listeners.get(f.root)||[]).length,0,'销毁清理全部监听');
console.log('PASS: 滑动取消长按；结束/取消/多指/销毁恢复原倍速；捕获阶段处理和监听清理。');
