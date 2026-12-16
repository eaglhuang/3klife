// @spec-source → 生活技能專屬玩法企劃表（docs/遊戲規格文件/系統規格書/生活技能專屬玩法企劃表.md）；PROG-2-12013
/**
 * SkillPlayTypes.ts — 生活技能「每項一套專屬玩法」的框架型別（純邏輯，不依賴 cc）
 *
 * 一項技能的玩法 = 一份 SkillPlayDef（說明、圖案元件表、操作鈕）+ 一個 SkillPlayInstance（一局的狀態機）。
 * 登錄表（SkillPlayRegistry）以 skillId 對應；沒有登錄的技能沿用舊的 8 種共用機制（life-skill-practice-mini）。
 *
 * 圖案元件表（ArtPart）：每個玩法的背景、操作物件、目標物、回饋特效各用什麼圖案、放在畫面哪裡。
 * 圖案優先用專案現有圖（sprite），沒有圖就用 shape 指定的向量形狀（Graphics 畫，不是純色塊）；
 * 確實缺圖的在 missingArt 寫明要請美術畫什麼，彙整進缺圖清單。
 */
import type { PracticeGameId, PracticeOutcome } from '../LifeSkillPracticeEngine';

/** 圖案在畫面上的角色：背景、操作物件、目標物、回饋特效 */
import type { DragInput } from './SkillPlayDrag';

export type ArtSlot = 'background' | 'tool' | 'target' | 'feedback';

/** 向量圖形庫（由 ui/life/cocos/SkillPlayShapes.ts 以 Graphics 繪製） */
export type VectorShapeId =
    | 'noodle_pull' | 'puppet_cue' | 'wok_heat' | 'lyric_lines' | 'noodle_goal'
    | 'drag_area' | 'rx_slip' | 'herb_icon' | 'steelyard_beam' | 'steelyard_pan' | 'steelyard_weight'
    | 'stool_top' | 'mortise' | 'tenon_piece' | 'knock_meter'
    | 'bench_plan' | 'pan_heap' | 'pulp_patch' | 'even_meter'
    | 'tea_table' | 'teapot' | 'tea_leaf' | 'thermo' | 'thermo_band' | 'tea_cup' | 'steam'
    | 'smithy_wall' | 'anvil' | 'iron_bar' | 'hammer' | 'furnace' | 'spark' | 'heat_gauge'
    | 'pond' | 'bobber' | 'fish_shadow' | 'ripple' | 'catch_gauge' | 'lane'
    | 'range_field' | 'archery_target' | 'crosshair' | 'wind_flag' | 'arrow_mark' | 'breath_gauge'
    | 'chess_board' | 'chess_stone' | 'chess_cell' | 'move_glow'
    | 'kitchen_wall' | 'wok' | 'flame' | 'ingredient' | 'recipe_ticket' | 'burn_gauge' | 'fan'
    | 'button'
    | 'craft_wall' | 'loom' | 'shuttle' | 'cloth_strip' | 'pattern_card'
    | 'saw' | 'ink_line' | 'knot' | 'wood_chip' | 'carving_block' | 'outline' | 'chisel'
    | 'dye_vat' | 'bamboo_pole' | 'sample_cloth'
    | 'pottery_wheel' | 'clay_vase' | 'mud_splash'
    | 'rope_strand' | 'rope_ring' | 'hemp_fiber'
    | 'jade_block' | 'jade_speck'
    | 'paper_screen' | 'pulp_vat' | 'water_drop' | 'paper_sheet'
    | 'steamer' | 'dough' | 'hand' | 'mold' | 'press_plate' | 'drop' | 'jar' | 'bubble' | 'salt_spoon'
    | 'noodle' | 'beat_bar' | 'flour' | 'spatula' | 'medicine_pot'
    | 'horse' | 'brush' | 'sweat'
    | 'seedling' | 'paddy_cell'
    | 'prey' | 'grass_tuft' | 'footprint' | 'bow' | 'leaf'
    | 'log' | 'axe' | 'chip'
    | 'smoker' | 'hive' | 'honey_drip' | 'honeycomb'
    | 'basket'
    | 'star_point' | 'constellation_line' | 'cloud' | 'star_chart'
    | 'boat' | 'dock' | 'whirlpool' | 'pole' | 'splash'
    | 'word_tile' | 'rhyme_card' | 'paper_poem' | 'ink_dot'
    | 'turtle_shell' | 'lot_tube' | 'oracle_card' | 'gold_glow'
 | 'script_sheet' | 'ink_pot' | 'stroke_guide' | 'ink_bloom' | 'ink_gauge'
    | 'lantern' | 'mountain' | 'water_wave' | 'tree_mark'
    | 'seal_stone' | 'seal_cell' | 'stone_dust'
    | 'wood_block' | 'fan_open' | 'scroll_hook' | 'crowd' | 'mood_meter' | 'clap_burst'
    // 第 5 組（醫術與買賣）：圖形實作在 ui/life/cocos/SkillPlayShapesGroup5.ts
    | 'herb_wall' | 'drawer' | 'sick_tag' | 'powder'
    | 'clinic_wall' | 'body_map' | 'acu_point' | 'needle'
    | 'bone' | 'bone_target' | 'palm'
    | 'beat_track' | 'beat_marker' | 'warm_glow' | 'lung'
    | 'massage_back' | 'sore_spot'
    | 'goods_basket' | 'goods' | 'coin_stack' | 'stall_table' | 'street_wall'
    | 'customer' | 'shout_bubble'
    | 'relic' | 'magnifier' | 'seal_mark'
    // 武藝與樂舞（第 6 組）
    | 'scarecrow' | 'thrust_flash' | 'spear' | 'wrestle_ring' | 'wrestler' | 'dust_puff' | 'action_cue'
    | 'staff_rod' | 'attack_cue' | 'dagger' | 'moving_board' | 'blade_trail'
    | 'sword_blade' | 'dir_cue' | 'beat_line' | 'sword_glow'
    | 'flute_pipe' | 'pitch_bar' | 'music_sheet' | 'music_note'
    | 'drum' | 'drumstick' | 'shockwave'
    | 'voice_wave' | 'song_curve' | 'lyric_card' | 'crack_burst'
    | 'puppet' | 'string_line';

