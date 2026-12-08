/**
 * SupportCardLevelCurve.test.ts — 支援卡效果數值曲線（doc_spec_1264 §6.2、§6.3；附錄 A～C 逐卡檢查點，TC-SUP-06 的曲線部分）
 *
 * 鎖住：最高等級 R40／SR45／SSR50（＝cap0＋傳承上限）、§6.3 公式、25 張卡的附錄檢查點（取整後與附錄表一致；
 * 平手 .5 取較低值）、role 與四欄效果對照（§6.2）、專欄固定值、等級夾在 1～maxLv、initStat 至少 1。
 * 檢查點檔 tests/fixtures/support-curve-checkpoints.json 由規格分片 shard-e/f/g 的表格解析而來。
 *
 * Unity 對照：像 AnimationCurve 的 EditMode 測試：拿規格表的關鍵影格來比，不靠肉眼。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { SupportRarity } from '../assets/scripts/shared/support/SupportCardConfig';
import {
    DEFAULT_SUPPORT_RULES, normalizeSupportRules, supportEffectValue, supportMaxLevel, supportSlotsOf, supportTrainPct,
    type SupportEffectId, type SupportSpecialId,
} from '../assets/scripts/shared/support/SupportRules';

const ROOT = path.join(__dirname, '..');
const read = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as unknown;

interface CardRow { cardId: string; rarity: SupportRarity; role: string; mult: number }
interface SlotCheck { effect: SupportEffectId; values: (number | null)[] }
interface CheckpointCard {
    cardId: string;
    rarity: SupportRarity;
    levels: number[];
    slots: Record<'主' | '副' | '輔', SlotCheck>;
    special: { effect: SupportSpecialId; value: number } | null;
}

const cardRows = (read('assets/resources/data/academy-support-cards.json') as { cards: CardRow[] }).cards;
const checkpoints = read('tests/fixtures/support-curve-checkpoints.json') as CheckpointCard[];
const rules = DEFAULT_SUPPORT_RULES;

/** 附錄表的取整值與公式值之差不得超過半格（取整規則見 supportEffectValue） */
const TOLERANCE = 0.5;

export function createSupportCardLevelCurveSuite(): TestSuite {
    const suite = new TestSuite('SupportCardLevelCurve (支援卡數值曲線 §6.2／§6.3)');

    suite.test('最高等級：R40／SR45／SSR50（cap0＋傳承上限）', () => {
        assert.equals(40, supportMaxLevel(rules, 'R'));
        assert.equals(45, supportMaxLevel(rules, 'SR'));
        assert.equals(50, supportMaxLevel(rules, 'SSR'));
    });

    suite.test('support-rules.json 的 value 區塊與內建預設一致，壞的 value 回預設', () => {
        const loaded = normalizeSupportRules(read('assets/resources/data/support-rules.json'));
        assert.equals(JSON.stringify(rules.value), JSON.stringify(loaded.value));
        const broken = normalizeSupportRules({ value: { maxByEffect: 'x' } });
        assert.equals(JSON.stringify(rules.value), JSON.stringify(broken.value));
    });

    suite.test('公式：Lv1＝0.4×滿值、最高等級＝滿值；等級夾在 1～maxLv', () => {
        const card = { rarity: 'SSR' as const, mult: 1 };
        assert.equals(10, supportEffectValue(rules, 'trainBoost', card, 1), 'SSR 修業 25 的 Lv1 ＝ 10（0.4×25）');
        assert.equals(25, supportEffectValue(rules, 'trainBoost', card, 50), 'SSR 修業 Lv50 ＝ 25');
        assert.equals(supportEffectValue(rules, 'trainBoost', card, 1), supportEffectValue(rules, 'trainBoost', card, -5), '低於 1 夾到 1');
        assert.equals(supportEffectValue(rules, 'trainBoost', card, 50), supportEffectValue(rules, 'trainBoost', card, 999), '高於 maxLv 夾到 maxLv');
    });

    suite.test('mult 乘入：吳起 R mult 0.9，修業 Lv40 ＝ 15×0.9＝13.5（未取整）', () => {
        const wuQi = { rarity: 'R' as const, mult: 0.9 };
        assert.equals(13.5, supportEffectValue(rules, 'trainBoost', wuQi, 40));
        assert.equals(13.5, supportTrainPct(wuQi, 40));
    });

    suite.test('取整效果：initStat 至少 1、hintFreq 取整；平手取較低（16.5→16）', () => {
        assert.equals(1, supportEffectValue(rules, 'initStat', { rarity: 'R', mult: 0.1 }, 1), 'initStat 至少 1');
        assert.equals(16, supportEffectValue(rules, 'hintFreq', { rarity: 'SR', mult: 1.1 }, 45), '孫臏 點撥 Lv45：公式 16.5，附錄 16');
    });

    suite.test('25 張卡：稀有度與 role 對得上規格 §6.2，四欄效果對照 role', () => {
        assert.equals(25, checkpoints.length);
        for (const cp of checkpoints) {
            const row = cardRows.find((c) => c.cardId === cp.cardId);
            assert.isTrue(!!row, `${cp.cardId} 不在 academy-support-cards.json`);
            if (!row) continue;
            assert.equals(cp.rarity, row.rarity, `${cp.cardId} 稀有度`);
            assert.equals(supportMaxLevel(rules, row.rarity), cp.levels[cp.levels.length - 1], `${cp.cardId} 附錄最高等級`);
            const slots = supportSlotsOf(rules, row.role);
            assert.isTrue(!!slots, `${cp.cardId} role ${row.role} 無對照`);
            if (!slots) continue;
            assert.equals(slots.main, cp.slots['主'].effect, `${cp.cardId} 主欄`);
            assert.equals(slots.sub, cp.slots['副'].effect, `${cp.cardId} 副欄`);
            assert.equals(slots.tert, cp.slots['輔'].effect, `${cp.cardId} 輔欄`);
            if (cp.special) assert.equals(slots.special, cp.special.effect, `${cp.cardId} 專欄`);
        }
    });

    suite.test('25 張卡 × 附錄檢查點：公式取整後與附錄表一致（解鎖前的 — 不比）', () => {
        let checked = 0;
        for (const cp of checkpoints) {
            const row = cardRows.find((c) => c.cardId === cp.cardId);
            if (!row) continue;
            const card = { rarity: row.rarity, mult: row.mult };
            for (const slotName of ['主', '副', '輔'] as const) {
                const slot = cp.slots[slotName];
                cp.levels.forEach((lv, i) => {
                    const want = slot.values[i];
                    if (want === null) return;
                    const got = supportEffectValue(rules, slot.effect, card, lv);
                    assert.isTrue(Math.abs(got - want) <= TOLERANCE, `${cp.cardId} ${slot.effect} Lv${lv}：公式 ${got}，附錄 ${want}`);
                    checked += 1;
                });
            }
            if (cp.special) {
                const fixed = rules.value.specialFixed[cp.special.effect][cp.rarity];
                assert.equals(cp.special.value, fixed, `${cp.cardId} 專欄固定值`);
            }
        }
        assert.equals(354, checked, '附錄已解鎖的數值格數（防止解析漏表）');
    });

    return suite;
}
