// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情新畫面（PROG-2-12426）
/**
 * GeneralDetailUxText — 武將詳情新畫面的繁中備援文字。正式文字以四語系檔為準，翻譯還沒補上時才顯示這裡的中文。
 * 翻譯申請檔 i18n-requests/PROG-2-12426.json、PROG-2-12473.json 合起來與這張表同值（測試會比對）。
 *
 * Unity 對照：Localization 表查不到時的預設字串。
 */
export type GeneralDetailLookup = (key: string, ...args: Array<string | number>) => string;

const P = 'ui.general.ux.';

export const GENERAL_DETAIL_TEXT = Object.freeze({
    back_roster: '‹ 回名冊',
    back_to: '‹ 回{0}',
    nth: '第 {0}／{1} 位',
    tab_stats: '能力',
    tab_skills: '技能',
    tab_gear: '裝備',
    tab_bonds: '關係',
    tab_story: '故事',
    more: '更多',
    gift: '送禮給{0}',
    cards: '同名卡 {0}／{1}',
    star_full: '已滿 5 星',
    star_title: '升星',
    star_sub: '{0}　現在 {1} 星',
    star_auto: '再抽到 {0} 張{1}，就會自動升到 {2} 星。',
    star_choose: '還差 {0} 張。抽到時選「升星」，就升到 {1} 星。',
    star_full_line: '已滿 5 星，再抽到會改走復生。',
    star_each: '每一星要幾張',
    star_to: '升 {0} 星',
    star_need: '{0} 張',
    star_done: '升過了',
    star_now: '現在',
    star_later: '還沒到',
    star_use: '升星有什麼用',
    star_use_sub: '星階能點到更高',
    see_stage: '看星階 ›',
    go_gacha: '去轉蛋抽名將',
    stage_title: '星階',
    stage_head: '星階點到第 {0} 階，最多到第 {1} 階',
    stage_lit: '已點亮',
    stage_ready: '可點亮',
    stage_short: '還不夠',
    stage_wait: '先點前面',
    stage_star: '要 {0} 星',
    stage_need: '點亮第 {0} 階要有',
    stage_all: '五階都點亮了',
    need_star: '{0} 星',
    need_fame: '名聲 {0}',
    need_feat: '做成 {0} 件大事',
    need_epic: '做成 {0} 件轟動天下的大事',
    has_star: '現在 {0} 星，夠了',
    lack_star: '現在 {0} 星，還差 {1} 星',
    has_fame: '有 {0}，夠了',
    lack_fame: '有 {0}，還差 {1}',
    has_feat: '有 {0} 件，夠了',
    lack_feat: '有 {0} 件，還差 {1} 件',
    stage_free: '條件都到了，點亮不用花錢。',
    stage_go: '點亮第 {0} 階',
    off_star: '還差 {0} 星',
    off_fame: '名聲還差 {0}',
    off_feat: '大事還差 {0} 件',
    tactic: '戰法',
    life: '生活技能',
    ultimate: '奧義',
    tactic_none: '還沒學會戰法',
    ultimate_none: '沒有專屬奧義',
    ultimate_left: '還有 {0} 招，復生後會一招一招打開。',
    hobby: '愛好',
    life_note: '在大街的店裡練。愛好的那一項，進步比較快。',
    life_none: '還沒學生活技能。到大街的店裡練就會了。',
    page: '{0}／{1}',
    with_you: '和你的交情',
    with_others: '和其他人',
    friend_stranger: '陌生',
    friend_acquaint: '點頭之交',
    friend_friend: '好友',
    friend_close: '摯友',
    friend_next: '到 {0} 變{1}',
    friend_next2: '到 {0} 變{1}，到 {2} 變{3}',
    intimacy: '親密度 {0}',
    bonds_none: '還沒有特別的人',
    bonds_none_sub: '帶參謀官、後勤官一起出征，打完就會變成戰友。',
    bonds_all: '看全部關係 ›',
    rel_title: '武將詳情・關係',
    rel_empty: '還沒有可以看的關係',
    rel_more: '還有 {0} 位',
    rel_back: '‹ 回武將詳情',
    rel_format: '{0}・親密 {1}',
    pair: '{0}和{1}',
    combo: '兩人的部隊站在隔壁時，有 {0}% 機會一起追打。',
    close: '關掉',
    see_other: '看{0}的關係',
    rel_COUPLE: '夫妻',
    rel_SWORN: '義兄弟',
    rel_MASTER_STUDENT: '師徒',
    rel_RIVAL: '宿敵',
    rel_LORD_VASSAL: '君臣',
    rel_COMRADE: '戰友',
    rel_DYNAMIC_SWORN: '義兄弟',
    rel_SPOUSE: '夫妻',
    rel_PARENT_CHILD: '親子',
    rank_tag: '將階 {0}・{1}',
    rarity: '稀有度',
    troops_line: '兵種適性：{0}',
    bit_locked: '還沒解鎖',
    rumor: '聽說',
    bits: '小故事',
    bio: '生平',
    read: '看全文 ›',
});
export type GeneralDetailTextId = keyof typeof GENERAL_DETAIL_TEXT;

export const generalDetailTextKey = (id: GeneralDetailTextId): string => P + id;

/** 查語系檔；查不到用上面的中文 */
export function generalDetailText(lookup: GeneralDetailLookup | undefined, id: GeneralDetailTextId, ...args: Array<string | number>): string {
    const key = generalDetailTextKey(id);
    const localized = lookup?.(key, ...args);
    const template = localized && localized !== key ? localized : GENERAL_DETAIL_TEXT[id];
    return template.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)] ?? ''));
}
