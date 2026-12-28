#!/usr/bin/env python3
# 用法（倉庫根目錄，先套 scene-enable-smoke-v66.patch）：
#   python3 docs/patches/build-scene-monkey.py
#   npx ts-node --transpile-only -r ./tests/register-cc-test-stub.js -r ./tests/register-tsconfig-test-paths.js \
#     --project tsconfig.test.json tests/scene-smoke/monkey.ts 種子 500     （PORTRAIT=1 跑直向）
head = open('tests/scene-smoke/run.ts', encoding='utf-8').read().split('\n')[:116]
s = '\n'.join(head) + '\n'
for old, new in (
    ("t.then = undefined; return t; }; }", "t.then = undefined; t.call = (cb: any) => { if (typeof cb === 'function') setTimeout(cb, 0); return t; }; return t; }; }"),
    ("clone() { return asset(); } });", "getRuntimeData() { return null; }, clone() { return asset(); } });"),
):
    assert s.count(old) == 1, old
    s = s.replace(old, new)
TAIL = r'''
    // 亂點專用：destroy／移除要真的拿掉節點，不然關掉的頁面會留在樹上
    N.removeFromParent = function (this: any) { this.parent = null; };
    N.destroy = function (this: any) { this.parent = null; this.isValid = false; for (const c of [...(this.children ?? [])]) c.destroy(); };
    N.removeChild = function (this: any, c: any) { c.parent = null; };
    N.removeAllChildren = function (this: any) { for (const c of [...this.children]) c.parent = null; };
    N.destroyAllChildren = function (this: any) { for (const c of [...this.children]) c.destroy(); };
    Object.defineProperty(N, 'activeInHierarchy', { configurable: true, get() { let n: any = this; while (n) { if (n.active === false) return false; n = n.parent; } return true; } });
    Object.defineProperty(N, 'components', { configurable: true, get() { return [...this._components.values()]; } });
    N.getComponentInChildren = function (this: any, t: any) { return this.getComponent(t) ?? this.children.reduce((f: any, c: any) => f ?? c.getComponentInChildren(t), null); };
    N.getComponentsInChildren = function (this: any, t: any) { const own = this.getComponent(t); return [...(own ? [own] : []), ...this.children.flatMap((c: any) => c.getComponentsInChildren(t))]; };
    cc.ScrollBar = class extends cc.Component { static Direction = { HORIZONTAL: 0, VERTICAL: 1 }; setScrollView() {} show() {} hide() {} enableAutoHide: any; };
    { const addC = N.addComponent; N.addComponent = function (this: any, t: any) { const c = addC.call(this, t); if (t === cc.Mask && !this.getComponent(cc.Graphics)) addC.call(this, cc.Graphics); return c; }; }
    // 層級順序要真的排，遮擋才判得準
    N.getSiblingIndex = function (this: any) { return this.parent ? this.parent.children.indexOf(this) : 0; };
    N.setSiblingIndex = function (this: any, i: number) { const a = this.parent?.children; if (!a) return; const at = a.indexOf(this); a.splice(at, 1); a.splice(i < 0 ? a.length + 1 + i : i, 0, this); };
    N.insertChild = function (this: any, c: any, i: number) { c.parent = this; c.setSiblingIndex(i); };
    cc.BlockInputEvents ??= class extends cc.Component {};
    cc.ScrollView.prototype.getScrollOffset = () => new cc.Vec2(0, 0); cc.ScrollView.prototype.getMaxScrollOffset = () => new cc.Vec2(0, 0); cc.ScrollView.prototype.scrollToOffset = () => {};
    cc.sp ??= {}; cc.sp.Skeleton ??= class extends cc.Component { setAnimation() {} addAnimation() {} setSkin() {} setCompleteListener() {} clearTracks() {} findAnimation() { return null; } };
    cc.sp.SkeletonData ??= class {};
    N.isChildOf = function (this: any, o: any) { let n: any = this; while (n) { if (n === o) return true; n = n.parent; } return false; };
    Object.assign(cc.Component.prototype, { destroy() { this.node?._components.forEach((v: any, k: any) => { if (v === this) this.node._components.delete(k); }); }, getComponentInChildren(t: any) { return this.node?.getComponentInChildren(t); }, getComponentsInChildren(t: any) { return this.node?.getComponentsInChildren(t); } });
    cc.sp.SkeletonData.prototype.getRuntimeData = () => null;
    let seed = Number(process.argv[2] ?? 1); const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const CLICKS = Number(process.argv[3] ?? 500);
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const C = require('../../assets/scripts/ui/scenes/LobbyScene').LobbyScene;
    const scene = new cc.Node('Scene'); const node = new cc.Node('Canvas'); node.parent = scene; node.scene = scene; scene.name = 'LobbyScene'; cc.director.getScene = () => scene; scene.getComponentInChildren = () => null;
    const PORTRAIT = process.env.PORTRAIT === '1';
    const [W, H] = PORTRAIT ? [1080, 2340] : [2340, 1080];
    cc.view.getVisibleSize = () => ({ width: W, height: H }); cc.view.getCanvasSize = () => ({ width: W, height: H }); cc.view.getDesignResolutionSize = () => ({ width: W, height: H }); cc.screen.windowSize = { width: W, height: H };
    { const t = node.addComponent(cc.UITransform); t.width = W; t.height = H; t.setContentSize?.(W, H); }
    const ticks: any[] = [];
    cc.Director ??= {}; cc.Director.EVENT_BEFORE_UPDATE ??= 'director_before_update';
    cc.director.on = (e: any, cb: any, t: any) => { if (e === cc.Director.EVENT_BEFORE_UPDATE) ticks.push([cb, t]); };
    cc.director.off = (e: any, cb: any, t: any) => { const i = ticks.findIndex(([c, x]) => c === cb && x === t); if (e === cc.Director.EVENT_BEFORE_UPDATE && i >= 0) ticks.splice(i, 1); };
    cc.game.deltaTime = 0.1;
    const L: any = node.addComponent(C);
    for (const child of new Set([...require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8').matchAll(/this\.node\.getChildByName\('(\w+)'\)/g)].map((m: any) => m[1]))) { const n = new cc.Node(child); n.parent = node; n.addComponent(cc.UITransform); }
    autoBind(L, 'ui/scenes/LobbyScene', node);
    const gs = JSON.parse(require('fs').readFileSync('assets/resources/data/generals.json', 'utf8'));
    await services().session.startNewGameWithStarters(seed + 100, Array.isArray(gs) ? gs : gs.generals ?? Object.values(gs));
    for (const m of ['onLoad', 'onEnable', 'start']) if (L[m]) await Promise.race([L[m](), sleep(8000)]);
    await sleep(3000);
    const { isLobbySubpageNode } = require('../../assets/scripts/ui/core/FullscreenPageGate');
    const path = (n: any): string => { const p: string[] = []; while (n && n !== scene) { p.unshift(n.name); n = n.parent; } return p.join('/'); };
    const clickables = (): any[] => { const out: any[] = []; const walk = (n: any) => { if (n.active === false) return; let kids = (n.children ?? []).filter((c: any) => c.active !== false); let top = -1; kids.forEach((c: any, k: number) => { if (blocks(c)) top = k; }); if (top > 0 && (n === scene || n === node)) kids = kids.slice(top); for (const e of ['click', 'touch-end']) if (n._events?.get(e)?.length) { out.push([n, e]); break; } for (const c of kids) walk(c); }; walk(scene); return out; };
    const pages = (): string[] => (L._overlayChildren?.() ?? []).filter((c: any) => c.activeInHierarchy && isLobbySubpageNode(c.name)).map((c: any) => c.name);
    // 實機上全頁／彈窗會擋住下面的觸控：只有最上面那個擋板（含）以上的節點點得到
    const blocks = (n: any): boolean => n.name === '__ui-backdrop' ? !!n._components.get(cc.Button)?.enabled : isLobbySubpageNode(n.name) || /^UiPopup:|RewardScreen|backdrop/i.test(n.name) || !!n._components.get(cc.BlockInputEvents) || (n.children ?? []).some((c: any) => c.active !== false && /backdrop|BlockInput|__veil|Dim/i.test(c.name));
    // 引擎每幀叫 update；假引擎不會，佇列類的東西會永遠不動
    if (cc.Vec2) cc.Vec2.distance = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y);
    setInterval(() => { for (const [cb, t] of [...ticks]) { try { cb.call(t); } catch (x: any) { note('THROW tick ' + x.message + ' @ ' + String(x.stack).split('\\n').filter((l) => l.includes('assets')).slice(0, 4).join(' | ')); } } const tick = (n: any) => { if (n.active === false) return; for (const comp of n._components.values()) { try { comp.update?.(0.1); comp.lateUpdate?.(0.1); } catch (x: any) { note('THROW update ' + x.name + ': ' + x.message); } } for (const c of [...n.children]) tick(c); }; tick(scene); }, 25);
    process.on('uncaughtException', (x: any) => process.stdout.write('FOUND CRASH ' + x?.name + ': ' + x?.message + ' @ ' + String(x?.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 3).join(' | ') + '\n'));
    const trail: string[] = []; const found = new Map<string, string>(); const seen = new Set<string>(); let empty = 0;
    const note = (key: string) => { if (!found.has(key)) found.set(key, trail.slice(-6).join(' > ')); };
    const drain = () => { for (const e of errs.splice(0)) if (/Error|rror:/.test(e) && !/indexedDB|I18n|load asset failed|缺少翻譯/.test(e)) note('LOG ' + e.slice(0, 260)); };
    drain(); found.clear();
    let seasons = 0, tries = 0;
    for (let i = 1; i <= CLICKS; i++) {
        const list = clickables();
        if (!list.length) { if (++empty === 1) note('STUCK 沒有任何可點的 pages=' + pages().join(',') + ' top=' + node.children.filter((c: any) => c.activeInHierarchy).slice(-3).map((c: any) => c.name).join(',')); await sleep(200); continue; }
        const [n, e] = list[Math.floor(rnd() * list.length)];
        trail.push(path(n).replace(/^Canvas\//, '')); seen.add(n.name);
        try { const ev = { target: n, currentTarget: n, propagationStopped: false, getID: () => 0, getUILocation: () => ({ x: 0, y: 0 }), getUIStartLocation: () => ({ x: 0, y: 0 }), getStartLocation: () => ({ x: 0, y: 0 }), getUIDelta: () => ({ x: 0, y: 0 }), getLocation: () => ({ x: 0, y: 0 }) }; if (e === 'touch-end') n.emit('touch-start', ev); n.emit(e, ev); }
        catch (x: any) { note('THROW ' + x.name + ': ' + x.message + ' @ ' + String(x.stack).split('\n').filter((l) => l.includes('assets'))[0]?.trim()); }
        await sleep(30);
        if (pages().length > 1) note('OVERLAP 兩個全頁(下到上) ' + pages().join('<'));
        if (i % 50 === 0) {
            tries++; const before = services().session.gameTime.totalSeasonsElapsed;
            try { await Promise.race([L._onClickAdvanceSeason(), sleep(6000)]); } catch (x: any) { note('THROW advanceSeason ' + x.name + ': ' + x.message); }
            await sleep(500);
            if (services().session.gameTime.totalSeasonsElapsed > before) seasons++;
            else console.log('season blocked @' + i + ' windows=' + L._openWindowIds?.().join(',') + ' pages=' + pages().join(',') + ' advancing=' + L._advancingSeason + ' top=' + node.children.filter((c: any) => c.activeInHierarchy).slice(-4).map((c: any) => c.name).join(','));
            drain();
        }
    }
    console.log('SUMMARY clicks=' + CLICKS + ' seasons=' + seasons + '/' + tries + ' distinctNodes=' + seen.size + ' emptyRounds=' + empty + ' finalPages=' + pages().join(','));
    for (const [k, v] of found) console.log('FOUND ' + k + '\n   trail: ' + v);
    process.exit(0);
})();
'''
open('tests/scene-smoke/monkey.ts', 'w', encoding='utf-8').write(s + TAIL)
