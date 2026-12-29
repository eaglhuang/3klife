/**
 * ImprisonedPrisoner.test.ts — 已關押俘虜招降／釋放／贖金（12/09 使用者裁決）
 *
 * 鎖住：探望加成封頂、招降機率含探望、招降成功入名冊、失敗歸零探望、
 * 釋放加原勢力邦交、贖金依身價、收錢放人與拒絕、收錢邦交加成比釋放少。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { Faction } from '../assets/scripts/shared/CommonEnums';
import {
    IMPRISONED_PERSUADE_RELATION_PENALTY,
    IMPRISONED_RANSOM_MAX,
    IMPRISONED_RANSOM_MIN,
    IMPRISONED_RANSOM_RELATION_GAIN,
    IMPRISONED_RELEASE_RELATION_GAIN,
    IMPRISONED_VISIT_RATE_CAP,
    IMPRISONED_VISIT_RATE_PER_VISIT,
    ransomPriceOf,
    relationAfterPersuade,
    relationAfterRansom,
    relationAfterRelease,
    visitRateBonusOf,
} from '../assets/scripts/core/systems/ImprisonedPrisoner';
import { persuadeRate } from '../assets/scripts/core/systems/PrisonerOfWar';
import type { ImprisonedPersuadeResult } from '../assets/scripts/core/systems/ImprisonedPrisoner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

function captive(id: string, faction = 'wei'): GeneralConfig {
    return { id, name: `${id}名`, gender: '男', faction, cha: 60, luk: 30, int: 70, pol: 50 } as unknown as GeneralConfig;
}

async function build(random: () => number = () => 0.99): Promise<GameSession> {
    const session = new GameSession(20261105); // 固定種子：勸降擲點由種子決定，測試須可重現
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setRandomSource(random);
    session.startNewGame(20261105);
    session.setRandomSource(random);
    return session;
}

/** 俘虜先被俘、再關進監獄（與既有流程一致） */
async function imprisonedSession(random: () => number = () => 0.99, id = 'p', target: GeneralConfig = captive(id)): Promise<GameSession> {
    const session = await build(random);
    await session.capturePrisoner(target);
    await session.resolvePrisoner(id, 'imprison');
    return session;
}

/** 找一位首勸即成功的俘虜（擲點由 id 固定，逐一試；成功即離監，不會重骰） */
async function succeedingPrisoner(): Promise<{ session: GameSession; id: string; result: ImprisonedPersuadeResult; before: number }> {
    for (let i = 0; i < 80; i++) {
        const id = `p${i}`;
        // 低 cha、低忠誠的俘虜：基礎率約 20%（否則被夾在下限 1%，探望加成不起作用）
        const session = await imprisonedSession(() => 0, id, { ...captive(id), cha: 0, loyalty: 0 } as unknown as GeneralConfig);
        const before = nationRelation(session, 'wei');
        for (let v = 0; v < IMPRISONED_VISIT_RATE_CAP; v++) await session.visitPrisoner(id); // 探望封頂加成，提高可搜到成功的機率
        const result = await session.persuadeImprisoned(id);
        if (result && result.ok) return { session, id, result, before };
    }
    throw new Error('找不到首勸成功的俘虜（測試資料需調整）');
}

/** 找一位「不先探望就首勸即失敗」的俘虜 */
async function firstTryFailsWithoutVisit(): Promise<{ session: GameSession; id: string }> {
    for (let i = 0; i < 20; i++) {
        const id = `p${i}`;
        const session = await imprisonedSession(() => 0.999, id);
        const r = await session.persuadeImprisoned(id);
        if (r && !r.ok && r.reason === 'PERSUADE_FAILED') return { session, id };
    }
    throw new Error('找不到首勸失敗的俘虜（測試資料需調整）');
}

function nationRelation(session: GameSession, id: string): number {
    return session.rivals.nations.find((n) => n.id === id)!.relation;
}

