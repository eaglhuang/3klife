/** 學府結業後血量照結業後能力重算（不帶 7 歲童年值上戰場） */
import { TestSuite, assert } from './TestRunner';
import { BATTLE_HP_BASE, BATTLE_HP_PER_LEA, BATTLE_HP_PER_STR, buildBattleConfig, settleAcademyVitals } from '../assets/scripts/core/systems/BattleRoster';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { Faction } from '../assets/scripts/core/config/Constants';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

/** 學府尺度的 255／207 ＝戰場武 84、統 69 */
const grad = (extra: Record<string, unknown> = {}): GeneralConfig => ({
    id: 'kid', name: 'kid', faction: 'shu', gender: '男', age: 15, hp: 676, currentHp: 676, str: 255, int: 360, lea: 207, pol: 229, cha: 123,
    vitality: 100, maxVitality: 100, hiddenFlags: ['mystery-phase', 'seedling'], academyGradSettled: true, graduationRating: 'B', ...extra,
} as unknown as GeneralConfig);
const expected = BATTLE_HP_BASE + 84 * BATTLE_HP_PER_STR + 69 * BATTLE_HP_PER_LEA;

export function createAcademyGraduateHpSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduateHp (學府結業血量重算)');

    suite.test('開局少主：童年 676 改照結業後武統推算，戰場血量一致；重跑不再變', () => {
        const next = settleAcademyVitals(grad());
        assert.equals(expected, next.hp);
        assert.equals(expected, (next as unknown as { currentHp: number }).currentHp);
        assert.equals(expected, buildBattleConfig(next, Faction.Player).hp);
        assert.isTrue(settleAcademyVitals(next) === next);
    });

    suite.test('沒結業、名將卡面血量、原血量較高者都不動', () => {
        for (const g of [grad({ academyGradSettled: undefined, graduationRating: undefined }), grad({ hiddenFlags: [] }), grad({ hp: 1690 })]) {
            assert.isTrue(settleAcademyVitals(g) === g);
        }
    });

    suite.test('投靠少年：血量與適性還原成年值，只增不減', () => {
        const youth = grad({ hiddenFlags: ['needs-academy'], hp: 750, youth: { enrollAge: 15, adultAge: 28 }, troopAptitude: { CAVALRY: 'B', INFANTRY: 'S' } });
        const adult = { id: 'kid', hp: 1000, troopAptitude: { CAVALRY: 'S', INFANTRY: 'A' } } as unknown as GeneralConfig;
        const next = settleAcademyVitals(youth, adult) as unknown as { hp: number; troopAptitude: Record<string, string> };
        assert.equals(1000, next.hp);
        assert.equals('S', next.troopAptitude.CAVALRY);
        assert.equals('S', next.troopAptitude.INFANTRY);
    });

    suite.test('結業後期末加點：血量當下就跟著重算', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([settleAcademyVitals(grad())]));
        session.setAutoSave(false);
        const kid = session.roster.find((g) => g.id === 'kid')!;
        await session.saveAcademyFinalAllocGeneral({ ...kid, str: 315, lea: 267 } as GeneralConfig);
        assert.isTrue(session.roster.find((g) => g.id === 'kid')!.hp > expected);
    });

    suite.test('投靠少年：成年版資料比讀檔晚到，注入時補算', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([grad({ hiddenFlags: ['needs-academy'], hp: 750, youth: { enrollAge: 15, adultAge: 28 } })]));
        session.setGeneralTemplates([{ id: 'kid', hp: 1000 } as unknown as GeneralConfig]);
        assert.equals(1000, session.roster.find((g) => g.id === 'kid')!.hp);
    });

    suite.test('舊存檔已結業的少主，讀檔後血量就是對的（不加欄位）', async () => {
        const save = new PlayerSaveService(new MemoryStorageAdapter());
        const make = (roster: GeneralConfig[]) => {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore(roster));
            session.setSaveService(save);
            return session;
        };
        await make([grad()]).save();
        const restored = make([]);
        assert.isTrue(await restored.load());
        assert.equals(expected, restored.roster.find((g) => g.id === 'kid')!.hp);
    });

    return suite;
}
