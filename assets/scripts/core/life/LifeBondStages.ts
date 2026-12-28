/**
 * LifeBondStages - pure stage evaluation for the two bond lines (sworn / romance).
 * No save access, no side effects, no display text. Thresholds live in resources/data/life-bond-stages.json.
 * The input types are the contract for later save wiring.
 */
import { ADULT_ONLY_AGE, isAtLeast } from '../../shared/rules/AgeGate';
import stageData from '../../../resources/data/life-bond-stages.json';
import { isKnownKinPair } from './LifeBonds';

export type BondLine = 'sworn' | 'romance';

/** Things the pair did together. One action should be recorded as at most one deed (caller's job). */
export type BondDeed =
    | 'sortie_together' | 'street_meet' | 'life_circle_meet'
    | 'banquet' | 'spar' | 'life_minigame' | 'outing'
    | 'help_request' | 'team_win'
    /** only when one side was in danger, the other saved or joint-attacked, and both left the battle alive */
    | 'rescue'
    /** fought on the same team and both survived */
    | 'team_battle_survived'
    /** civil route to the life-and-death stage: ran city affairs together / solved a local or help crisis together */
    | 'civil_duty_together' | 'crisis_solved_together'
    | 'sworn_hall' | 'wine' | 'heirloom_wine'
    | 'gift_liked' | 'festival' | 'betrothal_gift' | 'matchmaker' | 'wedding_feast';

export interface BondStagePerson {
    id: string;
    /** unknown age never passes the romance line */
    age?: number;
    female: boolean;
    fatherId?: string;
    motherId?: string;
}

export interface BondStageFacts {
    line: BondLine;
    a: BondStagePerson;
    b: BondStagePerson;
    /** stage already reached on this line, 0..5 */
    currentStage: number;
    /** stage already reached by the same pair on the other line, 0..5 */
    otherLineStage: number;
    friendship: number;
    /** counts of deeds done since currentStage was reached */
    deeds: Readonly<Partial<Record<BondDeed, number>>>;
    /** academy teacher and student */
    mentorPair?: boolean;
    /**
     * sworn pact of three: every member and whether they have taken part since currentStage was reached
     * (any deed counts, battle or not). The caller counts a deed only when at least two members were in it.
     */
    members?: readonly { id: string; joined: boolean }[];
    /** kin known to the caller, on top of the built-in kin table and parent ids */
    kin?: boolean;
    /** sworn: a UR / SSR member makes the oath need heirloom wine */
    needsHeirloomWine?: boolean;
    /** sworn: either side already belongs to another pact (checked for stage 5) */
    inOtherPact?: boolean;
    /** romance: either side is married to someone else */
    marriedToOther?: boolean;
    /** romance: either side is still in the widowed waiting period */
    mourning?: boolean;
    /** romance: either side cannot take this line (paused list, player spouse) */
    unavailable?: boolean;
}

export type BondBlockReason =
    | 'invalidPair' | 'mentor' | 'otherLine' | 'underage' | 'sameGender' | 'kin'
    | 'alreadyMarried' | 'mourning' | 'unavailable' | 'inOtherPact';

export interface BondRequirementProgress {
    key: string;
    anyOf: readonly BondDeed[];
    have: number;
    need: number;
    missing: number;
}

export interface BondStageResult {
    stage: number;
    /** null when the line is complete */
    nextStage: number | null;
    /** true: the caller may move to nextStage and restart the deed counts */
    ready: boolean;
    blocked: BondBlockReason | null;
    missingFriendship: number;
    /** alternative routes to nextStage, meeting any one is enough; empty when blocked or complete */
    routes: BondRequirementProgress[][];
    /** sworn pact of three: ids that still have to take part before nextStage; empty otherwise */
    missingMembers: string[];
}

interface RequirementRule {
    key: string;
    anyOf: string[];
    heirloomAnyOf?: string[];
    count: number;
}

export interface BondStageRule {
    stage: number;
    minFriendship: number;
    routes: RequirementRule[][];
}

export interface BondStagesConfig {
    romanceMinAge: number;
    /** a pair whose other line reached this stage cannot advance this line */
    otherLineLockStage: number;
    sworn: BondStageRule[];
    romance: BondStageRule[];
}

export const BOND_STAGES_CONFIG: BondStagesConfig = { ...(stageData as Omit<BondStagesConfig, 'romanceMinAge'>), romanceMinAge: ADULT_ONLY_AGE };

function blockReason(f: BondStageFacts, next: number, cfg: BondStagesConfig): BondBlockReason | null {
    const { a, b } = f;
    if (!a.id || !b.id || a.id === b.id) return 'invalidPair';
    if (f.mentorPair) return 'mentor';
    if (f.otherLineStage >= cfg.otherLineLockStage) return 'otherLine';
    if (f.line === 'sworn') return next === 5 && f.inOtherPact ? 'inOtherPact' : null;
    if (!(isAtLeast(a.age, cfg.romanceMinAge) && isAtLeast(b.age, cfg.romanceMinAge))) return 'underage';
    if (a.female === b.female) return 'sameGender';
    if (f.kin || isKnownKinPair(a.id, b.id)
        || a.fatherId === b.id || a.motherId === b.id || b.fatherId === a.id || b.motherId === a.id
        || (!!a.fatherId && a.fatherId === b.fatherId) || (!!a.motherId && a.motherId === b.motherId)) return 'kin';
    if (f.marriedToOther) return 'alreadyMarried';
    if (f.mourning) return 'mourning';
    if (f.unavailable) return 'unavailable';
    return null;
}

export function evaluateBondStage(f: BondStageFacts, cfg: BondStagesConfig = BOND_STAGES_CONFIG): BondStageResult {
    const stage = Math.min(5, Math.max(0, Math.floor(f.currentStage) || 0));
    const rule = cfg[f.line].find((r) => r.stage === stage + 1);
    if (!rule) return { stage, nextStage: null, ready: false, blocked: null, missingFriendship: 0, routes: [], missingMembers: [] };
    const blocked = blockReason(f, rule.stage, cfg);
    if (blocked) return { stage, nextStage: rule.stage, ready: false, blocked, missingFriendship: 0, routes: [], missingMembers: [] };
    const missingFriendship = rule.minFriendship > 0 ? Math.max(0, Math.ceil(rule.minFriendship - (f.friendship || 0))) : 0;
    const routes = rule.routes.map((route) => route.map((req): BondRequirementProgress => {
        const anyOf = ((f.needsHeirloomWine && req.heirloomAnyOf) || req.anyOf) as BondDeed[];
        const have = anyOf.reduce((sum, deed) => sum + Math.max(0, f.deeds[deed] ?? 0), 0);
        return { key: req.key, anyOf, have, need: req.count, missing: Math.max(0, req.count - have) };
    }));
    const missingMembers = f.line === 'sworn' && (f.members?.length ?? 0) >= 3
        ? f.members!.filter((m) => !m.joined).map((m) => m.id) : [];
    const ready = missingFriendship === 0 && missingMembers.length === 0 && routes.some((route) => route.every((r) => r.missing === 0));
    return { stage, nextStage: rule.stage, ready, blocked: null, missingFriendship, routes, missingMembers };
}
