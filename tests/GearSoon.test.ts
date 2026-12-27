// @spec-source → v65：一般裝備沒有取得來源，入口標「尚未開放」
import { assert, TestSuite } from './TestRunner';
import { GearSlotPickController } from '../assets/scripts/ui/core/GearSlotPickController';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';

export function createGearSoonSuite(): TestSuite {
    const suite = new TestSuite('一般裝備尚未開放');

    const rig = (records: any[], state: 'EMPTY' | 'EQUIPPED' | 'LOCKED') => {
        const { CharacterDs3EquipChild } = require('../assets/scripts/ui/components/character-ds3/CharacterDs3EquipChild');
        const svc = require('../assets/scripts/core/managers/ServiceLoader').services();
        const keep = ['event', 'i18n'].map((k) => [k, Object.getOwnPropertyDescriptor(svc, k)] as const);
        const toasts: string[] = [];
        Object.defineProperty(svc, 'event', { configurable: true, value: { emit: (_n: string, p: { message: string }) => toasts.push(p.message) } });
        Object.defineProperty(svc, 'i18n', { configurable: true, value: { tr: (_k: string, zh: string) => zh } });
        let rendered = 0;
        const labels = new Map<string, string>();
        const child = Object.create(CharacterDs3EquipChild.prototype) as any;
        const pick = new GearSlotPickController({ records: () => records, generalUid: () => 'g1' } as any);
        Object.assign(child, {
            _gearPick: pick,
            _renderGearPick: () => { rendered++; },
            _setLabelText: (name: string, text: string) => labels.set(name, text),
            _setEquipIcon: () => undefined,
        });
        child._applyEquipCards([{ slot: 'WEAPON', row: 0, col: 0, state, equippedName: '舊劍' }]);
        child._openGearPick('WEAPON');
        for (const [k, d] of keep) { if (d) Object.defineProperty(svc, k, d); else delete (svc as any)[k]; }
        return { toasts, rendered, pick, name: labels.get('EquipSlot_WEAPON') };
    };

    suite.test('沒有任何裝備：空格寫尚未開放，點了只提示、不開面板', () => {
        const r = rig([], 'EMPTY');
        assert.equals('尚未開放', r.name);
        assert.equals('此功能尚未開放', r.toasts.join());
        assert.equals(0, r.rendered);
        assert.equals(null, r.pick.slot());
    });

    suite.test('舊存檔穿著裝備：名稱照舊、面板照開可脫', () => {
        const r = rig([{ Item_Type: 'OTHER', Inventory_ID: 'u1', equippedBy: 'g1', slotId: 'WEAPON', Gear_ID: GEAR_DEFINITIONS.find((d) => d.slot === 'WEAPON')!.id }], 'EQUIPPED');
        assert.equals('舊劍', r.name);
        assert.equals(0, r.toasts.length);
        assert.equals(1, r.rendered);
    });

    suite.test('脫下後還在倉庫：空格照舊寫「空」、可再穿', () => {
        const r = rig([{ Item_Type: 'OTHER', Inventory_ID: 'u1', Gear_ID: GEAR_DEFINITIONS.find((d) => d.slot === 'WEAPON')!.id }], 'EMPTY');
        assert.equals('空', r.name);
        assert.equals(1, r.rendered);
    });

    return suite;
}
