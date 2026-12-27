// @spec-source → 內政新畫面設計（PROG-2-12384）；原本寫在 LobbyScene._mountDomestic
/**
 * DomesticSessionDeps — 把 GameSession 接成內政畫面要的資料來源。純轉接，規則都在 GameSession；指派變動即存檔。
 *
 * Unity 對照：把 Service 注入 Presenter 的 Installer。
 */
import { isUnderOfficeAge } from '../../core/systems/BattleRoster';
import type { GameSession } from '../../core/managers/GameSession';
import { isDescendant } from '../../core/systems/ChildMagistrate';
import type { DomesticUxTuning } from '../../core/systems/DomesticGovernorView';
import type { DomesticTaskId, DomesticTaskResult } from '../../core/systems/DomesticTasks';
import { offlinePersonalityOf } from '../../core/systems/OfflinePersonalityBehavior';
import { domesticAssignmentFor } from '../../core/systems/SpiritMcqRules';
import type { DomesticMainDeps } from './DomesticMainModel';
import { seasonDisplayText } from './SeasonTexts';
import { percentStatOf } from '../../core/systems/StatLayers';

export interface DomesticSessionHooks {
    t: (key: string, ...args: Array<string | number>) => string;
    choose: (task: DomesticTaskId) => Promise<DomesticTaskResult>;
    tuning: () => DomesticUxTuning;
}

export function domesticSessionDeps(session: GameSession, hooks: DomesticSessionHooks): DomesticMainDeps {
    const save = (): void => { void session.save().catch(() => undefined); };
    const alive = () => session.roster.filter((general) => general.status !== 'dead' && !(general as { isMentorCard?: boolean }).isMentorCard);
    const find = (uid: string) => session.roster.find((general) => general.id === uid);
    return {
        ...hooks,
        log: () => session.domesticLog,
        season: () => session.gameTime.totalSeasonsElapsed,
        seasonDisplay: () => seasonDisplayText(hooks.t, session.gameTime),
        outputMultiplier: (task) => session.domesticOutputMultiplier(task),
        maxSlots: () => session.maxTaskSlots,
        eventLine: () => session.governanceEventNotice,
        journalPending: () => session.pendingMorningJournalCount + (session.seasonChronicleUnread ? 1 : 0),
        generalOf: (uid) => find(uid),
        candidates: () => alive().map((general) => ({ id: general.id, name: general.name, stats: session.domesticStatsOf(general) })),
        assignedUid: (task) => session.governanceAssignments.find((a) => a.task === task)?.generalUid ?? null,
        assign: (task, uid) => {
            if (uid === null) session.unassignGovernor(task);
            else if (!session.assignGovernor(task, uid).ok) return false;
            save();
            return true;
        },
        efficiency: (task, uid) => {
            const result = domesticAssignmentFor(find(uid)?.age, task);
            return result.ok ? result.efficiency : 0;
        },
        magistrateCandidates: () => alive()
            .filter((general) => isDescendant(general as { fatherId?: string; motherId?: string }) && !isUnderOfficeAge(general.age))
            .map((general) => ({ id: general.id, name: general.name, pol: session.domesticStatsOf(general).pol })),
        magistrateUid: () => session.magistrateUid,
        setMagistrate: (uid) => {
            const ok = session.setMagistrate(uid);
            if (ok) save();
            return ok;
        },
        autoMode: () => session.autoGovernance,
        setAutoMode: (on) => {
            const filled = session.setAutoGovernance(on);
            save();
            return filled;
        },
        stock: () => session.domesticLedger.stock,
        caps: () => session.domesticLedger.caps,
        upgradeGold: () => session.domesticLedger.upgradeGold,
        suggestion: () => session.domesticSuggestion,
        profile: (uid) => {
            const general = find(uid);
            return {
                personality: general ? offlinePersonalityOf(general as Parameters<typeof offlinePersonalityOf>[0]) : 'Loyal',
                skills: general ? session.lifeSkills.levels(uid, { str: percentStatOf(general, 'str') ?? 0, int: percentStatOf(general, 'int') ?? 0, lea: percentStatOf(general, 'lea') ?? 0, pol: percentStatOf(general, 'pol') ?? 0, cha: percentStatOf(general, 'cha') ?? 0 }) : {},
                blocked: session.domesticBlockOf(uid),
            };
        },
        skillName: (skillId) => hooks.t(`life.skill.${skillId}`),
    };
}
