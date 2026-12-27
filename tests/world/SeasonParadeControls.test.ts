/**
 * SeasonParadeLayer 控制測試（季末天下演出）：全部略過、連按與關閉、演出中直式／橫式切換。
 * 跑的是真正的 SeasonParadeLayer（cc 測試替身），腳本用 buildShowScript 產生。
 * 加速（兩倍速）只存在 SeasonShowLayer，沒有接到現行演出上，這裡不測。
 */
import * as fs from 'fs';
import * as path from 'path';
import type * as CcMock from '../cc.mock';
import { assert, TestSuite } from '../TestRunner';

/**
 * 用 tests/cc.mock.ts 當 cc（執行時的 register 替身沒有 Node.addChild／walk，會讓版面建不起來）。
 * 缺的靜態成員補在這裡：Sprite.SizeMode（臉的版面用到）。不改共用的 mock 檔。
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc = require('../cc.mock') as typeof CcMock;
if (!cc.Sprite.SizeMode) cc.Sprite.SizeMode = { NONE: 0, SIMPLE: 1, SLICED: 2, TILED: 3, FILLED: 4, CUSTOM: 0 };
// 頭像素材在測試裡一律「找不到」，版面走回預設字（與正式環境缺圖時相同路徑）
const mockAny = cc as unknown as Record<string, unknown>;
if (!mockAny.resources) mockAny.resources = { load: (_p: string, _t: unknown, cb: (e: unknown, a: unknown) => void) => cb(new Error('no asset in test'), null) };
type Node = CcMock.Node;
const Node = cc.Node;
import { buildShowScript, type ShowScript, type SeasonShowStageTuning } from '../../assets/scripts/core/world/SeasonShowStage';
import { demoGraded, demoRevealed, demoRumors } from '../../assets/scripts/core/world/SeasonShowDemoData';
import { captureOf } from '../../assets/scripts/core/world/SeasonShowCityCapture';
import type { GradedEvent } from '../../assets/scripts/core/world/SeasonShowTypes';

/** 不直接 import 畫面層型別：會把整個地圖面板拉進測試型別檢查，cc 測試替身沒有那些成員 */
interface ParadeLayer {
    readonly parade: { readonly steps: readonly unknown[]; readonly stepSec: number } | null;
    readonly step: number;
    readonly running: boolean;
    start(opts: { script: ShowScript; tuning: SeasonShowStageTuning; onCityCaptured(c: { eventId: string }): void; onFinish(): void }): void;
    update(dt: number): void;
    stop(): void;
    dispose(): void;
    noteProvinceFlip(flip: { provinceId: string; from: string | null; to: string }, name: string, x: number, y: number): void;
}
type ParadeLayerClass = new (host: Record<string, unknown>) => ParadeLayer;

const TUNING_PATH = path.join(__dirname, '..', '..', 'assets', 'resources', 'data', 'season-show-tuning.json');

/**
 * 載入真正的 SeasonParadeLayer，但把 WorldMapI18n 換成回傳預設中文的替身：
 * 原模組會拉進整個 ServiceLoader（遊戲系統全部），在測試替身下會卡住。
 * 替身的 tr 與沒載入語系時的真實行為相同（回傳 fallback）。
 */
function loadParadeLayerClass(): ParadeLayerClass {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Module = require('module');
    const target = require.resolve('../../assets/scripts/ui/world/SeasonParadeLayer');
    const origLoad = Module._load;
    // 整套跑時別的測試可能已用執行期的 cc 樁載入過同一批 assets/scripts 模組（例如大廳綁定），
    // 演出層的依賴會拿到沒有 destroy 的樁節點。這裡先把專案模組的快取全部拿掉，載完還原。
    const cachedScripts: Record<string, NodeJS.Module> = {};
    for (const k of Object.keys(require.cache)) {
        if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) { cachedScripts[k] = require.cache[k]!; delete require.cache[k]; }
    }
    Module._load = function (request: string, parent: unknown, isMain: boolean) {
        if (request === 'cc') return cc;
        if (typeof request === 'string' && request.endsWith('WorldMapI18n')) return { tr: (_k: string, fallback: string) => fallback };
        return origLoad.call(this, request, parent, isMain);
    };
    try {
        return require(target).SeasonParadeLayer;
    } finally {
        Module._load = origLoad;
        for (const k of Object.keys(require.cache)) {
            if (/[\\/]assets[\\/]scripts[\\/]/.test(k)) delete require.cache[k];
        }
        Object.assign(require.cache, cachedScripts);
    }
}

