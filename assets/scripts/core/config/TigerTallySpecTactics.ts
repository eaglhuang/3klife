// @spec-source → 兵種（虎符）系統.md (doc_spec_0012)；PROG-2-1429 依建檔紀錄補標出處
/**
 * TigerTallySpecTactics — 虎符特殊戰法對照表（PROG-2-0928，TRP-15）
 *
 * 規格來源：兵種（虎符）系統 §特殊兵種列表，34 條兵種專屬戰法（死亡傳承通用 17 + 名將專屬 17）。
 * 每條戰法對應一個 battleSkillId，由 BattleSkillProfiles 解析成 BattleSkill 管線的 profile。
 *
 * reusesProfile = true：沿用既有 profile（G-1／G-2 已落地的效果，欄位與規格一致或近似）。
 * reusesProfile = false：本卡只建立殼（coefficient 0、無效果欄位），效果待各戰法另卡實作，
 *   殼 profile 不造成任何傷害，避免誤以為已有數值。
 *
 * 依 import 邊界：只放字串與純資料，不 import battle 層。
 *
 * Unity 對照：像 ScriptableObject 技能清單，每筆記錄「技能資產 id」與「實作腳本是否已掛上」。
 */

export type TigerTallySpecGroup = 'general' | 'named';

export interface TigerTallySpecTactic {
    tacticId: string;
    battleSkillId: string;
    group: TigerTallySpecGroup;
    /** 虎符名稱（規格表第二欄） */
    tallyName: string;
    /** 兵種名稱（規格表第三欄） */
    unitName: string;
    /** 規格表「來源」欄 */
    sourceGeneral: string;
    /** 規格表「品質」欄 */
    quality: 'R' | 'SR' | 'SSR' | 'UR';
    /** 規格表「特殊戰法」欄的效果摘要 */
    effect: string;
    reusesProfile: boolean;
}

