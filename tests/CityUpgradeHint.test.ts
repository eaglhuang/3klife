/**
 * CityUpgradeHint — 各城收益總表的升級提示（?cityTribute=1）：只測純函式（不碰 cc 節點）
 *
 * 鎖住：差距一行的數字（中城、大城）；中城升大城的類型不可選者灰掉並列各條件的差；
 * 大城升都城兩個條件都列；顯示整數（現有取地板、差額取天花板、達標只看原始值）；不替玩家預選類型；
 * 升級要先確認，取消不動作；升級失敗回傳原因且不存檔；成功存且只存一次。
 */
import { buildCityExpView, type CityDevEntry, type CityItemValuesIn } from '../assets/scripts/core/systems/CityDevelopment';
import type { CityExpView, CityUpgradeResult } from '../assets/scripts/core/systems/CityContract';
import {
    cityUpgradeConditionLines,
    cityUpgradeConfirmPress,
    cityUpgradeConfirmText,
    cityUpgradeGapLine,
    cityUpgradeGapOf,
    cityUpgradeHint,
    cityUpgradePickOf,
    cityUpgradePress,
    cityUpgradeReady,
    cityUpgradeShown,
    type CityUpgradeBlock,
    type CityUpgradeConfirmDeps,
    type CityUpgradeDeps,
} from '../assets/scripts/ui/city-tribute/CityTributeTableModel';
import { assert, TestSuite } from './TestRunner';

/** 測試用翻譯：照 zhTW 套 {0}{1}… */
const tr = (_key: string, zhTW: string, ...args: string[]): string => zhTW.replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');

function viewOf(entry: CityDevEntry, items: CityItemValuesIn): CityExpView {
    return buildCityExpView('c1', '測試城', entry, items, [], undefined);
}

/** 中城（經驗 650／需 700）：商業 40（需 60）、工業 tool 70（達標）。經驗未達標，全部類型都不可選 */
const middleShort = viewOf({ scale: 'middle', exp: 650, largeType: null }, { commerce: 40, tool: 70 });
/** 中城（經驗 700 達標）：商業 65 達標、工業 tool 30（需 60） */
const middleReady = viewOf({ scale: 'middle', exp: 700, largeType: null }, { commerce: 65, tool: 30 });
/** 大城（經驗 1000／需 1400）：已選商業，主產業 commerce 50（需 80） */
const largeCity = viewOf({ scale: 'large', exp: 1000, largeType: 'commerce' }, { commerce: 50, catering: 10 });
/** 都城 */
const capital = viewOf({ scale: 'capital', exp: 0, largeType: 'commerce' }, {});

function fakeDeps(result: CityUpgradeResult): { deps: CityUpgradeDeps; calls: string[] } {
    const calls: string[] = [];
    const deps: CityUpgradeDeps = {
        hold: () => { calls.push('hold'); return async () => { calls.push('release'); }; },
        apply: () => { calls.push('apply'); return result; },
        save: async () => { calls.push('save'); },
    };
    return { deps, calls };
}

/** 確認框的假：answer 是玩家的選擇（確認 true、取消或關掉 false） */
function fakeConfirmDeps(result: CityUpgradeResult, answer: boolean): { deps: CityUpgradeConfirmDeps; calls: string[] } {
    const { deps, calls } = fakeDeps(result);
    return { deps: { ...deps, confirm: async () => { calls.push('confirm'); return answer; } }, calls };
}

