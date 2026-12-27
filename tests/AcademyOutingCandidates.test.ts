/**
 * AcademyOutingCandidates.test.ts — 外出相遇接進正式流程：
 * 候選名單的產生與排除、同種子重播一致、沒候選不相遇、相遇機率沿用相遇規則檔、
 * 正式外出流程寫入候選、浮字心情句。
 */
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_MOOD_STAGES } from '../assets/scripts/core/systems/nurture/AcademyMood';
import { buildAcademyOutingCandidates, ACADEMY_OUTING_CANDIDATE_CAP } from '../assets/scripts/core/systems/nurture/AcademyOutingCandidates';
import { createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyControlMode, AcademyId, type AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { academyOutingMoodToastKey, buildAcademyOutingResultModel } from '../assets/scripts/core/systems/nurture/AcademyOutingResultModel';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../assets/scripts/ui/core/AcademyOutingMenuView';

function enroll(seed: string, candidates?: string[]): AcademyStateSnapshot {
    const s = createAcademySnapshot({
        worldSeed: seed, clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 40, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    return { ...s, currentTurn: 3, energy: 40, outingEncounterCandidates: candidates };
}

function outing(s: AcademyStateSnapshot): AcademyStateSnapshot {
    return resolveAcademyAction(s, { actionType: 'OUTING', selectedOptionId: 'market' }, YINGCHUAN_GIMMICK);
}

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}
interface FakeHost { node: { active: boolean }; last: unknown }

async function flowHarness(roster: AcademyChildLike[]) {
    const toasts: string[] = [];
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const session: FakeHost = { node: { active: true }, last: null };
    const enrollHost: FakeHost = { node: { active: true }, last: null };
    let tokens = 1;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enrollHost,
        renderSession: (view) => { session.last = view; session.node.active = true; },
        onSessionClosed: () => { session.node.active = false; },
        tacticName: (id) => id,
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
        onGraduated: () => undefined,
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    await ctrl.enroll();
    return { ctrl, port, toasts };
}

export function createAcademyOutingCandidatesSuite(): TestSuite {
    const suite = new TestSuite('AcademyOutingCandidates (外出相遇接正式流程)');

    suite.test('排除自己、已過世、被俘、不在場的宿敵；去重並排序', () => {
        const list = buildAcademyOutingCandidates({
            selfId: 'kid',
            roster: [
                { id: 'kid' }, { id: 'b' }, { id: 'a' }, { id: 'a' },
                { id: 'dead1', status: 'dead' }, { id: 'dead2', status: 'DEAD' },
                { id: 'cap', captivity: { nationId: 'x', sinceSeason: 1 } },
            ],
            rivalIds: ['kid', 'ghost', 'dead1', 'cap', 'a'],
        });
        assert.equals('a,b', list.join(','), '只剩 a、b；自己、過世、被俘、查無此人都排除');
    });

    suite.test('宿敵不在玩家名冊但查得到且在場：納入；查詢回 null：排除', () => {
        const world: Record<string, { id: string; status?: string }> = { r1: { id: 'r1' }, r2: { id: 'r2', status: 'dead' } };
        const list = buildAcademyOutingCandidates({
            selfId: 'kid', roster: [{ id: 'z' }], rivalIds: ['r1', 'r2', 'r3'], lookup: (id) => world[id] ?? null,
        });
        assert.equals('r1,z', list.join(','));
    });

    suite.test('名冊順序不影響結果；沒有人選回空陣列；超過上限截斷且穩定', () => {
        const a = buildAcademyOutingCandidates({ selfId: 'k', roster: [{ id: 'x' }, { id: 'y' }, { id: 'w' }] });
        const b = buildAcademyOutingCandidates({ selfId: 'k', roster: [{ id: 'w' }, { id: 'x' }, { id: 'y' }] });
        assert.equals(a.join(','), b.join(','));
        assert.equals(0, buildAcademyOutingCandidates({ selfId: 'k', roster: [{ id: 'k' }, { id: 'd', status: 'dead' }] }).length);
        const big = Array.from({ length: 200 }, (_, i) => ({ id: `g${i}` }));
        assert.equals(ACADEMY_OUTING_CANDIDATE_CAP, buildAcademyOutingCandidates({ selfId: 'k', roster: big }).length);
    });

    suite.test('同種子重播：同一份快照外出兩次，相遇結果與整份快照完全相同', () => {
        for (let i = 0; i < 20; i++) {
            const s = enroll(`replay-${i}`, ['g-a', 'g-b', 'g-c']);
            const r1 = outing(s);
            const r2 = outing(s);
            assert.equals(JSON.stringify(r1), JSON.stringify(r2), `種子 ${i} 重播一致`);
        }
    });

    suite.test('沒有候選時不相遇（空陣列與缺值皆然）', () => {
        for (let i = 0; i < 20; i++) {
            for (const c of [[], undefined]) {
                const next = outing(enroll(`none-${i}`, c as string[] | undefined));
                assert.isTrue(!next.lastOutingEncounter, '沒候選不相遇');
            }
        }
    });

    suite.test('相遇機率沿用相遇規則檔：固定種子下至少一次相遇與一次未相遇，且相遇對象必在候選內', () => {
        let met = 0;
        let missed = 0;
        for (let i = 0; i < 60; i++) {
            const next = outing(enroll(`chance-${i}`, ['g-a', 'g-b']));
            const enc = next.lastOutingEncounter;
            if (enc) {
                met++;
                assert.isTrue(['g-a', 'g-b'].indexOf(enc.generalId) >= 0, '相遇對象來自候選');
            } else {
                missed++;
            }
        }
        assert.isTrue(met >= 1, '至少一次相遇');
        assert.isTrue(missed >= 1, '至少一次未相遇');
    });

    suite.test('浮字心情句：心情上升／下降／不變分別對應鍵與 null', () => {
        const base = { turn: 1, placeId: null, iconKey: 'outing', titleKey: 't', lineKey: 'l', statRows: [], moodStageDelta: 0, energyDelta: 0, encounter: null } as const;
        assert.equals('outing_mood_up', academyOutingMoodToastKey({ ...base, moodDelta: 5 } as never));
        assert.equals('outing_mood_down', academyOutingMoodToastKey({ ...base, moodDelta: -3 } as never));
        assert.equals(null, academyOutingMoodToastKey({ ...base, moodDelta: 0 } as never));
        const prev = enroll('toast');
        const model = buildAcademyOutingResultModel(prev, outing(prev))!;
        assert.isTrue(academyOutingMoodToastKey(model) !== undefined);
    });

    suite.test('正式外出流程：寫入候選（排除自己與過世者），浮字帶心情句', async () => {
        const roster: AcademyChildLike[] = [
            { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' } },
            { id: 'g-b', name: 'B' }, { id: 'g-a', name: 'A' }, { id: 'g-dead', name: 'D', status: 'dead' },
        ];
        const { ctrl, port, toasts } = await flowHarness(roster);
        await ctrl.sessionAction('outing');
        await ctrl.sessionAction(`outingpick:${ACADEMY_OUTING_MENU_ITEM_IDS.indexOf('market' as never)}`);
        for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
        const committed = (port.record as unknown as { committed: AcademyStateSnapshot }).committed;
        assert.equals('g-a,g-b', (committed.outingEncounterCandidates ?? []).join(','), '正式外出寫入候選');
        assert.isTrue(toasts.some((t) => /心情變(好|差)了$/.test(t)), '浮字帶心情句（語系檔沒收時退回繁中，不露出鍵）');
        assert.isTrue(toasts.every((t) => t.indexOf('ui.academy.flow.') < 0), '浮字不露出翻譯鍵');
    });

    suite.test('五段心情旗標關閉：正式外出流程不寫相遇候選（與 v13 相同）', async () => {
        const prev = ACADEMY_MOOD_STAGES.enabled;
        ACADEMY_MOOD_STAGES.enabled = false;
        try {
            const roster: AcademyChildLike[] = [
                { id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' } },
                { id: 'g-b', name: 'B' }, { id: 'g-a', name: 'A' },
            ];
            const { ctrl, port } = await flowHarness(roster);
            await ctrl.sessionAction('outing');
            await ctrl.sessionAction(`outingpick:${ACADEMY_OUTING_MENU_ITEM_IDS.indexOf('market' as never)}`);
            for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
            const committed = (port.record as unknown as { committed: AcademyStateSnapshot }).committed;
            assert.equals(0, (committed.outingEncounterCandidates ?? []).length, '旗標關閉不寫候選');
            assert.isTrue(committed.lastOutingEncounter == null, '旗標關閉不相遇');
        } finally { ACADEMY_MOOD_STAGES.enabled = prev; }
    });

    return suite;
}
