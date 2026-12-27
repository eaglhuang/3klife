// 生活圈三個面板（收購、雜貨鋪、地點偶遇）的幾何：直 390×844／橫 844×390 對應的設計尺寸下，
// 可點節點都要在畫面內、在底板內、彼此不重疊。用假的 cc 節點算座標（錨點＋位置逐層累加）。
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SIZES: readonly [number, number][] = [[1080, 2337], [2337, 1080]];

/** 暫時換掉 cc 替身缺的部分與服務層；結束後全部還原 */
async function withFakeCc(services: Record<string, unknown>, run: (cc: any) => Promise<void>): Promise<void> {
    const cc = require('cc');
    const NP = cc.Node.prototype;
    class UT {
        node: any; width = 100; height = 100; anchorX = 0.5; anchorY = 0.5;
        setContentSize(w: number, h: number): void { this.width = w; this.height = h; }
        setAnchorPoint(x: number, y: number): void { this.anchorX = x; this.anchorY = y; }
        get contentSize(): { width: number; height: number } { return { width: this.width, height: this.height }; }
    }
    const patches: [any, string, unknown][] = [
        [cc, 'UITransform', UT],
        [cc, 'Color', class {}],
        [cc, 'Texture2D', class { static PixelFormat = { RGBA8888: 0 }; reset(): void {} uploadData(): void {} addRef(): void {} decRef(): void {} }],
        [NP, 'addChild', function (this: any, c: any) { if (c.parent !== this) { this.children.push(c); c.parent = this; } }],
        [NP, 'setPosition', function (this: any, x: number, y: number) { this.position = { x, y }; }],
        [NP, 'once', function () {}],
        [NP, 'destroy', function () {}],
    ];
    const saved = patches.map(([o, k]) => [o, k, Object.getOwnPropertyDescriptor(o, k)] as const);
    for (const [o, k, v] of patches) Object.defineProperty(o, k, { value: v, configurable: true, writable: true });
    const sv = require('../assets/scripts/core/managers/ServiceLoader').services();
    const savedSv = Object.keys(services).map((k) => [k, Object.getOwnPropertyDescriptor(sv, k)] as const);
    for (const k of Object.keys(services)) Object.defineProperty(sv, k, { get: () => services[k], configurable: true });
    try {
        await run(cc);
    } finally {
        for (const [o, k, d] of saved) { if (d) Object.defineProperty(o, k, d); else delete o[k]; }
        for (const [k, d] of savedSv) { if (d) Object.defineProperty(sv, k, d); else delete sv[k]; }
    }
}

/** 畫面中心為原點的場景根節點（同 LifeProtoScene） */
function sceneRoot(cc: any, w: number, h: number): any {
    const root = new cc.Node('life');
    root.addComponent(cc.UITransform).setContentSize(w, h);
    return root;
}

interface Box { name: string; x0: number; y0: number; x1: number; y1: number }

/** 看得到的可點節點與底板（遮罩只擋點擊、不算） */
function collect(cc: any, root: any): { taps: Box[]; plate: Box } {
    const taps: Box[] = [];
    let plate: Box | null = null;
    const walk = (n: any, ox: number, oy: number, path: string): void => {
        if (n.active === false) return;
        const ui = n.getComponent(cc.UITransform);
        const x = ox + (n.position?.x ?? 0);
        const y = oy + (n.position?.y ?? 0);
        const name = `${path}/${n.name}`;
        if (ui) {
            const box = { name, x0: x - ui.width * ui.anchorX, y0: y - ui.height * ui.anchorY, x1: x + ui.width * (1 - ui.anchorX), y1: y + ui.height * (1 - ui.anchorY) };
            if (n.name === 'Card' || n.name === 'Panel') plate = box;
            else if (n.name !== 'Scrim' && (n._events.get('touch-end') ?? []).length > 0) taps.push(box);
        }
        for (const c of n.children) walk(c, x, y, name);
    };
    walk(root, 0, 0, '');
    if (!plate) throw new Error('找不到底板');
    return { taps, plate };
}

function problems(cc: any, root: any, w: number, h: number): string[] {
    const { taps, plate } = collect(cc, root);
    const out: string[] = [];
    const inside = (a: Box, b: Box): boolean => a.x0 >= b.x0 - 0.5 && a.y0 >= b.y0 - 0.5 && a.x1 <= b.x1 + 0.5 && a.y1 <= b.y1 + 0.5;
    const screen = { name: 'screen', x0: -w / 2, y0: -h / 2, x1: w / 2, y1: h / 2 };
    if (!inside(plate, screen)) out.push(`底板出畫面 x ${plate.x0}..${plate.x1} y ${plate.y0}..${plate.y1}`);
    for (const t of taps) {
        if (!inside(t, screen)) out.push(`出畫面 ${t.name}`);
        if (!inside(t, plate)) out.push(`出底板 ${t.name}`);
    }
    for (let i = 0; i < taps.length; i++) {
        for (let j = i + 1; j < taps.length; j++) {
            const a = taps[i];
            const b = taps[j];
            if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) out.push(`重疊 ${a.name} × ${b.name}`);
        }
    }
    assert.isTrue(taps.length > 0, '沒有任何可點節點');
    return out;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 10));

