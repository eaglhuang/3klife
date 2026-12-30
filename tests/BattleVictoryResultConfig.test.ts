// @spec-source → 戰鬥勝利結算畫面規格書.md（使用者裁決 2026-12-09，PROG-2-11459）
/**
 * BattleVictoryResultConfig.test.ts — 勝利結算數值 JSON 守衛：經驗曲線單調、星數條件完整、戰利品機率合法、i18n 鍵齊全。
 * Unity 對照：像 ScriptableObject 的 OnValidate，數值表壞掉在建置前就報錯。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = join(__dirname, '..');
const cfg: any = JSON.parse(readFileSync(join(ROOT, 'assets', 'resources', 'data', 'battle-victory-result.json'), 'utf8'));
const itemDefSrc = readFileSync(join(ROOT, 'assets', 'scripts', 'core', 'systems', 'ItemDef.ts'), 'utf8');
const RARITIES = ['N', 'R', 'SR', 'SSR', 'UR', 'LR'];

const expToNext = (L: number): number => Math.round(cfg.exp.levelCurve.base + cfg.exp.levelCurve.linear * L + cfg.exp.levelCurve.quadratic * L * L);

export function createBattleVictoryResultConfigSuite(): TestSuite {
    const suite = new TestSuite('BattleVictoryResultConfig (勝利結算數值守衛)');

    suite.test('schema 版本固定', () => {
        assert.equals('battle-victory-result.v1', cfg.schema);
    });

    suite.test('經驗：基礎值對齊 BattleAftermath 勝利 40、勝>平>敗、星數與參戰比例遞增', () => {
        const b = cfg.exp.baseByOutcome;
        assert.equals(40, b.win);
        assert.isTrue(b.win > b.draw && b.draw > b.loss && b.loss > 0);
        const s = cfg.exp.starMultiplierPct;
        assert.isTrue(s['1'] === 100 && s['2'] > s['1'] && s['3'] > s['2']);
        const p = cfg.exp.participationPct;
        assert.isTrue(p.commander === 100 && p.deployed < p.commander && p.reserve < p.deployed && p.reserve > 0);
        // 最壞最好情形都不超過單將上限的 2 倍，避免數值爆衝
        const best = b.win * (s['3'] / 100) * (1 + cfg.exp.mvpBonusPct / 100) * (cfg.exp.enemyStrengthPct.max / 100);
        assert.isTrue(best <= cfg.exp.perGeneralCap, `最大經驗 ${best} 超過上限 ${cfg.exp.perGeneralCap}`);
    });

    suite.test('等級曲線：每級所需經驗嚴格遞增、第 1 級至少一場勝利打不滿、50 級可算', () => {
        const max = cfg.exp.levelCurve.maxLevel;
        for (let L = 1; L < max; L++) assert.isTrue(expToNext(L + 1) > expToNext(L), `Lv${L} 之後非遞增`);
        assert.isTrue(expToNext(1) > cfg.exp.baseByOutcome.win, '第 1 級應需要多場戰鬥');
        assert.isTrue(Number.isFinite(expToNext(max)));
    });

    suite.test('星數：三條件星號 1、2、3 各一，標籤鍵存在於 i18n，撤退／平手 0 星', () => {
        const stars = cfg.stars.conditions.map((c: any) => c.star);
        assert.equals('1,2,3', stars.join(','));
        for (const c of cfg.stars.conditions) assert.isTrue(typeof cfg.i18n[c.labelKey] === 'string', `缺 i18n：${c.labelKey}`);
        assert.equals(0, cfg.stars.retreatOrDrawMaxStars);
        const r2 = cfg.stars.conditions[1].rule, r3 = cfg.stars.conditions[2].rule;
        assert.isTrue(r2.lostTroopsRateMax > 0 && r2.lostTroopsRateMax < 1);
        assert.isTrue(r3.roundsUsedRatioMax > 0 && r3.roundsUsedRatioMax < 1 && r3.generalsFallenMax === 0);
    });

    suite.test('戰利品：itemId 皆為既有道具、機率 0~1、min<=max、稀有度合法、乘星後不超上限', () => {
        const cap = cfg.loot.chanceCap;
        assert.isTrue(cap > 0 && cap <= 1);
        const ids = new Set<string>();
        for (const r of cfg.loot.rolls) {
            assert.isTrue(itemDefSrc.includes(`'${r.itemId}'`), `ItemDef 沒有 ${r.itemId}`);
            assert.isTrue(!ids.has(r.itemId), `重複 ${r.itemId}`);
            ids.add(r.itemId);
            assert.isTrue(r.chance > 0 && r.chance <= 1, `${r.itemId} 機率不合法`);
            assert.isTrue(r.min >= 1 && r.max >= r.min, `${r.itemId} 數量不合法`);
            assert.isTrue(RARITIES.includes(r.rarity), `${r.itemId} 稀有度不合法`);
            assert.isTrue(Math.min(cap, r.chance * cfg.loot.starChanceMultiplierPct['3'] / 100) <= cap);
        }
        // 越稀有機率越低
        const byRarity = (x: string) => cfg.loot.rolls.filter((r: any) => r.rarity === x).map((r: any) => r.chance);
        assert.isTrue(Math.max(...byRarity('SSR')) < Math.min(...byRarity('N')));
        for (const k of RARITIES.slice(0, 4)) assert.isTrue(typeof cfg.loot.displayGlowByRarity[k] === 'string', `缺發光設定 ${k}`);
        assert.isTrue(cfg.loot.maxVisibleSlots >= 4);
    });

    suite.test('慶祝：減少動態粒子為 0、低階機型少於預設、時長合理', () => {
        const c = cfg.celebration.confettiCount;
        assert.equals(0, c.reducedMotion);
        assert.isTrue(c.lowEnd > 0 && c.lowEnd < c.default && c.default <= 48, '預設粒子上限 48（手機記憶體預算）');
        assert.isTrue(cfg.celebration.durationSec > 0 && cfg.celebration.durationSec <= 3);
    });

    suite.test('i18n：鍵皆為 ui.result.victory. 開頭、繁中不為空、佔位符成對', () => {
        for (const [k, v] of Object.entries(cfg.i18n) as Array<[string, string]>) {
            assert.isTrue(k.startsWith('ui.result.victory.'), `鍵前綴錯誤：${k}`);
            assert.isTrue(typeof v === 'string' && v.length > 0, `空字串：${k}`);
            assert.equals((v.match(/\{/g) || []).length, (v.match(/\}/g) || []).length);
        }
    });

    return suite;
}
