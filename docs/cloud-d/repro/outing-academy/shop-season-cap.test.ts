import { assert, TestSuite } from '../../../../tests/TestRunner';
import { harness, clearBlocks } from './harness';
import { quoteTacticPrice } from '../../../../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import { readSnapshotKnowledgeLedger } from '../../../../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { ACADEMY_TACTIC_TIER_TABLE } from '../../../../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';

import { buildKnowledgeShopModel } from '../../../../assets/scripts/ui/core/AcademyKnowledgeShopView';
import { academyShopViewModel } from '../../../../assets/scripts/ui/core/AcademyFlowView';

type H = Awaited<ReturnType<typeof harness>>;
const snapOf = (h: H) => h.port.record!.committed;
/** 照玩家：開商店、翻頁到指定檔位、按鈕亮著的那一列按「學習」；回花掉的點數，沒有亮著的列回 null */
export async function buy(h: H, tier: string): Promise<number | null> {
    h.ctrl.openShop();
    const before = readSnapshotKnowledgeLedger(snapOf(h)).balance;
    for (let page = 0; page < 40; page++) {
        const rows = buildKnowledgeShopModel(academyShopViewModel(snapOf(h), 'tactic', page)).rows;
        const i = rows.findIndex((r) => r.canAct && !r.needsReplace && ACADEMY_TACTIC_TIER_TABLE.tiers[r.id] === tier);
        if (i >= 0) { h.ctrl.tapShop('shopRowAct' + i); await new Promise((r) => setTimeout(r, 30)); return before - readSnapshotKnowledgeLedger(snapOf(h)).balance; }
        h.ctrl.tapShop('shopPageNext');
    }
    return null;
}
export async function advanceTo(h: H, turn: number): Promise<void> {
    for (let i = 0; i < 200 && snapOf(h).currentTurn < turn; i++) {
        await clearBlocks(h);
        if (h.ctrl.mode !== 'idle') throw new Error('卡住 mode=' + h.ctrl.mode);
        if (snapOf(h).currentTurn >= turn) return;
        await h.ctrl.act(snapOf(h).energy < 45 ? { actionType: 'REST' } : { actionType: 'TRAIN', targetStat: 'int' });
    }
}
export function createShopSeasonCapSuite(): TestSuite {
    const suite = new TestSuite('ShopSeasonCap (修業中學識點商店的每季上限與累計加價)');
    suite.test('同季買第一門後，畫面「本季已花」與第二門價格要跟著變；每季不超過 40 點', async () => {
        const h = await harness();
        assert.isTrue(await h.ctrl.enroll());
        await advanceTo(h, 17); await clearBlocks(h);
        const t0 = snapOf(h).currentTurn;
        const bal = readSnapshotKnowledgeLedger(snapOf(h)).balance;
        const learned0 = snapOf(h).learnedTactics.join('、');
        const a = await buy(h, 'medium');
        h.ctrl.tapShop('shopClose'); h.ctrl.openShop();
        const view = h.session.last as unknown as { texts: Record<string, string> };
        const shown = view.texts.shopSeasonSpent;
        const b = await buy(h, 'small');
        const said = `已學[${learned0}] 第 ${t0} 回合、餘額 ${bal}：第一門花 ${a}，畫面「${shown}」，第二門(小型)花 ${b}（照規則應為 ${quoteTacticPrice('small', { purchasesThisSeason: 1 })} 且超過本季 40 上限要擋），本季合計 ${(a ?? 0) + (b ?? 0)}`;
        assert.isTrue(a !== null, '第一門要買得到：' + said);
        assert.isTrue(b === null || b !== quoteTacticPrice('small', { purchasesThisSeason: 0 }), said);
        assert.isTrue(shown.indexOf('已花 0') < 0, said);
        assert.isTrue((a ?? 0) + (b ?? 0) <= 40, said);
    });
    return suite;
}
