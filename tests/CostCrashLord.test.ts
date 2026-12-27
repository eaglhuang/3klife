/** 扣款中斷表：諸侯來訪選項（黃金＋糧草＋邦交）。 */
import { TestSuite } from './TestRunner';
import { costSuite, CostRow } from './CostCrashRig';
import { applyPlayerDeltaHeld, applyNationDeltaToWorld } from '../assets/scripts/ui/core/LordInteractionResources';

export const LORD_ROWS: CostRow[] = [
    {
        name: '金：諸侯來訪花黃金換糧草與邦交',
        arrange: (c) => { c.gold.grantGold(1000); },
        act: (c) => {
            // 黃金走指令佇列，晚一步才扣；邦交寫回緊接著就存檔
            applyPlayerDeltaHeld({ gold: -100, food: 50 }, {
                goldOwned: () => c.gold.gold(),
                grantGold: (n) => Promise.resolve().then(() => c.gold.grantGold(n)),
                spendGold: (n) => Promise.resolve().then(() => c.gold.spendGold(n)),
                adjustFood: (d) => { c.session.adjustFood(d); },
            }, () => c.session.holdActionSaves());
            const world = c.session.rivals;
            void c.session.setRivals(applyNationDeltaToWorld(world, world.nations[0].id, 'relation', 5));
        },
        cost: (c) => c.gold.gold(),
        effect: (c) => [c.session.military.food, c.session.rivals.nations[0]?.relation],
    },
];

export function createCostCrashLordSuite(): TestSuite {
    return costSuite('CostCrashLord 扣款中斷（諸侯來訪）', LORD_ROWS);
}