/** 每座城給一個固定座標（同一城每次都一樣），不會因為缺座標而漏事件 */
function pointOf(id: string): { x: number; y: number } {
    let h = 0;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
    return { x: 0.1 + (h % 80) / 100, y: 0.1 + ((h * 7) % 80) / 100 };
}

const GEO = {
    cities: [],
    roads: [],
    cityById: (id: string) => ({ id, nameKey: `city.${id}` }),
    cityPoint: (id: string) => pointOf(id),
};

const OWNERS = new Map<string, { colorHex: string; nationId?: string }>([
    ['xuchang', { colorHex: '#2f6fb8', nationId: 'cao_cao' }],
    ['chengdu', { colorHex: '#b8322a', nationId: 'liu_bei' }],
]);

/** 大事件多一點，讓步數夠多（至少三步）；另加兩筆易主與一筆叛變 */
function fixtureGraded(): GradedEvent[] {
    const extra: GradedEvent[] = [
        { event: { id: 'x_cap1', kind: 'city_captured', cityId: 'xiapi', actorIds: ['cao_cao', 'liu_bei'], magnitude: 3 }, grade: 'B', ruleId: 't' },
        { event: { id: 'x_cap2', kind: 'defection', cityId: 'chenliu', actorIds: ['liu_bei', 'cao_cao'], magnitude: 2 }, grade: 'B', ruleId: 't' },
        { event: { id: 'x_cap3', kind: 'city_captured', cityId: 'ye', actorIds: ['sun_quan', 'yuan_shao'], magnitude: 4 }, grade: 'A', ruleId: 't' },
    ];
    return [...demoGraded(), ...extra];
}

function loadTuning(): SeasonShowStageTuning {
    return JSON.parse(fs.readFileSync(TUNING_PATH, 'utf8')) as SeasonShowStageTuning;
}

/** 在子樹裡找名字相符的節點，點最後一個（最新掛上的） */
function tapNamed(root: Node, name: string): boolean {
    const found: Node[] = [];
    root.walk((n) => { if (n.name === name) found.push(n); });
    const hit = found[found.length - 1];
    if (!hit) return false;
    hit.emit(Node.EventType.TOUCH_END);
    return true;
}

class Harness {
    readonly root = new Node('root');
    readonly content = new Node('content');
    readonly script: ShowScript;
    readonly layer: ParadeLayer;
    W = 1280;
    H = 720;
    captured: string[] = [];
    finished = 0;
    done = 0;
    showing: boolean[] = [];
    centers = 0;
    zoom = 1;

    /** spread：城與城的距離倍率（推鏡要城靠得近才看得出放大） */
    constructor(spread = 1) {
        const tuning = loadTuning();
        this.script = buildShowScript({ tuning, graded: fixtureGraded(), rumorRecords: demoRumors(), revealed: demoRevealed() });
        const self = this;
        const host: Record<string, unknown> = {
            root: this.root,
            content: this.content,
            mapW: 2000,
            mapH: 1200,
            geo: () => ({
                ...GEO,
                cityPoint: (id: string) => {
                    const p = pointOf(id);
                    return { x: 0.5 + (p.x - 0.5) * spread, y: 0.5 + (p.y - 0.5) * spread };
                },
            }) as never,
            mapScale: () => self.zoom,
            unitsPerPt: () => 1,
            frame: () => ({ W: self.W, H: self.H, barH: 60, closeX: self.W / 2 - 40, closeY: self.H / 2 - 30, closeW: 60 }),
            owners: () => OWNERS,
            centerOn: () => { self.centers++; },
            zoomTo: (z: number) => { self.zoom = z; },
            panNow: () => ({ x: 0, y: 0 }),
            setShowing: (on: boolean) => { self.showing.push(on); },
            done: () => { self.done++; },
            resetView: () => { /* 測試不需要 */ },
        };
        const Layer = loadParadeLayerClass();
        this.layer = new Layer(host);
        this.layer.start({
            script: this.script,
            tuning,
            onCityCaptured: (c) => {
                this.captured.push(c.eventId);
                this.layer.noteProvinceFlip({ provinceId: `p_${c.eventId}`, from: 'liu_bei', to: 'cao_cao' }, '徐州', 0, 0);
            },
            onFinish: () => { this.finished++; },
        });
        this.stepSec = this.layer.parade!.stepSec;
    }

