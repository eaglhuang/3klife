// 進店或直接小遊戲，豆腐做完那刻才記邀約完成；失敗或重複不記。
// 純函式，不依賴 cc，尚未接線到 GameSession。

export type InviteRoute = 'shop' | 'street_tofu' | 'skip' | 'none';

export interface TofuCompletionInput {
    flagOn: boolean;
    skillId: string;
    settlementOk: boolean;
    inviteDone: boolean;
    route: InviteRoute;
}

export const TOFU_INVITE_ROUTES_RECORDING = ['shop', 'street_tofu'] as const;

export function shouldRecordTofuInviteDone(input: TofuCompletionInput): boolean {
    if (!input.flagOn) return false;
    if (!input.settlementOk) return false;
    if (input.skillId !== 'tofu') return false;
    if (input.inviteDone) return false;
    if (input.route !== 'shop' && input.route !== 'street_tofu') return false;
    return true;
}
