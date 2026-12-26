// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；橫拿寶頁換材質（PROG-2-12783）
/**
 * GearPageDs3Art — 橫拿「寶」頁哪個節點用哪張材質：寶藍琉璃、金鈦、白大理石、胡桃木。純資料，不依賴 cc。
 *
 * Unity 對照：一份 ScriptableObject 換皮表，名稱對 Prefab 的 child。
 */
import { LOCKED_GEAR_NAME } from '../components/character-ds3/EquipBindPathPolicy';

/** 貼圖與 9-slice 邊距（像素） */
export interface GearPageArt { path: string; x: number; y: number }
const art = (path: string, x: number, y = x): GearPageArt => ({ path: `ui/${path}/texture`, x, y });

export const GEAR_PAGE_ART = {
    pageBg: art('general-detail-sapphire/bg', 0),
    pageEdge: art('general-detail-sapphire/edge_titan', 24),
    sapphire: art('premium/btn_sub_n', 40),
    sapphireOff: art('premium/btn_sub_d', 40),
    gold: art('premium/btn_main_n', 48),
    goldSquare: art('premium/sq_main_n', 34),
    goldRound: art('premium/seal_round', 0),
    marble: art('premium/plaque_marble', 30),
    walnut: art('premium/pill_walnut', 30),
    /** 區塊標題條很矮，上下邊距縮小才不會壓扁 */
    walnutBar: art('premium/pill_walnut', 30, 13),
} as const;

export const GEAR_PAGE_INK = { dark: '#4a2a06', light: '#fdf6e0', sub: '#cfe0ff' } as const;

export interface GearPageSurface {
    node: string;
    art: keyof typeof GEAR_PAGE_ART;
    /** 節點底下所有文字改成的顏色 */
    ink?: keyof typeof GEAR_PAGE_INK;
}

const PREFIX = 'CharacterDs3TabEquip_';
const SLOTS = ['WEAPON', 'ARMOR', 'ACCESSORY', 'MOUNT', 'TOME', 'TREASURE'] as const;
/** 右側分頁鈕：_8 是寶（目前頁，金），其餘寶藍 */
const RAIL = [4, 5, 6, 7, 8, 9] as const;

/** 整頁要換的表面；lockedSlots 是名字寫著「未解鎖」的格子 */
export function gearPageSurfaces(lockedSlots: ReadonlySet<string> = new Set()): GearPageSurface[] {
    return [
        ...[2, 5, 10].map((n): GearPageSurface => ({ node: `${PREFIX}div_${n}`, art: 'walnutBar', ink: 'light' })),
        ...SLOTS.map((slot): GearPageSurface => ({ node: `EquipCard_${slot}`, art: lockedSlots.has(slot) ? 'sapphireOff' : 'sapphire', ink: 'light' })),
        { node: `${PREFIX}div_7`, art: 'marble', ink: 'dark' },
        { node: 'EquipHeirloom_glyph', art: 'goldSquare', ink: 'dark' },
        { node: `${PREFIX}div_13`, art: 'walnut', ink: 'light' },
        ...RAIL.map((n): GearPageSurface => ({ node: `CharacterDs3Main_button_${n}`, art: n === 8 ? 'gold' : 'sapphire', ink: n === 8 ? 'dark' : 'light' })),
        ...[1, 2, 3].map((n): GearPageSurface => ({ node: `CharacterDs3Main_button_${n}`, art: 'goldRound', ink: 'dark' })),
    ];
}

export function lockedGearSlots(nameOf: (slot: string) => string): Set<string> {
    return new Set(SLOTS.filter((slot) => nameOf(slot) === LOCKED_GEAR_NAME));
}

/** 只有橫拿停在寶頁才換；直拿由直屏畫面自己換格子皮 */
export function wantsGearPageSkin(tab: string, width: number, height: number): boolean {
    return tab === 'Equip' && width >= height;
}