    /** 每步秒數（建好時記下，之後 stop 不影響） */
    readonly stepSec: number;

    /** 播完一步：給足秒數（一步多件時逐件各停一段）；特寫件要走完分鏡步驟，所以更新到換步為止 */
    advanceStep(): void {
        const from = this.layer.step;
        for (let i = 0; i < 200 && this.layer.step === from; i++) this.layer.update(this.stepSec * 20);
    }

    /** 這一局應該派送的易主事件（腳本裡所有 city_captured／defection） */
    expectedCaptures(): string[] {
        const out: string[] = [];
        this.script.events.forEach((g) => {
            const c = captureOf(g);
            if (c) out.push(c.eventId);
        });
        return out.sort();
    }
}

function sortedCopy(xs: string[]): string[] {
    return xs.slice().sort();
}

export function createSeasonParadeControlsSuite(): TestSuite {
    const suite = new TestSuite('SeasonParadeControls');

    suite.test('全部略過：第一步、中間（半步處）、最後一步都直接到清單，易主各通知一次', () => {
        const probe = new Harness();
        const steps = probe.layer.parade!.steps.length;
        assert.isTrue(steps >= 3, `步數太少，無法覆蓋首／中／末：${steps}`);
        const cases: { at: number; partial: boolean }[] = [
            { at: 0, partial: true },
            { at: Math.floor(steps / 2), partial: true },
            { at: steps - 1, partial: false },
        ];
        for (const c of cases) {
            const h = new Harness();
            for (let i = 0; i < c.at; i++) h.advanceStep();
            if (c.partial) h.layer.update(h.stepSec * 0.5);
            assert.equals(c.at, h.layer.step, `應停在第 ${c.at} 步`);
            assert.isTrue(tapNamed(h.root, 'skip'), '找不到「全部略過」鈕');
            assert.equals(steps, h.layer.step, '略過後應在清單');
            assert.isTrue(h.layer.running, '清單還開著');
            assert.equals(1, h.finished, '完成回呼只叫一次');
            assert.equals(0, h.done, '還沒按完成，不該離開');
            assert.isTrue(JSON.stringify(sortedCopy(h.captured)) === JSON.stringify(h.expectedCaptures()),
                `易主通知應與腳本一致且不重複：${h.captured.join(',')}`);
            // 清單期間再跑時間，不會再派送或換步
            const before = h.centers;
            for (let i = 0; i < 5; i++) h.layer.update(h.stepSec);
            assert.equals(steps, h.layer.step);
            assert.equals(before, h.centers);
            assert.equals(h.expectedCaptures().length, h.captured.length, '清單期間不重複派送');
        }
    });

    suite.test('整州易主通知：轉向後補回同樣張數，換下一步就收掉', () => {
        const h = new Harness();
        const notices = (): number => {
            let n = 0;
            h.content.walk((x) => { if (x.name === 'province_notice') n++; });
            return n;
        };
        const steps = h.layer.parade!.steps.length;
        for (let i = 0; i < steps && notices() === 0; i++) h.advanceStep();
        const before = notices();
        const sent = h.captured.length;
        assert.isTrue(before > 0, '測試資料要有一步跳出通知');
        h.W = 720;
        h.H = 1280;
        h.layer.update(0.01);
        assert.equals(before, notices(), '轉向後通知要還在');
        assert.equals(sent, h.captured.length, '轉向不重複派送易主');
        h.W = 1280;
        h.H = 720;
        h.layer.update(0.01);
        assert.equals(before, notices(), '再轉回來也還在，不加倍');
        tapNamed(h.root, 'skip');
        assert.equals(0, notices(), '進清單後不留通知');
        h.W = 720;
        h.layer.update(0.01);
        assert.equals(0, notices(), '清單中轉向不會把舊通知叫回來');
    });

    suite.test('連按兩次略過：完成回呼只一次、易主不重複；略過後按完成只收一次', () => {
        const h = new Harness();
        h.advanceStep();
        assert.isTrue(tapNamed(h.root, 'skip'));
        assert.isTrue(tapNamed(h.root, 'skip'), '第二次略過不應丟掉清單');
        assert.equals(1, h.finished);
        assert.equals(h.expectedCaptures().length, h.captured.length, '連按不應重複派送');
        assert.isTrue(tapNamed(h.root, 'done'), '清單的完成鈕應還在');
        assert.equals(1, h.done);
        assert.isFalse(h.layer.running);
        assert.isFalse(tapNamed(h.root, 'done'), '完成後介面已收，不應還能再按');
        assert.equals(1, h.done);
        assert.equals(1, h.finished);
        assert.equals(false, h.showing[h.showing.length - 1], '完成後演出狀態要收回');
    });

    suite.test('演出中直接關地圖（stop）：不丟例外、易主補派一次、之後不再動，onFinish 不會被叫', () => {
        const h = new Harness();
        h.advanceStep();
        h.advanceStep();
        h.layer.stop();
        assert.isFalse(h.layer.running);
        assert.equals(h.expectedCaptures().length, h.captured.length, '關閉時剩下的易主要補齊且只一次');
        assert.isTrue(JSON.stringify(sortedCopy(h.captured)) === JSON.stringify(h.expectedCaptures()));
        const centersAfterStop = h.centers;
        for (let i = 0; i < 5; i++) h.layer.update(h.stepSec);
        assert.equals(centersAfterStop, h.centers, '關閉後計時不再平移');
        assert.equals(-1, h.layer.step);
        h.layer.stop();
        h.layer.dispose();
        h.layer.dispose();
        assert.equals(0, h.finished, '關地圖不算完成（目前行為，見回報）');
        assert.equals(h.expectedCaptures().length, h.captured.length, '重複 stop／dispose 不重複派送');
    });

    suite.test('演出中由橫轉直、直轉橫：不丟例外、不重頭播、結束後歸屬正確', () => {
        const h = new Harness();
        h.advanceStep();
        assert.equals(1, h.layer.step);
        // 橫 → 直（演到第一步之後）
        h.W = 720;
        h.H = 1280;
        h.layer.update(0.016);
        assert.equals(1, h.layer.step, '轉向不應讓步數回到第一步');
        assert.isTrue(h.layer.running);
        // 直 → 橫，再接著播完
        h.W = 1280;
        h.H = 720;
        h.layer.update(0.016);
        assert.equals(1, h.layer.step);
        const steps = h.layer.parade!.steps.length;
        for (let i = 1; i < steps; i++) h.advanceStep();
        assert.equals(steps, h.layer.step, '接著播完應進清單');
        assert.equals(1, h.finished, '完成回呼只一次');
        assert.isTrue(JSON.stringify(sortedCopy(h.captured)) === JSON.stringify(h.expectedCaptures()),
            `轉向後易主通知應一致不重複：${h.captured.join(',')}`);
    });

    suite.test('清單中轉向：仍在清單、完成回呼不重叫，完成鈕仍可用', () => {
        const h = new Harness();
        assert.isTrue(tapNamed(h.root, 'skip'));
        h.W = 720;
        h.H = 1280;
        h.layer.update(0.016);
        assert.equals(h.layer.parade!.steps.length, h.layer.step, '轉向後仍在清單');
        assert.equals(1, h.finished, '轉向不重叫完成');
        assert.isTrue(tapNamed(h.root, 'done'), '轉向後完成鈕應還在');
        assert.equals(1, h.done);
        assert.isFalse(h.layer.running);
    });

    suite.test('無轉向的完整播放作基準：播完進清單、易主一次、完成回呼一次', () => {
        const h = new Harness();
        const steps = h.layer.parade!.steps.length;
        for (let i = 0; i < steps; i++) h.advanceStep();
        assert.equals(steps, h.layer.step);
        assert.equals(1, h.finished);
        assert.isTrue(JSON.stringify(sortedCopy(h.captured)) === JSON.stringify(h.expectedCaptures()));
    });

    /** 播到第一個特寫件；回傳它的事件 id */
    const toCloseup = (h: Harness): string => {
        const inner = h.layer as unknown as { _event: { eventId: string } | null };
        for (let i = 0; i < 200 && !inner._event; i++) h.advanceStep();
        assert.isTrue(!!inner._event, '測試資料要有特寫件');
        return inner._event!.eventId;
    };
    const stepOf = (h: Harness): string | null => {
        const run = (h.layer as unknown as { _event: { state: { steps: string[]; index: number } } | null })._event;
        return run ? run.state.steps[run.state.index] : null;
    };
    const count = (root: Node, name: string): number => {
        let n = 0;
        root.walk((x) => { if (x.name === name) n++; });
        return n;
    };
    const tap = (h: Harness): void => (h.layer as unknown as { onBlankTap(): void }).onBlankTap();

    suite.test('特寫件：依分鏡步驟點一下前進，結果步才換歸屬，走完鏡頭倍率還原', () => {
        const h = new Harness(0.01);
        const id = toCloseup(h);
        const isCapture = h.expectedCaptures().indexOf(id) >= 0;
        const seen: string[] = [];
        const running = (): boolean => (h.layer as unknown as { _event: { eventId: string } | null })._event?.eventId === id;
        for (let i = 0; i < 10 && running() && stepOf(h); i++) {
            const step = stepOf(h)!;
            seen.push(step);
            if (step === 'clear' || step === 'push' || step === 'firstActor') {
                assert.isTrue(h.captured.indexOf(id) < 0, `${step} 不該先換歸屬`);
            }
            if (step === 'result' && isCapture) assert.isTrue(h.captured.indexOf(id) >= 0, '結果步要換歸屬');
            if (step === 'push') h.layer.update(1);
            if (step === 'push') assert.isTrue(h.zoom > 1 || stepOf(h) !== 'push', '推鏡要放大');
            if (stepOf(h) === step) tap(h);
        }
        assert.equals('clear', seen[0]);
        assert.equals('result,panel', seen.slice(-2).join(), seen.join(','));
        h.layer.update(1); // 收場淡出
        // 下一件若也是特寫，它從清場步重新開始（倍率 1）
        assert.equals(1, h.zoom, '走完要還原倍率');
        assert.isTrue(count(h.root, 'event_show') <= 1, '特寫畫面不疊加');
    });

    suite.test('說明面板：字最多三行、章節軸節點＝本季特寫件且本件打勾、點一下淡回', () => {
        const h = new Harness(0.01);
        const id = toCloseup(h);
        for (let i = 0; i < 10 && stepOf(h) !== 'panel'; i++) tap(h);
        h.layer.update(1);
        const lines = count(h.root, 'panel_line');
        assert.isTrue(lines >= 0 && lines <= 3, `行數 ${lines}`);
        assert.equals(1, count(h.root, 'chapter_done'), '第一件只打一個勾');
        const nodes = count(h.root, 'chapter_done') + count(h.root, 'chapter');
        assert.isTrue(nodes >= 1 && nodes <= h.script.closeups.length, `節點 ${nodes}`);
        tap(h);
        const running = (): boolean => (h.layer as unknown as { _event: { eventId: string } | null })._event?.eventId === id;
        assert.isTrue(running(), '面板點一下先淡出');
        h.layer.update(1);
        assert.isFalse(running());
    });

    suite.test('特寫中略過或關地圖：鏡頭倍率還原、特寫畫面收掉、易主補齊', () => {
        for (const leave of ['skip', 'stop']) {
            const h = new Harness(0.01);
            toCloseup(h);
            tap(h);
            h.layer.update(1);
            assert.isTrue(h.zoom > 1, '推鏡中');
            if (leave === 'skip') assert.isTrue(tapNamed(h.root, 'skip'), '特寫中要有「全部略過」');
            else h.layer.stop();
            assert.equals(1, h.zoom, leave);
            assert.equals(0, count(h.root, 'event_show'), leave);
            assert.equals(0, count(h.content, 'event_show_map'), leave);
            assert.isTrue(JSON.stringify(sortedCopy(h.captured)) === JSON.stringify(h.expectedCaptures()), leave);
        }
    });

    suite.test('特寫中轉向：停在同一步、畫面只有一份', () => {
        const h = new Harness(0.01);
        toCloseup(h);
        tap(h);
        tap(h);
        const step = stepOf(h);
        h.W = 412;
        h.H = 892;
        h.layer.update(0.01);
        assert.equals(step, stepOf(h));
        assert.equals(1, count(h.root, 'event_show'));
        assert.equals(1, count(h.content, 'event_show_map'));
    });

    return suite;
}
