/**
 * GeneralPrefsLoader.ts — 把 general-prefs.json 讀成 LifeData.prefs（PROG-2-12111）
 *
 * 職責：載入並驗證一次喜好表，匯出 LIFE_GENERAL_PREFS 給建立 LifeData 的地方填入 prefs。
 * 不負責：喜好怎麼套用（GeneralPrefsWire.ts）、表格格式規則（GeneralPrefs.ts）。
 * 禮物標籤清單同 tests/LifeGeneralPrefs.test.ts 的 GIFT_TAGS；新增禮物標籤時兩邊一起改。
 */
import { parseGeneralPrefs, type GeneralPrefsRefs, type GeneralPrefsTable } from './GeneralPrefs';
import prefsJson from '../../../resources/data/general-prefs.json';
import areaMapsJson from '../../../resources/data/life-area-maps.json';
import scenesJson from '../../../resources/data/life-scenes.json';

/** 允許出現在 likes／dislikes 的禮物標籤（與送禮系統一致）。 */
export const GIFT_TAG_IDS: readonly string[] = [
    'tag_weapon', 'tag_document', 'tag_meat', 'tag_wine', 'tag_tea', 'tag_book', 'tag_music', 'tag_horse',
    'tag_food', 'tag_cloth', 'tag_craft', 'tag_toy', 'tag_material', 'tag_boat',
    'tag_feather_fan', 'tag_gambling', 'tag_poetry',
];

function buildRefs(): GeneralPrefsRefs {
    const areas = (areaMapsJson as unknown as { areas: { scenes: { id: string }[] }[] }).areas;
    const sceneIds = new Set<string>([
        ...(scenesJson as unknown as { scenes: { id: string }[] }).scenes.map((s) => s.id),
        ...areas.flatMap((a) => a.scenes.map((s) => s.id)),
    ]);
    return { giftTags: new Set(GIFT_TAG_IDS), sceneIds };
}

/** 全表喜好（已驗證）；格式錯誤在載入時就丟錯。 */
export const LIFE_GENERAL_PREFS: GeneralPrefsTable = parseGeneralPrefs(prefsJson, buildRefs());