export type ArtSource = 'existing' | 'vector';

/**
 * 一個圖案元件。fx/fy/fw/fh 是它在「玩法區」內的矩形（0～1 比例，原點左下）。
 * logic 透過 id 回報位移（dx/dy，單位同樣是玩法區比例）、數值、色調與顯隱。
 */
export interface ArtPart {
    readonly id: string;
    readonly slot: ArtSlot;
    readonly shape: VectorShapeId;
    /** 有現有圖時填 resources 路徑（無副檔名）；沒有就只畫 shape */
    /** 背景插圖路徑；省略＝不放背景（插圖與玩法物件是同一樣東西、疊起來會變兩個時用） */
    readonly sprite?: string;
    /** 主物件插圖（life/skill-art/play/…，不含副檔名）：載入成功就蓋在向量圖上並隱藏向量；載入失敗保留向量。判定範圍不變 */
    readonly partSprite?: string;
    readonly source: ArtSource;
    readonly fx: number;
    readonly fy: number;
    readonly fw: number;
    readonly fh: number;
    /** 要請美術補的正式圖（有值＝缺圖，會列進缺圖清單） */
    readonly missingArt?: string;
    /** 圖案上方的短字說明（翻譯鍵）：讓玩家知道這條／這塊是什麼 */
    readonly labelKey?: string;
}

/** 玩家操作鈕：tap＝點一下，hold＝按住（按下 down=true、放開 down=false），drag＝拖曳（走 drag()，不走 press） */
export interface PlayControl {
    readonly id: string;
    readonly labelKey: string;
    readonly kind: 'tap' | 'hold' | 'drag';
    readonly shape: VectorShapeId;
    readonly fx: number;
    readonly fy: number;
    readonly fw: number;
    readonly fh: number;
    /** 控制鈕上的圖案色調 */
    readonly tint?: PartTint;
}

export type PartTint = 'none' | 'gray' | 'good' | 'ok' | 'bad' | 'hot' | 'cold' | 'black' | 'white' | 'green' | 'oolong' | 'black_tea' | 'gold' | 'item0' | 'item1' | 'item2' | 'item3' | 'item4';

/** 畫面上某個圖案這一幀的狀態 */
export interface PartState {
    readonly id: string;
    readonly dx?: number;
    readonly dy?: number;
    /** 0～1：量條填充、溫度、旋轉角等（由 shape 決定意義） */
    readonly value?: number;
    /** 第二個數值（例如水溫帶的上緣；value 為下緣） */
    readonly value2?: number;
    readonly tint?: PartTint;
    /** 圖案上的字（字塊、卦牌…）；不經 i18n 的遊戲內容字，如詩句字、吉凶 */
    readonly text?: string;
    /** false＝隱藏（預設顯示） */
    readonly visible?: boolean;
}

export interface PlayView {
    readonly parts: readonly PartState[];
    /** 狀態列字串鍵與參數（i18n） */
    readonly statusKey: string;
    readonly statusArgs: readonly string[];
    /** 開局抽到的隨機變化（肉鴿式），給畫面顯示一行說明；沒有就空字串 */
    readonly twistKey: string;
    readonly twistArgs: readonly string[];
    /** 共用進度條（0～1）：有值才在狀態列右端畫一條；沒有就不畫 */
    readonly progress?: number;
}

export interface PlayResult {
    readonly outcome: PracticeOutcome;
    /** 0～1，換算額外經驗 */
    readonly bonusRatio: number;
    /** 結束原因（給台詞與結算說明）：clear／timeout／burn／crack／escape／lose／draw 等 */
    readonly endedBy: string;
}

/** 一局玩法：純邏輯狀態機，時間由 tick 推進，亂數由建立時注入（同種子可重現） */
export interface SkillPlayInstance {
    tick(dtSec: number): void;
    press(controlId: string, down: boolean): void;
    /** kind='drag' 的控制區才會呼叫 */
    drag?(controlId: string, input: DragInput): void;
    view(): PlayView;
    finished(): boolean;
    /** 尚未結束回傳 null */
    result(): PlayResult | null;
}

export interface SkillPlayDef {
    readonly skillId: string;
    /** 玩法名稱／操作說明／成敗說明的 i18n 鍵 */
    readonly nameKey: string;
    readonly hintKey: string;
    /** 核心操作文字（企劃表同款，供測試比對不重複） */
    readonly coreOp: string;
    /** 專屬變化（隨機、特殊規則） */
    readonly twist: string;
    /** 結算經驗沿用哪一項舊機制的 baseExp／maxBonusExp */
    readonly expGame: PracticeGameId;
    readonly durationSec: number;
    readonly art: readonly ArtPart[];
    readonly controls: readonly PlayControl[];
}

export interface SkillPlayEntry {
    readonly def: SkillPlayDef;
    create(rng: () => number): SkillPlayInstance;
}

/** 數值夾限 */
export function clamp(v: number, lo: number, hi: number): number {
    return v < lo ? lo : v > hi ? hi : v;
}