export function createCityUpgradeHintSuite(): TestSuite {
    const suite = new TestSuite('各城升級提示（?cityTribute=1）');

    suite.test('差距行：中城（經驗差 50、選類型時產業差取最接近的 0）', () => {
        assert.equals('離下一級：經驗差 50、產業差 0', cityUpgradeGapLine(middleShort, null, tr));
        assert.equals(50, cityUpgradeGapOf(middleShort, null).exp);
        assert.equals(0, cityUpgradeGapOf(middleShort, null).item as number);
    });

    suite.test('差距行：中城選了工業（tool 30／需 60 → 產業差 30），經驗已達標則經驗差 0', () => {
        assert.equals('離下一級：經驗差 0、產業差 30', cityUpgradeGapLine(middleReady, 'industry', tr));
        assert.equals('離下一級：經驗差 0、產業差 0', cityUpgradeGapLine(middleReady, null, tr));
    });

    suite.test('差距行：大城升都城兩個條件都列（主產業差 30、另一項差 50），不再是「—」', () => {
        assert.equals('離下一級：城市經驗 差 400、商業 差 30、餐飲 差 50', cityUpgradeGapLine(largeCity, null, tr));
        const g = cityUpgradeGapOf(largeCity, null);
        assert.equals(null, g.item, '選類型的欄位不適用');
        assert.equals(2, g.conditions.length, '兩個條件');
        assert.equals('商業', g.conditions[0].label);
        assert.equals(30, g.conditions[0].gap);
        assert.equals('餐飲', g.conditions[1].label);
        assert.equals(50, g.conditions[1].gap);
    });

    suite.test('取整數：79.9 對 80 → 現有 79、需要 80、差 1，未達標（差額不為 0）', () => {
        const v = cityUpgradeShown(79.9, 80);
        assert.equals(79, v.have);
        assert.equals(80, v.need);
        assert.equals(1, v.gap);
        assert.isFalse(v.met);
        const near = viewOf({ scale: 'large', exp: 1400, largeType: 'commerce' }, { commerce: 79.9, catering: 60 });
        assert.isFalse(cityUpgradeReady(near, null), '原始值 79.9 未達 80，升級鈕不可按');
        const line = cityUpgradeGapLine(near, null, tr);
        assert.equals('離下一級：城市經驗 差 0、商業 差 1、餐飲 差 0', line);
        assert.isFalse(line.includes('.'), '顯示文字沒有小數點');
        const cond = cityUpgradeConditionLines({ ...middleShort.largeTypeOptions[0], conditions: [{ item: 'commerce', label: '商業', have: 79.9, need: 80, met: false }] }, tr);
        assert.equals('商業：現有 79／需 80（差 1）', cond[0]);
    });

    suite.test('取整數：80.0 對 80 → 達標、差 0；差 0 只會出現在達標時', () => {
        const v = cityUpgradeShown(80, 80);
        assert.isTrue(v.met);
        assert.equals(0, v.gap);
        const met = viewOf({ scale: 'large', exp: 1400, largeType: 'commerce' }, { commerce: 80, catering: 60 });
        assert.isTrue(cityUpgradeReady(met, null));
        assert.equals('離下一級：城市經驗 差 0、商業 差 0、餐飲 差 0', cityUpgradeGapLine(met, null, tr));
        // 未達標一定 ≥ 1
        for (const have of [0, 0.1, 59.9, 79.5, 79.99]) assert.isTrue(cityUpgradeShown(have, 80).gap >= 1, "have " + have + " 差額至少 1");
    });

    suite.test('都城沒有下一級：不出差距，改說明', () => {
        assert.equals('已是都城，沒有下一級', cityUpgradeGapLine(capital, null, tr));
        const hint = cityUpgradeHint(capital, null, 300, 12, tr);
        assert.equals(1, hint.blocks.length, '都城只剩說明行');
        assert.isFalse(cityUpgradeReady(capital, null));
    });

    suite.test('類型選擇：不可選的類型灰掉，並列出每個條件的現有／需要／差', () => {
        const commerce = middleShort.largeTypeOptions.find((o) => o.id === 'commerce');
        assert.isTrue(!!commerce, '有商業類型');
        assert.isFalse(commerce!.selectable, '經驗未達標，商業不可選');
        const lines = cityUpgradeConditionLines(commerce!, tr);
        assert.equals(2, lines.length, '兩個條件：經驗與主產業');
        assert.equals('城市經驗：現有 650／需 700（差 50）', lines[0]);
        assert.isTrue(lines[1].includes('現有 40／需 60（差 20）'), `主產業條件 ${lines[1]}`);
    });

    suite.test('不預選：沒選類型時不替玩家挑第一個可選的，也沒有選定的類型', () => {
        assert.isTrue(cityUpgradePickOf(middleReady, null) === null, '沒選就是 null');
        assert.equals('commerce', cityUpgradePickOf(middleReady, 'commerce') as string, '選了可選的就用它');
        assert.isTrue(cityUpgradePickOf(middleReady, 'industry') === null, '工業不可選，不退回別的類型');
        const hint = cityUpgradeHint(middleReady, null, 300, 12, tr);
        assert.isFalse(hint.blocks.some((b) => b.kind === 'type' && b.selected), '沒有任何類型被選中');
    });

    suite.test('不預選：沒選類型時升級鈕灰掉、寫「先選類型」；選了才可按、寫「升級」', () => {
        const unpicked = cityUpgradeHint(middleReady, null, 300, 12, tr).blocks.find((b) => b.kind === 'upgrade');
        assert.isTrue(!!unpicked, '可升的步驟有升級鈕（灰的）');
        assert.isFalse((unpicked as Extract<CityUpgradeBlock, { kind: 'upgrade' }>).enabled, '沒選不能按');
        assert.equals('先選類型', (unpicked as Extract<CityUpgradeBlock, { kind: 'upgrade' }>).label);
        const picked = cityUpgradeHint(middleReady, 'commerce', 300, 12, tr).blocks.find((b) => b.kind === 'upgrade');
        assert.isTrue((picked as Extract<CityUpgradeBlock, { kind: 'upgrade' }>).enabled);
        assert.equals('升級', (picked as Extract<CityUpgradeBlock, { kind: 'upgrade' }>).label);
    });

    suite.test('確認：升級前的確認文字說明選定的類型之後不能再改；不選類型的步驟不說這句', () => {
        const typed = cityUpgradeConfirmText(middleReady, 'commerce', tr);
        assert.isTrue(typed.includes('類型選「商業」之後不能再改'), typed);
        assert.isFalse(cityUpgradeConfirmText(capital, undefined, tr).includes('不能再改'));
    });

    suite.test('類型選擇：可選的類型不列條件差，選定的那個才是要按的', () => {
        const hint = cityUpgradeHint(middleReady, 'commerce', 300, 12, tr);
        const types = hint.blocks.filter((b): b is Extract<CityUpgradeBlock, { kind: 'type' }> => b.kind === 'type');
        assert.equals(6, types.length, '六類全列');
        assert.isTrue(types.find((t) => t.id === 'commerce')!.selectable);
        assert.isFalse(types.find((t) => t.id === 'industry')!.selectable);
        assert.isTrue(types.find((t) => t.id === 'commerce')!.selected);
        // 可選的類型沒有條件行：灰掉的工業之後才有條件文字
        const greyed = hint.blocks.filter((b) => b.kind === 'text' && b.greyed);
        assert.isTrue(greyed.length > 0, '不可選類型有條件行');
    });

    suite.test('升級鈕：中城升大城要有選定的可選類型才出現；經驗不足時不出現', () => {
        assert.isTrue(cityUpgradeReady(middleReady, 'commerce'));
        assert.isFalse(cityUpgradeReady(middleShort, null));
        const hint = cityUpgradeHint(middleShort, null, 300, 12, tr);
        assert.isFalse(hint.blocks.some((b) => b.kind === 'upgrade'), '經驗不足沒有升級鈕');
        const ready = cityUpgradeHint(middleReady, null, 300, 12, tr);
        assert.isTrue(ready.blocks.some((b) => b.kind === 'upgrade'), '可升時有升級鈕');
    });

    suite.test('區塊排版：文字區塊的高不是 0，高度總和與排列一致', () => {
        const hint = cityUpgradeHint(middleShort, null, 300, 12, tr);
        assert.isTrue(hint.h > 0);
        const last = hint.blocks[hint.blocks.length - 1];
        assert.isTrue(last.y + last.h <= hint.h + 0.5, '最後一塊不超出總高');
        for (const b of hint.blocks) assert.isTrue(b.h > 0, '每塊有高');
    });

    suite.test('確認：沒確認（取消或關掉）不呼叫 apply、不存檔、不壓住存檔', async () => {
        const { deps, calls } = fakeConfirmDeps({ ok: true, scale: 'large', largeType: 'commerce' }, false);
        const r = await cityUpgradeConfirmPress(deps, 'c1', 'commerce');
        assert.isTrue(r === null, '取消回 null');
        assert.equals('confirm', calls.join(','), '取消只問一次，其餘都不做');
    });

    suite.test('確認：按確認才 apply 並存一次', async () => {
        const { deps, calls } = fakeConfirmDeps({ ok: true, scale: 'large', largeType: 'commerce' }, true);
        const r = await cityUpgradeConfirmPress(deps, 'c1', 'commerce');
        assert.isTrue(!!r && r.ok);
        assert.equals('confirm,hold,apply,save,release', calls.join(','));
    });

    suite.test('失敗路徑：升級回傳原因、不存檔（壓住的存檔照放行，但沒有寫入動作）', async () => {
        const { deps, calls } = fakeDeps({ ok: false, reason: '城市經驗不足' });
        const r = await cityUpgradePress(deps, 'c1', undefined);
        assert.isFalse(r.ok);
        assert.equals('城市經驗不足', (r as { reason: string }).reason);
        assert.isFalse(calls.includes('save'), '失敗不存');
        assert.equals('hold,apply,release', calls.join(','));
    });

    suite.test('成功路徑：存一次（壓住期間標記，放行時寫一次）', async () => {
        const { deps, calls } = fakeDeps({ ok: true, scale: 'large', largeType: 'commerce' });
        const r = await cityUpgradePress(deps, 'c1', 'commerce');
        assert.isTrue(r.ok);
        assert.equals(1, calls.filter((c) => c === 'save').length, '只存一次');
        assert.equals('hold,apply,save,release', calls.join(','));
    });

    return suite;
}