export const TIGER_TALLY_SPEC_TACTICS: readonly TigerTallySpecTactic[] = [
    // --- 死亡傳承虎符（通用型）---
    { tacticId: 'tiger-tally-bai-ma-yi-cong', battleSkillId: 'tally-bai-ma-yi-cong', group: 'general', tallyName: '虎符：白馬', unitName: '白馬義從', sourceGeneral: '公孫瓚', quality: 'SSR', effect: '騎射合一：騎兵移動 + 弓兵射程', reusesProfile: false },
    { tacticId: 'tiger-tally-xian-zhen', battleSkillId: 'tally-defense-pierce', group: 'general', tallyName: '虎符：陷陣', unitName: '陷陣營', sourceGeneral: '高順', quality: 'SSR', effect: '無視防禦：攻擊穿透 50% 防禦', reusesProfile: true },
    { tacticId: 'tiger-tally-hu-bao', battleSkillId: 'tally-charge', group: 'general', tallyName: '虎符：虎豹', unitName: '曹魏虎豹騎', sourceGeneral: '曹操 / 曹仁', quality: 'SSR', effect: '精銳突擊：衝鋒傷害 ×2', reusesProfile: true },
    { tacticId: 'tiger-tally-dan-yang', battleSkillId: 'tally-dan-yang', group: 'general', tallyName: '虎符：丹陽', unitName: '丹陽精兵', sourceGeneral: '孫策 / 太史慈', quality: 'SR', effect: '山地特化：山地移動 +2、攻擊 +20%', reusesProfile: false },
    { tacticId: 'tiger-tally-tie-qi', battleSkillId: 'tally-tie-qi', group: 'general', tallyName: '虎符：鐵騎', unitName: '西涼鐵騎', sourceGeneral: '馬超 / 馬騰', quality: 'SSR', effect: '恐懼衝鋒：攻擊時周圍 1 格敵軍士氣 -20', reusesProfile: false },
    { tacticId: 'tiger-tally-wu-dang', battleSkillId: 'tally-poison-arrow', group: 'general', tallyName: '虎符：無當', unitName: '無當飛軍', sourceGeneral: '王平', quality: 'SR', effect: '毒箭：攻擊附帶持續中毒', reusesProfile: true },
    { tacticId: 'tiger-tally-changshan-nu', battleSkillId: 'tally-changshan-nu', group: 'general', tallyName: '虎符：常山女', unitName: '常山女騎', sourceGeneral: '趙雲系女性名將', quality: 'SR', effect: '迴避 +30%、治療友軍能力', reusesProfile: false },
    { tacticId: 'tiger-tally-teng-jia', battleSkillId: 'tally-teng-jia', group: 'general', tallyName: '虎符：藤甲', unitName: '藤甲兵', sourceGeneral: '孟獲', quality: 'R', effect: '物理減傷 50%，但火攻 ×3', reusesProfile: false },
    { tacticId: 'tiger-tally-xian-deng', battleSkillId: 'tally-xian-deng', group: 'general', tallyName: '虎符：先登', unitName: '先登死士', sourceGeneral: '袁紹 / 麴義', quality: 'SR', effect: '攻城傷害 ×2、免疫恐懼', reusesProfile: false },
    { tacticId: 'tiger-tally-jie-fan', battleSkillId: 'tally-jie-fan', group: 'general', tallyName: '虎符：解煩', unitName: '解煩軍', sourceGeneral: '孫權', quality: 'SR', effect: '突擊步兵：移動 +2、攻擊 +20%', reusesProfile: false },
    { tacticId: 'tiger-tally-da-qiao', battleSkillId: 'tally-da-qiao', group: 'general', tallyName: '虎符：大喬', unitName: '大喬親衛', sourceGeneral: '大喬', quality: 'R', effect: '士氣不降；己方回合開始，無士氣計時的部隊士氣 +20', reusesProfile: false },
    { tacticId: 'tiger-tally-wu-guo', battleSkillId: 'tally-wu-guo', group: 'general', tallyName: '虎符：吳國', unitName: '吳國水師', sourceGeneral: '周泰 / 韓當', quality: 'SSR', effect: '水域特化：水域移動 +2、攻擊 +20%', reusesProfile: false },
    { tacticId: 'tiger-tally-du-du', battleSkillId: 'tally-fire-chain', group: 'general', tallyName: '虎符：都督', unitName: '都督禁衛', sourceGeneral: '周瑜', quality: 'SSR', effect: '火計連環：弩箭附帶標記，命中後引燃周圍草叢', reusesProfile: true },
    { tacticId: 'tiger-tally-jin-fan', battleSkillId: 'tally-jin-fan', group: 'general', tallyName: '虎符：錦帆', unitName: '錦帆游擊兵', sourceGeneral: '甘寧', quality: 'SSR', effect: '恐懼光環：周圍 1 格敵軍攻擊力下降；水上移動力與傷害增加', reusesProfile: false },
    { tacticId: 'tiger-tally-bai-er', battleSkillId: 'tally-bai-er', group: 'general', tallyName: '虎符：白耳', unitName: '白耳兵', sourceGeneral: '陳到', quality: 'SR', effect: '精銳護衛：剋制弓兵，替主將承傷，斷後時防禦 ×2', reusesProfile: false },
    { tacticId: 'tiger-tally-yuan-rong', battleSkillId: 'tally-yuan-rong', group: 'general', tallyName: '虎符：元戎', unitName: '元戎弩兵', sourceGeneral: '諸葛亮', quality: 'SSR', effect: '連弩齊射：範圍傷害＋連擊，壓制步兵效率極高', reusesProfile: false },
    { tacticId: 'tiger-tally-nan-man', battleSkillId: 'tally-nan-man', group: 'general', tallyName: '虎符：南蠻', unitName: '南蠻象兵', sourceGeneral: '木鹿大王 / 孟獲', quality: 'SR', effect: '巨型踐踏：無視輕型步兵阻擋，攻擊附帶濺射傷害', reusesProfile: false },

    // --- 名將專屬虎符（個人裝備型）---
    { tacticId: 'tiger-tally-long-dan', battleSkillId: 'tally-long-dan', group: 'named', tallyName: '龍膽符', unitName: '常山龍騎', sourceGeneral: '趙雲', quality: 'SSR', effect: '七進七出：移動可穿過敵軍，閃避後反擊', reusesProfile: false },
    { tacticId: 'tiger-tally-du-du-fu', battleSkillId: 'tally-du-du-fu', group: 'named', tallyName: '都督符', unitName: '都督精弩', sourceGeneral: '周瑜', quality: 'SSR', effect: '火燒連營：普攻引燃目標及周圍 1 格', reusesProfile: true },
    { tacticId: 'tiger-tally-zhong-yi-fu', battleSkillId: 'tally-wei-zhen-hua-xia', group: 'named', tallyName: '忠義符', unitName: '忠義鐵衛', sourceGeneral: '關羽', quality: 'SSR', effect: '威震華夏：戰鬥第 1 回合傷害 ×2；擊殺後可再行動 1 次', reusesProfile: true },
    { tacticId: 'tiger-tally-dang-yang-fu', battleSkillId: 'tally-changban-root', group: 'named', tallyName: '當陽符', unitName: '雷霆暴隊', sourceGeneral: '張飛', quality: 'SSR', effect: '長坂雄咆：周圍敵軍定身 1 回合', reusesProfile: true },
    { tacticId: 'tiger-tally-lie-gong-fu', battleSkillId: 'tally-hundred-steps', group: 'named', tallyName: '烈弓符', unitName: '神射帥營', sourceGeneral: '黃忠', quality: 'SSR', effect: '百步穿楊：射程 +2，爆擊率 +50%', reusesProfile: true },
    { tacticId: 'tiger-tally-shen-wei-fu', battleSkillId: 'tally-shen-wei', group: 'named', tallyName: '神威符', unitName: '虎威神騎', sourceGeneral: '馬超', quality: 'SSR', effect: '強擊突刺：衝鋒每格增加傷害，無視地形', reusesProfile: true },
    { tacticId: 'tiger-tally-qi-lin-fu', battleSkillId: 'tally-counter-weak', group: 'named', tallyName: '麒麟符', unitName: '天算禁軍', sourceGeneral: '姜維', quality: 'SSR', effect: '幼麒天算：反擊傷害加倍，附帶虛弱效果', reusesProfile: true },
    { tacticId: 'tiger-tally-hu-chi-fu', battleSkillId: 'tally-hu-chi', group: 'named', tallyName: '虎痴符', unitName: '虎衛禁軍', sourceGeneral: '許褚', quality: 'SSR', effect: '裸衣決鬥：防禦減半，攻擊力翻倍', reusesProfile: false },
    { tacticId: 'tiger-tally-e-lai-fu', battleSkillId: 'tally-e-lai', group: 'named', tallyName: '惡來符', unitName: '鐵戟死士', sourceGeneral: '典韋', quality: 'SSR', effect: '捨命護主：替周圍友軍承傷，血低防高', reusesProfile: false },
    { tacticId: 'tiger-tally-zhi-ti-fu', battleSkillId: 'tally-zhi-ti', group: 'named', tallyName: '止啼符', unitName: '逍遙精騎', sourceGeneral: '張遼', quality: 'SSR', effect: '突襲止啼：對敵方後排兩列傷害 +50%', reusesProfile: true },
    { tacticId: 'tiger-tally-wu-shuang-fu', battleSkillId: 'tally-wushuang', group: 'named', tallyName: '無雙符', unitName: '并州狼騎', sourceGeneral: '呂布', quality: 'UR', effect: '無雙亂舞：範圍攻擊周圍 8 格並擊退', reusesProfile: true },
    { tacticId: 'tiger-tally-lian-huan-fu', battleSkillId: 'tally-link', group: 'named', tallyName: '連環符', unitName: '鳳雛軍', sourceGeneral: '龐統', quality: 'SSR', effect: '連環計：1 格內最多 2 名敵軍的傷害同步，各分擔 50%', reusesProfile: true },
    { tacticId: 'tiger-tally-feng-xiao-fu', battleSkillId: 'tally-feng-xiao', group: 'named', tallyName: '奉孝符', unitName: '鬼謀營', sourceGeneral: '郭嘉', quality: 'SSR', effect: '遺計定遼：陣亡時全場敵軍暈眩 1 回合', reusesProfile: false },
    { tacticId: 'tiger-tally-lang-gu-fu', battleSkillId: 'tally-lang-gu', group: 'named', tallyName: '狼顧符', unitName: '冥影衛', sourceGeneral: '司馬懿', quality: 'SSR', effect: '鷹視狼顧：每回合隨機使一名血量 30% 以下的敵軍叛變', reusesProfile: false },
    { tacticId: 'tiger-tally-xiao-ji-fu', battleSkillId: 'tally-xiao-ji', group: 'named', tallyName: '梟姬符', unitName: '巾幗軍', sourceGeneral: '孫尚香', quality: 'SR', effect: '結姻連射：主將為男性時，部隊推進到敵陣最後一排，攻擊次數 +1', reusesProfile: false },
    { tacticId: 'tiger-tally-huo-shen-fu', battleSkillId: 'tally-fire-god-hunt', group: 'named', tallyName: '火神符', unitName: '烈火騎', sourceGeneral: '祝融', quality: 'SR', effect: '火神狩獵：騎乘巨獸，附帶火傷與擊退', reusesProfile: true },
    { tacticId: 'tiger-tally-gong-jia-fu', battleSkillId: 'tally-gong-jia', group: 'named', tallyName: '工甲符', unitName: '機關營', sourceGeneral: '黃月英', quality: 'SR', effect: '工甲連弩：連擊時傷害提升，可穿透防禦', reusesProfile: true },
];

