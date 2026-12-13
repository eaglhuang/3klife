// PROG-2-10926：部隊踏入 buff 格的格面回饋（光環、粒子、倍數跳動）時間軸與設定檔契約（headless，run-cli suite）
import { REDUCE_MOTION_KEY, loadReduceMotionPref, parseReduceMotion } from '../assets/scripts/core/systems/BattleSettingsView';
import {
  DEFAULT_TILE_BUFF_STEP_FX_CONFIG,
  acquirePoolSlot,
  cellHalfWidthFromProbe,
  parseTileBuffStepFxConfig,
  stepFxBumpScale,
  stepFxParticleAt,
  stepFxRing,
  stepFxStaticFrame,
  stepFxToneOf,
  type StepFxParticle,
} from '../assets/scripts/battle/shared/TileBuffStepFxMath';
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/data/tile-buff-step-fx.json'), 'utf8'));
const HEX = /^#[0-9A-Fa-f]{6}$/;

export function createTileBuffStepFxSuite(): TestSuite {
    const suite = new TestSuite('TileBuffStepFx');

    suite.test('光環：起點是起始半徑且不透明，終點是結束半徑且全透明，半徑單調變大', () => {
        const a = stepFxRing(0, 14, 60);
        const b = stepFxRing(1, 14, 60);
        assert.equals(14, a.radius);
        assert.equals(1, a.alpha);
        assert.equals(60, b.radius);
        assert.equals(0, b.alpha);
        let prev = -Infinity;
        for (let i = 0; i <= 10; i++) {
            const r = stepFxRing(i / 10, 14, 60).radius;
            assert.isTrue(r >= prev, `第 ${i} 步半徑倒退`);
            prev = r;
        }
    });

    suite.test('光環：超出 0～1 的進度夾住，不會飛出範圍或透明度變負數', () => {
        const over = stepFxRing(3, 14, 60);
        const under = stepFxRing(-2, 14, 60);
        assert.equals(60, over.radius);
        assert.equals(0, over.alpha);
        assert.equals(14, under.radius);
        assert.equals(1, under.alpha);
    });

    suite.test('倍數跳動：一開始與結束都是 1 倍，中段到峰值，超過時長後恢復 1', () => {
        assert.equals(1, stepFxBumpScale(0, 1.5, 0.3));
        const mid = stepFxBumpScale(0.15, 1.5, 0.3);
        assert.isTrue(Math.abs(mid - 1.5) < 1e-9, `峰值應為 1.5，實得 ${mid}`);
        assert.equals(1, stepFxBumpScale(0.3, 1.5, 0.3));
        assert.equals(1, stepFxBumpScale(1, 1.5, 0.3));
        assert.equals(1, stepFxBumpScale(-0.1, 1.5, 0.3));
    });

    suite.test('倍數跳動：時長為 0 或負數時不出錯，直接是 1 倍', () => {
        assert.equals(1, stepFxBumpScale(0.1, 1.5, 0));
        assert.equals(1, stepFxBumpScale(0.1, 1.5, -1));
        assert.equals(1, stepFxBumpScale(0.1, 1.5, NaN));
    });

    suite.test('粒子：數量由設定決定，每顆角度不同（彼此不重疊）', () => {
        const opts = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const out: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
        const seen = new Set<string>();
        for (let i = 0; i < 10; i++) {
            stepFxParticleAt(i, 10, 0.5, opts, 42, out);
            seen.add(`${out.x.toFixed(3)},${out.y.toFixed(3)}`);
        }
        assert.equals(10, seen.size);
    });

    suite.test('粒子：起手在踏入點、透明度由 1 降到 0，飛得越久越遠、越小', () => {
        const opts = { speedPx: 100, gravityPx: 60, radiusPx: 3 };
        const out: StepFxParticle = { x: 0, y: 0, alpha: 0, radius: 0 };
        stepFxParticleAt(2, 8, 0, opts, 7, out);
        assert.isTrue(Math.abs(out.x) < 1e-9 && Math.abs(out.y) < 1e-9, '起手應在原點');
        assert.equals(1, out.alpha);
        const r0 = out.radius;
        stepFxParticleAt(2, 8, 1, opts, 7, out);
        assert.equals(0, out.alpha);
        assert.isTrue(out.radius < r0, '壽命末段粒子應縮小');
        const flat = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const near = stepFxParticleAt(2, 8, 0.2, flat, 7, { x: 0, y: 0, alpha: 0, radius: 0 });
        const far = stepFxParticleAt(2, 8, 0.8, flat, 7, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.isTrue(Math.hypot(far.x, far.y) > Math.hypot(near.x, near.y), '離開原點的距離應隨時間增加');
    });

    suite.test('粒子：同種子結果一致（可重播）；不同種子方向有別（不是每次都同一個扇形）', () => {
        const opts = { speedPx: 100, gravityPx: 0, radiusPx: 3 };
        const a = stepFxParticleAt(1, 10, 0.5, opts, 5, { x: 0, y: 0, alpha: 0, radius: 0 });
        const b = stepFxParticleAt(1, 10, 0.5, opts, 5, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.equals(a.x, b.x);
        assert.equals(a.y, b.y);
        const c = stepFxParticleAt(1, 10, 0.5, opts, 6, { x: 0, y: 0, alpha: 0, radius: 0 });
        assert.isTrue(Math.abs(a.x - c.x) > 1e-6 || Math.abs(a.y - c.y) > 1e-6, '不同種子應有不同方向');
    });

    suite.test('減少動態：只有明確存成 1 或 true 才開啟；缺值、空字串或亂寫一律關閉', () => {
        assert.equals('3klife.reduceMotion', REDUCE_MOTION_KEY);
        assert.isTrue(parseReduceMotion('1'));
        assert.isTrue(parseReduceMotion('true'));
        assert.isFalse(parseReduceMotion(null));
        assert.isFalse(parseReduceMotion(undefined));
        assert.isFalse(parseReduceMotion(''));
        assert.isFalse(parseReduceMotion('0'));
        assert.isFalse(parseReduceMotion('yes'));
    });

    suite.test('顏色組：減益走 loss、增益走 gain', () => {
        assert.equals('loss', stepFxToneOf(true));
        assert.equals('gain', stepFxToneOf(false));
    });

    suite.test('設定檔契約：JSON 本身逐欄都合法，解析後與原檔一致（沒有欄位被退回預設）', () => {
        const parsed = parseTileBuffStepFxConfig(cfg);
        for (const key of ['durationSec', 'boxRatio', 'poolMax']) assert.equals(cfg[key], (parsed as any)[key], key);
        for (const group of ['ring', 'particles', 'bump', 'label', 'gain', 'loss']) {
            for (const key of Object.keys(cfg[group])) {
                assert.equals(cfg[group][key], (parsed as any)[group][key], `${group}.${key} 被退回預設，代表 JSON 值不合法`);
            }
        }
    });

    suite.test('設定檔契約：長度全是比例（沒有 px 欄位），池大小與粒子數在手機可承受範圍', () => {
        const text = JSON.stringify(cfg);
        assert.isFalse(/Px"/.test(text), '設定檔不應再有寫死像素的欄位');
        assert.isTrue(cfg.poolMax >= 1 && cfg.poolMax <= 6, '池大小 1～6（手機記憶體優先）');
        assert.isTrue(cfg.particles.count >= 4 && cfg.particles.count <= 24, '粒子數 4～24');
        assert.isTrue(cfg.ring.endRatio > cfg.ring.startRatio, '光環要往外擴');
    });

    suite.test('設定檔契約：增益與減益都有合法色碼，且兩組顏色不同', () => {
        for (const tone of ['gain', 'loss']) {
            for (const key of ['ring', 'particle', 'text']) {
                assert.isTrue(HEX.test(cfg[tone][key]), `${tone}.${key} 應為 #RRGGBB，實得 ${cfg[tone][key]}`);
            }
        }
        assert.isTrue(cfg.gain.particle !== cfg.loss.particle, '增益與減益粒子要分得出來');
        assert.isTrue(cfg.gain.ring !== cfg.loss.ring, '增益與減益光環要分得出來');
    });

    suite.test('設定解析：整份壞掉（null、字串、陣列、數字）都回完整預設，不拋例外', () => {
        for (const bad of [null, undefined, 'x', 42, [], true]) {
            const c = parseTileBuffStepFxConfig(bad);
            assert.equals(JSON.stringify(DEFAULT_TILE_BUFF_STEP_FX_CONFIG), JSON.stringify(c));
        }
    });

    suite.test('設定解析：缺 ring／particles／bump／label 任一整塊，都退回該塊預設，沒有 NaN', () => {
        for (const drop of ['ring', 'particles', 'bump', 'label', 'gain', 'loss']) {
            const raw = JSON.parse(JSON.stringify(cfg));
            delete raw[drop];
            const c = parseTileBuffStepFxConfig(raw) as any;
            assert.equals(JSON.stringify((DEFAULT_TILE_BUFF_STEP_FX_CONFIG as any)[drop]), JSON.stringify(c[drop]), `缺 ${drop}`);
            assert.isTrue(!JSON.stringify(c).includes('null'), `缺 ${drop} 後出現 null（NaN 序列化成 null）`);
        }
    });

    suite.test('設定解析：單欄壞值（NaN、字串、負數、超大、壞色碼）只退回那一欄，其餘照設定檔', () => {
        const raw = JSON.parse(JSON.stringify(cfg));
        raw.durationSec = 'abc';
        raw.ring.startRatio = NaN;
        raw.particles.count = -5;
        raw.particles.speedRatio = 1e9;
        raw.gain.ring = 'green';
        raw.poolMax = 99;
        raw.bump.scale = 2;
        const c = parseTileBuffStepFxConfig(raw);
        const d = DEFAULT_TILE_BUFF_STEP_FX_CONFIG;
        assert.equals(d.durationSec, c.durationSec);
        assert.equals(d.ring.startRatio, c.ring.startRatio);
        assert.equals(d.particles.count, c.particles.count);
        assert.equals(d.particles.speedRatio, c.particles.speedRatio);
        assert.equals(d.gain.ring, c.gain.ring);
        assert.equals(d.poolMax, c.poolMax);
        assert.equals(2, c.bump.scale);
        assert.equals(cfg.loss.ring, c.loss.ring);
    });

    suite.test('設定解析：光環結束半徑不大於起始時自動校正；粒子壽命與跳動時長不超過整段時長；粒子數取整', () => {
        const raw = JSON.parse(JSON.stringify(cfg));
        raw.ring.startRatio = 1.5;
        raw.ring.endRatio = 0.5;
        raw.durationSec = 0.3;
        raw.particles.lifeSec = 1.5;
        raw.bump.sec = 1.2;
        raw.particles.count = 7.6;
        const c = parseTileBuffStepFxConfig(raw);
        assert.isTrue(c.ring.endRatio > c.ring.startRatio);
        assert.equals(0.3, c.particles.lifeSec);
        assert.equals(0.3, c.bump.sec);
        assert.equals(8, c.particles.count);
    });

    interface FakeSlot { id: number; alive: boolean; busy: boolean; elapsed: number }
    const pool = (slots: FakeSlot[], max: number, next: { n: number }) =>
        acquirePoolSlot<FakeSlot>(slots, max, s => s.alive, s => s.busy, s => s.elapsed,
            () => ({ id: ++next.n, alive: true, busy: false, elapsed: 0 }));

    suite.test('節點池：沒有閒置就新建，達上限前每次都不同槽', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        const a = pool(slots, 3, next); a.busy = true;
        const b = pool(slots, 3, next); b.busy = true;
        const c = pool(slots, 3, next); c.busy = true;
        assert.equals(3, slots.length);
        assert.isTrue(a !== b && b !== c && a !== c);
    });

    suite.test('節點池：播完（busy=false）的槽會被重用，不再新建', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        const a = pool(slots, 3, next); a.busy = true;
        pool(slots, 3, next).busy = true;
        a.busy = false;
        const again = pool(slots, 3, next);
        assert.isTrue(again === a, '應重用閒置的槽');
        assert.equals(2, slots.length);
        assert.equals(2, next.n);
    });

    suite.test('節點池：滿了回收播得最久的那一個，不超過上限', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        for (let i = 0; i < 3; i++) { const s = pool(slots, 3, next); s.busy = true; s.elapsed = [0.1, 0.5, 0.3][i]; }
        const recycled = pool(slots, 3, next);
        assert.equals(2, recycled.id, '應回收 elapsed 最大（0.5）的第 2 個');
        assert.equals(3, slots.length);
    });

    suite.test('節點池：已銷毀的節點（換場後）被移出並重建新槽，不會回傳失效槽', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        const a = pool(slots, 2, next); a.busy = true;
        const b = pool(slots, 2, next); b.busy = false;
        a.alive = false;
        b.alive = false; // 整個地面層被銷毀：兩個槽節點都失效，其中一個還是閒置狀態
        const fresh = pool(slots, 2, next);
        assert.isTrue(fresh.alive, '回傳的槽必須有效');
        assert.isTrue(fresh !== a && fresh !== b);
        assert.equals(1, slots.length, '失效槽應被移除');
        assert.equals(3, next.n, '應重建一個新槽');
    });

    suite.test('節點池：池滿且其中一個失效時，優先重建，不回收仍在播的有效槽', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        const a = pool(slots, 2, next); a.busy = true; a.elapsed = 0.4;
        const b = pool(slots, 2, next); b.busy = true; b.elapsed = 0.2;
        b.alive = false;
        const got = pool(slots, 2, next);
        assert.isTrue(got !== a && got !== b, '應新建而不是搶 a');
        assert.equals(2, slots.length);
    });

    suite.test('節點池：上限小於 1 或非整數時至少給 1 個', () => {
        const slots: FakeSlot[] = [];
        const next = { n: 0 };
        const a = pool(slots, 0, next); a.busy = true;
        pool(slots, 0, next);
        assert.equals(1, slots.length);
    });

    suite.test('減少動態：loadReduceMotionPref 讀 localStorage 3klife.reduceMotion（1 → 靜態呈現，其餘 → 完整播放）', () => {
        const g = globalThis as { localStorage?: unknown };
        const saved = g.localStorage;
        const store = new Map<string, string>();
        g.localStorage = { getItem: (k: string) => (store.has(k) ? store.get(k)! : null) };
        try {
            assert.isFalse(loadReduceMotionPref(), '沒存值預設播放');
            store.set('3klife.reduceMotion', '1');
            assert.isTrue(loadReduceMotionPref());
            store.set('3klife.reduceMotion', '0');
            assert.isFalse(loadReduceMotionPref());
            store.set('3klife.reduceMotion', 'true');
            assert.isTrue(loadReduceMotionPref(), "'true' 也開啟");
            store.delete('3klife.reduceMotion');
            store.set('3klife.juicePrefs', JSON.stringify({ reduceMotion: true }));
            assert.isTrue(loadReduceMotionPref(), '打擊感偏好的 reduceMotion 也算開啟（與擊殺 SP 飛入同一入口）');
            g.localStorage = { getItem: () => { throw new Error('denied'); } };
            assert.isFalse(loadReduceMotionPref(), '讀取丟例外時視為關閉減少動態');
        } finally {
            g.localStorage = saved;
        }
    });

    suite.test('格寬基準：相鄰格投影位移取較大者的一半；量不到、非有限數或 0 退回預設', () => {
        assert.equals(50, cellHalfWidthFromProbe(100, 30, 60));
        assert.equals(45, cellHalfWidthFromProbe(-20, -90, 60), '方向相反也取絕對值');
        assert.equals(60, cellHalfWidthFromProbe(0, 0, 60));
        assert.equals(60, cellHalfWidthFromProbe(NaN, Infinity, 60));
        assert.equals(40, cellHalfWidthFromProbe(NaN, 80, 60), '一邊壞掉仍用另一邊');
    });

    suite.test('減少動態：靜態呈現的半徑固定，前段全亮、末段淡出到 0', () => {
        const a = stepFxStaticFrame(0, 14, 60, 0.6);
        const mid = stepFxStaticFrame(0.6, 14, 60, 0.6);
        const late = stepFxStaticFrame(0.8, 14, 60, 0.6);
        const end = stepFxStaticFrame(1, 14, 60, 0.6);
        assert.equals(37, a.radius);
        assert.equals(37, end.radius);
        assert.equals(1, a.alpha);
        assert.equals(1, mid.alpha);
        assert.isTrue(late.alpha > 0 && late.alpha < 1, `${late.alpha}`);
        assert.equals(0, end.alpha);
    });

    suite.test('減少動態：踏入回饋不再整段略過，改走靜態分支', () => {
        const fx = fs.readFileSync(path.join(__dirname, '../assets/scripts/battle/views/TileBuffStepFx.ts'), 'utf8');
        assert.isFalse(/loadReduceMotionPref\(\)\)\s*return/.test(fx), '減少動態不可直接 return');
        assert.isTrue(fx.includes('slot.calm = loadReduceMotionPref();'));
        assert.isTrue(fx.includes('stepFxStaticFrame('));
    });

    suite.test('減少動態：parseReduceMotion 只認 1 與 true', () => {
        assert.isTrue(parseReduceMotion('1'));
        assert.isTrue(parseReduceMotion('true'));
        assert.isFalse(parseReduceMotion('on'));
        assert.isFalse(parseReduceMotion(null));
    });

    suite.test('draw 不每幀配置：粒子參數用模組層暫存物件、TileBuffMarkers 不再把 60 當格寬', () => {
        const fx = fs.readFileSync(path.join(__dirname, '../assets/scripts/battle/views/TileBuffStepFx.ts'), 'utf8');
        assert.isTrue(fx.includes('particleOptsScratch'));
        assert.isFalse(/const opts = \{/.test(fx), 'draw 內不可每幀 new opts');
        const markers = fs.readFileSync(path.join(__dirname, '../assets/scripts/battle/views/TileBuffMarkers.ts'), 'utf8');
        assert.isFalse(markers.includes('() => PLATE_RX)'), '踏入回饋長度基準要取真實格寬');
    });

    return suite;
}
