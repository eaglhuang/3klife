import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../../../../tests/TestRunner';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../../../../assets/scripts/ui/core/AcademyFlowController';
import { academySummerSelectModel, type AcademyFlowViewState } from '../../../../assets/scripts/ui/core/AcademyFlowView';
import { ACADEMY_OUTING_MENU_ITEM_IDS } from '../../../../assets/scripts/ui/core/AcademyOutingMenuView';
import { standaloneAcademyRig } from '../../../../tests/AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../../../../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../../../../assets/scripts/core/systems/GameClock';
import type { MentorCard } from '../../../../assets/scripts/core/models/MentorCard';
import { supportCardAsMentorCard } from '../../../../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../../../../assets/scripts/shared/support/SupportCardConfig';

const ROOT = process.cwd() + '/';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    writes = 0;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; this.writes += 1; }
}

interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }
const newHost = (): FakeHost => ({ node: { active: false }, last: null });

function mentorCard(): MentorCard {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: SupportCardV1[] };
    return supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!, 0);
}

async function harness(opts: { replace?: boolean } = {}) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll = newHost();
    const session = newHost();
    const replace = newHost();
    const toasts: string[] = [];
    const roster: AcademyChildLike[] = [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    const card = mentorCard();
    let tokens = 3;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enroll,
        mountSessionHost: async () => session,
        ...(opts.replace ? { mountTacticReplaceHost: async () => replace } : {}),
        tacticName: (id) => `名:${id}`,
        studentPersonality: () => 'Loyal',
        apply: (host, view) => { host.last = view; },
        bringToFront: (host) => { host.node.active = true; },
        lookup: () => (key: string) => key,
        toast: (m: string) => { toasts.push(m); },
        roster: () => roster,
        nurtureBlockReasons: () => [],
        loadMentorCards: async () => [card],
        lockedMentorIds: () => [],
        tokensLeft: () => tokens,
        consumeToken: () => { if (tokens <= 0) return false; tokens -= 1; return true; },
        refundToken: () => { tokens += 1; },
        clanUuid: () => 'clan-test',
        clanPrestigeTier: () => 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    return { ctrl, port, toasts, rig };
}


/** 照玩家會按的鈕把打斷點、潁川事件、清談處理掉，回到可操作狀態 */
async function clearBlocks(h: Awaited<ReturnType<typeof harness>>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        if (h.ctrl.mode === 'settling') { await h.ctrl.confirm(); continue; }
        if (h.ctrl.mode === 'interrupt') { await h.ctrl.resolveInterrupt(); continue; }
        const g = h.port.record!.committed.gimmickStatePayload as { eventPending?: string | null; debatePending?: boolean; handCards: unknown[] };
        if (g.eventPending) { await h.ctrl.pickEventOption('A'); continue; }
        if (g.debatePending) {
            if (g.handCards.length === 0) { await h.ctrl.sessionAction('skip'); continue; }
            for (let c = 0; c < Math.min(3, g.handCards.length); c++) await h.ctrl.pickCard(c);
            await h.ctrl.playDebate();
            continue;
        }
        return;
    }
}

export function createOutingThenTrainSuite(): TestSuite {
    const suite = new TestSuite('OutingThenTrain (外出／療養後的下一回合要能修習、休息)');
    for (const pick of ['control', 'market', 'recuperate'] as const) {
        for (const next of [{ actionType: 'TRAIN', targetStat: 'str' }, { actionType: 'REST' }] as const) {
            suite.test(`${pick} 之後 ${next.actionType}`, async () => {
                const h = await harness();
                assert.isTrue(await h.ctrl.enroll());
                assert.isTrue(await h.ctrl.act({ actionType: 'REST' }), '第 1 回合休息');
                await clearBlocks(h);
                if (pick === 'recuperate') {
                    // 有負面狀態才能療養（正式流程由訓練失敗掛上）；經正式入口重新載入
                    h.port.record!.committed.negativeStatuses = ['YC_RESTLESS'];
                    await h.ctrl.openFromMenu();
                    await clearBlocks(h);
                }
                const turn = h.port.record!.committed.currentTurn;
                if (pick === 'control') await h.ctrl.act({ actionType: 'REST' });
                else {
                    h.ctrl.openOuting();
                    await h.ctrl.pickOuting(ACADEMY_OUTING_MENU_ITEM_IDS.indexOf(pick));
                    await new Promise((r) => setTimeout(r, 50)); // pickOuting 不等結算，讓它跑完
                }
                assert.equals(turn + 1, h.port.record!.committed.currentTurn, '這個行動要用掉一回合');
                await clearBlocks(h);
                assert.equals('idle', h.ctrl.mode);
                const seen = h.toasts.length;
                const ok = await h.ctrl.act(next);
                if (!ok) {
                    const said = h.toasts.slice(seen).join('｜');
                    const again = await h.ctrl.act({ actionType: 'REST' });
                    await h.ctrl.leave();
                    await h.ctrl.openFromMenu();
                    const afterReopen = await h.ctrl.act(next);
                    assert.isTrue(false, `下一回合 ${next.actionType} 被擋，提示「${said}」；再按休息=${again}；離開重進後=${afterReopen}`);
                }
            });
        }
    }
    return suite;
}
