/**
 * AcademyMobileArt — 學府手機版圖片路徑表（純邏輯，不依賴 cc）。
 *
 * 每個函式回傳「依序嘗試的 resources 路徑」，呼叫端用 loadFirstAvailableArtCandidate 或 loadAcademyIcon 載入。
 * 規則全部重用既有函式，不在這裡複製：
 * - 場景：sceneArtPath（core/life/LifeSceneArt）
 * - 課程圖示：academyIconCandidates（ui/core/AcademyIconMap），先用 training，再用 stat
 * - 學員大立繪：bustCandidates → resolveGeneralPortraitResources（人物代號優先、缺圖退回備援）
 * - Q 頭：qheadCandidates → avatarCandidates → 未知頭像（與 AvatarTalkHead／GeneralAvatarLoader 同順序）
 * - Q 版全身：sprites/generals/chibi/<file>_chibi，只列 CHIBI_GENERAL_IDS 內有檔的武將
 *
 * 學員是未成年角色：只用逐張看過、衣著完整端莊的本人立繪（MODEST_STUDENT_PORTRAIT_IDS），不加任何其他風格的立繪路徑。
 */
import { sceneArtPath } from '../../core/life/LifeSceneArt';
import { isFemale } from '../../core/systems/BreedingSystem';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import {
    avatarCandidates,
    avatarPlaceholderPath,
    bustCandidates,
    generalIdFromKey,
    portraitCandidates,
    resolveGeneralPortraitResources,
} from '../../core/systems/GeneralArtPaths';
import { qheadCandidates } from '../../core/systems/AvatarTalkHead';
import { academyIconCandidates } from '../core/AcademyIconMap';

export type AcademyMobileStat = 'str' | 'int' | 'lea' | 'pol' | 'cha';

/** 課程的主場景：武力→練武場、統御→校場、智力→書齋、政治→議事堂、魅力→樂坊 */
const SCENE_BY_STAT: Readonly<Record<AcademyMobileStat, string>> = {
    str: 'mil_ground',
    lea: 'mil_arena',
    int: 'gov_library',
    pol: 'gov_hall',
    cha: 'edu_music',
};

/** 最後備援場景（學府本館） */
export const ACADEMY_MOBILE_FALLBACK_SCENE = 'edu_academy';

/**
 * 有 Q 版全身（sprites/generals/chibi/<file>_chibi.png）的武將 id（連字號形式）。
 * 來源：assets/resources/sprites/generals/chibi/ 目錄；不含 generic（不是武將）。
 * 新增檔案時要同步更新這份清單，測試會檢查每一筆都有檔。
 */
export const CHIBI_GENERAL_IDS: readonly string[] = [
    'bao-san-niang', 'bu-lian-shi', 'cai-yan', 'cao-cao', 'cao-hua', 'cao-jie', 'da-qiao', 'dian-wei',
    'ding-furen', 'dong-bai', 'gan-ning', 'guan-yu', 'guo-nu-wang', 'hua-man', 'huang-zhong', 'lai-ying-er',
    'liu-bei', 'lu-bu', 'ma-chao', 'pan-shu', 'pang-tong', 'sima-yi', 'sun-lu-ban', 'sun-lu-yu', 'sun-quan',
    'taishi-ci', 'tang-ji', 'xiahou-dun', 'xiahou-hui', 'xiahou-shi', 'xu-yun-qi', 'xue-lingyun', 'yu-jin',
    'zhang-chang-pu', 'zhang-chun-hua', 'zhang-fei', 'zhang-he', 'zhang-liao', 'zhang-ning', 'zhao-furen-wu',
    'zhao-yun', 'zhen-ji', 'zhou-yu', 'zhuge-liang', 'zou-shi',
];

const CHIBI_ID_SET: ReadonlySet<string> = new Set(CHIBI_GENERAL_IDS);
const CHIBI_DIR = 'sprites/generals/chibi';

