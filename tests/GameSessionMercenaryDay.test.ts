import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MercenarySaveBundle } from '../assets/scripts/core/systems/MercenarySaveModel';
import { ITEM_TRIAL_TICKET } from '../assets/scripts/core/systems/PlayerInventory';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const BUNDLE: MercenarySaveBundle = {
    mercenaries: [{ uid: 'merc-1', daysLeft: 6, bond: 0, status: 'Trial', generalId: 'gen-1', affection: 0 }],
    upkeep: [{ uid: 'merc-1', status: 'Active', unpaidDays: 0, frozenDaysLeft: 0 }],
    cooldowns: [],
};

export function createGameSessionMercenaryDaySuite(): TestSuite {
    const suite = new TestSuite('GameSessionMercenaryDay (MERC-03/05 每日時間軸)');

    suite.test('推進一日：日序 +1、倒數 −1、好感 +10', async () => {
        const session = new GameSession(1);
        session.setMercenaries(BUNDLE);
        const report = await session.advanceMercenaryDay();
        assert.equals(1, report.day);
        assert.equals(1, session.mercenaryDay);
        assert.equals(5, session.mercenaries.mercenaries[0].daysLeft);
        assert.equals(10, session.mercenaries.mercenaries[0].affection!);
        assert.equals(0, report.events.length);
    });

    suite.test('第 6 日倒數歸零仍為 Trial，不離隊（可在當日結義）', async () => {
        const session = new GameSession(1);
        session.setMercenaries(BUNDLE);
        let report = await session.advanceMercenaryDay();
        for (let day = 1; day < 6; day++) report = await session.advanceMercenaryDay();
        assert.equals(6, report.day);
        assert.equals(0, session.mercenaries.mercenaries[0].daysLeft);
        assert.equals(60, session.mercenaries.mercenaries[0].affection!);
        assert.equals('Trial', session.mercenaries.mercenaries[0].status);
        assert.equals(0, report.events.length);
    });

    suite.test('倒數歸零的隔日離隊：寫入告別事件、武將冷卻 30 天、欠薪紀錄移除', async () => {
        const session = new GameSession(1);
        session.setMercenaries(BUNDLE);
        for (let day = 0; day < 6; day++) await session.advanceMercenaryDay();
        const report = await session.advanceMercenaryDay();
        assert.equals(7, report.day);
        assert.equals('Expired', session.mercenaries.mercenaries[0].status);
        assert.equals('departed', report.events[0].type);
        assert.equals('farewell-letter', report.events[1].type);
        assert.equals(37, session.mercenaries.cooldowns[0].availableOnDay);
        assert.equals('gen-1', session.mercenaries.cooldowns[0].generalId!);
        assert.equals(0, session.mercenaries.upkeep.length);
    });

    suite.test('傭兵池：同武將冷卻中被過濾，冷卻結束後恢復', async () => {
        const session = new GameSession(1);
        session.setMercenaries(BUNDLE);
        for (let day = 0; day < 7; day++) await session.advanceMercenaryDay();
        assert.equals(7, session.mercenaryDay);
        assert.equals('gen-2', session.availablePoolGeneralIds(['gen-1', 'gen-2'])[0]);
        assert.equals(1, session.availablePoolGeneralIds(['gen-1', 'gen-2']).length);
        for (let day = 7; day < 37; day++) await session.advanceMercenaryDay();
        assert.equals(2, session.availablePoolGeneralIds(['gen-1', 'gen-2']).length);
    });

    suite.test('日序存進存檔包，載入後延續', async () => {
        const session = new GameSession(1);
        session.setMercenaries({ ...BUNDLE, day: 5 });
        await session.advanceMercenaryDay();
        assert.equals(6, session.mercenaryDay);
        const snapshot = session.createSnapshot(new Date(0));
        assert.equals(6, snapshot.mercenaries!.day!);
    });

    suite.test('傭兵池列資料：試用中顯示倒數與進度，不改存檔包', () => {
        const session = new GameSession(1);
        session.setMercenaries({ ...BUNDLE, mercenaries: [{ ...BUNDLE.mercenaries[0], daysLeft: 4, affection: 30 }] });
        const before = JSON.stringify(session.mercenaries);
        const rows = session.mercenaryPoolRows();
        assert.equals(1, rows.length);
        assert.equals('試用中', rows[0].statusText);
        assert.equals('剩餘 4 日', rows[0].daysLeftText);
        assert.equals(1 / 3, rows[0].trialProgress);
        assert.equals(true, rows[0].canDeploy);
        assert.equals(before, JSON.stringify(session.mercenaries));
    });

    suite.test('傭兵池列資料：已離隊無倒數、無薪水紀錄則不可出戰', () => {
        const session = new GameSession(1);
        session.setMercenaries({
            mercenaries: [{ uid: 'merc-x', daysLeft: 0, bond: 0, status: 'Expired', generalId: 'gen-1', affection: 0 }],
            upkeep: [],
            cooldowns: [],
        });
        const rows = session.mercenaryPoolRows();
        assert.equals('已離隊', rows[0].statusText);
        assert.equals('', rows[0].daysLeftText);
        assert.equals(false, rows[0].canDeploy);
        assert.equals(false, rows[0].canTeach);
    });

    suite.test('未成年不可當傭兵：試用券招募拒收 17 歲與年齡不明的範本，券不扣、名冊不加', async () => {
        const session = new GameSession(1);
        const start = session.itemCount(ITEM_TRIAL_TICKET);
        const base = { id: 'gen-minor', str: 50, int: 40, lea: 30, luk: 20, rarityTier: 'rare' };
        const minor = await session.hireTrialMercenary('merc-minor', { ...base, age: 17 } as unknown as GeneralConfig);
        assert.equals(false, minor.ok, '17 歲不可招募');
        const unknown = await session.hireTrialMercenary('merc-unknown', base as unknown as GeneralConfig);
        assert.equals(false, unknown.ok, '年齡不明不可招募');
        assert.equals(start, session.itemCount(ITEM_TRIAL_TICKET), '被拒不扣券');
        assert.equals(0, session.mercenaries.mercenaries.length, '被拒不入名冊');
        const adult = await session.hireTrialMercenary('merc-adult', { ...base, age: 18 } as unknown as GeneralConfig);
        assert.equals(true, adult.ok, '18 歲對照應可招募');
    });

    suite.test('試用券招募：消耗 1 張券、加入 Trial 傭兵並建立薪水紀錄', async () => {
        const session = new GameSession(1);
        const start = session.itemCount(ITEM_TRIAL_TICKET);
        assert.equals(2, start, '新局起始背包有 2 張試用券（PROG-2-1152）');
        const template = { id: 'gen-9', age: 25, str: 50, int: 40, lea: 30, luk: 20, rarityTier: 'rare' } as GeneralConfig;
        const result = await session.hireTrialMercenary('merc-9', template);
        assert.equals(true, result.ok);
        assert.equals(start - 1, session.itemCount(ITEM_TRIAL_TICKET));
        const bundle = session.mercenaries;
        assert.equals('Trial', bundle.mercenaries[0].status);
        assert.equals('gen-9', bundle.mercenaries[0].generalId!);
        assert.equals('Active', bundle.upkeep[0].status);
    });

    suite.test('試用券招募：無券或 uid 重複時拒絕，且不扣券、不改傭兵包', async () => {
        const session = new GameSession(1);
        const template = { id: 'gen-9', age: 25, str: 50, int: 40, lea: 30, luk: 20 } as GeneralConfig;
        const start = session.itemCount(ITEM_TRIAL_TICKET);
        for (let i = 0; i < start; i++) await session.hireTrialMercenary(`merc-s${i}`, template);
        const noTicket = await session.hireTrialMercenary('merc-9', template);
        assert.equals('no-ticket', noTicket.reason!);
        assert.equals(start, session.mercenaries.mercenaries.length);

        await session.addItem(ITEM_TRIAL_TICKET, 2);
        await session.hireTrialMercenary('merc-9', template);
        const dup = await session.hireTrialMercenary('merc-9', template);
        assert.equals('uid-taken', dup.reason!);
        assert.equals(1, session.itemCount(ITEM_TRIAL_TICKET));
        assert.equals(start + 1, session.mercenaries.mercenaries.length);
    });

    suite.test('暫定一季＝傭兵一日：推進季度會推進傭兵日，期滿未結義者離隊並列在季度結果（PROG-2-1154）', async () => {
        const session = new GameSession(1);
        const template = { id: 'gen-9', age: 25, str: 50, int: 40, lea: 30, luk: 20, rarityTier: 'rare' } as GeneralConfig;
        await session.hireTrialMercenary('merc-9', template);
        const first = await session.advanceSeason();
        assert.equals(1, session.mercenaryDay);
        assert.equals(undefined, first.mercenaryDepartures);
        let departed: string[] = [];
        for (let i = 0; i < 8 && departed.length === 0; i++) {
            departed = (await session.advanceSeason()).mercenaryDepartures ?? [];
        }
        assert.equals('merc-9', departed[0]);
    });

    return suite;
}
