/**
 * GeneralDetailEquipInventory.test.ts — 武將詳情任何一條重畫路徑都要帶玩家庫存（1226-f）。
 * 用真的 GeneralDetailComposite 方法＋替身畫面節點；不是真 Cocos。
 */
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { ITEM_TREASURE } from '../assets/scripts/core/systems/ItemDef';
import { equippedTalismanSlot } from '../assets/scripts/core/systems/TalismanSlotView';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

type Drawn = {
    gearSlots: Array<{ slot: string; equippedUid?: string }>;
    heirloomCard: { count: number };
    tallySlot: unknown;
};
type Loose = Record<string, unknown>;

// 執行時才載入：靜態 import 會把整串舊版面元件拉進型別檢查
const { GeneralDetailComposite } = require('../assets/scripts/ui/components/GeneralDetailComposite') as { GeneralDetailComposite: { prototype: object } };
const { CompositePanel } = require('../assets/scripts/ui/core/CompositePanel') as { CompositePanel: { prototype: object } };

const general = (id: string): GeneralConfig => ({ id, name: id, faction: 'shu', hp: 1000 } as unknown as GeneralConfig);
const gear = (uid: string, owner: string, slot: string): InventoryRecord => ({
    Inventory_ID: uid, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1, Quality: 'R',
    Source_Type: 'TEST', Display_Bucket: 'GEAR', Is_Displayed: true, Attributes: {},
    Gear_ID: GEAR_DEFINITIONS.find((d) => d.slot === slot)!.id, equippedBy: owner, slotId: slot,
} as unknown as InventoryRecord);

/** 執行一次畫面路徑，回傳最後送進子面板的內容 */
async function drawn(act: (panel: Loose) => unknown, start: string, records?: InventoryRecord[]): Promise<Drawn> {
    const session = services().session as unknown as Loose;
    const saved = { records: session._inventoryRecords, inventory: session._inventory };
    const proto = CompositePanel.prototype as unknown as Loose;
    const realApply = proto.applyContentState;
    let last: Drawn | null = null;
    session._inventoryRecords = records ?? [gear('W-A', 'A', 'WEAPON'), gear('R-A', 'A', 'ARMOR'), gear('M-B', 'B', 'MOUNT')];
    session._inventory = { ...(saved.inventory as object), [ITEM_TREASURE]: 3 };
    proto.applyContentState = (state: { overview: Drawn }) => { last = state.overview; };
    try {
        const panel = Object.create(GeneralDetailComposite.prototype) as Loose;
        Object.assign(panel, {
            node: { active: true, getChildByPath: () => null, getChildByName: () => null, children: [] },
            childPanels: new Map(), _currentConfig: general(start), _activeTab: 'Overview',
            _isDs3Active: () => true, _bindDs3TabChild: () => {}, switchTab: async () => {}, getSlotNode: () => null,
            _syncDs3TabVisualState: () => {}, _applyOverviewChrome: () => {}, _syncSpiritFamilyShortcut: () => {},
        });
        await act(panel);
        assert.isTrue(last !== null, '有重畫');
        return last as unknown as Drawn;
    } finally {
        proto.applyContentState = realApply;
        session._inventoryRecords = saved.records;
        session._inventory = saved.inventory;
    }
}

const worn = (o: Drawn): string => o.gearSlots.filter((s) => s.equippedUid).map((s) => s.equippedUid).sort().join(',');
const call = (panel: Loose, name: string, ...args: unknown[]): unknown => (panel[name] as (...a: unknown[]) => unknown).apply(panel, args);

export function createGeneralDetailEquipInventorySuite(): TestSuite {
    const suite = new TestSuite('武將詳情裝備頁帶庫存');

    suite.test('切到裝備頁：身上的兩件與傳家寶看得到', async () => {
        const o = await drawn((p) => call(p, 'showEquipSlotForPortrait'), 'A');
        assert.equals('R-A,W-A', worn(o));
        assert.equals(3, o.heirloomCard.count);
    });

    suite.test('切走再切回裝備頁', async () => {
        const o = await drawn(async (p) => {
            await call(p, 'showEquipSlotForPortrait');
            await call(p, '_switchToDs3Tab', 'Stats', null);
            await call(p, 'showEquipSlotForPortrait');
        }, 'A');
        assert.equals('R-A,W-A', worn(o));
    });

    suite.test('換下一位武將：只顯示新武將身上的', async () => {
        const o = await drawn((p) => call(p, 'applyContentState', { config: general('B') }), 'A');
        assert.equals('M-B', worn(o));
        assert.equals(3, o.heirloomCard.count);
    });

    suite.test('穿脫後重套資料與轉方向重畫', async () => {
        assert.equals('R-A,W-A', worn(await drawn((p) => call(p, '_applyCurrentData'), 'A')));
        assert.equals('R-A,W-A', worn(await drawn((p) => call(p, 'refreshDs3CurrentTab'), 'A')));
    });

    suite.test('虎符欄與傳家寶走同一條路：內容和直接帶庫存組出來的一樣', async () => {
        const session = services().session as unknown as Loose;
        const saved = session._inventoryRecords;
        const tally = {
            Inventory_ID: 'T-A', Item_Type: 'TALLY', Slot_Type: 'TALLY', Bound_General_UID: 'A', Quantity: 1, Quality: 'R',
            Source_Type: 'DeathSettlement', Display_Bucket: 'TALLY', Is_Displayed: true,
            Attributes: { TigerTallyScore: 50, Star: 1, Star_Exp: 0, Acquired_Season: 0, Source_Template_ID: 'x', Source_General_UID: 'y' },
        } as unknown as InventoryRecord;
        session._inventoryRecords = [tally];
        const expected = JSON.stringify(equippedTalismanSlot(services().session.inventoryViews, 'A'));
        session._inventoryRecords = saved;
        const o = await drawn((p) => call(p, 'showEquipSlotForPortrait'), 'A', [tally]);
        assert.equals(expected, JSON.stringify(o.tallySlot));
        assert.isTrue(expected.indexOf('T-A') >= 0, expected);
    });

    return suite;
}