export function createLifePanelGeometrySuite(): TestSuite {
    const suite = new TestSuite('生活面板幾何');

    suite.test('雜貨鋪收購：直橫的可點節點都在畫面與底板內、不重疊', async () => {
        const api = { cmd: async () => ({ ok: true, result: { silver: 0, prices: [], rows: [], items: [] } }) };
        await withFakeCc({ api }, async (cc) => {
            const proto = require('../assets/scripts/ui/life/cocos/LifeProtoScene').LifeProtoScene.prototype;
            for (const [w, h] of SIZES) {
                const root = sceneRoot(cc, w, h);
                proto.openMarketSell.call({ node: root, w, h, t: (k: string) => k, pageReopeners: {}, pageClosers: {}, openSkillPractice() {} });
                await tick();
                const card = root.getChildByName('LifeMarketSell').getChildByName('Card');
                const rows = card.children.filter((c: any) => /^Row\d/.test(c.name));
                const guide = [card.getChildByName('GuideBtn'), card.getChildByName('GuideHit')];
                // 有貨：列都在、引導鈕不在
                rows.forEach((r: any) => { r.active = true; });
                guide.forEach((g: any) => { g.active = false; });
                assert.equals('', problems(cc, root, w, h).join('；'), `有貨 ${w}x${h}`);
                rows.forEach((r: any) => { r.active = false; });
                guide.forEach((g: any) => { g.active = true; });
                assert.equals('', problems(cc, root, w, h).join('；'), `空庫房 ${w}x${h}`);
            }
        });
    });

    suite.test('雜貨鋪：買、賣（很多作品要翻頁）、練手藝三頁都在畫面與底板內、不重疊', async () => {
        await withFakeCc({}, async (cc) => {
            const { GroceryShopPanel } = require('../assets/scripts/ui/life/cocos/GroceryShopPanel');
            const many = Array.from({ length: 30 }, (_, i) => ({ uid: `u${i}`, itemId: `i${i}`, recipeId: 'r', quality: 'q', nameKey: `n${i}`, price: 1, arrow: '', sellable: true, special: false }));
            const controller = { silver: 0, buyRows: () => many.slice(0, 8), sellRows: () => many };
            for (const [w, h] of SIZES) {
                const root = sceneRoot(cc, w, h);
                const panel = GroceryShopPanel.open(root, { t: (k: string) => k, controller, workName: (u: string) => u, onPractice() {}, onClose() {} });
                for (const tab of ['buy', 'sell', 'practice']) {
                    panel.showTab(tab);
                    assert.equals('', problems(cc, root, w, h).join('；'), `${tab} ${w}x${h}`);
                }
                // 賣的 30 件翻頁看得完
                panel.showTab('sell');
                const seen = new Set<string>();
                const plate = root.getChildByName('GroceryShopPanel').getChildByName('Panel');
                const next = plate.getChildByName('Pager').getChildByName('Next');
                for (let p = 0; p < 30; p++) {
                    for (const r of plate.getChildByName('List').children) if (r.active !== false) seen.add(r.getChildByName('Name').components?.string ?? r.getChildByName('Name').getComponent(cc.Label).string);
                    next.emit('touch-end');
                }
                assert.equals(30, seen.size, `翻頁看到的件數 ${w}x${h}`);
            }
        });
    });

    suite.test('地點偶遇：三個選項與離開鈕在畫面與底板內、不重疊', async () => {
        const { LifeEncounterModel } = require('../assets/scripts/ui/life/LifeEncounterModel');
        const model = new LifeEncounterModel(require('../assets/resources/data/life-encounter-events.json'));
        await withFakeCc({ session: { lifeEncounterModel: model, roster: [] } }, async (cc) => {
            const proto = require('../assets/scripts/ui/life/cocos/LifeProtoScene').LifeProtoScene.prototype;
            for (const [w, h] of SIZES) {
                const root = sceneRoot(cc, w, h);
                proto.openEncounter.call({ node: root, w, h, t: (k: string) => k, encounterSilverPort: () => ({}), encounterNotAppliedText: () => '' }, 'none');
                const panel = root.getChildByName('LifeEncounter').getChildByName('LifeEncounterPanelRoot').getChildByName('Panel');
                panel.children.forEach((c: any) => { c.active = true; });
                assert.equals('', problems(cc, root, w, h).join('；'), `${w}x${h}`);
            }
        });
    });

    return suite;
}