/** 課程場景候選路徑（主場景 → 學府本館）。 */
export function sceneOf(stat: AcademyMobileStat): string[] {
    const main = sceneArtPath(SCENE_BY_STAT[stat]);
    const fallback = sceneArtPath(ACADEMY_MOBILE_FALLBACK_SCENE);
    return [main, fallback].filter((p): p is string => !!p);
}

/** 課程圖示候選路徑：學府既有的訓練圖示 → 學府既有的能力圖示。 */
export function courseIconOf(stat: AcademyMobileStat): string[] {
    return [...academyIconCandidates('training', stat), ...academyIconCandidates('stat', stat)];
}

/** 學員性別（只分 f／m；判不出當 m）。 */
export type StudentGender = 'f' | 'm';
/** 學員年紀段（判不出當 teen）。 */
export type StudentStage = 'child' | 'teen';

export function studentGenderOf(gender?: string | null): StudentGender {
    return isFemale({ gender: gender ?? '' } as GeneralConfig) ? 'f' : 'm';
}

export function studentStageOf(age?: number | null): StudentStage {
    return typeof age === 'number' && age > 0 && age < 15 ? 'child' : 'teen';
}

const STUDENT_DIR = 'sprites/generals/students';

/**
 * 可以放在學生位置的本人立繪（2026-12-24 逐張看過：衣著完整端莊）。新增立繪要先看過才能加進來。
 * 不合格不用：低胸、露腿、露肩、貼身挑逗姿勢的女性立繪（見提交說明）。
 */
export const MODEST_STUDENT_PORTRAIT_IDS: readonly string[] = [
    'ahui-nan', 'bian-fu-ren', 'bu-lian-shi', 'bu-zhi', 'cao-ang', 'cao-cao', 'cao-hong', 'cao-pi',
    'cao-ren', 'cao-xian', 'cao-xiu', 'cao-zhang', 'cao-zhi', 'chen-dao', 'chen-qun', 'chen-tai',
    'chen-wu', 'chen-zhi', 'cheng-bing', 'cheng-pu', 'cheng-yu', 'deng-ai', 'deng-zhi', 'dian-wei',
    'ding-feng', 'dong-tu-na', 'dong-yun', 'dong-zhao', 'dong-zhuo', 'du-qiong', 'e-huan', 'fa-zheng',
    'fei-guan', 'fei-shi', 'fei-yi', 'fu-shou', 'fu-tong', 'gan-ning', 'gao-gan', 'gao-lan',
    'gongsun-yuan', 'gongsun-zan', 'gou-fu', 'gu-yong', 'guan-ning', 'guan-suo', 'guan-xing', 'guan-yin-ping',
    'guan-yu', 'guo-huai', 'guo-jia', 'guo-tu', 'han-dang', 'han-hao', 'han-sui', 'han-xuan',
    'he-qi', 'hu-zun', 'hua-tuo', 'hua-xin', 'huang-gai', 'huang-quan', 'huang-zhong', 'huo-yi',
    'jia-xu', 'jian-yong', 'jiang-wan', 'jiang-wei', 'jin-huan-san-jie', 'jin-xuan', 'ju-shou', 'ke-bi-neng',
    'kong-rong', 'le-jin', 'li-dian', 'li-hui', 'li-yan', 'liao-hua', 'liao-li', 'ling-tong',
    'liu-ba', 'liu-bao', 'liu-bei', 'liu-biao', 'liu-chen', 'liu-du', 'liu-feng', 'liu-yan',
    'liu-ye', 'liu-zhang', 'lu-bu', 'lu-kang', 'lu-meng', 'lu-su', 'lu-xun', 'lu-yin',
    'luo-xian', 'lv-dai', 'lv-fan', 'lv-kai', 'ma-chao', 'ma-dai', 'ma-liang', 'ma-teng',
    'ma-yun-lu', 'ma-zhong', 'man-chong', 'mao-jie', 'meng-da', 'meng-huo', 'mi-heng', 'mi-shi',
    'mi-zhu', 'mu-lu-da-wang', 'pan-jun', 'pan-zhang', 'pang-de', 'pang-tong', 'peng-yang', 'qin-mi',
    'quan-cong', 'sha-mo-ke', 'shen-pei', 'sima-hui', 'sima-shi', 'sima-yi', 'sima-zhao', 'sun-ce',
    'sun-hao', 'sun-huan', 'sun-jian', 'sun-jun', 'sun-li', 'sun-qian', 'sun-quan', 'sun-shao',
    'sun-sheng', 'sun-yi', 'taishi-ci', 'tao-qian', 'tian-chou', 'tian-feng', 'wang-hun', 'wang-ji',
    'wang-lang', 'wang-ping', 'wang-shuang', 'wei-yan', 'wei-zhao', 'wen-chou', 'wen-pin', 'wen-qin',
    'wu-ban', 'wu-guo-tai', 'wu-tugu', 'xi-zhi-cai', 'xiahou-dun', 'xiahou-ling-nv', 'xiahou-yuan', 'xu-huang',
    'xu-sheng', 'xu-shi', 'xu-shu', 'xu-zhu', 'xue-zong', 'xun-you', 'xun-yu', 'yan-liang',
    'yang-yi', 'yi-ji', 'yin-mo', 'yu-fan', 'yu-ji', 'yu-jin', 'yuan-shang', 'yuan-shao',
    'yuan-shu', 'yuan-tan', 'yuan-xi', 'zhang-bao', 'zhang-bao-enemy', 'zhang-fei', 'zhang-he', 'zhang-jue',
    'zhang-liang-enemy', 'zhang-liao', 'zhang-lu', 'zhang-nan', 'zhang-xian', 'zhang-xiu', 'zhang-yi', 'zhang-yi-shu',
    'zhang-zhao', 'zhao-e', 'zhao-fan', 'zhao-yun', 'zhong-hui', 'zhou-tai', 'zhou-yu', 'zhu-bao',
    'zhu-huan', 'zhu-ji', 'zhu-jun', 'zhu-ran', 'zhu-rong', 'zhu-yi', 'zhuge-jin', 'zhuge-ke',
    'zhuge-liang', 'zuo-ci',
];

