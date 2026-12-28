/**
 * GearAcquisition.test.ts — 一般裝備取得的純邏輯（尚未接線）
 *
 * 鎖住：同種子同結果、同一場只發一次、倉庫滿不發不動、品質不超出規格來源表、產出的列存讀檔與穿戴都認得。
 */
import { assert, TestSuite } from './TestRunner';
import {
    claimGearChoice, GEAR_MODES, GEAR_SOURCE_RULES, proposeGearChoices, rollGearGrant,
    type GearGrantInput, type GearSource,
} from '../assets/scripts/core/systems/GearAcquisition';
import { gearDefinitionOf } from '../assets/scripts/core/systems/GearDefinitions';
import { equipGear } from '../assets/scripts/core/systems/GearEquipFlow';
import { normalizeInventoryRecords } from '../assets/scripts/core/systems/InventoryRecordBridge';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

const SOURCES: readonly GearSource[] = ['battle', 'advancedTask', 'prisoner'];
/** 規格「裝備品質與來源」：戰場掉落 R／N；高級任務 SR；俘虜傳家寶 SR 以上但 SSR 限虎符專屬與限時活動 */
const ALLOWED: Record<GearSource, readonly string[]> = { battle: ['N', 'R'], advancedTask: ['SR'], prisoner: ['SR'] };

function input(overrides: Partial<GearGrantInput> = {}): GearGrantInput {
    return { source: 'advancedTask', grantKey: 'battle-1', seed: 7, records: [], expansions: 0, season: 3, ...overrides };
}

function filler(count: number, equippedBy: string | null = null): InventoryRecord[] {
    return Array.from({ length: count }, (_, i): InventoryRecord => ({
        Inventory_ID: `f${equippedBy ?? ''}${i}`, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1,
        Quality: 'N', Source_Type: 'TASK', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {}, equippedBy,
    }));
}

