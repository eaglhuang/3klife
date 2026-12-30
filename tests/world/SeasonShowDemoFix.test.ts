/**
 * 季末演出示範資料修正（PROG-2-12282）
 * 1. 許昌的易主事件：攻方（actorIds[0]）必須不是原持有者魏，否則 applyCityOwnerChange 不換色、不記紀錄
 * 2. 示範資料至少有一場會挑中槍刺特效的戰事（event id 含 spear）
 */
import { assert, TestSuite } from '../TestRunner';
import { demoGraded } from '../../assets/scripts/core/world/SeasonShowDemoData';
import { captureOf } from '../../assets/scripts/core/world/SeasonShowCityCapture';
import { pickBattleFx } from '../../assets/scripts/core/world/SeasonShowBattleFx';

export function createSeasonShowDemoFixSuite(): TestSuite {
    const suite = new TestSuite('SeasonShowDemoFix');

    suite.test('示範許昌易主：攻方是蜀（劉備），不是原持有者魏（曹操）', () => {
        const g = demoGraded().find((x) => x.event.id === 'd_s1');
        assert.isTrue(!!g, 'd_s1 存在');
        const c = captureOf(g!);
        assert.isTrue(!!c, 'd_s1 是易主事件');
        assert.equals('liu_bei', c!.attackerId);
        assert.equals('cao_cao', c!.defenderId);
    });

    suite.test('示範資料有槍刺戰事（id 含 spear → 槍刺特效）', () => {
        const g = demoGraded().find((x) => x.event.id === 'd_a2_spear');
        assert.isTrue(!!g, 'd_a2_spear 存在');
        assert.equals('spear', pickBattleFx({ eventId: g!.event.id, kind: g!.event.kind }));
    });

    return suite;
}
