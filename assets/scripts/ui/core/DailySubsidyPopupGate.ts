/**
 * DailySubsidyPopupGate — decides when the daily-supply reward screen may open (pure logic, no cc).
 *
 * The grant is credited and saved at login. Only its reward screen waits: it opens once the lobby
 * is up and the opening steps, the opening letter and the onboarding tutorial are all finished,
 * so it never stacks on top of another popup.
 */
import { isOnboardingComplete, type OnboardingState } from '../../core/systems/OnboardingTutorial';
import { shouldShowOpeningLetter, type OpeningLetterState } from '../../core/systems/OpeningLetter';
import type { RewardNotice } from '../../core/reward/RewardScreenLogic';

export interface DailySubsidyPopupContext {
    /** A credited subsidy is still waiting for its screen */
    readonly pending: boolean;
    /** The lobby panels have finished mounting */
    readonly openingUiReady: boolean;
    /** An opening step (intro, destiny, showcase) is still running */
    readonly openingInProgress: boolean;
    readonly onboarding: OnboardingState;
    readonly openingLetter: OpeningLetterState;
}

/** True only when a subsidy screen is waiting and nothing else of the new-player flow is on screen */
export function shouldPresentDailySubsidy(context: DailySubsidyPopupContext): boolean {
    return context.pending
        && context.openingUiReady
        && !context.openingInProgress
        && isOnboardingComplete(context.onboarding)
        && !shouldShowOpeningLetter(context.openingLetter);
}

/**
 * A credited daily-supply screen that is still waiting. Kept at module level so it survives the scene
 * reload a rotation causes; the grant itself is saved, and the same-day guard stops a second claim.
 */
let heldNotice: RewardNotice | null = null;

export function holdDailySubsidyNotice(notice: RewardNotice): void {
    heldNotice = notice;
}

export function peekDailySubsidyNotice(): RewardNotice | null {
    return heldNotice;
}

export function releaseDailySubsidyNotice(): void {
    heldNotice = null;
}