export function createGearAcquisitionSuite(): TestSuite {
    const suite = new TestSuite('一般裝備取得');

    suite.test('掉落排除格位：排掉進階三類後只出武器、防具、飾品，二選一仍有兩件；預設不排除', () => {
        const advanced = ['MOUNT', 'TOME', 'TREASURE'];
        const seen = new Set<string>();
        const all = new Set<string>();
        for (let i = 0; i < 200; i++) {
            for (const source of SOURCES) {
                const base = { source, grantKey: `k${i}` };
                const rules = { ...GEAR_SOURCE_RULES, [source]: { ...GEAR_SOURCE_RULES[source], chancePercent: 100 } };
                const got = rollGearGrant(input({ ...base, excludedSlots: advanced }), rules);
                const open = rollGearGrant(input(base), rules);
                if (!got.ok || !open.ok) throw new Error('應該掉得到');
                seen.add(gearDefinitionOf(got.record.Gear_ID)!.slot);
                all.add(gearDefinitionOf(open.record.Gear_ID)!.slot);
                const two = proposeGearChoices(input({ ...base, excludedSlots: advanced }), rules, { pickOneOfTwo: true, overflowWhenFull: true });
                assert.isTrue(two.ok && two.candidates.every((c) => !advanced.includes(gearDefinitionOf(c.Gear_ID)!.slot)));
            }
        }
        assert.equals([...seen].sort().join(), 'ACCESSORY,ARMOR,WEAPON');
        assert.equals(all.size, 6);
    });

    suite.test('同樣的輸入得到同一件，且不改原陣列', () => {
        const records = filler(2);
        const a = rollGearGrant(input({ records }));
        const b = rollGearGrant(input({ records }));
        assert.isTrue(a.ok && b.ok);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(records.length, 2);
    });

    suite.test('產出的列存讀檔保留、定義查得到、穿得上', () => {
        const result = rollGearGrant(input());
        if (!result.ok) throw new Error(result.reason);
        const def = gearDefinitionOf(result.record.Gear_ID);
        assert.isTrue(!!def);
        assert.equals(result.record.Quality, def!.rarity);
        assert.equals(JSON.stringify(normalizeInventoryRecords(result.records)), JSON.stringify(result.records));
        // 進階欄要有裝備才解鎖，只驗基礎三欄
        if (['WEAPON', 'ARMOR', 'ACCESSORY'].includes(def!.slot)) {
            assert.isTrue(equipGear(result.records, result.record.Inventory_ID, 'g1', def!.slot, () => true).ok);
        }
    });

    suite.test('同一場只發一次；不同場編號不同', () => {
        const first = rollGearGrant(input());
        if (!first.ok) throw new Error(first.reason);
        const again = rollGearGrant(input({ records: first.records, seed: 999 }));
        assert.equals(again.ok ? 'OK' : again.reason, 'ALREADY_GRANTED');
        const next = rollGearGrant(input({ records: first.records, grantKey: 'battle-2' }));
        assert.isTrue(next.ok && next.record.Inventory_ID !== first.record.Inventory_ID);
    });

    suite.test('倉庫滿不發；清出空位後同一場擲出同一件', () => {
        const full = filler(50);
        const rejected = rollGearGrant(input({ records: full }));
        assert.equals(rejected.ok ? 'OK' : rejected.reason, 'WAREHOUSE_FULL');
        assert.equals(full.length, 50);
        const retry = rollGearGrant(input({ records: full.slice(1) }));
        const fresh = rollGearGrant(input());
        assert.isTrue(retry.ok && fresh.ok && retry.record.Gear_ID === fresh.record.Gear_ID);
        assert.isTrue(rollGearGrant(input({ records: full, expansions: 1 })).ok);
    });

    suite.test('穿在身上的裝備不占倉庫格', () => {
        assert.isTrue(rollGearGrant(input({ records: [...filler(49), ...filler(10, 'g1')] })).ok);
    });

    suite.test('沒有場次鍵不發', () => {
        const result = rollGearGrant(input({ grantKey: '' }));
        assert.equals(result.ok ? 'OK' : result.reason, 'INVALID_KEY');
    });

    suite.test('資料表的品質不超出規格來源表，抽樣結果也是', () => {
        for (const source of SOURCES) {
            const rule = GEAR_SOURCE_RULES[source];
            assert.isTrue(rule.chancePercent > 0 && rule.chancePercent <= 100);
            assert.isTrue(Object.keys(rule.rarityWeights).every((r) => ALLOWED[source].includes(r)));
            let drops = 0;
            for (let i = 0; i < 2000; i++) {
                const result = rollGearGrant(input({ source, grantKey: `k${i}` }));
                if (!result.ok) { assert.equals(result.reason, 'NO_DROP'); continue; }
                drops++;
                assert.isTrue(ALLOWED[source].includes(result.record.Quality));
            }
            assert.isTrue(Math.abs(drops / 20 - rule.chancePercent) < 4);
        }
    });

    const PICK = { pickOneOfTwo: true, overflowWhenFull: false };
    const OVER = { pickOneOfTwo: false, overflowWhenFull: true };

    suite.test('兩個模式預設都關，關著時沒有候選可領', () => {
        assert.equals(GEAR_MODES.pickOneOfTwo, false);
        assert.equals(GEAR_MODES.overflowWhenFull, false);
        const proposed = proposeGearChoices(input());
        assert.equals(proposed.ok ? 'OK' : proposed.reason, 'MODE_OFF');
        const claimed = claimGearChoice(input(), 'x');
        assert.equals(claimed.ok ? 'OK' : claimed.reason, 'MODE_OFF');
    });

    suite.test('二選一：兩件不同、重抽固定、不寫入；開著時不能直接掉落', () => {
        for (let i = 0; i < 200; i++) {
            const args = input({ grantKey: `p${i}` });
            const a = proposeGearChoices(args, GEAR_SOURCE_RULES, PICK);
            if (!a.ok) throw new Error(a.reason);
            assert.isTrue(a.candidates[0].Gear_ID !== a.candidates[1].Gear_ID);
            assert.equals(JSON.stringify(a), JSON.stringify(proposeGearChoices(args, GEAR_SOURCE_RULES, PICK)));
            assert.equals(args.records.length, 0);
            const single = rollGearGrant(args);
            assert.isTrue(single.ok && single.record.Gear_ID === a.candidates[0].Gear_ID);
        }
        const direct = rollGearGrant(input(), GEAR_SOURCE_RULES, PICK);
        assert.equals(direct.ok ? 'OK' : direct.reason, 'CHOICE_REQUIRED');
    });

    suite.test('二選一：只能領一件，另一件與非候選都領不到', () => {
        const proposed = proposeGearChoices(input(), GEAR_SOURCE_RULES, PICK);
        if (!proposed.ok) throw new Error(proposed.reason);
        const [first, second] = proposed.candidates;
        const wrong = claimGearChoice(input(), 'GEAR_WEAPON_GREEN_DRAGON_GLAIVE', GEAR_SOURCE_RULES, PICK);
        assert.equals(wrong.ok ? 'OK' : wrong.reason, 'NOT_A_CANDIDATE');
        const claimed = claimGearChoice(input(), second.Gear_ID!, GEAR_SOURCE_RULES, PICK);
        if (!claimed.ok) throw new Error(claimed.reason);
        assert.equals(claimed.records.length, 1);
        assert.equals(claimed.record.Gear_ID, second.Gear_ID);
        for (const id of [first.Gear_ID!, second.Gear_ID!]) {
            const again = claimGearChoice(input({ records: claimed.records }), id, GEAR_SOURCE_RULES, PICK);
            assert.equals(again.ok ? 'OK' : again.reason, 'ALREADY_GRANTED');
        }
    });

    suite.test('二選一遇倉庫滿：候選照給、領取被拒、清出空位可領', () => {
        const full = filler(50);
        const proposed = proposeGearChoices(input({ records: full }), GEAR_SOURCE_RULES, PICK);
        if (!proposed.ok) throw new Error(proposed.reason);
        const gearId = proposed.candidates[1].Gear_ID!;
        const rejected = claimGearChoice(input({ records: full }), gearId, GEAR_SOURCE_RULES, PICK);
        assert.equals(rejected.ok ? 'OK' : rejected.reason, 'WAREHOUSE_FULL');
        assert.isTrue(claimGearChoice(input({ records: full.slice(1) }), gearId, GEAR_SOURCE_RULES, PICK).ok);
    });

    suite.test('超收：滿了照收並標記，沒滿不標記，同一場仍只一次', () => {
        const over = rollGearGrant(input({ records: filler(50) }), GEAR_SOURCE_RULES, OVER);
        if (!over.ok) throw new Error(over.reason);
        assert.isTrue(over.overflow);
        assert.equals(over.records.length, 51);
        const room = rollGearGrant(input({ records: filler(49) }), GEAR_SOURCE_RULES, OVER);
        assert.isTrue(room.ok && !room.overflow);
        const again = rollGearGrant(input({ records: over.records }), GEAR_SOURCE_RULES, OVER);
        assert.equals(again.ok ? 'OK' : again.reason, 'ALREADY_GRANTED');
        const both = { pickOneOfTwo: true, overflowWhenFull: true };
        const proposed = proposeGearChoices(input({ records: filler(50) }), GEAR_SOURCE_RULES, both);
        if (!proposed.ok) throw new Error(proposed.reason);
        const claimed = claimGearChoice(input({ records: filler(50) }), proposed.candidates[0].Gear_ID!, GEAR_SOURCE_RULES, both);
        assert.isTrue(claimed.ok && claimed.overflow);
    });

    return suite;
}
