/**
 * LifeDuelInviteText — 丟擲單挑的中文後備字（cocos 層；翻譯鍵見 i18n-requests/life-throw-duel-1228.json）。
 * 呼叫端：this.tr(key, LIFE_DUEL_FALLBACK[key], ...args)。
 */
export const LIFE_DUEL_FALLBACK: Readonly<Record<string, string>> = {
    'life.duel.invite.title': '要單挑嗎？',
    'life.duel.invite.serious': '認真單挑，輸了可能要休息一季。本季還能跟他單挑 {0} 次。',
    'life.duel.invite.friendly': '點到為止，不會受傷。本季還能跟他切磋 {0} 次。',
    'life.duel.result.a': '{0}勝',
    'life.duel.result.draw': '平手',
    'life.duel.injury.restHint': '{0}輕傷，休養一季就會好。',
    'life.duel.block.underage': '還不到能單挑的年紀。',
    'life.duel.block.quarterCap': '本季跟他已經單挑夠多次了。',
    'life.duel.block.severeInjured': '傷還沒好，這季上不了場。',
    'life.duel.block.unavailable': '現在抽不出身。',
    'life.duel.block.generic': '現在沒辦法單挑。',
    'life.duel.block.none': '附近沒有可以單挑的人。',
};
