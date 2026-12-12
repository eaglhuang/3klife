/**
 * AcademySupportBondChain 單元測試：羈絆等級、連續事件鏈、旗標預設關閉、四語文案齊全。
 * 規格來源：academy-depth-audit2-1212 第 1 項（PM 已核准）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SUPPORT_BOND_CONFIG,
    bondLevelOf,
    listDueBondEvents,
    nextBondEvent,
    type AcademySupportBondConfig,
} from '../assets/scripts/core/systems/nurture/AcademySupportBondChain';

const ROOT = path.resolve(__dirname, '..');
const ON: AcademySupportBondConfig = { ...ACADEMY_SUPPORT_BOND_CONFIG, enabled: true };

export function createAcademySupportBondChainSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportBondChain');

    suite.test('功能旗標預設關閉，關閉時任何羈絆點數都不出事件', () => {
        assert.isFalse(ACADEMY_SUPPORT_BOND_CONFIG.enabled, '預設 enabled=false');
        assert.isTrue(nextBondEvent('SUP_SIMA_HUI', 999, []) === null, '關閉時為 null');
        assert.equals(0, listDueBondEvents(['SUP_SIMA_HUI'], { SUP_SIMA_HUI: 999 }, []).length, '關閉時清單為空');
    });

    suite.test('羈絆點數換等級：門檻邊界與異常值', () => {
        assert.equals(0, bondLevelOf(19, ON), '19 → 0 級');
        assert.equals(1, bondLevelOf(20, ON), '20 → 1 級');
        assert.equals(2, bondLevelOf(50, ON), '50 → 2 級');
        assert.equals(3, bondLevelOf(80, ON), '80 → 3 級');
        assert.equals(3, bondLevelOf(9999, ON), '超過仍為 3 級');
        assert.equals(0, bondLevelOf(-5, ON), '負數 → 0 級');
        assert.equals(0, bondLevelOf(NaN, ON), 'NaN → 0 級');
    });

    suite.test('事件依序解鎖：等級不夠不播、已看過不重播、不跳段', () => {
        assert.isTrue(nextBondEvent('SUP_ZHUGE_LIANG', 19, [], ON) === null, '未達 1 級沒有事件');
        const s1 = nextBondEvent('SUP_ZHUGE_LIANG', 20, [], ON);
        assert.equals('BONDEVT_ZHUGE_LIANG_1', s1?.eventId, '1 級播第 1 段');
        // 已有 3 級點數但第 1 段沒看：仍先播第 1 段
        assert.equals('BONDEVT_ZHUGE_LIANG_1', nextBondEvent('SUP_ZHUGE_LIANG', 90, [], ON)?.eventId, '不跳段');
        assert.isTrue(nextBondEvent('SUP_ZHUGE_LIANG', 20, ['BONDEVT_ZHUGE_LIANG_1'], ON) === null, '2 級未到，第 2 段不播');
        assert.equals('BONDEVT_ZHUGE_LIANG_2', nextBondEvent('SUP_ZHUGE_LIANG', 50, ['BONDEVT_ZHUGE_LIANG_1'], ON)?.eventId, '2 級播第 2 段');
        assert.isTrue(nextBondEvent('SUP_ZHUGE_LIANG', 90, [
            'BONDEVT_ZHUGE_LIANG_1', 'BONDEVT_ZHUGE_LIANG_2', 'BONDEVT_ZHUGE_LIANG_3',
        ], ON) === null, '三段看完沒有下一段');
    });

    suite.test('沒有事件鏈的卡回傳 null；批次清單依卡序且不改輸入', () => {
        assert.isTrue(nextBondEvent('SUP_NOT_EXIST', 99, [], ON) === null, '無鏈的卡 → null');
        const fired = ['BONDEVT_SIMA_HUI_1'];
        const before = JSON.stringify(fired);
        const list = listDueBondEvents(
            ['SUP_ZHAO_YUN', 'SUP_NOT_EXIST', 'SUP_SIMA_HUI'],
            { SUP_ZHAO_YUN: 20, SUP_SIMA_HUI: 55 },
            fired,
            ON,
        );
        assert.equals(2, list.length, '兩張卡有事件');
        assert.equals('SUP_ZHAO_YUN', list[0].cardId, '依輸入卡序');
        assert.equals('BONDEVT_SIMA_HUI_2', list[1].step.eventId, '司馬徽第 1 段已看，播第 2 段');
        assert.equals(before, JSON.stringify(fired), '輸入不變');
    });

    suite.test('資料檔：3 張卡各 3 段、等級遞增 1～3、卡片存在於支援卡檔、事件 id 不重複', () => {
        const cards = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: Array<{ cardId: string }> };
        const ids = new Set(cards.cards.map(c => c.cardId));
        const seen = new Set<string>();
        assert.equals(3, ACADEMY_SUPPORT_BOND_CONFIG.chains.length, '3 張卡');
        for (const chain of ACADEMY_SUPPORT_BOND_CONFIG.chains) {
            assert.isTrue(ids.has(chain.cardId), `${chain.cardId} 存在於支援卡檔`);
            assert.equals(3, chain.steps.length, `${chain.cardId} 3 段`);
            chain.steps.forEach((s, i) => {
                assert.equals(i + 1, s.level, `${s.eventId} 等級遞增`);
                assert.isFalse(seen.has(s.eventId), `${s.eventId} 不重複`);
                seen.add(s.eventId);
            });
        }
    });

    suite.test('四語系分檔都有每段的標題與內文，且已登記在分檔清單', () => {
        const parts = path.join(ROOT, 'assets/resources/i18n/parts');
        const index = JSON.parse(fs.readFileSync(path.join(parts, 'index.json'), 'utf8')) as { parts: string[] };
        assert.isTrue(index.parts.indexOf('ACADBONDCHAIN') >= 0, '分檔清單有 ACADBONDCHAIN');
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const tbl = JSON.parse(fs.readFileSync(path.join(parts, `ACADBONDCHAIN.${loc}.json`), 'utf8')) as Record<string, string>;
            for (const chain of ACADEMY_SUPPORT_BOND_CONFIG.chains) {
                for (const s of chain.steps) {
                    assert.isTrue(!!tbl[s.titleKey], `${loc} ${s.titleKey}`);
                    assert.isTrue(!!tbl[s.bodyKey], `${loc} ${s.bodyKey}`);
                    assert.isFalse(/AI|系統|系统/.test(tbl[s.bodyKey] + tbl[s.titleKey]), `${loc} 文案不含「AI／系統」`);
                }
            }
        }
    });

    return suite;
}
