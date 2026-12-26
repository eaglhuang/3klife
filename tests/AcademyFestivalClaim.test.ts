/**
 * AcademyFestivalClaim.test.ts — 風華祭接線：新舊存檔互讀、只發一次獎、第 31 回合確認流程。
 */
import { view } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { AcademyFlowController } from '../assets/scripts/ui/core/AcademyFlowController';
import { academyFestivalCast, academyFestivalResultScreen, type AcademyFestivalPageInput } from '../assets/scripts/ui/coreux/AcademyFestivalLayout';
import { festivalRewardOfRank } from '../assets/scripts/core/systems/nurture/AcademyFestivalContest';
import { uxTextWidth, type UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { AcademyFestivalPage } from '../assets/scripts/ui/coreux/AcademyFestivalPage';
import { academyFestivalAffinityGains, academyFestivalFieldOf, academyFestivalResultOf, claimAcademyFestivalReward } from '../assets/scripts/core/systems/nurture/AcademyFestivalClaim';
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

interface RunOptions { turn?: number; shown?: () => Promise<boolean> | null; persistFails?: boolean; graduationRating?: string }

function harness(initial: AcademyStateSnapshot, options: RunOptions = {}) {
    const log: string[] = [];
    let record = { committed: initial, before: null, action: null, acknowledged: false };
    const inputs: AcademyFestivalPageInput[] = [];
    const proto = AcademyFlowController.prototype as unknown as Record<string, (this: unknown, ...args: unknown[]) => unknown>;
    const fake = {
        _mode: 'settling', _busy: false, _rivalShowing: false,
        _settle: { turn: options.turn ?? 31 },
        _snapshot: () => record.committed,
        _store: { read: () => record, replace: (r: typeof record) => { record = r; } },
        _persist: async () => { log.push('persist'); if (options.persistFails) throw new Error('disk'); },
        _t: (key: string) => key,
        _playFestival: proto._playFestival,
        _saveFestival: proto._saveFestival,
        _festivalOwed: proto._festivalOwed,
        _runMissedFestival: proto._runMissedFestival,
        _makeUpFestival: proto._makeUpFestival,
        _fireGraduated: proto._fireGraduated,
        _graduateAfterFestival: proto._graduateAfterFestival,
        _refreshSession: () => undefined,
        _graduationFired: false, _prayer: null,
        _deps: {
            roster: () => (options.graduationRating ? [{ id: 'zhao-yun', graduationRating: options.graduationRating }] : []),
            toast: () => { log.push('toast'); },
            onGraduated: () => { log.push('graduated'); },
            festival: {
                show: (input: AcademyFestivalPageInput) => { inputs.push(input); log.push('show'); return options.shown ? options.shown() : Promise.resolve(true); },
            },
        },
        confirm: async () => { log.push('confirm'); },
    };
    return {
        log, fake, inputs,
        committed: () => record.committed,
        press: () => proto._confirmByPlayer.call(fake) as Promise<void>,
        /** 進學府時的補演（openSession 結尾呼叫） */
        enter: () => proto._makeUpFestival.call(fake) as Promise<void>,
        graduate: async () => { proto._fireGraduated.call(fake, record.committed); await new Promise<void>((r) => setTimeout(r, 0)); },
    };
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

    suite.test('名單：學員五維＝現值÷500×100；對手五維固定基準 46 浮動 ±10%、不跟著學員走；對手心情不跟著學員走', () => {
        const s = snapshot();
        const field = academyFestivalFieldOf(s, cast(s));
        assert.equals(8, field.length);
        assert.equals(70, field[0].stats.cha);
        assert.equals(80, field[0].mood);
        for (const c of field.slice(1)) {
            for (const v of Object.values(c.stats)) assert.inRange(v, 46 * 0.9 - 1e-9, 46 * 1.1 + 1e-9);
            assert.inRange(c.mood, 50, 70);
        }
        assert.equals(JSON.stringify(field), JSON.stringify(academyFestivalFieldOf(reload(s), cast(s))));
        const sad = academyFestivalFieldOf({ ...s, mood: 10 }, cast(s));
        assert.equals(JSON.stringify(field.slice(1)), JSON.stringify(sad.slice(1)));
        const strong = academyFestivalFieldOf({ ...s, stats: { str: 500, int: 500, lea: 500, pol: 500, cha: 500 } }, cast(s));
        assert.equals(JSON.stringify(field.slice(1)), JSON.stringify(strong.slice(1)));
    });

    const balanceOf = (s: AcademyStateSnapshot): number => readSnapshotKnowledgeLedger(s).balance;
    const gain = (s: AcademyStateSnapshot): number => academyFestivalResultOf(s, cast(s)).reward.knowledgePoints;
    const missed = (turn: number): AcademyStateSnapshot => snapshot(turn);
    const idle = (s: AcademyStateSnapshot, options: RunOptions = {}) => {
        const h = harness(s, options);
        h.fake._mode = 'idle';
        h.fake._settle = null as never;
        return h;
    };

    suite.test('第 31 回合確認：記名次、演、看完才發獎、再確認', async () => {
        const s = snapshot();
        const h = harness(s);
        await h.press();
        assert.equals('persist,show,persist,confirm', h.log.join());
        assert.isTrue(h.committed().festivalContest!.rewardClaimed);
        assert.equals(balanceOf(s) + gain(s), balanceOf(h.committed()));
    });

    suite.test('中途收掉：不確認、不發獎；重整後重演同一名次，只領一次', async () => {
        const s = snapshot();
        const h = harness(s, { shown: () => Promise.resolve(false) });
        await h.press();
        assert.equals('persist,show', h.log.join());
        assert.isFalse(h.committed().festivalContest!.rewardClaimed);
        assert.equals(balanceOf(s), balanceOf(h.committed()));
        const again = harness(reload(h.committed()));
        await again.press();
        assert.equals('show,persist,confirm', again.log.join());
        assert.equals(balanceOf(s) + gain(s), balanceOf(again.committed()));
        const third = harness(reload(again.committed()));
        await third.press();
        await third.enter();
        assert.equals('confirm', third.log.join());
    });

    suite.test('顯示不了：照常確認、紀錄保留，下次進學府補演', async () => {
        const s = snapshot();
        const h = harness(s, { shown: () => null });
        await h.press();
        assert.equals('persist,show,confirm', h.log.join());
        assert.isFalse(h.committed().festivalContest!.rewardClaimed);
        const later = idle(reload(h.committed()));
        await later.enter();
        await later.enter();
        assert.equals('show,persist', later.log.join());
        assert.equals(balanceOf(s) + gain(s), balanceOf(later.committed()));
    });

    suite.test('舊檔過了第 31 回合沒比過：進學府補演一次；第 31 回合以前與結算待確認不補', async () => {
        const h = idle(reload(missed(34)));
        await h.enter();
        assert.equals('persist,show,persist', h.log.join());
        assert.isTrue(h.committed().festivalContest!.rewardClaimed);
        for (const turn of [20, 30]) {
            const early = idle(missed(turn));
            await early.enter();
            assert.equals('', early.log.join());
        }
        const pending = harness(snapshot());
        await pending.enter();
        assert.equals('', pending.log.join());
    });

    suite.test('補演時五維變了：沿用定案名次與獎勵，只秀簡單結果頁', async () => {
        const s = missed(33);
        const fresh = academyFestivalResultOf(s, cast(s)).rank;
        const rank = fresh === 8 ? 1 : 8;
        const h = idle({ ...s, festivalContest: { rank, rewardClaimed: false } });
        await h.enter();
        assert.equals('show,persist', h.log.join());
        assert.equals(rank, h.inputs[0].result.rank);
        assert.isTrue(h.inputs[0].resultOnly === true);
        assert.equals(rank, h.committed().festivalContest!.rank);
        assert.equals(balanceOf(s) + festivalRewardOfRank(rank).knowledgePoints, balanceOf(h.committed()));
    });

    suite.test('結業前先補演再結算；中途收掉不結算；已結算過的舊紀錄不補', async () => {
        const grad = (): AcademyStateSnapshot => ({ ...missed(35), graduated: true });
        const ok = idle(grad());
        await ok.graduate();
        assert.equals('persist,show,persist,graduated', ok.log.join());
        const cut = idle(grad(), { shown: () => Promise.resolve(false) });
        await cut.graduate();
        assert.equals('persist,show', cut.log.join());
        assert.isFalse(cut.fake._graduationFired);
        const rated = idle(grad(), { graduationRating: 'A' });
        await rated.graduate();
        assert.equals('graduated', rated.log.join());
    });

    suite.test('存檔失敗：還原、不演、不確認；別的回合不比、照舊確認', async () => {
        const bad = harness(snapshot(), { persistFails: true });
        await bad.press();
        assert.equals('persist,toast', bad.log.join());
        assert.isTrue(bad.committed().festivalContest === undefined);
        for (const turn of [30, 32]) {
            const h = harness(snapshot(), { turn });
            await h.press();
            assert.equals('confirm', h.log.join());
            assert.isTrue(h.committed().festivalContest === undefined);
        }
    });

    suite.test('實加好感：快滿的只加到 100、已滿為 0；發獎和畫面用同一份', () => {
        const base = snapshot();
        const s = { ...base, schoolMentorBond: { near: 98, full: 100 } };
        const result = academyFestivalResultOf(s, cast(s));
        const gains = academyFestivalAffinityGains(s, result, ['near', 'full', 'new', 'near']);
        const each = result.reward.affinityGain;
        assert.equals(JSON.stringify([['near', Math.min(2, each)], ['full', 0], ['new', each]]), JSON.stringify(gains.map((g) => [g.generalId, g.delta])));
        const claimed = claimAcademyFestivalReward(s, result, ['near', 'full', 'new', 'near']);
        for (const g of gains) assert.equals((s.schoolMentorBond as Record<string, number>)[g.generalId] ?? 0, (claimed.schoolMentorBond![g.generalId] ?? 0) - g.delta);
    });

    suite.test('舞台上領過不另開領獎畫面；其他情形入帳存檔後開一次；收掉不開、重進不重開', async () => {
        const run = async (onStage: boolean, finished = true): Promise<string> => {
            const h = harness(snapshot(), {});
            (h.fake._deps.festival as unknown as { show: unknown }).show = (input: AcademyFestivalPageInput) => {
                h.log.push('show');
                if (onStage) input.onStageReward!();
                return Promise.resolve(finished);
            };
            (h.fake._deps.festival as unknown as { reward: unknown }).reward = async (knowledge: number) => {
                assert.isTrue(h.committed().festivalContest!.rewardClaimed);
                h.log.push(`reward:${knowledge === gain(snapshot())}`);
            };
            await h.press();
            await h.enter();
            return h.log.join();
        };
        assert.equals('persist,show,persist,confirm', await run(true));
        assert.equals('persist,show,persist,reward:true,confirm', await run(false));
        assert.equals('persist,show', (await run(false, false)).split(',').slice(0, 2).join());
    });

    const show = (size: { width: number; height: number }, enabled: boolean, resultOnly = false) => {
        const s = snapshot();
        const c = cast(s);
        let press: (a: string) => void = () => undefined;
        let items: UxItem[] = [];
        let current = size;
        let redraw: () => void = () => undefined;
        const page = new AcademyFestivalPage(enabled, (_p, draw, onAction) => {
            press = onAction;
            redraw = () => { items = draw({ ...current, portrait: current.height > current.width, insets: { left: 0, right: 0, top: 0, bottom: 0 } }).items; };
            return { node: { isValid: true, destroy: () => undefined } as never, show: () => undefined, hide: () => undefined, render: () => redraw() };
        }, () => () => undefined);
        const original = view.getVisibleSize;
        (view as { getVisibleSize: unknown }).getVisibleSize = () => size;
        try {
            const shown = page.show({} as never, { result: academyFestivalResultOf(s, c), cast: c, studentName: '趙雲', studentId: 'zhao-yun', rewardGranted: true, resultOnly }, { lookup: (k) => k });
            return {
                page, shown,
                items: () => items,
                press: (a: string) => press(a),
                rotate: (next: { width: number; height: number }) => { current = next; redraw(); },
            };
        } finally {
            (view as { getVisibleSize: unknown }).getVisibleSize = original;
        }
    };
    const simple = (items: UxItem[]): boolean => items.filter((i) => i.k === 'button').length === 1
        && items.some((i) => i.k === 'text' && i.text.startsWith('你是第'))
        && items.some((i) => i.k === 'text' && i.text.startsWith('學識點 +'));

    suite.test('橫屏、旗標關、resultOnly：簡單結果頁（名次＋獎勵＋繼續），按繼續回 true', async () => {
        for (const [w, hgt, enabled, only] of [[1920, 1080, true, false], [1080, 1920, false, false], [1920, 1080, false, false], [1080, 1920, true, true]] as const) {
            const p = show({ width: w, height: hgt }, enabled, only);
            assert.isTrue(simple(p.items()));
            p.press('next');
            assert.isTrue(await p.shown!);
            assert.isFalse(p.page.open);
        }
    });

    suite.test('直式演到一半轉橫屏：停在原段落、不重播不中斷，看完只回報一次', async () => {
        const p = show({ width: 1080, height: 1920 }, true);
        assert.isFalse(simple(p.items()));
        p.press('next'); // 先把開場演完，再按一次換到下一段
        p.press('next');
        p.rotate({ width: 1920, height: 1080 });
        assert.isFalse(simple(p.items()), '轉橫屏不退成簡單結果頁');
        assert.isTrue(p.page.open, '轉向不中斷');
        assert.isTrue(p.items().filter((i) => i.k === 'text').length > 0, '轉向後仍有畫面');
        let settled = 0;
        let result = false;
        void p.shown!.then((r) => { settled++; result = r; });
        for (let i = 0; i < 10 && p.page.open; i++) p.press('next');
        await p.shown!;
        assert.isFalse(p.page.open, '按到最後頁會關');
        assert.equals(1, settled, '看完只回報一次');
        assert.isTrue(result, '看完回 true，流程才發獎（獎勵只入帳一次）');
        p.press('next');
        assert.equals(1, settled, '關閉後再按不會重複回報');
    });

    suite.test('簡單結果頁：橫直屏手機字≥12px、鈕≥60px、不出界、字放得下', () => {
        const s = snapshot();
        const c = cast(s);
        const data = { result: academyFestivalResultOf(s, c), cast: c, studentName: '趙雲', studentId: 'zhao-yun', rewardGranted: true };
        const screens: [number, number, number][] = [];
        for (const [sw, sh] of PHONES) {
            const p = phoneCanvas(sw, sh);
            screens.push([p.width, p.height, p.scale]);
            // 橫屏：同一支手機轉向，畫布 1920 寬高依比例（固定高 1080）
            screens.push([Math.round(1080 * sh / sw), 1080, sw / 1080]);
        }
        for (const [w, hgt, px] of screens) {
            const sc = academyFestivalResultScreen(w, hgt, data, { lookup: (k) => k });
            const k = sc.frame.scale * px;
            for (const item of sc.items) {
                assert.isTrue(item.x >= -0.01 && item.y >= -0.01 && item.x + item.w <= sc.frame.w + 0.01 && item.y + item.h <= sc.frame.h + 0.01, `${w}x${hgt} ${item.k} 出界`);
                if (item.k === 'text') {
                    assert.isTrue(item.size * k >= 12, `${w}x${hgt} 字太小 ${item.text}`);
                    assert.isTrue(uxTextWidth(item.text, item.size) <= item.w, `${w}x${hgt} 放不下 ${item.text}`);
                }
                if (item.k === 'button') assert.isTrue(item.h * k >= 60, `${w}x${hgt} 鈕太小 ${item.h * k}`);
            }
        }
    });

    return suite;
}
