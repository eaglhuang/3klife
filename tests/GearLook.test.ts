/**
 * GearLook.test.ts — ?gearLook=1：身上兵器的唯一來源、掉落池過濾、開關關著時不變。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { gearLookAllowsDrop, gearLookOn, shownWeaponOf, weaponLookOfGear } from '../assets/scripts/core/systems/GearLook';
import { GEAR_SOURCE_RULES, proposeGearChoices, rollGearGrant, type GearGrantInput } from '../assets/scripts/core/systems/GearAcquisition';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';
import { gearIconPath } from '../assets/scripts/ui/core/ItemIconArt';
import { buildDs3EquipCards } from '../assets/scripts/ui/components/character-ds3/EquipBindPathPolicy';

const root = join(__dirname, '..');
const templates = JSON.parse(readFileSync(join(root, 'assets/resources/data/attack-vfx.json'), 'utf8')).generalTemplates as Record<string, unknown>;

const held = (gearId: string, general: string | null): InventoryRecord => ({
    Inventory_ID: `i-${gearId}`, Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1,
    Quality: 'N', Source_Type: 'TASK', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {},
    Gear_ID: gearId, equippedBy: general, slotId: general ? 'WEAPON' : null,
});

const input = (key: string, gearLook?: boolean): GearGrantInput => ({
    source: 'battle', grantKey: key, seed: 7, records: [], expansions: 0, season: 1, ...(gearLook === undefined ? {} : { gearLook }),
});

const rulesFor = (rarity: 'N' | 'R' | 'SR' | 'SSR') => ({ ...GEAR_SOURCE_RULES, battle: { ...GEAR_SOURCE_RULES.battle, chancePercent: 100, rarityWeights: { [rarity]: 1 } } });

export function createGearLookSuite(): TestSuite {
    const suite = new TestSuite('裝備兵器看得見');

    suite.test('開關只認 gearLook=1，沒帶參數是關', () => {
        assert.isTrue(gearLookOn('?a=1&gearLook=1'));
        assert.isFalse(gearLookOn(''));
        assert.isFalse(gearLookOn('?gearLook=10'));
        assert.isFalse(gearLookOn());
    });

    suite.test('武器圖鍵都指到真的存在的圖與 meta，模板鍵都認得', () => {
        for (const def of GEAR_DEFINITIONS) {
            if (def.artKey) {
                const file = join(root, `assets/resources/sprites/items/${def.artKey}.png`);
                assert.isTrue(existsSync(file) && existsSync(`${file}.meta`), def.id);
                assert.equals(`sprites/items/${def.artKey}`, gearIconPath(def.id));
            }
            if (def.weaponKind) assert.isTrue(def.weaponKind in templates, def.id);
        }
        assert.equals(null, gearIconPath('GEAR_WEAPON_GREEN_DRAGON_GLAIVE'));
    });

    suite.test('顯示的兵器以身上那件為準；沒裝備、別人身上、開關關著都用原本的', () => {
        const records = [held('GEAR_WEAPON_STEEL_SPEAR', 'guan-yu'), held('GEAR_WEAPON_TWIN_SWORDS', null)];
        const look = shownWeaponOf(records, 'guan-yu', true);
        assert.equals('spear', look?.weapon);
        assert.equals('sprites/items/gear_refined_steel_spear', look?.icon);
        assert.equals(null, shownWeaponOf(records, 'liu-bei', true));
        assert.equals(null, shownWeaponOf(records, 'guan-yu', false));
        const glaive = weaponLookOfGear('GEAR_WEAPON_GREEN_DRAGON_GLAIVE');
        assert.equals(null, glaive?.icon);
        assert.equals('blade', glaive?.weapon);
        const [card] = buildDs3EquipCards([{ slot: 'WEAPON', row: 0, col: 0, state: 'EQUIPPED', equippedGearId: 'GEAR_WEAPON_STEEL_SPEAR' }]);
        assert.equals(look?.icon, card.icon);
    });

    suite.test('開著時掉落池沒有無圖武器與名馬、古書、秘寶', () => {
        for (const rarity of ['N', 'R', 'SR', 'SSR'] as const) {
            for (let i = 0; i < 80; i++) {
                const got = rollGearGrant(input(`k${rarity}${i}`, true), rulesFor(rarity));
                assert.isTrue(got.ok, rarity);
                if (!got.ok) continue;
                const def = GEAR_DEFINITIONS.find((d) => d.id === got.record.Gear_ID)!;
                assert.isTrue(gearLookAllowsDrop(def), def.id);
            }
        }
        const two = proposeGearChoices(input('two', true), rulesFor('SSR'), { pickOneOfTwo: true, overflowWhenFull: true });
        assert.isTrue(two.ok);
    });

    suite.test('關著時掉落和沒這個開關一樣；過濾後池子空了就不掉、不出錯', () => {
        for (let i = 0; i < 80; i++) {
            const plain = rollGearGrant(input(`p${i}`), rulesFor('SSR'));
            const off = rollGearGrant(input(`p${i}`, false), rulesFor('SSR'));
            assert.equals(JSON.stringify(plain), JSON.stringify(off));
        }
        const empty = rollGearGrant({ ...input('e', true), excludedSlots: ['ARMOR', 'ACCESSORY'] }, rulesFor('SSR'));
        assert.isFalse(empty.ok);
        if (!empty.ok) assert.equals('NO_DROP', empty.reason);
    });

    return suite;
}
