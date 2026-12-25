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

export async function harness(opts: { replace?: boolean; tier?: number; port?: AcademyRecordPort } = {}) {
    const port = (opts.port ?? new FakePort()) as FakePort;
    // 傳真的 GameSession 進來時補上 record，讓其他輔助函式照用
    if (opts.port && !('record' in opts.port)) Object.defineProperty(opts.port, 'record', { get: () => opts.port!.getAcademyRecord(), set: (v) => opts.port!.setAcademyRecord(v), configurable: true });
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
        clanPrestigeTier: () => opts.tier ?? 0,
        admissionTurn: () => 0,
        api: rig.api,
        isActive: () => isAcademyRecordActive(port.record ?? port.getAcademyRecord()),
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    return { ctrl, port, toasts, rig, session, replace };
}


/** 照玩家會按的鈕把打斷點、潁川事件、清談處理掉，回到可操作狀態 */
export async function clearBlocks(h: Awaited<ReturnType<typeof harness>>): Promise<void> {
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

