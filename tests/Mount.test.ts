/**
 * Mount.test.ts — ?mount=1：資料、配／換／卸、取得、舊裝備轉換、開關關著時不變。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { COMMON_MOUNTS, FAMOUS_MOUNTS, MOUNT_RULES, mountOn } from '../assets/scripts/core/systems/mount/MountData';
import {
    acceptMount, assignMount, convertGearMounts, currentMountState, openingMountState, riddenMountOf, rollMountOffer,
    shownMountOf, unassignMount, STABLE_HOLDER, type MountState,
} from '../assets/scripts/core/systems/mount/MountStable';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';

const gear = (id: string, gearId: string, by: string | null): InventoryRecord => ({
    Inventory_ID: id, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1,
    Quality: 'N', Source_Type: 'TASK', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {},
    Gear_ID: gearId, equippedBy: by, slotId: by ? 'MOUNT' : null,
});

export function createMountSuite(): TestSuite {
    const suite = new TestSuite('坐騎 ?mount=1');
    const stable = (...ks: string[]): MountState => ({ list: ks.map((k, i) => ({ id: `h:t:${i}`, k, h: STABLE_HOLDER, s: 0 })) });

    suite.test('開關只認 mount=1；關著時查不到任何馬', () => {
        assert.isTrue(mountOn('?a=1&mount=1'));
        assert.isFalse(mountOn('?mount=10'));
        assert.isFalse(mountOn());
        assert.equals(null, currentMountState());
        assert.equals(undefined, shownMountOf({ id: 'lu-bu' }));
    });

    suite.test('名馬不重複；圖鍵指到現有圖；開局持有人一人一匹', () => {
        assert.equals(12, new Set(FAMOUS_MOUNTS.map((d) => d.k)).size);
        for (const d of [...FAMOUS_MOUNTS, ...COMMON_MOUNTS]) {
            if (d.artKey) assert.isTrue(existsSync(join(__dirname, '..', `assets/resources/sprites/items/${d.artKey}.png`)), d.k);
        }
        const holders = openingMountState().list.map((r) => r.h);
        assert.equals(holders.length, new Set(holders).size);
        assert.equals('mount_chitu', riddenMountOf(openingMountState(), 'lu_bu')!.k);
    });

    suite.test('名馬名稱鍵都在語系分檔且後備字一致', () => {
        const zh = JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/i18n/parts/HORSE.zh-TW.json'), 'utf8')) as Record<string, string>;
        for (const d of FAMOUS_MOUNTS) assert.equals(d.name, zh[d.nameKey]);
    });

    suite.test('配馬、換馬、換下；搶別人的要確認；敵方的動不了', () => {
        const roster = ['a', 'b'];
        const s0 = stable('common_1', 'common_2');
        const r1 = assignMount(s0, 'h:t:0', 'a', roster);
        if (!r1.ok) throw new Error(r1.reason);
        const r2 = assignMount(r1.state, 'h:t:1', 'a', roster);
        if (!r2.ok) throw new Error(r2.reason);
        assert.equals(STABLE_HOLDER, r2.state.list[0].h);
        assert.equals('common_2', riddenMountOf(r2.state, 'a')!.k);
        const ask = assignMount(r2.state, 'h:t:1', 'b', roster);
        assert.isTrue(!ask.ok && ask.reason === 'needs_confirm');
        assert.isTrue(assignMount(r2.state, 'h:t:1', 'b', roster, true).ok);
        assert.equals(undefined, riddenMountOf(unassignMount(r2.state, 'a'), 'a'));
        assert.equals(STABLE_HOLDER, s0.list[0].h);
        const npc = assignMount(openingMountState(), 'h:open:mount_chitu', 'a', roster);
        assert.isTrue(!npc.ok && npc.reason === 'not_owned');
    });

    suite.test('取得：固定亂數、同鍵不重給、每季免費一匹、名馬不重複、保底', () => {
        const base = openingMountState();
        let s = base;
        let got = 0;
        for (let i = 0; i < 400; i++) {
            const c = { source: 'city' as const, key: `c${i}`, seed: 3, season: i + 1, eligible: () => true };
            const offer = rollMountOffer(s, c);
            assert.equals(JSON.stringify(offer), JSON.stringify(rollMountOffer(s, c)));
            if (!offer) continue;
            s = acceptMount(s, offer);
            got++;
            assert.equals(null, rollMountOffer(s, c));
            assert.equals(null, rollMountOffer(s, { ...c, key: 'other' }));
        }
        assert.isTrue(got > 50);
        const famous = s.list.filter((r) => FAMOUS_MOUNTS.some((d) => d.k === r.k)).map((r) => r.k);
        assert.equals(famous.length, new Set(famous).size);
        const pity = rollMountOffer(base, { source: 'city', key: 'p', seed: 1, season: MOUNT_RULES.famousPitySeasons, eligible: () => true });
        assert.isTrue(!!pity && FAMOUS_MOUNTS.some((d) => d.k === pity.row.k));
    });

    suite.test('舊裝備轉馬：回傳原資料備份、重複名馬轉凡馬、不改輸入、重跑不重複', () => {
        const records = [gear('g1', 'GEAR_MOUNT_RED_HARE', 'a'), gear('g2', 'GEAR_MOUNT_SHADOWLESS', null), gear('g3', 'GEAR_WEAPON_STEEL_SPEAR', 'a')];
        const before = JSON.stringify(records);
        const out = convertGearMounts(records, stable(), 5);
        assert.equals('mount_chitu,mount_jueying', out.state.list.map((r) => r.k).join());
        assert.equals('a', out.state.list[0].h);
        assert.equals('g3', out.records.map((r) => r.Inventory_ID).join());
        assert.equals(JSON.stringify(records.slice(0, 2)), JSON.stringify(out.backup.records));
        assert.equals(before, JSON.stringify(records));
        assert.equals('common_3', convertGearMounts(records, openingMountState(), 5).state.list.filter((r) => r.id === 'h:gear:g1:0')[0].k);
        assert.equals(2, convertGearMounts(records, out.state, 5).state.list.length);
    });

    return suite;
}
