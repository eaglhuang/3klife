/**
 * AcademyFestivalClaim.test.ts — 風華祭接線：新舊存檔互讀、只發一次獎、第 31 回合確認流程。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';
import { academyFestivalCast } from '../assets/scripts/ui/coreux/AcademyFestivalLayout';
import { AcademyFestivalPage } from '../assets/scripts/ui/coreux/AcademyFestivalPage';
import { academyFestivalFieldOf, academyFestivalResultOf, claimAcademyFestivalReward } from '../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
import { createKnowledgeLedger, earnKnowledge, readKnowledgeLedger, readSnapshotKnowledgeLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import { buildKnowledgeLedgerView } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedgerView';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { normalizeAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const TIME = { year: 1, season: 0, day: 1 } as never;

function snapshot(turn = 31): AcademyStateSnapshot {
    const snap = createAcademySnapshot({
        worldSeed: 'world-1224', clanUuid: 'clan', childId: 'zhao-yun', academyId: AcademyId.YINGCHUAN, admissionTurn: 1,
        initialStats: { str: 250, int: 300, lea: 200, pol: 150, cha: 350 },
    } as never);
    snap.currentTurn = turn + 1;
    snap.mood = 80;
    return snap;
}

const cast = (s: AcademyStateSnapshot) => academyFestivalCast(s.prngSeedHex, 'zhao-yun');

/** 存檔往返：寫成 JSON 再走正式讀檔正規化 */
function reload(committed: AcademyStateSnapshot): AcademyStateSnapshot {
    const raw = JSON.parse(JSON.stringify({ committed, before: null, action: null, acknowledged: true, frozenGameTime: TIME }));
    const record = normalizeAcademyRecord(raw, TIME);
    return (record ? record.committed : raw.committed) as AcademyStateSnapshot;
}

interface RunOptions { turn?: number; shown?: () => Promise<boolean> | null; available?: boolean; persistFails?: boolean }

function harness(initial: AcademyStateSnapshot, options: RunOptions = {}) {
    const log: string[] = [];
    let record = { committed: initial, before: null, action: null, acknowledged: false };
    const proto = AcademyFlowController.prototype as unknown as { _confirmByPlayer(this: unknown): Promise<void>; _playFestival(this: unknown): Promise<boolean> };
    const fake = {
        _mode: 'settling', _busy: false, _rivalShowing: false,
        _settle: { turn: options.turn ?? 31 },
        _snapshot: () => record.committed,
        _store: { read: () => record, replace: (r: typeof record) => { record = r; } },
        _persist: async () => { log.push('persist'); if (options.persistFails) throw new Error('disk'); },
        _t: (key: string) => key,
        _playFestival: proto._playFestival,
        _deps: {
            roster: () => [], toast: () => { log.push('toast'); },
            festival: {
                available: () => options.available ?? true,
                show: () => { log.push('show'); return options.shown ? options.shown() : Promise.resolve(true); },
            },
        },
        confirm: async () => { log.push('confirm'); },
    };
    return { log, fake, committed: () => record.committed, press: () => proto._confirmByPlayer.call(fake) };
}