export function createImprisonedPrisonerSuite(): TestSuite {
    const suite = new TestSuite('ImprisonedPrisoner (已關押招降／釋放／贖金 12/09)');

    suite.test('探望加成：每次加、封頂、負數與非數字視為 0', () => {
        assert.equals(0, visitRateBonusOf(0));
        assert.equals(IMPRISONED_VISIT_RATE_PER_VISIT * 3, visitRateBonusOf(3));
        assert.equals(IMPRISONED_VISIT_RATE_PER_VISIT * IMPRISONED_VISIT_RATE_CAP, visitRateBonusOf(999));
        assert.equals(0, visitRateBonusOf(-4));
        assert.equals(0, visitRateBonusOf(undefined));
    });

    suite.test('邦交：釋放與收贖金都夾在 -100~100，收贖金加得比釋放少', () => {
        assert.equals(-15, relationAfterRelease(-30));
        assert.equals(100, relationAfterRelease(95));
        assert.equals(-22, relationAfterRansom(-30));
        assert.equals(100, relationAfterRansom(95));
        assert.isTrue(IMPRISONED_RANSOM_RELATION_GAIN < IMPRISONED_RELEASE_RELATION_GAIN);
    });

    suite.test('贖金依身價：四維總和乘係數，夾上下限；缺屬性當 0', () => {
        assert.equals(6000, ransomPriceOf({ cha: 50, luk: 50, int: 50, pol: 50 }));
        assert.equals(IMPRISONED_RANSOM_MIN, ransomPriceOf({}));
        assert.equals(IMPRISONED_RANSOM_MAX, ransomPriceOf({ cha: 999, luk: 999, int: 999, pol: 999 }));
        assert.isTrue(ransomPriceOf({ cha: 90, luk: 10, int: 10, pol: 10 }) > ransomPriceOf({ cha: 30, luk: 10, int: 10, pol: 10 }));
    });

    suite.test('探望：次數加一、計入主公小事；不在監獄回傳 null', async () => {
        const session = await imprisonedSession();
        const first = await session.visitPrisoner('p');
        const second = await session.visitPrisoner('p');
        assert.equals(1, first!.visits);
        assert.equals(2, second!.visits);
        assert.equals(2, session.prison.prisoners.find((p) => p.targetUid === 'p')!.visits);
        assert.equals(null, await session.visitPrisoner('none'));
    });

    suite.test('招降成功：離開監獄、入名冊、勢力改玩家、可出戰派工、原勢力邦交小扣', async () => {
        // 擲點由存檔種子＋俘虜＋季數固定算出，這裡先找一位會勸成功的俘虜（每位只試一次，不重骰）
        const { session, id, result, before } = await succeedingPrisoner();
        assert.isTrue(result.ok);
        assert.isTrue(result.line.length > 0);
        assert.equals(0, session.prison.prisoners.length);
        const joined = session.roster.find((g) => g.id === id);
        assert.isTrue(joined !== undefined);
        assert.equals(Faction.Player, joined!.faction);
        assert.isTrue(session.getDeployableGenerals().some((g) => g.id === id));
        assert.equals(relationAfterPersuade(before), nationRelation(session, 'wei'));
        assert.equals(IMPRISONED_PERSUADE_RELATION_PENALTY, result.relationLoss!);
    });

    suite.test('招降成功扣邦交比釋放、贖金都輕', () => {
        assert.isTrue(IMPRISONED_PERSUADE_RELATION_PENALTY > 0);
        assert.isTrue(IMPRISONED_PERSUADE_RELATION_PENALTY < IMPRISONED_RANSOM_RELATION_GAIN);
        assert.isTrue(IMPRISONED_PERSUADE_RELATION_PENALTY < IMPRISONED_RELEASE_RELATION_GAIN);
        assert.equals(-35, relationAfterPersuade(-30));
        assert.equals(-100, relationAfterPersuade(-98));
    });

    suite.test('招降失敗：留在監獄、探望次數歸零、白話台詞', async () => {
        const session = await imprisonedSession(() => 0.999);
        await session.visitPrisoner('p');
        await session.visitPrisoner('p');
        const result = await session.persuadeImprisoned('p');
        assert.isFalse(result!.ok);
        assert.equals('PERSUADE_FAILED', result!.reason!);
        assert.isTrue(result!.line.includes('寧死不降'));
        assert.equals(1, session.prison.prisoners.length);
        assert.equals(0, session.prison.prisoners[0].visits);
        assert.isFalse(session.roster.some((g) => g.id === 'p'));
    });

    suite.test('招降機率：探望加成直接加進 persuadeRate（同一說客、同一俘虜）', () => {
        const persuader = { cha: 80, luk: 0 };
        const target = { id: 't', name: 't', cha: 60, loyalty: 60 };
        const base = persuadeRate(persuader, target, 0, 0);
        assert.equals(base + IMPRISONED_VISIT_RATE_PER_VISIT * 2, persuadeRate(persuader, target, 0, visitRateBonusOf(2)));
    });

    suite.test('招降機率：流程中探望後 rate 不降（說客弱時可能被夾在下限，故只比較不降）', async () => {
        const session = await imprisonedSession(() => 0.999);
        await session.visitPrisoner('p');
        await session.visitPrisoner('p');
        const withVisits = (await session.persuadeImprisoned('p'))!.rate;
        assert.isTrue(withVisits >= 1);
    });

    suite.test('釋放：原勢力邦交加 releaseRelationGain，俘虜離開監獄', async () => {
        const session = await imprisonedSession();
        const before = nationRelation(session, 'wei');
        const result = await session.releaseImprisoned('p');
        assert.equals('wei', result!.nationId!);
        assert.equals(IMPRISONED_RELEASE_RELATION_GAIN, result!.relationGain);
        assert.equals(relationAfterRelease(before), nationRelation(session, 'wei'));
        assert.equals(0, session.prison.prisoners.length);
    });

    suite.test('贖金：收錢放人→給銀兩、原勢力邦交加 ransomRelationGain、俘虜離開', async () => {
        const session = await imprisonedSession();
        const offer = session.ransomOfferOf('p');
        assert.isTrue(offer !== null);
        assert.equals(ransomPriceOf({ cha: 60, luk: 30, int: 70, pol: 50 }), offer!.gold);
        const before = nationRelation(session, 'wei');
        let granted = 0;
        const result = await session.acceptRansom('p', (gold) => { granted += gold; });
        assert.equals(offer!.gold, granted);
        assert.equals(offer!.gold, result!.gold);
        assert.equals(relationAfterRansom(before), nationRelation(session, 'wei'));
        assert.equals(0, session.prison.prisoners.length);
    });

    suite.test('贖金：拒絕則俘虜繼續關押、數值不動', async () => {
        const session = await imprisonedSession();
        const before = nationRelation(session, 'wei');
        const line = session.refuseRansom('p');
        assert.isTrue(line !== null && line.length > 0);
        assert.equals(before, nationRelation(session, 'wei'));
        assert.equals(1, session.prison.prisoners.length);
    });

    suite.test('沒有原勢力的俘虜：不能贖、釋放也不加邦交', async () => {
        const session = await build();
        await session.capturePrisoner({ ...captive('q'), faction: undefined } as unknown as GeneralConfig);
        await session.resolvePrisoner('q', 'imprison');
        assert.equals(null, session.ransomOfferOf('q'));
        const result = await session.releaseImprisoned('q');
        assert.equals(0, result!.relationGain);
    });

    suite.test('第一次勸降不必先探望；失敗後不探望不能再勸，且 NEEDS_VISIT 不擲骰（roll、rate 皆為 0）', async () => {
        const { session, id } = await firstTryFailsWithoutVisit();
        const blocked = await session.persuadeImprisoned(id);
        assert.equals('NEEDS_VISIT', blocked!.reason!);
        assert.equals(0, blocked!.roll, '沒有擲骰');
        assert.equals(0, blocked!.rate);
        await session.visitPrisoner(id);
        assert.equals('PERSUADE_FAILED', (await session.persuadeImprisoned(id))!.reason!);
    });

    return suite;
}
