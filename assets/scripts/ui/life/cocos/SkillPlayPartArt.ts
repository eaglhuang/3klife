// @spec-source → 生活技能專屬玩法：主物件／零件圖（Codex 單件圖）；PROG-2-12354
/**
 * SkillPlayPartArt — 依向量圖形 id 對應「單件插圖」。
 * 只換外觀：節點位置、點擊範圍、判定都不變；圖載入失敗就維持向量圖。
 * - replace：載入成功後隱藏向量圖
 * - under：圖放在下面，向量圖改畫 overlay（只留隨狀態變的火候／進度／目標線）
 * 圖放在 life/skill-art/parts/，.meta 為 texture 型，載入走 Texture2D → SpriteFrame；一律 ≤256px。
 */
import { Node, UITransform } from 'cc';
import type { PartTint, VectorShapeId } from '../../../core/life/skillplay/SkillPlayTypes';
import type { ShapeStyle } from './SkillPlayShapes';

const P = 'life/skill-art/play/';

export interface PartArtSpec {
    readonly path: (s: ShapeStyle) => string;
    readonly mode: 'replace' | 'under';
    /** under 模式時向量圖改畫這個 */
    readonly overlay?: VectorShapeId;
    /** 套用在哪：部件、操作鈕、兩者 */
    readonly target: 'part' | 'ctrl' | 'both';
    /** 圖中「判定中心」與直徑（圖片像素）：讓圖的靶心對到向量靶心；沒有就整張等比置中 */
    readonly focus?: readonly [number, number, number];
    /** 只取圖的一條（x, y, w, h，圖片像素，y 由上往下） */
    readonly crop?: readonly [number, number, number, number];
    /** 同一張圖重複幾份（麵條四條）；每份的版面由 copyBox 決定 */
    readonly copies?: number;
    readonly copyBox?: (i: number, s: ShapeStyle, w: number, h: number) => readonly [number, number, number, number];
    /** 隨狀態變形（旗子偏向等） */
    readonly update?: (nodes: readonly Node[], s: ShapeStyle, w: number, h: number) => void;
}

const FISH: Record<string, string> = { item0: 'fish_shadow_small', item1: 'fish_shadow_large', item2: 'fish_shadow_large' };

const HERB: Record<string, string> = { item0: 'licorice', item1: 'scutellaria', item2: 'ephedra', item3: 'aconite', item4: 'pinellia', gold: 'cinnamon' };

/** 繞框中心轉圖（節點錨點在左下角，位置要一起算） */
function spin(nodes: readonly Node[], deg: number, w: number, h: number): void {
    const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
    for (const n of nodes) {
        const size = n.getComponent(UITransform)!.contentSize, x = size.width / 2, y = size.height / 2;
        n.setRotationFromEuler(0, 0, deg);
        n.setPosition(w / 2 - (c * x - sn * y), h / 2 - (sn * x + c * y), 0);
    }
}

export const PART_ART: Partial<Record<VectorShapeId, PartArtSpec>> = {
    herb_icon: { path: (s) => `${P}herb_${HERB[s.tint] ?? 'licorice'}`, mode: 'replace', target: 'part' },
    rx_slip: { path: () => `${P}prescription_slip`, mode: 'replace', target: 'part' },
    steelyard_beam: { path: () => `${P}steelyard_beam`, mode: 'replace', target: 'part', update: (nodes, s, w, h) => spin(nodes, (s.value - 0.5) * 16, w, h) },
    steelyard_pan: { path: () => `${P}steelyard_pan`, mode: 'under', overlay: 'pan_heap', target: 'part' },
    steelyard_weight: { path: () => `${P}steelyard_weight`, mode: 'replace', target: 'part' },
    stool_top: { path: () => `${P}stool_top`, mode: 'replace', target: 'part' },
    bench_plan: { path: () => `${P}bench_plan`, mode: 'replace', target: 'part' },
    tenon_piece: {
        path: (s) => `${P}${s.value2 > 0.5 ? 'stretcher' : 'stool_leg_tenon'}`, mode: 'replace', target: 'part',
        update: (nodes, s, w, h) => spin(nodes, -90 * Math.round(s.value * 4), w, h),
    },
    bobber: { path: () => `${P}bobber`, mode: 'replace', target: 'part' },
    fish_shadow: { path: (s) => `${P}${FISH[s.tint] ?? 'fish_shadow_small'}`, mode: 'replace', target: 'part' },
    body_map: { path: () => `${P}body_map`, mode: 'replace', target: 'part' },
    needle: { path: () => `${P}needle`, mode: 'replace', target: 'part' },
    fan: { path: () => `${P}fan`, mode: 'replace', target: 'both' },
    archery_target: { path: () => `${P}archery_target`, mode: 'replace', target: 'part', focus: [127, 104, 118] },
    wind_flag: {
        path: () => `${P}wind_flag`, mode: 'replace', target: 'part',
        // 風越順旗越飄開，逆風收攏；強風（bad）偏紅
        update: (nodes, s) => { for (const n of nodes) n.setScale(0.45 + 0.55 * Math.max(0, Math.min(1, s.value)), 1, 1); },
    },
    wok: { path: () => `${P}wok`, mode: 'under', overlay: 'wok_heat', target: 'part' },
    lyric_card: { path: () => `${P}lyric_card`, mode: 'under', overlay: 'lyric_lines', target: 'part' },
    noodle_pull: {
        path: () => `${P}noodle`, mode: 'under', overlay: 'noodle_goal', target: 'part',
        crop: [18, 124, 220, 12], copies: 4,
        copyBox: (i, s, w, h) => {
            const len = 0.08 + 0.84 * Math.max(0.12, Math.max(0, Math.min(1, s.value)));
            return [w * 0.08, h * (0.2 + i * 0.2) - h * 0.05, w * (len - 0.08), h * 0.1];
        },
    },
};

/** 受狀態顏色影響：壞／灰色時把圖壓暗或偏紅（熟度、冷卻用既有 tint 表達） */
export function partArtColor(tint: PartTint): readonly [number, number, number] {
    if (tint === 'gray') return [140, 140, 140];
    if (tint === 'bad') return [235, 150, 140];
    if (tint === 'hot') return [255, 200, 170];
    return [255, 255, 255];
}