export function createAcademyFestivalClaimSuite(): TestSuite {
    const suite = new TestSuite('AcademyFestivalClaim (風華祭接線)');

    suite.test('新程式讀舊存檔：沒有 festivalContest 照常讀，當作還沒比過', () => {
        const old = reload(snapshot());
        assert.isTrue(old.festivalContest === undefined);
        const claimed = claimAcademyFestivalReward(old, academyFestivalResultOf(old, cast(old)), ['a']);
        assert.isTrue(claimed.festivalContest!.rewardClaimed);
    });

    suite.test('舊程式讀新存檔：多的欄位原樣保留；不認得的帳本來源只少明細、餘額不變', () => {
        const s = snapshot();
        const claimed = claimAcademyFestivalReward(s, academyFestivalResultOf(s, cast(s)), ['a']);
        // 快照讀檔保留不認得的欄位（舊程式對 festivalContest 走同一條路）
        const future = { ...claimed, somethingNewer: { x: 1 } } as AcademyStateSnapshot;
        assert.equals(1, (reload(future) as unknown as { somethingNewer: { x: number } }).somethingNewer.x);
        // 舊程式的帳本不認得新來源：明細略過、餘額照 earned − spent
        const ledger = earnKnowledge(createKnowledgeLedger(), 'course', 7).ledger;
        const newer = { ...ledger, balance: 37, earned: 37, entries: [...ledger.entries, { kind: 'earn', category: 'not-yet-known', amount: 30, balanceAfter: 37 }] };
        const read = readKnowledgeLedger(newer);
        assert.equals(37, read.balance);
        assert.equals(1, read.entries.length);
    });

    suite.test('發獎一次：學識點入帳（來源 festival）、好感不重複加；重讀存檔後不再發', () => {
        const s = snapshot();
        const result = academyFestivalResultOf(s, cast(s));
        const before = JSON.stringify(s);
        const claimed = claimAcademyFestivalReward(s, result, ['a', 'b', 'a']);
        assert.equals(before, JSON.stringify(s));
        const ledger = readSnapshotKnowledgeLedger(claimed);
        assert.equals(readSnapshotKnowledgeLedger(s).balance + result.reward.knowledgePoints, ledger.balance);
        assert.equals('festival', ledger.entries[ledger.entries.length - 1].category);
        assert.equals(result.reward.affinityGain, claimed.schoolMentorBond!.a);
        assert.equals(result.reward.affinityGain, claimed.schoolMentorBond!.b);
        assert.equals(result.rank, claimed.festivalContest!.rank);
        const again = reload(claimed);
        assert.isTrue(claimAcademyFestivalReward(again, result, ['a']) === again);
        const view = buildKnowledgeLedgerView(ledger);
        assert.equals(result.reward.knowledgePoints, view.income.find((r) => r.group === 'festival')!.amount);
        assert.isFalse(buildKnowledgeLedgerView(createKnowledgeLedger()).income.some((r) => r.group === 'festival'));
    });

    suite.test('名單：學員五維＝現值÷500×100；對手浮動 ±10% 且固定；對手心情不跟著學員走', () => {
        const s = snapshot();
        const field = academyFestivalFieldOf(s, cast(s));
        assert.equals(8, field.length);
        assert.equals(70, field[0].stats.cha);
        assert.equals(80, field[0].mood);
        for (const c of field.slice(1)) {
            assert.inRange(c.stats.cha, 70 * 0.9 - 1e-9, 70 * 1.1 + 1e-9);
            assert.inRange(c.mood, 50, 70);
        }
        assert.equals(JSON.stringify(field), JSON.stringify(academyFestivalFieldOf(reload(s), cast(s))));
        const sad = academyFestivalFieldOf({ ...s, mood: 10 }, cast(s));
        assert.equals(JSON.stringify(field.slice(1)), JSON.stringify(sad.slice(1)));
    });

    suite.test('第 31 回合確認：先落盤發獎、再演、看完才確認', async () => {
        const h = harness(snapshot());
        await h.press();
        assert.equals('persist,show,confirm', h.log.join());
        assert.isTrue(h.committed().festivalContest!.rewardClaimed);
    });

    suite.test('中途收掉不確認；重按與重進重演但不重複領獎', async () => {
        let finished = false;
        const h = harness(snapshot(), { shown: () => Promise.resolve(finished) });
        await h.press();
        assert.equals('persist,show', h.log.join());
        const balance = readSnapshotKnowledgeLedger(h.committed()).balance;
        const again = harness(reload(h.committed()), { shown: () => Promise.resolve(true) });
        await again.press();
        assert.equals('show,confirm', again.log.join());
        assert.equals(balance, readSnapshotKnowledgeLedger(again.committed()).balance);
        finished = true;
        await h.press();
        assert.equals('persist,show,show,confirm', h.log.join());
        assert.equals(balance, readSnapshotKnowledgeLedger(h.committed()).balance);
    });

    suite.test('存檔失敗：還原、不演、不確認；別的回合或橫屏／旗標關：不發獎照舊確認', async () => {
        const bad = harness(snapshot(), { persistFails: true });
        await bad.press();
        assert.equals('persist,toast', bad.log.join());
        assert.isTrue(bad.committed().festivalContest === undefined);
        for (const options of [{ turn: 30 }, { turn: 32 }, { available: false }]) {
            const h = harness(snapshot(), options);
            await h.press();
            assert.equals('confirm', h.log.join());
            assert.isTrue(h.committed().festivalContest === undefined);
        }
    });

    suite.test('頁面 available：直式且開關開才 true', () => {
        const original = view.getVisibleSize;
        const at = (width: number, height: number, enabled: boolean): boolean => {
            (view as { getVisibleSize: unknown }).getVisibleSize = () => ({ width, height });
            return new AcademyFestivalPage(enabled).available;
        };
        try {
            assert.isTrue(at(1080, 1920, true));
            assert.isFalse(at(1920, 1080, true));
            assert.isFalse(at(1080, 1920, false));
        } finally {
            (view as { getVisibleSize: unknown }).getVisibleSize = original;
        }
    });

    return suite;
}