/** 尚未有實作效果的殼 battleSkillId（reusesProfile = false），供 BattleSkillProfiles 建立殼 profile */
export const TIGER_TALLY_PENDING_SKILL_IDS: readonly string[] = TIGER_TALLY_SPEC_TACTICS
    .filter(tactic => !tactic.reusesProfile)
    .map(tactic => tactic.battleSkillId);

/**
 * 裁定追加虎符（規格表外，PROG-2-1617）：MCQ Q56 選項 A「孟獲產出南蠻勇士、祝融產出南蠻豹騎」，
 * 兩者規格沒有數值；依使用者裁定參照步兵／騎兵基礎值 ×1.1，暫定。特殊戰法未定，技能走待實作殼（不可施放）。
 */
export interface RuledExtraTally extends TigerTallySpecTactic {
    /** 卡面攻防血相對基礎兵種的倍率 */
    statMultiplier: number;
}

export const RULED_EXTRA_TALLIES: readonly RuledExtraTally[] = [
    { tacticId: 'tiger-tally-nan-man-yong-shi', battleSkillId: 'tally-nan-man-yong-shi', group: 'general', tallyName: '虎符：南蠻勇士', unitName: '南蠻勇士', sourceGeneral: '孟獲', quality: 'SR', effect: '蠻勇：基礎攻防血較步兵高 10%（暫定，特殊戰法待定）', reusesProfile: false, statMultiplier: 1.1 },
    { tacticId: 'tiger-tally-nan-man-bao-qi', battleSkillId: 'tally-nan-man-bao-qi', group: 'general', tallyName: '虎符：南蠻豹騎', unitName: '南蠻豹騎', sourceGeneral: '祝融夫人', quality: 'SR', effect: '豹突：基礎攻防血較騎兵高 10%（暫定，特殊戰法待定）', reusesProfile: false, statMultiplier: 1.1 },
];

