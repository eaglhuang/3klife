/**
 * WorldMapQFaces — 大地圖行軍與交戰用的君主 Q 頭素材。
 *
 * master 目前只有兩顆君主 Q 頭（assets/resources/sprites/generals/qhead/）：
 *   cao_cao_qhead（曹操）、liu_bei_qhead（劉備）。
 * 其他君主還沒有 Q 頭素材，先用這兩顆代替（STAND_IN_FACE_IDS）；等 Codex 補檔後，
 * 在 RULER_FACE 表加一行即可，不必改播放器。
 * Q 頭 png 的 meta 是 texture 型（沒有 spriteFrame 子資源），載成 ImageAsset 自己包 SpriteFrame；載入完成前回傳 null，播放器退回彩色方塊頭。
 */
import { ImageAsset, SpriteFrame, Texture2D, resources } from 'cc';
import { QHEAD_DIR } from '../../../core/systems/AvatarTalkHead';

/** 代替用的兩顆（順序固定：0＝曹操、1＝劉備）。 */
export const STAND_IN_FACE_IDS = ['cao_cao', 'liu_bei'] as const;

/** 君主／勢力 id → 用哪一顆（真有素材的才列；其他走雜湊代替）。 */
const RULER_FACE: Readonly<Record<string, number>> = {
    cao_cao: 0,
    wei: 0,
    liu_bei: 1,
    shu: 1,
};

function hashIndex(key: string): number {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return h % STAND_IN_FACE_IDS.length;
}

/** 君主 id（或沒有 id 時的旗色）→ 面孔索引。 */
export function faceIndexFor(key: string): number {
    const hit = RULER_FACE[key];
    return hit !== undefined ? hit : hashIndex(key);
}

export class WorldMapFaces {
    private readonly _frames: (SpriteFrame | null)[] = STAND_IN_FACE_IDS.map(() => null);
    private _requested = false;

    /** 第一次呼叫才載入（兩張小圖）。 */
    public ensureLoaded(): void {
        if (this._requested) return;
        this._requested = true;
        STAND_IN_FACE_IDS.forEach((id, i) => {
            resources.load(`${QHEAD_DIR}/${id}_qhead`, ImageAsset, (err, img) => {
                if (err || !img) return;
                const tex = new Texture2D();
                tex.image = img;
                const sf = new SpriteFrame();
                sf.texture = tex;
                this._frames[i] = sf;
            });
        });
    }

    public frame(index: number): SpriteFrame | null {
        return this._frames[index % this._frames.length] ?? null;
    }
}
