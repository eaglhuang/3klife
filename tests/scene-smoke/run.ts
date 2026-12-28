// 場景開啟煙霧腳本：在假引擎裡真的跑各場景的生命週期。由 SceneEnableSmoke.test.ts 另開行程執行（會改全域假件）。
// @ts-nocheck
const errs: string[] = [];
process.on('unhandledRejection', (e: any) => errs.push('unhandled ' + e?.name + ': ' + e?.message + ' @ ' + String(e?.stack).split('\n').find((l) => l.includes('assets'))?.trim()));
(async () => {
    const cc: any = require('cc');
    cc.Enum = (o: any) => o;
    { const tw = cc.tween; cc.tween = (...a: any[]) => { const t = tw(...a); t.repeatForever = () => t; t.set = () => t; t.parallel = () => t; t.sequence = () => t; t.then = undefined; return t; }; }
    cc.assetManager.getBundle = () => null; cc.assetManager.loadBundle = (_n: any, cb: any) => cb?.(null, { load: (...a: any[]) => a.reverse().find((f) => typeof f === 'function')?.(null, null) });
    cc.Color.fromHEX = (out: any) => out ?? new cc.Color();
    for (const k of ['multiply', 'multiplyScalar', 'lerp', 'add', 'clone']) if (!cc.Color.prototype[k]) cc.Color.prototype[k] = function (this: any) { return this; };
    cc.gfx = new Proxy({}, { get: () => new Proxy({}, { get: () => 0 }) });
    const add = cc.Node.prototype.addComponent;
    cc.Node.prototype.addComponent = function (this: any, t: any) { if (typeof t !== 'string') return add.call(this, t); const fsx = require('fs'); const dir = ['ui/components', 'battle/views', 'ui/core'].find((d) => fsx.existsSync('assets/scripts/' + d + '/' + t + '.ts')); const K = (dir && require('../../assets/scripts/' + dir + '/' + t)[t]) ?? { [t]: class extends cc.Component {} }[t]; return add.call(this, K); };
    const byType = cc.Node.prototype.getComponent;
    cc.Node.prototype.getComponent = function (this: any, t: any) { if (t === cc.UITransform && !byType.call(this, t)) return add.call(this, t); return typeof t === 'string' ? [...this._components.values()].find((x: any) => x.constructor.name === t) ?? null : byType.call(this, t); };
    cc.Button.EventType = { CLICK: 'click' };
    cc.Button.Transition = { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 };
    Object.defineProperty(cc.Node.prototype, 'parent', { configurable: true, get() { return this._parent ?? null; }, set(p: any) { const o = this._parent; if (o === p) return; if (o) o.children = o.children.filter((c: any) => c !== this); this._parent = p; if (p && !p.children.includes(this)) p.children.push(this); } });
    cc.Color.prototype.fromHEX = function (this: any) { return this; };
    cc.Color.prototype.toHEX = () => 'ffffff';
    cc.primitives = { box: () => ({}), quad: () => ({}) };
    cc.Color.prototype.clone = function (this: any) { return new cc.Color(this.r, this.g, this.b, this.a); };
    cc.Color.prototype.set = function (this: any, v: any) { Object.assign(this, v); return this; };
    Object.assign(cc.Color, { WHITE: new cc.Color(), BLACK: new cc.Color(0, 0, 0), GRAY: new cc.Color(128, 128, 128), TRANSPARENT: new cc.Color(0, 0, 0, 0) });
    cc.Texture2D = class { static PixelFormat = { RGBA8888: 35 }; static Filter = {}; static WrapMode = {}; width = 1; height = 1; reset() {} uploadData() {} setFilters() {} setWrapMode() {} addRef() {} decRef() {} destroy() {} };
    cc.SpriteFrame = class { texture: any = null; rect = { width: 1, height: 1 }; originalSize = { width: 1, height: 1 }; addRef() { return this; } decRef() {} destroy() {} clone() { return new cc.SpriteFrame(); } };
    cc.ImageAsset = class { addRef() {} decRef() {} };
    cc.utils = { MeshUtils: { createMesh: () => ({ destroy() {} }) }, createMesh: () => ({ destroy() {} }) };
    const U = cc.UITransform.prototype;
    Object.assign(U, { setAnchorPoint() {}, convertToNodeSpaceAR(v: any) { return new cc.Vec3(v?.x, v?.y); }, convertToWorldSpaceAR(v: any) { return new cc.Vec3(v?.x, v?.y); }, getBoundingBox() { return new cc.Rect(); }, getBoundingBoxToWorld() { return new cc.Rect(); }, isHit: () => false });
    Object.defineProperty(U, 'contentSize', { get() { return { width: this.width ?? 0, height: this.height ?? 0 }; }, set(v: any) { this.width = v.width; this.height = v.height; }, configurable: true });
    Object.defineProperty(U, 'anchorPoint', { value: { x: 0.5, y: 0.5 }, writable: true, configurable: true });
    Object.assign(cc.Widget.prototype, { updateAlignment() {} });
    cc.Material = class { initialize() {} setProperty() {} getProperty() { return null; } recompileShaders() {} destroy() {} addRef() {} decRef() {} passes = []; };
    cc.EffectAsset = class { static get() { return {}; } };
    Object.assign(cc.Label, { CacheMode: { NONE: 0, BITMAP: 1, CHAR: 2 } });
    const asset = () => ({ addRef() { return this; }, decRef() { return this; }, width: 64, height: 64, rect: { x: 0, y: 0, width: 64, height: 64 }, originalSize: { width: 64, height: 64 }, texture: {}, getRect() { return this.rect; }, getOriginalSize() { return this.originalSize; }, clone() { return asset(); } });
    const realLoad = cc.resources.load;
    cc.resources.load = (path: string, a?: any, b?: any) => realLoad(path, a, (err: any, v: any) => { const cb = typeof b === 'function' ? b : a; if (typeof cb === 'function') cb(err, v ?? asset()); });
    cc.resources.getInfoWithPath = () => ({});
    cc.Layout = class extends cc.Component { static Type = { NONE: 0, HORIZONTAL: 1, VERTICAL: 2, GRID: 3 }; static ResizeMode = { NONE: 0, CONTAINER: 1, CHILDREN: 2 }; static AxisDirection = { HORIZONTAL: 0, VERTICAL: 1 }; static VerticalDirection = { BOTTOM_TO_TOP: 0, TOP_TO_BOTTOM: 1 }; static HorizontalDirection = { LEFT_TO_RIGHT: 0, RIGHT_TO_LEFT: 1 }; static Constraint = { NONE: 0, FIXED_ROW: 1, FIXED_COL: 2 }; };
    cc.ScrollView = class extends cc.Component { static EventType = { SCROLLING: 'scrolling' }; scrollToTop() {} scrollToBottom() {} scrollToLeft() {} stopAutoScroll() {} };
    cc.Mask = class extends cc.Component { static Type = { RECT: 0, ELLIPSE: 1, GRAPHICS_RECT: 0, GRAPHICS_STENCIL: 1, SPRITE_STENCIL: 3 }; };
    cc.EditBox = class extends cc.Component { static InputMode = {}; static InputFlag = {}; static KeyboardReturnType = {}; static EventType = {}; };
    cc.ProgressBar = class extends cc.Component { static Mode = { HORIZONTAL: 0, VERTICAL: 1, FILLED: 2 }; };
    const N = cc.Node.prototype;
    cc.Layout.prototype.updateLayout = () => {};
    Object.defineProperty(cc.Sprite.prototype, 'color', { value: new cc.Color(), writable: true, configurable: true });
    const def = (o: any, k: string, v: any) => { if (!(k in o)) o[k] = v; };
    def(N, 'addChild', function (this: any, c: any) { c.parent = this; });
    def(N, 'insertChild', function (this: any, c: any) { c.parent = this; });
    def(N, 'setParent', function (this: any, p: any) { p?.addChild(this); });
    for (const k of ['setPosition', 'setScale', 'setSiblingIndex', 'setRotationFromEuler', 'setContentSize', 'destroy', 'destroyAllChildren', 'removeFromParent', 'removeAllChildren', 'removeChild', 'once', 'walk']) def(N, k, () => {});
    def(N, 'getSiblingIndex', () => 0); def(N, 'getComponents', () => []); def(N, 'getComponentInChildren', () => null); def(N, 'getComponentsInChildren', () => []); def(N, 'getPosition', () => new cc.Vec3()); def(N, 'hasEventListener', () => false);
    Object.defineProperty(N, 'isValid', { value: true, writable: true });
    N.position = new cc.Vec3(); N.scale = new cc.Vec3(1, 1, 1); N.worldPosition = new cc.Vec3();
    N.eulerAngles = new cc.Vec3(); N.layer = 0; N.angle = 0; def(N, 'lookAt', () => {}); def(N, 'setWorldPosition', () => {}); def(N, 'getWorldPosition', () => new cc.Vec3()); def(N, 'setRotation', () => {});
    def(N, 'getChildByPath', function (this: any, q: string) { return q.split('/').reduce((n: any, k: string) => n?.getChildByName(k), this) ?? null; });
    def(N, 'getWorldScale', () => new cc.Vec3(1, 1, 1)); def(N, 'getScale', () => new cc.Vec3(1, 1, 1)); def(N, 'setWorldScale', () => {}); def(N, 'getWorldRotation', () => ({ x: 0, y: 0, z: 0, w: 1 })); def(N, 'setWorldRotation', () => {}); def(N, 'setRotationFromEuler', () => {}); def(N, 'pauseSystemEvents', () => {}); def(N, 'resumeSystemEvents', () => {}); def(N, 'setSiblingIndex', () => {}); def(N, 'updateWorldTransform', () => {}); def(N, 'inverseTransformPoint', (o: any) => o);
    Object.defineProperty(N, 'scene', { configurable: true, get() { if (this._scene) return this._scene; let n: any = this; while (n._parent) n = n._parent; return n; }, set(v: any) { this._scene = v; } });
    N.worldScale = new cc.Vec3(1, 1, 1);
    const root = new cc.Node('SceneRoot');
    cc.director = { getScene: () => root, on() {}, off() {}, once(_e: any, cb: any, t: any) { setTimeout(() => cb?.call(t), 0); }, loadScene() { return true; }, preloadScene() {}, addPersistRootNode() {}, isPersistRootNode: () => false, getTotalFrames: () => 1, getDeltaTime: () => 0.016, getScheduler: () => ({ schedule() {}, unschedule() {} }), root: null };
    cc.view.getCanvasSize = () => ({ width: 1920, height: 1080 }); cc.view.getDevicePixelRatio = () => 1;
    for (const k of ['setResolutionPolicy', 'setDesignResolutionSize', 'resizeWithBrowserSize', 'setResizeCallback']) def(cc.view, k, () => {});
    def(cc.view, 'getViewportRect', () => ({ x: 0, y: 0, width: 1920, height: 1080 })); def(cc.view, 'getScaleX', () => 1); def(cc.view, 'getScaleY', () => 1);
    def(cc.resources, 'getInfoWithPath', () => null); def(cc.resources, 'get', () => null); def(cc.resources, 'preload', () => {}); def(cc.resources, 'preloadDir', () => {});
    cc.Camera = class extends cc.Component { static ProjectionType = { PERSPECTIVE: 1, ORTHO: 0 }; static ClearFlag = { DEPTH_ONLY: 1, DONT_CLEAR: 2, SOLID_COLOR: 3 }; static FOVAxis = { VERTICAL: 0, HORIZONTAL: 1 }; visibility = 0; rect = {}; camera = { height: 1080, width: 1920, update() {}, worldToScreen(o: any) { return o; }, screenToWorld(o: any) { return o; } }; screenPointToRay() { return {}; } convertToUINode() { return new cc.Vec3(); } worldToScreen() { return new cc.Vec3(); } };
    cc.Layers = { Enum: { DEFAULT: 1, UI_2D: 2, UI_3D: 4, ALL: -1 }, BitMask: {} };
    { const MR = cc.MeshRenderer ?? (cc.MeshRenderer = class extends cc.Component {});
      Object.assign(MR.prototype, { setSharedMaterial() {}, setMaterial() {}, setInstancedAttribute() {}, getMaterialInstance() { return new cc.Material(); }, getSharedMaterial() { return null; } });
      Object.assign(MR, { ShadowCastingMode: { OFF: 0, ON: 1 }, ShadowReceivingMode: { OFF: 0, ON: 1 } }); }
    { const V = cc.Vec3.prototype; const d = (k: string, f: any) => { if (!V[k]) V[k] = f; };
      d('set', function (this: any, x: any, y: any, z: any) { if (typeof x === 'object') ({ x, y, z } = x); this.x = x ?? 0; this.y = y ?? 0; this.z = z ?? 0; return this; });
      d('clone', function (this: any) { return new cc.Vec3(this.x, this.y, this.z); });
      d('add', function (this: any, o: any) { this.x += o.x; this.y += o.y; this.z += o.z; return this; });
      d('subtract', function (this: any, o: any) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; });
      d('multiplyScalar', function (this: any, k: number) { this.x *= k; this.y *= k; this.z *= k; return this; });
      d('length', function (this: any) { return Math.hypot(this.x, this.y, this.z); }); d('lengthSqr', function (this: any) { return this.x ** 2 + this.y ** 2 + this.z ** 2; });
      d('normalize', function (this: any) { const l = Math.hypot(this.x, this.y, this.z) || 1; return this.multiplyScalar(1 / l); });
      d('dot', function (this: any, o: any) { return this.x * o.x + this.y * o.y + this.z * o.z; }); }
    { const G = cc.Graphics ?? (cc.Graphics = class extends cc.Component {});
      G.LineCap = { BUTT: 0, ROUND: 1, SQUARE: 2 }; G.LineJoin = { BEVEL: 0, ROUND: 1, MITER: 2 };
      for (const k of ['clear','moveTo','lineTo','close','stroke','fill','rect','roundRect','circle','arc','ellipse','bezierCurveTo','quadraticCurveTo','fillRect']) if (!G.prototype[k]) G.prototype[k] = function () {}; }
    cc.Label.prototype.updateRenderData = function () {};
    Object.assign(cc.SpriteFrame.prototype, { reset() {} });
    Object.assign(cc.Sprite, { Type: cc.Sprite.Type ?? { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 }, FillType: { HORIZONTAL: 0, VERTICAL: 1, RADIAL: 2 }, SizeMode: cc.Sprite.SizeMode ?? { CUSTOM: 0, TRIMMED: 1, RAW: 2 } });
    { const Cp = cc.Color.prototype; if (!Cp.equals) Cp.equals = function (this: any, o: any) { return !!o && this.r === o.r && this.g === o.g && this.b === o.b && this.a === o.a; };
      for (const K of [cc.Vec3, cc.Vec2].filter(Boolean)) if (!K.prototype.equals) K.prototype.equals = function (this: any, o: any) { return !!o && this.x === o.x && this.y === o.y; }; }
    Object.defineProperty(cc.Label.prototype, 'color', { value: new cc.Color(), writable: true, configurable: true });
    cc.game = { on() {}, off() {}, once() {}, restart() {}, frameRate: 60, canvas: null, addPersistRootNode() {} };
    cc.screen = { windowSize: { width: 1920, height: 1080 }, on() {}, off() {}, devicePixelRatio: 1 };
    const C0 = cc.Component.prototype;
    for (const k of ['schedule', 'unschedule', 'unscheduleAllCallbacks']) def(C0, k, () => {});
    def(C0, 'scheduleOnce', (cb: any) => setTimeout(cb, 0));
    def(C0, 'getComponent', function (this: any, t: any) { return this.node?.getComponent(t); }); def(C0, 'addComponent', function (this: any, t: any) { return this.node.addComponent(t); });
    Object.defineProperty(C0, 'isValid', { value: true, writable: true });
    for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a: any[]) => { const e = a.find((x) => x instanceof Error); errs.push('log ' + String(a[0]).slice(0, 90) + (e ? ' ' + e.name + ': ' + e.message + ' @ ' + String(e.stack).split('\n').find((l) => l.includes('assets'))?.trim() : ' ' + a.slice(1).join(' ').slice(0, 100))); }; }
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    try { services().initialize(); services().resource.loadJson = async (p: string) => { const f = require('path').join('assets/resources', p + '.json'); return require('fs').existsSync(f) ? JSON.parse(require('fs').readFileSync(f, 'utf8')) : null; }; } catch (e: any) { console.log('ERR services', e.message); }
    // 場景檔裡拖好的綁定，假引擎沒有：照原始碼的 @property 宣告補一個掛同型元件的子節點
    const autoBind = (c: any, rel: string, node: any) => {
        const fs = require('fs'), p = require('path');
        const src = fs.readFileSync('assets/scripts/' + rel + '.ts', 'utf8');
        const load = (cls: string) => { const m = src.match(new RegExp('import\\s+(?:type\\s+)?\\{[^}]*\\b' + cls + '\\b[^}]*\\}\\s+from\\s+[\'"](\\.[^\'"]+)[\'"]')); return m ? require('../../' + p.join('assets/scripts', p.dirname(rel), m[1]))[cls] : undefined; };
        for (const m of src.matchAll(/@property\((?:\{\s*type:\s*)?([A-Z]\w*)[^\n]*\)\s*\n?\s*(?:public |private |protected )?(\w+)!?\??\s*:\s*([\w]+)/g)) {
            const [, dec, field, decl] = m;
            if (c[field]) continue;
            const child = new cc.Node(field); child.parent = node; child.addComponent(cc.UITransform);
            const want = field === 'deployHost' ? 'DeployComposite' : dec === 'Node' ? null : dec;
            const K = want ? (load(want) ?? (field === 'deployHost' ? require('../../assets/scripts/ui/components/DeployComposite')[want] : cc[want])) : null;
            const comp = K ? child.addComponent(K) : null;
            c[field] = decl === 'Node' ? child : comp;
        }
    };
    for (const [name, path] of [['LobbyScene', 'ui/scenes/LobbyScene'], ['BattleScene', 'battle/views/BattleScene'], ['LoadingScene', 'ui/scenes/LoadingScene'], ['LifeProtoScene', 'ui/life/cocos/LifeProtoScene']] as const) {
        try {
            const C = require('../../assets/scripts/' + path)[name];
            const scene = new cc.Node('Scene'); const node = new cc.Node('Canvas'); node.parent = scene; node.scene = scene; scene.getComponentInChildren = () => null;
            if (name === 'BattleScene') { scene.name = 'BattleScene'; cc.director.getScene = () => scene; }
            // 直向／橫向：SCENE_PORTRAIT=1 跑直拿
            const [W, H] = process.env.SCENE_PORTRAIT === '1' ? [1080, 2340] : [2340, 1080];
            cc.view.getVisibleSize = () => ({ width: W, height: H }); cc.view.getCanvasSize = () => ({ width: W, height: H }); cc.view.getDesignResolutionSize = () => ({ width: W, height: H }); cc.screen.windowSize = { width: W, height: H };
            { const t = node.addComponent(cc.UITransform); t.width = W; t.height = H; }
            const c = node.addComponent(C);
            if (name === 'BattleScene') for (const child of new Set([...require('fs').readFileSync('assets/scripts/battle/views/BattleUIInitializer.ts', 'utf8').matchAll(/canvas\??\.getChildByName\(["'](\w+)["']\)/g)].map((m: any) => m[1]))) { const n = new cc.Node(child); n.parent = node; n.addComponent(cc.UITransform); }
            // 場景檔裡擺好的具名子節點
            for (const child of new Set([...require('fs').readFileSync('assets/scripts/' + path + '.ts', 'utf8').matchAll(/this\.node\.getChildByName\('(\w+)'\)/g)].map((m: any) => m[1]))) { const n = new cc.Node(child); n.parent = node; n.addComponent(cc.UITransform); }
            autoBind(c, path, node);
            // 假引擎沒有 Spine：兵模預載直接略過
            if (name === 'BattleScene') require('../../assets/scripts/battle/views/UnitRenderer').UnitRenderer.prototype.prewarmTroopSpines = async () => {};
            if (name === 'BattleScene') { const P = require('../../assets/scripts/battle/views/SpineGeneralOverlay').SpineUnitOverlay.prototype; P.load = function (this: any, id: string, entry: any) { this.failed.add(entry.config.path); this.finishLoading(entry, false); }; } // 缺骨架走替代模型
            if (name === 'BattleScene') for (const [host, cls] of [['HUD', 'BattleHUDComposite'], ['Popup', 'ResultPopupComposite'], ['BattleLogPanel', 'BattleLogComposite'], ['BattleScenePanel', 'BattleScenePanel'], ['TigerTallyPanel', 'TigerTallyComposite'], ['UnitInfoPanel', 'UnitInfoComposite'], ['TigerTallyDetailPanel', 'TigerTallyDetailComposite'], ['ActionCommandPanel', 'ActionCommandComposite']]) { if (!node.getChildByName(host)) { const n = new cc.Node(host); n.parent = node; n.addComponent(cc.UITransform); } node.getChildByName(host).addComponent(require('../../assets/scripts/ui/components/' + cls)[cls]); }
            // 引擎會自己叫子節點元件的 onLoad，假引擎不會
            if (name === 'BattleScene') for (const host of ['HUD', 'Popup', 'BattleLogPanel', 'TigerTallyPanel', 'UnitInfoPanel', 'TigerTallyDetailPanel', 'ActionCommandPanel', 'BattleScenePanel']) for (const comp of node.getChildByName(host)?._components.values() ?? []) void Promise.resolve((comp as any).onLoad?.()).catch((e: any) => console.log('CATCH', host, e.name, e.message));
            for (const m of ['onLoad', 'onEnable', 'start']) {
                if (typeof c[m] !== 'function') continue;
                try { await Promise.race([c[m](), new Promise((r) => setTimeout(r, 8000).unref())]); console.log('ok', name, m); }
                catch (e: any) { console.log('ERR', name, m, e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 3).join(' | ')); }
            }
            if (name === 'BattleScene') {
                // 第一回合：等畫面就緒 → 派一隊步兵 → 結束回合 → 敵方動完
                try {
                    const b: any = c;
                    const until = async (ok: () => boolean, ms: number): Promise<boolean> => { for (let t = 0; t < ms && !ok(); t += 200) await new Promise((r) => setTimeout(r, 200)); return ok(); };
                    const units = (): string => [...(b.ctrl?.state?.units?.values() ?? [])].map((u: any) => u.faction + ':' + u.type + '@' + u.lane + ',' + u.depth).sort().join(' ');
                    console.log('battle ready=' + await until(() => b._startupOpacity == null || b._startupOpacity.opacity === 255, 20000));
                    let dep: any = null;
                    for (let lane = 0; lane < 5 && !dep?.ok; lane++) dep = b.ctrl.tryDeployTroop('infantry', lane);
                    b._onPlayerDeployed();
                    console.log('battle deploy=' + !!dep?.ok + ' ' + (dep?.reason ?? ''));
                    const before = units();
                    b._onEndTurn();
                    console.log('battle turnAdvanced=' + await until(() => units() !== before && !b.turnFlowManager?.ctx?.isAdvancingTurn, 20000));
                } catch (e: any) { console.log('ERR BattleScene turn1', e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 3).join(' | ')); }
            }
            if (name === 'LobbyScene') {
                // 學府：走大廳真的入口
                try {
                    await new Promise((r) => setTimeout(r, 4000));
                    const L: any = c;
                    console.log('academy flow=' + !!L._academyFlow + ' enrollHost=' + !!L._academyFlow?.enrollHost);
                    const toast = L._showToast, no = L._showNotOpenYet, empty = L._enqueueAcademyEmptyGuide;
                    L._showToast = (t: string) => console.log('academy toast ' + t);
                    L._showNotOpenYet = () => console.log('academy notOpenYet');
                    L._enqueueAcademyEmptyGuide = (g: any) => console.log('academy emptyGuide ' + JSON.stringify(g).slice(0, 200));
                    // 給三位可入學年紀的少年，才走得到入學畫面
                    const gs = JSON.parse(require('fs').readFileSync('assets/resources/data/generals.json', 'utf8'));
                    await services().session.startNewGameWithStarters(77, Array.isArray(gs) ? gs : gs.generals ?? Object.values(gs));
                    const kids = services().session.roster.slice(0, 3);
                    for (const k of kids) { k.age = 16; k.adoptSource = 'starter'; }
                    services().session.breedingBirthRecords = () => kids.map((k: any) => ({ child: { UID: k.id } }));
                    console.log('academy roster=' + services().session.roster.length);
                    const flow = L._academyFlow, real = flow.openFromMenu.bind(flow);
                    flow.openFromMenu = async () => { try { const r = await real(); console.log('academy openFromMenu done ' + JSON.stringify(r ?? null).slice(0, 80)); } catch (e: any) { console.log('ERR academy openFromMenu', e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 4).join(' | ')); } };
                    L._openAcademyFlow();
                    await new Promise((r) => setTimeout(r, 3000));
                    console.log('academy opened hosts=' + L.node.children.filter((h: any) => h.active && /Academy|Enroll|Nurture|Support/.test(h.name)).map((h: any) => h.name).join(','));
                    // 報名 → 第一堂課 → 往後推到第 12 回合
                    const snap = () => flow._snapshot();
                    const enrolled = await flow.enroll({ qa: true });
                    console.log('academy enroll=' + enrolled + ' mode=' + flow._mode + ' turn=' + snap()?.currentTurn + ' notice=' + flow._notice);
                    if (enrolled) {
                        console.log('academy lesson1=' + await flow.act({ actionType: 'TRAIN', targetStat: 'int' }) + ' mode=' + flow._mode + ' turn=' + snap()?.currentTurn + ' notice=' + flow._notice);
                        for (const to of [12, 36]) { const r = await flow.qaFastForward(to); console.log('academy ff' + to + '=' + JSON.stringify(r) + ' notice=' + flow._notice); }
                        await new Promise((r) => setTimeout(r, 2000));
                        console.log('academy graduated=' + !!snap()?.graduated + ' hosts=' + L.node.children.filter((h: any) => h.active && /Academy/.test(h.name)).map((h: any) => h.name).join(','));
                        await services().session.advanceSeason().then(() => console.log('academy advanceSeason ok'), (e: any) => console.log('academy advanceSeason ' + e.name + ' ' + e.message));
                        await flow.openFromMenu();
                    }
                } catch (e: any) { console.log('ERR academy', e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 4).join(' | ')); }
            }
        } catch (e: any) { console.log('LOAD ERR', name, e.message, String(e.stack).split('\n').slice(1, 4).join(' | ')); }
    }
    try {
        const { LifeStreetEntryButton } = require('../../assets/scripts/ui/life/cocos/LifeStreetEntry');
        const canvas = new cc.Node('Canvas'); const n = new cc.Node('btn'); canvas.addChild(n);
        const b = n.addComponent(LifeStreetEntryButton); b.canvas = canvas;
        const all = JSON.parse(require('fs').readFileSync('assets/resources/data/generals.json', 'utf8'));
        const list = (Array.isArray(all) ? all : all.generals ?? Object.values(all)).slice(0, 40);
        Object.defineProperty(services().session, 'roster', { configurable: true, get: () => list });
        await b.openStreet(); console.log('ok openStreet, children=' + canvas.children.map((c: any) => c.name).join(','));
    } catch (e: any) { console.log('ERR openStreet', e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 3).join(' | ')); }
    try {
        const { StreetQHeadProto } = require('../../assets/scripts/ui/life/cocos/StreetQHeadProto');
        const host = new cc.Node('canvas'); const n = new cc.Node('proto'); host.addChild(n);
        const p: any = n.addComponent(StreetQHeadProto);
        p.init((k: string) => k, () => {});
        console.log('ok StreetQHeadProto init actors=' + (p.actors?.length ?? '?'));
        p.startTalk(p.actors[0], p.actors[1]);
        console.log('ok startTalk bubbles=' + p.bubbles?.length);
        p.lineBlocked(p.actors[0], '好天氣'); console.log('ok lineBlocked');
    } catch (e: any) { console.log('ERR StreetQHeadProto', e.name, e.message, String(e.stack).split('\n').filter((l) => l.includes('assets')).slice(0, 2).join(' | ')); }
    await new Promise((r) => setTimeout(r, 3000));
    console.log([...new Set(errs)].slice(0, 25).join('\n'));
    process.exit(0);
})();