const MODEST_SET: ReadonlySet<string> = new Set(MODEST_STUDENT_PORTRAIT_IDS);

/** 沒有本人圖時的剪影底圖：衣著完整的長袍全身立繪（壓暗後看不出是誰） */
const SHADOW_BASE_ID: Readonly<Record<StudentGender, string>> = { m: 'zhuge-liang', f: 'bu-lian-shi' };

/** 剪影的深褐色（乘在圖上）、淡金邊顏色，以及金邊的偏移方向（乘上邊寬） */
export const STUDENT_SHADOW_RGB = [10, 7, 5] as const;
export const STUDENT_RIM_RGB = [246, 214, 140] as const;
export const STUDENT_RIM_OFFSETS: readonly (readonly [number, number])[] = [[1, 0], [0.5, 0.87], [-0.5, 0.87], [-1, 0], [-0.5, -0.87], [0.5, -0.87]];

/** 學員本人可用的武將 id；子嗣沒有本人圖、或本人立繪不合格時回 null */
function ownArtId(id: string): string | null {
    const general = generalIdFromKey(id);
    return MODEST_SET.has(general) ? general : null;
}

export function studentShadowOf(target?: { gender?: string | null; age?: number | null }): string {
    return portraitCandidates(SHADOW_BASE_ID[studentGenderOf(target?.gender)])[0];
}

/**
 * 學員大圖候選：students 目錄的學員圖 → 本人立繪（審過才有）→ 剪影底圖（呼叫端要壓暗，見 studentShadowOf）。
 * 檔名：sprites/generals/students/student_{child|teen}_{f|m}_{full|chibi}
 */
export function studentHeroOf(id: string, target?: { gender?: string | null; age?: number | null }): string[] {
    const g = studentGenderOf(target?.gender);
    const stage = studentStageOf(target?.age);
    const own = ownArtId(id);
    return [`${STUDENT_DIR}/student_${stage}_${g}_full`, ...(own ? portraitCandidates(own) : []), studentShadowOf(target)];
}

