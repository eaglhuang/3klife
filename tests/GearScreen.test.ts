// @spec-source → 武將背包（倉庫）系統.md §「裝備品質與來源」
/**
 * GearScreen.test.ts — 掉到的裝備在畫面上走得通（?gearDrop=1）
 *
 * 鎖住：開著時空格寫「空」、點得開；未解鎖格講清楚；點身上那件不重穿；穿脫後當下存檔、重開讀得回來；
 * 翻譯申請檔和繁中後備一致。開關關著的舊行為由 GearSoon.test.ts 鎖住。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { EQUIP_SLOTS } from '../assets/scripts/core/systems/GeneralBackpack';
import { GearSlotPickController } from '../assets/scripts/ui/core/GearSlotPickController';

const ARMOR = GEAR_DEFINITIONS.find((d) => d.slot === 'ARMOR' && d.rarity === 'N')!;

const held = (over: Record<string, unknown> = {}): any => ({
    Inventory_ID: 'gear:t:1', Item_Type: 'OTHER', Slot_Type: 'GEAR', Bound_General_UID: null, Quantity: 1, Quality: 'N',
    Source_Type: 'TASK', Display_Bucket: 'GENERAL_BAG', Is_Displayed: true, Attributes: {}, Gear_ID: ARMOR.id, equippedBy: null, ...over,
});

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

/** 開關開著，跑寶分頁子面板的套格子與點格子 */
function child(records: any[], cards: Array<{ slot: string; state: string; equippedName?: string }>, tap: string) {
    const drop = require('../assets/scripts/ui/coreux/GearDropChoice');
    const svc = require('../assets/scripts/core/managers/ServiceLoader').services();
    const { CharacterDs3EquipChild } = require('../assets/scripts/ui/components/character-ds3/CharacterDs3EquipChild');
    const wasOn = drop.gearDropOn;
    const keep = ['event', 'i18n'].map((k) => [k, Object.getOwnPropertyDescriptor(svc, k)] as const);
    const toasts: string[] = [];
    const labels = new Map<string, string>();
    let rendered = 0;
    const pick = new GearSlotPickController({ records: () => records, generalUid: () => 'g1' } as any);
    try {
        drop.gearDropOn = () => true;
        Object.defineProperty(svc, 'event', { configurable: true, value: { emit: (_n: string, p: { message: string }) => toasts.push(p.message) } });
        Object.defineProperty(svc, 'i18n', { configurable: true, value: { tr: (_k: string, zh: string) => zh } });
        const view = Object.create(CharacterDs3EquipChild.prototype) as any;
        Object.assign(view, {
            _gearPick: pick, _lockedSlots: new Set(), _renderGearPick: () => { rendered++; },
            _setLabelText: (name: string, text: string) => labels.set(name, text), _setEquipIcon: () => undefined,
        });
        // 六格固定順序，沒指定的格當未解鎖
        view._applyEquipCards(EQUIP_SLOTS.map((slot) => ({ slot, row: 0, col: 0, state: 'LOCKED', ...cards.find((c) => c.slot === slot) })));
        view._openGearPick(tap);
    } finally {
        drop.gearDropOn = wasOn;
        for (const [k, d] of keep) { if (d) Object.defineProperty(svc, k, d); else delete (svc as any)[k]; }
    }
    return { toasts, rendered, pick, labels };
}

export function createGearScreenSuite(): TestSuite {
    const suite = new TestSuite('裝備畫面走通');

    suite.test('開著：空格寫空不寫尚未開放；沒東西可選也打得開、講原因', () => {
        const r = child([held({ equippedBy: 'other', slotId: 'ARMOR' })], [{ slot: 'ARMOR', state: 'EMPTY' }], 'ARMOR');
        assert.equals('空', r.labels.get('EquipSlot_ARMOR'));
        assert.equals(1, r.rendered);
        assert.equals(0, r.toasts.length);
        assert.equals(0, r.pick.rows().length);
        assert.isTrue(r.pick.getFlowView().texts.gearPickMessage.includes('要先到那位武將卸下'));
    });

    suite.test('開著：未解鎖格只說尚未解鎖、不開面板', () => {
        const r = child([], [{ slot: 'MOUNT', state: 'LOCKED' }], 'MOUNT');
        assert.equals('這一格尚未解鎖', r.toasts.join());
        assert.equals(0, r.rendered);
    });

    suite.test('點身上那一件：收面板，不再呼叫穿戴', () => {
        let equipped = 0;
        const pick = new GearSlotPickController({
            records: () => [held({ equippedBy: 'g1', slotId: 'ARMOR' })], generalUid: () => 'g1',
            equip: () => { equipped++; return { ok: true, records: [] }; },
        } as any);
        pick.open('ARMOR');
        assert.equals(null, pick.choose(0));
        assert.equals(0, equipped);
        assert.equals(null, pick.slot());
    });

    suite.test('穿上、卸下當下就存檔；新的 GameSession 讀回來還在', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        const session = new GameSession();
        session.setSaveService(save);
        (session as any)._inventoryRecords = [held()];
        const reload = async (): Promise<any> => {
            await settle();
            const next = new GameSession();
            next.setSaveService(save);
            assert.isTrue(await next.load());
            return next.inventoryRecords.find((r) => r.Inventory_ID === 'gear:t:1');
        };
        assert.isTrue(session.equipGear('gear:t:1', 'g1', 'ARMOR').ok);
        await settle();
        const saved = await save.load();
        assert.equals('g1', saved!.inventoryRecords![0].equippedBy);
        assert.isTrue(session.unequipGear('g1', 'ARMOR').ok);
        const back = await reload();
        assert.equals(ARMOR.id, back.Gear_ID);
        assert.isTrue(!back.equippedBy);
    });

    suite.test('翻譯申請檔和繁中後備一致', () => {
        const { GEAR_SCREEN_TEXT } = require('../assets/scripts/ui/components/character-ds3/GearPickPopupView');
        const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../i18n-requests/gear-screen-r20.json'), 'utf8'));
        assert.equals(JSON.stringify(Object.entries(GEAR_SCREEN_TEXT)), JSON.stringify(file.requests.map((r: any) => [r.key, r.zhTW])));
    });

    return suite;
}
