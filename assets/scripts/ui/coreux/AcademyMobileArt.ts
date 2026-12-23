/**
 * AcademyMobileArt — 學府手機版圖片路徑表（純邏輯，不依賴 cc）。
 *
 * 每個函式回傳「依序嘗試的 resources 路徑」，呼叫端用 loadFirstAvailableArtCandidate 或 loadAcademyIcon 載入。
 * 規則全部重用既有函式，不在這裡複製：
 * - 場景：sceneArtPath（core/life/LifeSceneArt）
 * - 課程圖示：academyIconCandidates（ui/core/AcademyIconMap），先用 training，再用 stat
 * - 學員大立繪：bustCandidates → resolveGeneralPortraitResources（與 AcademyStageHost 同順序）
 * - Q 頭：qheadCandidates → avatarCandidates → 未知頭像（與 AvatarTalkHead／GeneralAvatarLoader 同順序）
 * - Q 版全身：sprites/generals/chibi/<file>_chibi，只列 CHIBI_GENERAL_IDS 內有檔的武將
 *
 * 學員只用學府現用的一般立繪與半身像，不加任何其他風格的立繪路徑。
 */
import { sceneArtPath } from '../../core/life/LifeSceneArt';
import {
    avatarCandidates,
    avatarPlaceholderPath,
    bustCandidates,
    generalIdFromKey,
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
    return gender === '女' || gender === 'f' || gender === 'female' ? 'f' : 'm';
}

export function studentStageOf(age?: number | null): StudentStage {
    return typeof age === 'number' && age > 0 && age < 15 ? 'child' : 'teen';
}

const STUDENT_DIR = 'sprites/generals/students';

/**
 * 學員圖路徑（只回學員自己的圖，永遠不落到武將立繪）。
 * 檔名：sprites/generals/students/student_{child|teen}_{f|m}_{full|chibi}
 * 沒有圖檔時回空陣列，呼叫端改畫剪影（依性別、髮型區分，淡金邊）。
 */
export function studentHeroOf(_id: string, target?: { gender?: string | null; age?: number | null }): string[] {
    const g = studentGenderOf(target?.gender);
    const stage = studentStageOf(target?.age);
    return [`${STUDENT_DIR}/student_${stage}_${g}_full`];
}

/** 學員 Q 版全身候選路徑；沒有圖回空陣列（呼叫端畫剪影）。 */
export function studentChibiOf(_id: string, target?: { gender?: string | null; age?: number | null }): string[] {
    const g = studentGenderOf(target?.gender);
    const stage = studentStageOf(target?.age);
    return [`${STUDENT_DIR}/student_${stage}_${g}_chibi`];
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
