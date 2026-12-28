/**
 * TenYearTrialConfig.test.ts — 十歲歷練設定資料（ten-year-trial.json）與驗證器
 *
 * 涵蓋：真實設定通過驗證、機率表總和 100%、盤面格數與 §6.2 數量、寶物與事件數量、
 * 壞資料（缺欄、權重錯、格數錯、分岔段長度錯、重複 id）全部回報錯誤、種子推導。
 */
import { TestSuite, assert } from './TestRunner';
import { loadTrialConfig, deriveTrialSeed, TRIAL_ROUTE_IDS } from '../assets/scripts/core/systems/TenYearTrialConfig';
import rawConfig from '../assets/resources/data/ten-year-trial.json';

function clone<T>(v: T): any {
    return JSON.parse(JSON.stringify(v));
}

function expectInvalid(label: string, mutate: (d: any) => void, mustContain: string): void {
    const d = clone(rawConfig);
    mutate(d);
    const r = loadTrialConfig(d);
    assert.isFalse(r.ok, `${label}: should be invalid`);
    if (!r.ok) {
        const joined = r.errors.join('\n');
        assert.isTrue(joined.indexOf(mustContain) >= 0, `${label}: expected error containing "${mustContain}", got:\n${joined}`);
    }
}

export function createTenYearTrialConfigSuite(): TestSuite {
    const suite = new TestSuite('TenYearTrialConfig');

    suite.test('真實設定檔通過驗證', () => {
        const r = loadTrialConfig(rawConfig);
        assert.isTrue(r.ok, r.ok ? '' : r.errors.join('; '));
        assert.isTrue(rawConfig.provisional === true, 'data must be marked provisional');
    });

    suite.test('四條路都存在，各 24 格、2 處岔路、12 條事件、8 件寶物（§5.2、§6.1、§6.2、§7.4）', () => {
        for (const route of TRIAL_ROUTE_IDS) {
            const p: any = (rawConfig as any).paths[route];
            assert.equals(24, p.cells.length, `${route} cells`);
            assert.equals(2, p.forks.length, `${route} forks`);
            assert.equals(12, p.events.length, `${route} events`);
            assert.equals(8, p.treasures.length, `${route} treasures`);
        }
    });

    suite.test('每張盤面的中間格數量符合 §6.2（屬性 7、事件 5、寶物 3、試煉 1、貴人 1、機緣 2、岔路 2、風景 1）', () => {
        const want: Record<string, number> = { attr: 7, event: 5, treasure: 3, trial: 1, noble: 1, chance: 2, fork: 2, scenery: 1 };
        for (const route of TRIAL_ROUTE_IDS) {
            const cells: string[] = (rawConfig as any).paths[route].cells;
            const got: Record<string, number> = {};
            for (let i = 1; i < 23; i++) got[cells[i]] = (got[cells[i]] || 0) + 1;
            for (const k of Object.keys(want)) assert.equals(want[k], got[k] || 0, `${route} ${k}`);
        }
    });

    suite.test('機率表總和皆為 100%（屬性檔位、險路檔位、寶物稀有度、機緣、搏的成敗、險路搏）', () => {
        const sum = (arr: number[]): number => arr.reduce((a, b) => a + b, 0);
        const d: any = rawConfig;
        assert.equals(100, sum(d.attrTiers.map((t: any) => t.weight)), 'attrTiers');
        assert.equals(100, sum(d.riskyTierWeights), 'riskyTierWeights');
        assert.equals(100, sum(d.treasureRarity.map((t: any) => t.weight)), 'treasureRarity');
        assert.equals(100, d.chance.rerollWeight + d.chance.controlItemWeight + d.chance.refundWeight, 'chance');
        assert.equals(100, d.event.gambleWinWeight + d.event.gambleLoseWeight, 'gamble');
        assert.equals(100, d.event.riskyWinWeight + d.event.riskyLoseWeight, 'risky gamble');
    });

    suite.test('屬性檔位數值與機率照規格（凡 2/60、良 4/28、精 8/10、絕 15/2；險路 45/30/20/5）', () => {
        const d: any = rawConfig;
        assert.equals(2, d.attrTiers[0].points);
        assert.equals(60, d.attrTiers[0].weight);
        assert.equals(15, d.attrTiers[3].points);
        assert.equals(2, d.attrTiers[3].weight);
        assert.equals(45, d.riskyTierWeights[0]);
        assert.equals(5, d.riskyTierWeights[3]);
    });

    suite.test('寶物每個稀有度 1~4 在每條路都至少有 2 件（§7.4 每級兩件）', () => {
        for (const route of TRIAL_ROUTE_IDS) {
            const pool: any[] = (rawConfig as any).paths[route].treasures;
            for (let r = 1; r <= 4; r++) {
                const n = pool.filter(t => t.rarity === r).length;
                assert.equals(2, n, `${route} rarity ${r}`);
            }
        }
    });

    suite.test('控骰道具上限 3 次，且只有三種（§6.4）', () => {
        const d: any = rawConfig;
        assert.equals(3, d.controlItems.maxPerTrip);
        assert.equals(3, d.controlItems.items.length);
    });

    suite.test('所有使用者可見文字皆為非空 zhTW 字串', () => {
        const hasCjk = (s: string): boolean => /[\u4e00-\u9fff]/.test(s);
        for (const route of TRIAL_ROUTE_IDS) {
            const p: any = (rawConfig as any).paths[route];
            assert.isTrue(hasCjk(p.name), `${route} name`);
            for (const e of p.events) {
                assert.isTrue(hasCjk(e.title) && hasCjk(e.prompt) && hasCjk(e.steady.label) && hasCjk(e.gamble.label), `${route} event ${e.id}`);
            }
            for (const o of p.ending.options) assert.isTrue(hasCjk(o.label), `${route} ending option`);
        }
    });

    suite.test('壞資料：缺少整段 board 回報錯誤', () => {
        expectInvalid('missing board', d => { delete d.board; }, 'board');
    });

    suite.test('壞資料：權重總和不是 100 回報錯誤', () => {
        expectInvalid('attr weight', d => { d.attrTiers[0].weight = 61; }, 'attrTiers.weight');
        expectInvalid('risky weight', d => { d.riskyTierWeights[0] = 46; }, 'riskyTierWeights');
        expectInvalid('chance weight', d => { d.chance.rerollWeight = 70; }, 'chance');
    });

    suite.test('壞資料：盤面格數或中間格數量不符回報錯誤', () => {
        expectInvalid('cells length', d => { d.paths.martial.cells.pop(); }, 'cells');
        expectInvalid('count mismatch', d => { d.paths.leader.cells[1] = 'scenery'; }, 'scenery');
    });

    suite.test('壞資料：岔路段長度錯（險路須 3 格、穩路須 5 格）回報錯誤', () => {
        expectInvalid('risky length', d => { d.paths.civil.forks[0].risky.cells.push('attr'); }, '險路必須 3 格');
        expectInvalid('safe length', d => { d.paths.civil.forks[1].safe.cells.pop(); }, '穩路必須 5 格');
    });

    suite.test('壞資料：岔路 atCell 不指向 fork 格回報錯誤', () => {
        expectInvalid('atCell', d => { d.paths.mentor.forks[0].atCell = 9; }, 'atCell');
    });

    suite.test('壞資料：未知格子類型、重複事件 id、缺寶物稀有度都回報錯誤', () => {
        expectInvalid('unknown cell', d => { d.paths.martial.cells[5] = 'bogus'; }, '未知格子類型');
        expectInvalid('dup event', d => { d.paths.martial.events[1].id = d.paths.martial.events[0].id; }, '重複');
        expectInvalid('missing rarity', d => { d.paths.leader.treasures = d.paths.leader.treasures.filter((t: any) => t.rarity !== 4); }, '稀有度 4');
    });

    suite.test('壞資料：評級門檻未遞減、缺少路線都回報錯誤', () => {
        expectInvalid('grade order', d => { d.grades[1].min = 50; }, 'grades');
        expectInvalid('missing route', d => { delete d.paths.mentor; }, 'paths.mentor');
    });

    suite.test('壞資料：非物件或版本不符直接失敗', () => {
        assert.isFalse(loadTrialConfig(null).ok);
        assert.isFalse(loadTrialConfig('x').ok);
        expectInvalid('version', d => { d.version = 2; }, 'version');
    });

    suite.test('§4.4 固定種子：同輸入同結果，觸發季不同結果不同，格式為 64 位 hex', () => {
        const a = deriveTrialSeed('world', 'clan', 'child', 1);
        const b = deriveTrialSeed('world', 'clan', 'child', 1);
        const c = deriveTrialSeed('world', 'clan', 'child', 2);
        assert.equals(a, b);
        assert.notEquals(a, c);
        assert.isTrue(/^[0-9a-f]{64}$/.test(a), 'seed must be 64 lowercase hex');
    });

    return suite;
}
