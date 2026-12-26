import { TestSuite, assert } from './TestRunner';
import { Faction, TroopType } from '../assets/scripts/core/config/Constants';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { bindBattleTallyInfo, tallyBattleInfoOf } from '../assets/scripts/core/systems/TigerTallyStar';
import { tallyInfusionLevelOf } from '../assets/scripts/core/systems/DuplicatePullRouting';
import { tallyInfusionStatMultiplier } from '../assets/scripts/core/systems/TallyInfusionBonus';

/** 走真的存檔 Session、戰場開場接線與出陣；level 是灌注紀錄裡的虎符層級 */
async function deployedMultiplier(level: number): Promise<number> {
    services().initialize();
    const session = new GameSession(7);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.startNewGame(5);
    await session.registerTallyCards([{ uid: 'tally-1', templateId: 'zhao-yun', sourceGeneralUid: 'src', quality: 'SR', score: 0, source: 'death', producedSeason: 1, troopType: 'cavalry' } as any]);
    if (level > 0) (session as any)._infusionRecords = [{ kind: 'INFUSION_RECORD', templateId: 'zhao-yun', cardHash: 'a#1', timestamp: 1, linkedTallyLevel: level }];
    const hero = (id: string, faction: Faction) => new GeneralUnit({
        id, name: id, faction, hp: 100000, maxSp: 100, initialSp: 0, str: 60, int: 60, lea: 60,
        skillId: 'cao-cao-tactics', battlePrimarySkillId: 'cao-cao-tactics', tacticSlots: [], ultimateSlots: [], rebirthCount: 0,
    });
    const ctrl = new BattleController();
    bindBattleTallyInfo(ctrl, session);
    ctrl.initBattle(hero('p', Faction.Player), hero('e', Faction.Enemy));
    ctrl.placeGeneralOnBoard(2, 2);
    const deployed = ctrl.tryDeployTroop(TroopType.Cavalry, 1, undefined, { tally: { cardUid: 'tally-1', templateId: 'zhao-yun' } });
    assert.isTrue(deployed.ok, String(deployed.reason));
    return deployed.unit!.tallyStarMultiplier;
}

const fs = require('fs') as typeof import('fs');
const path = require('path') as typeof import('path');

export function createTallyInfusionBattleSuite(): TestSuite {
    const suite = new TestSuite('TallyInfusionBattle');

    suite.test('灌注帳本的層級帶得進戰場虎符資訊', () => {
        const card = { uid: 'tally-death-g-1', templateId: 'zhao-yun', sourceGeneralUid: 'g', stars: 1, battleExp: 0 } as any;
        const records = [{ kind: 'INFUSION_RECORD', templateId: 'zhao-yun', cardHash: 'a#1', timestamp: 1, linkedTallyLevel: 2 }] as any[];
        const info = tallyBattleInfoOf(card, tallyInfusionLevelOf(records, card.templateId));
        assert.equals(2, info.infusionLevel);
        assert.equals(1.12, Math.round(tallyInfusionStatMultiplier(info.infusionLevel) * 100) / 100);
    });

    suite.test('戰場場景建虎符資訊時一定帶灌注層級', () => {
        const scene = fs.readFileSync(path.join(__dirname, '../assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(scene.includes('bindBattleTallyInfo(this.ctrl, services().session);'));
        assert.isFalse(/tallyInfoOf\s*=/.test(scene), '場景不可另外接一套虎符資訊');
    });

    suite.test('戰場開場：灌注過的虎符出陣，部隊倍率讀得到層級', async () => {
        const plain = await deployedMultiplier(0);
        const infused = await deployedMultiplier(2);
        // 1★ 本身有星級倍率；灌注 2 層在上面再乘 1.12
        assert.equals(112, Math.round((infused / plain) * 100));
    });

    return suite;
}