/** 學員 Q 版全身候選：students 目錄 → 本人 Q 版（審過立繪的人才用）。 */
export function studentChibiOf(id: string, target?: { gender?: string | null; age?: number | null }): string[] {
    const g = studentGenderOf(target?.gender);
    const stage = studentStageOf(target?.age);
    const own = ownArtId(id);
    return [`${STUDENT_DIR}/student_${stage}_${g}_chibi`, ...(own ? chibiOf(own) : [])];
}

/** 名牌小頭像：只有本人（審過）才有；沒有就不畫 */
export function studentHeadOf(id: string): string[] {
    const own = ownArtId(id);
    return own ? avatarCandidates(own) : [];
}

/** Q 頭候選路徑：Q 頭 → 既有頭像 → 未知頭像（依性別）。 */
export function headOf(id: string, gender?: string | null): string[] {
    const general = generalIdFromKey(id);
    return [...qheadCandidates(general), ...avatarCandidates(general), avatarPlaceholderPath(gender)];
}

/** Q 版全身候選路徑；沒有對應檔的武將回空陣列。 */
export function chibiOf(id: string): string[] {
    const general = generalIdFromKey(id);
    if (!CHIBI_ID_SET.has(general)) return [];
    return [`${CHIBI_DIR}/${general.replace(/-/g, '_')}_chibi`];
}

/**
 * 勁敵比試頁用的 Q 版全身核可清單，依陣營分組（2026-12-24 逐張看過：衣著端莊；排除低胸、露肩、露腿的女將
 * ── bao-san-niang、xiahou-shi、da-qiao、zhang-chun-hua）。新增圖要先看過才能加進來。
 */
export const RIVAL_CHIBI_BY_FACTION: Readonly<Record<string, readonly string[]>> = {
    shu: ['guan-yu', 'huang-zhong', 'liu-bei', 'ma-chao', 'pang-tong', 'zhang-fei', 'zhao-yun', 'zhuge-liang'],
    wu: ['bu-lian-shi', 'gan-ning', 'pan-shu', 'sun-lu-ban', 'sun-lu-yu', 'sun-quan', 'taishi-ci', 'zhao-furen-wu', 'zhou-yu'],
    wei: ['cao-cao', 'cao-hua', 'cao-jie', 'dian-wei', 'ding-furen', 'guo-nu-wang', 'lai-ying-er', 'sima-yi', 'xiahou-dun', 'xiahou-hui', 'xue-lingyun', 'xu-yun-qi', 'yu-jin', 'zhang-chang-pu', 'zhang-he', 'zhang-liao', 'zhen-ji'],
};
/** 沒有同陣營資料（或同陣營沒有可用圖）時的固定預設；第二順位的備用也固定 */
const RIVAL_CHIBI_DEFAULT: readonly string[] = ['liu-bei'];
const RIVAL_CHIBI_BACKUP: readonly string[] = ['liu-bei', 'zhuge-liang', 'guan-yu'];

function stableHash(text: string): number {
    let h = 0;
    for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    return h;
}

/**
 * 勁敵的 Q 版全身候選路徑：同陣營、一定不是學生本人；同一勁敵（rivalKey）永遠同一張（無亂數）。
 * 沒有同陣營資料就用固定預設。
 */
export function rivalChibiOf(rivalKey: string, faction: string | null | undefined, studentArtId: string): string[] {
    const own = generalIdFromKey(studentArtId);
    const sameFaction = faction ? RIVAL_CHIBI_BY_FACTION[faction] : undefined;
    let pool = (sameFaction ?? RIVAL_CHIBI_DEFAULT).filter((g) => g !== own);
    if (pool.length === 0) pool = RIVAL_CHIBI_BACKUP.filter((g) => g !== own);
    return chibiOf(pool[stableHash(rivalKey) % pool.length]);
}
