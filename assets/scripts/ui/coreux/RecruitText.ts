// @spec-source → 招賢館新畫面（PROG-2-12431）
/** RecruitText — 招賢館的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12431.json 與這張表同值（測試會比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const RECRUIT_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.stat.str': '武力',
    'ui.stat.int': '智力',
    'ui.stat.lea': '統率',
    'ui.stat.pol': '政治',
    'ui.stat.cha': '魅力',
    'mission.proj.res.gold': '黃金',
    'life.faction.wei': '魏',
    'life.faction.shu': '蜀',
    'life.faction.wu': '吳',
    'life.faction.qun': '群雄',
    'ui.recruit.title': '招賢館',
    'ui.recruit.sub': '名將 {0} 位，已招 {1} 位',
    'prisonerDisposal.res.joined': '{0}加入了',
    'ui.recruit.have': '已有',
    'ui.academy.shop.page': '第 {0}／{1} 頁',
    'ui.recruit.hire': '招募{0}',
    'ui.recruit.hireSub': '黃金 {0}，直接進名冊',
    'ui.recruit.short': '黃金不夠',
    'ui.recruit.shortSub': '要 {0}，還差 {1}',
    'ui.recruit.roster': '去名冊看{0}',
    'ui.recruit.empty': '現在沒有名將可以招募。',
    'ui.recruit.btn.rescue': '民間尋訪',
    'ui.recruit.visitReady': '民間尋訪　可以去了',
    'ui.recruit.visitWait': '民間尋訪　再等 {0}',
    'ui.recruit.visitSub': '再等 {0}能再去',
    'ui.recruit.time.hm': '{0} 小時 {1} 分',
    'ui.recruit.time.m': '{0} 分鐘',
    'ui.recruit.back': '回招賢館',
    'ui.recruit.story.scene': '密林深處傳來救命聲——一名女子被山賊圍困！',
    'ui.recruit.story.commoner': '救下一名村姑，雖非名門，卻質樸健康。',
    'ui.recruit.story.lady': '救下一位富家千金，言談間自有教養。',
    'ui.recruit.story.noble': '竟是沒落世家之女！舉手投足盡顯風華。',
    'ui.recruit.story.joined': '{0}歸入名冊（{1}）',
    'ui.recruit.locked.sub': '還沒開放',
    'ui.recruit.locked.title': '升到「{0}」就開放',
    'mission.proj.res.officerExp': '官職經驗',
    'ui.recruit.locked.note': '開放後，可以花黃金挑一位名將加入。',
    'ui.recruit.locked.go': '去看官職進度',
} as const);

export type RecruitTextKey = keyof typeof RECRUIT_TEXT;
export type RecruitT = UxT<RecruitTextKey>;

export function recruitText(lookup?: UxLookup): RecruitT {
    return uxText(RECRUIT_TEXT, lookup);
}

/** 資料層交給版面層的一句話：翻譯鍵加參數（參數可以是字，也可以是另一句）。Unity 對照：LocalizedString。 */
export interface RecruitMsg { readonly key: RecruitTextKey; readonly args?: readonly (string | RecruitMsg)[] }

export const recruitMsg = (key: RecruitTextKey, ...args: (string | RecruitMsg)[]): RecruitMsg => (args.length ? { key, args } : { key });

/** 版面層量字寬前把句子翻成字 */
export function recruitSay(t: RecruitT, m: RecruitMsg): string {
    return t(m.key, ...(m.args ?? []).map((a) => (typeof a === 'string' ? a : recruitSay(t, a))));
}
