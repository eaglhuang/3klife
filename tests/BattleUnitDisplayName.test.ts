// @spec-source → 戰場畫面寫死中文稽核 第六批（PROG-2-11111）：兵種名顯示改依兵種／單位翻譯
/**
 * BattleUnitDisplayName.test.ts
 *
 * 鎖住：戰報／浮出提示拿到的兵種名必須經過翻譯（不能因為 spawner 一律帶中文 unit.name 就走不到翻譯）。
 * 走實際 BattleUnitSpawner 與 troops.json：從 UnitDeployed 事件 payload 取 unitName，再過 resolveBattleUnitName。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { EVENT_NAMES, Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { buildTallyCardCatalog } from '../assets/scripts/core/config/TallyCardCatalog';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BattleUnitSpawner, type TroopDataTable } from '../assets/scripts/battle/runtime/BattleUnitSpawner';
import { resolveTroopDisplayName } from '../assets/scripts/core/models/TroopUnit';
import { resolveBattleUnitName } from '../assets/scripts/battle/shared/BattleUnitDisplayName';
import type { BattleState } from '../assets/scripts/battle/models/BattleState';

const ROOT = path.resolve(__dirname, '..');

const EN: Record<string, string> = {
    'battle.troop.infantry': 'Infantry',
    'battle.troop.cavalry': 'Cavalry',
    'battle.troop.shield': 'Shield',
    'battle.troop.archer': 'Archers',
    'battle.troop.pikeman': 'Pikemen',
    'battle.troop.engineer': 'Engineer',
    'battle.troop.medic': 'Medic',
    'battle.troop.navy': 'Navy',
};
const tr = (key: string, fallback: string): string => EN[key] ?? fallback;

/** 走實際 spawner 產生單位，回傳 UnitDeployed 事件帶來的 payload（與 BattleUIBridge 收到的一致） */
function spawnViaSpawner(type: TroopType, unitName?: string): { type: TroopType; unitName?: string } {
    const troops = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/troops.json'), 'utf8')) as TroopDataTable;
    const stub = {
        state: { addUnit: () => undefined } as unknown as BattleState,
        getDuelRejectedFaction: (): Faction | null => null,
        getPlayerGeneralUnitId: (): string | null => null,
        consumeTileBuff: (): void => undefined,
    };
    const spawner = new BattleUnitSpawner(stub);
    spawner.setTroopData(troops);
    let payload: { type: TroopType; unitName?: string } | null = null;
    const off = services().event.on(EVENT_NAMES.UnitDeployed, (d: { type: TroopType; unitName?: string }) => { payload = d; });
    try {
        spawner.spawnUnit(type, Faction.Player, 0, 0, unitName, {});
    } finally {
        off();
    }
    assert.isTrue(payload !== null, 'spawner 應發出 UnitDeployed');
    return payload!;
}

export function createBattleUnitDisplayNameSuite(): TestSuite {
    const suite = new TestSuite('BattleUnitDisplayName (戰報兵種名翻譯 PROG-2-11111)');

    suite.test('實際 spawner 的通用兵種：事件帶中文 unitName 時，戰報仍走 battle.troop.<type> 翻譯', () => {
        services().initialize();
        for (const type of Object.values(TroopType) as TroopType[]) {
            const payload = spawnViaSpawner(type);
            const name = resolveBattleUnitName(payload.type, payload.unitName, tr);
            assert.equals(EN[`battle.troop.${type}`], name, `${type} 應翻成英文`);
        }
    });

    suite.test('後備：沒有翻譯鍵時退回繁中兵種名（與舊行為一致）', () => {
        const none = (_k: string, fallback: string): string => fallback;
        assert.equals('步兵', resolveBattleUnitName(TroopType.Infantry, '步兵', none));
        assert.equals('步兵', resolveBattleUnitName(TroopType.Infantry, undefined, none));
        assert.equals('長槍兵', resolveBattleUnitName(TroopType.Pikeman, '  長槍兵 ', none));
    });

    suite.test('專名：虎符卡專名走 battle.unit.name.<卡片id>，沒有翻譯鍵就保留原文', () => {
        services().initialize();
        const catalog = buildTallyCardCatalog();
        let target: { id: string; unitName: string; type: TroopType } | null = null;
        for (const [id, card] of catalog) {
            const type = card.unitType as TroopType;
            if (card.unitName && card.unitName !== resolveTroopDisplayName(type)) { target = { id, unitName: card.unitName, type }; break; }
        }
        assert.isTrue(target !== null, '虎符目錄應有專名卡');
        const payload = spawnViaSpawner(target!.type, target!.unitName);
        assert.equals(target!.unitName, payload.unitName, 'spawner 應原樣帶出專名');
        assert.equals(target!.unitName, resolveBattleUnitName(target!.type, payload.unitName, tr), '無翻譯鍵時保留專名');
        const keyed = (k: string, fallback: string): string => (k === `battle.unit.name.${target!.id}` ? 'Proper Name' : fallback);
        assert.equals('Proper Name', resolveBattleUnitName(target!.type, payload.unitName, keyed), '有翻譯鍵時走專名翻譯');
    });

    suite.test('戰報路徑：陣亡事件的兵種名（unit.name 中文）也走翻譯', () => {
        const payload = spawnViaSpawner(TroopType.Cavalry);
        assert.equals('Cavalry', resolveBattleUnitName(TroopType.Cavalry, payload.unitName, tr));
    });

    return suite;
}
