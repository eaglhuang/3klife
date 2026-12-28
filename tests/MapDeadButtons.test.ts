/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/** MapDeadButtons.test.ts — 大地圖、外交、征伐的點擊一定有反應：不留空按鈕、不卡住、不穿到蓋住的城、失敗要說。 */
import { assert, TestSuite } from './TestRunner';

const load = (path: string): any => require(path);
const make = (path: string, name: string, fields: Record<string, unknown>): any => {
    const obj = Object.create(load(path)[name].prototype);
    Object.assign(obj, fields);
    return obj;
};

/** 季末演出清單：記下畫了哪幾顆鈕（節點一律用假的，只看按鈕呼叫） */
function listButtons(steps: number[][]): Array<{ name: string; x: number }> {
    const Module = require('module');
    const cc = require('./cc.mock');
    const original = Module._load;
    const cached: Record<string, unknown> = {};
    for (const k of Object.keys(require.cache)) {
        if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) { cached[k] = require.cache[k]; delete require.cache[k]; }
    }
    Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
        return request === 'cc' ? cc : original.apply(this, [request, ...rest]);
    };
    try {
        const host = {
            content: new cc.Node('content'), root: new cc.Node('root'), unitsPerPt: () => 1.85, resetView: () => undefined,
            frame: () => ({ W: 1280, H: 720, barH: 60, closeX: 600, closeY: 320, closeW: 40 }),
        };
        const { SeasonParadeLayer } = require('../assets/scripts/ui/world/SeasonParadeLayer');
        const layer: any = new SeasonParadeLayer(host);
        const buttons: Array<{ name: string; x: number }> = [];
        Object.assign(layer, {
            _ui: new cc.Node('ui'), _parade: { items: [], groups: [], steps, reveals: [] },
            _button: (_p: unknown, name: string, _key: string, x: number) => { buttons.push({ name, x }); },
            _endEvent: () => undefined, _uiAlpha: () => undefined, _animate: () => undefined, _drawHeader: () => undefined,
        });
        layer._showList();
        return buttons;
    } finally {
        Module._load = original;
        for (const k of Object.keys(require.cache)) if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) delete require.cache[k];
        Object.assign(require.cache, cached);
    }
}

function warShow(): { layer: any; closed: () => number } {
    let closed = 0;
    const layer = make('../assets/scripts/ui/world/WorldWarShowLayer', 'WorldWarShowLayer', {
        _disposed: false, _plan: null, _timeline: null, _waited: 0, _tryStart: () => undefined, _onClose: () => { closed++; },
    });
    return { layer, closed: () => closed };
}

/** 一次單指點擊；回傳有沒有走到點城 */
function tapMap(x: number, y: number, cardOpen: boolean): boolean {
    const { UITransform } = require('cc');
    const { PointerTracker } = load('../assets/scripts/ui/world/WorldMapTopBar');
    let picked = false;
    // 面板 1280×720、原點在中心；傳進來的座標就當面板座標
    const panelUi = { width: 1280, height: 720, convertToNodeSpaceAR: (v: { x: number; y: number }) => v };
    const node = { getComponent: (c: unknown) => (c === UITransform ? panelUi : null) };
    const panel = make('../assets/scripts/ui/world/WorldMapPanel', 'WorldMapPanel', {
        _pointers: new PointerTracker(), _war: null, _show: null, _moved: 0, _barH: 60, _content: {},
        _card: { active: cardOpen, position: { x: -400, y: -250 }, getComponent: () => ({ width: 300, height: 104 }) },
        _pickAt: () => { picked = true; },
    });
    Object.defineProperty(panel, 'node', { value: node });
    panel._pointers.start(1, x, y, Date.now());
    panel._onTouchEnd({ propagationStopped: false, target: node, getID: () => 1, getUILocation: () => ({ x, y }) });
    return picked;
}

/** 外交／征伐頁存檔丟錯後，畫面上留的那一句 */
async function noteAfterFailure(path: string, name: string, saves?: boolean): Promise<string> {
    const { services } = load('../assets/scripts/core/managers/ServiceLoader');
    const loader = services() as any;
    const old = Object.getOwnPropertyDescriptor(loader, 'i18n');
    Object.defineProperty(loader, 'i18n', { configurable: true, get: () => ({ t: (k: string) => k, tr: (_k: string, zh: string) => zh }) });
    try {
        let rendered = 0;
        const page = make(path, name, { _busy: false, _note: '', _page: { render: () => { rendered++; } }, node: { active: true } });
        await page._run(async () => { throw new Error('save'); }, saves);
        assert.equals(1, rendered);
        assert.isFalse(page._busy);
        return page._note;
    } finally {
        if (old) Object.defineProperty(loader, 'i18n', old); else Reflect.deleteProperty(loader, 'i18n');
    }
}

export function createMapDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('MapDeadButtons (大地圖按了要有反應)');
    const FAILED = '存檔沒有成功，之後自動存檔時會再試一次';

    suite.test('季末清單沒有可重看的步驟：不放「重看」，「完成」置中', () => {
        assert.equals('done@0', listButtons([]).map((b) => `${b.name}@${b.x}`).join());
    });

    suite.test('季末清單有步驟：「重看」與「完成」照舊', () => {
        assert.equals('replay@-60,done@60', listButtons([[0]]).map((b) => `${b.name}@${b.x}`).join());
    });

    suite.test('戰事素材一直沒到：等夠久後點一下能離開，不卡在沒有按鈕的地圖', () => {
        const { layer, closed } = warShow();
        layer.update(1);
        layer.tap();
        assert.equals(0, closed(), '剛開圖還在載入，點了不收');
        layer.update(2.5);
        layer.tap();
        assert.equals(1, closed());
    });

    suite.test('點資訊卡或標題列：不點到底下蓋住的城；點空地照常', () => {
        assert.isFalse(tapMap(-400, -250, true), '資訊卡');
        assert.isFalse(tapMap(0, 340, false), '標題列');
        assert.isTrue(tapMap(0, 0, true), '空地');
        assert.isTrue(tapMap(-400, -250, false), '卡收起後同一點可點');
    });

    suite.test('征伐、外交存檔失敗：畫面上說一聲', async () => {
        assert.equals(FAILED, await noteAfterFailure('../assets/scripts/ui/coreux/CampaignPage', 'CampaignPage'));
        assert.equals(FAILED, await noteAfterFailure('../assets/scripts/ui/coreux/DiplomacyPage', 'DiplomacyPage'));
        assert.equals('', await noteAfterFailure('../assets/scripts/ui/coreux/DiplomacyPage', 'DiplomacyPage', false), '打聽消息不冒充存檔失敗');
    });

    return suite;
}