export const RULED_EXTRA_TALLY_SKILL_IDS: readonly string[] = RULED_EXTRA_TALLIES.map(tactic => tactic.battleSkillId);

/**
 * 名將專屬虎符：原名將的武將模板 id → 虎符 tacticId（PROG-2-1593）。
 * 死亡虎符的 templateId 仍是武將 id（史實合攻要用），查被動／卡面時才經 resolveTallyTemplateId 換成專屬虎符。
 */
export const NAMED_TALLY_BY_GENERAL_TEMPLATE: Readonly<Record<string, string>> = {
    'zhao-yun': 'tiger-tally-long-dan',
    'zhou-yu': 'tiger-tally-du-du-fu',
    'guan-yu': 'tiger-tally-zhong-yi-fu',
    'zhang-fei': 'tiger-tally-dang-yang-fu',
    'huang-zhong': 'tiger-tally-lie-gong-fu',
    'ma-chao': 'tiger-tally-shen-wei-fu',
    'jiang-wei': 'tiger-tally-qi-lin-fu',
    'xu-zhu': 'tiger-tally-hu-chi-fu',
    'dian-wei': 'tiger-tally-e-lai-fu',
    'zhang-liao': 'tiger-tally-zhi-ti-fu',
    'lu-bu': 'tiger-tally-wu-shuang-fu',
    'pang-tong': 'tiger-tally-lian-huan-fu',
    'guo-jia': 'tiger-tally-feng-xiao-fu',
    'sima-yi': 'tiger-tally-lang-gu-fu',
    'sun-shang-xiang': 'tiger-tally-xiao-ji-fu',
    'zhu-rong': 'tiger-tally-huo-shen-fu',
    'huang-yue-ying': 'tiger-tally-gong-jia-fu',
};

