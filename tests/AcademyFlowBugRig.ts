/** AcademyFlowBugRig — 照玩家按鈕走學府流程的共用接線（抄自雲端抓蟲 cloud/D-quality 的重現 harness） */
import * as fs from 'fs';
import * as path from 'path';
import { AcademyFlowController, type AcademyChildLike, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import type { AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';
import { standaloneAcademyRig } from './AcademyApiRig';
import { isAcademyRecordActive, type AcademyRecordPort, type PersistedAcademyRecord } from '../assets/scripts/core/services/GameAcademySaveStore';
import { GameClock } from '../assets/scripts/core/systems/GameClock';
import { supportCardAsMentorCard } from '../assets/scripts/core/systems/SupportCardMentorBridge';
import type { SupportCardV1 } from '../assets/scripts/shared/support/SupportCardConfig';
import type { TrialEnrollHooks } from '../assets/scripts/core/systems/TenYearTrialEnrollBonus';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void { this.record = record; }
}

export interface FakeHost { node: { active: boolean }; last: AcademyFlowViewState | null }
const newHost = (): FakeHost => ({ node: { active: false }, last: null });

export async function academyFlowBugRig(opts: { replace?: boolean; noReplacePage?: boolean; trialEnroll?: TrialEnrollHooks; roster?: AcademyChildLike[] } = {}) {
    const port = new FakePort();
    const rig = standaloneAcademyRig(port);
    const enroll = newHost();
    const session = newHost();
    const replace = newHost();
    const toasts: string[] = [];
    const page: { texts: Record<string, string>; actives: Record<string, boolean>; press: ((action: string) => void) | null } = { texts: {}, actives: {}, press: null };
    const roster: AcademyChildLike[] = opts.roster ?? [{ id: 'c1', name: '少主', age: 16, fate: { choice: 'accept' }, str: 30, lea: 30, int: 30, pol: 30, cha: 30 }];
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets/resources/data/academy-support-cards.json'), 'utf8')) as { cards: SupportCardV1[] };
    const card = supportCardAsMentorCard(raw.cards.find((c) => c.cardId === 'SUP_SIMA_HUI')!, 0);
    let tokens = 3;
    const deps: AcademyFlowDeps<FakeHost> = {
        mountEnrollHost: async () => enroll,
        renderSession: (view) => { session.last = view; session.node.active = true; },
        onSessionClosed: () => { session.node.active = false; },
        ...(opts.replace ? { mountTacticReplaceHost: async () => replace } : {}),
        tacticName: (id) => `名:${id}`,
        ...(opts.noReplacePage ? {} : { replacePage: { render: (view, press) => { page.texts = view.texts; page.actives = view.actives; page.press = press; }, hide: () => { page.press = null; } } }),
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
        trialEnroll: opts.trialEnroll,
    };
    const ctrl = new AcademyFlowController<FakeHost>(deps);
    await ctrl.mount();
    await ctrl.openEnroll();
    return { ctrl, port, toasts, rig, replace, page, session };
}

export type AcademyFlowBugRig = Awaited<ReturnType<typeof academyFlowBugRig>>;

/** 照玩家會按的鈕把結算、打斷點、潁川事件、清談處理掉，回到可操作狀態 */
export async function clearAcademyBlocks(h: AcademyFlowBugRig): Promise<void> {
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
