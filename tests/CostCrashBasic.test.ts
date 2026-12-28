/** 扣款中斷表：示範列與基本入口。一種扣款一列。 */
import { TestSuite } from './TestRunner';
import { costSuite, CostRow } from './CostCrashRig';
import { itemCount, ITEM_TRIAL_TICKET } from '../assets/scripts/core/systems/PlayerInventory';

export const BASIC_ROWS: CostRow[] = [
    {
        name: '金：扣款後同一動作給道具',
        arrange: (c) => { c.gold.grantGold(1000); },
        act: (c) => { if (c.gold.spendGold(100)) void c.session.addItem(ITEM_TRIAL_TICKET, 1, 'SHOP'); },
        cost: (c) => c.gold.gold(),
        effect: (c) => itemCount(c.session.inventory, ITEM_TRIAL_TICKET),
    },
];

export function createCostCrashBasicSuite(): TestSuite {
    return costSuite('CostCrashBasic 扣款中斷', BASIC_ROWS);
}