/**
 * 死亡傳承虎符（通用型）：來源武將模板 id → 虎符 tacticId（PROG-2-1594）。
 * 規格「來源」欄一張虎符可對應多位武將；同時是名將專屬來源者（馬超、周瑜）以專屬虎符為準。
 * 孟獲同時列在藤甲與南蠻，暫定歸藤甲；高順、麴義、「趙雲系女性名將」名冊中沒有對應武將，暫不對照。
 */
export const LEGACY_TALLY_BY_GENERAL_TEMPLATE: Readonly<Record<string, string>> = {
    'gongsun-zan': 'tiger-tally-bai-ma',
    'cao-cao': 'tiger-tally-hu-bao',
    'cao-ren': 'tiger-tally-hu-bao',
    'sun-ce': 'tiger-tally-dan-yang',
    'taishi-ci': 'tiger-tally-dan-yang',
    'ma-teng': 'tiger-tally-tie-qi',
    'wang-ping': 'tiger-tally-wu-dang',
    // 規格裁決（選項 A）：藤甲兵歸兀突骨；孟獲改產南蠻勇士、祝融夫人產南蠻豹騎（PROG-2-1602／1617，裁定追加卡）
    'wu-tu-gu': 'tiger-tally-teng-jia',
    'meng-huo': 'tiger-tally-nan-man-yong-shi',
    'zhu-rong-furen': 'tiger-tally-nan-man-bao-qi',
    'yuan-shao': 'tiger-tally-xian-deng',
    'sun-quan': 'tiger-tally-jie-fan',
    'da-qiao': 'tiger-tally-da-qiao',
    'zhou-tai': 'tiger-tally-wu-guo',
    'han-dang': 'tiger-tally-wu-guo',
    'gan-ning': 'tiger-tally-jin-fan',
    'chen-dao': 'tiger-tally-bai-er',
    'zhuge-liang': 'tiger-tally-yuan-rong',
    'mu-lu-da-wang': 'tiger-tally-nan-man',
};

/** 虎符模板 id → 查被動／卡面用的 id：名將專屬優先，其次死亡傳承，其餘原樣 */
export function resolveTallyTemplateId(templateId: string): string {
    return NAMED_TALLY_BY_GENERAL_TEMPLATE[templateId] ?? LEGACY_TALLY_BY_GENERAL_TEMPLATE[templateId] ?? templateId;
}
