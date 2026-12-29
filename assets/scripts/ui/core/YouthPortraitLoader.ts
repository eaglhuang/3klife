// @spec-source → issue 5478（開場六位少年不可用成年立繪）；純規則與測試在 core/systems/YouthPortraitArt.ts
/**
 * YouthPortraitLoader — 開場少年畫面的取圖（cc 端）。
 * 規則：Q 版（qhead／chibi 裁臉）→ null（呼叫端畫寫名字的暫代像，見 YouthStandIn）。絕不回成年立繪／頭像。
 * 資源經 GeneralArt（借：loadExactArt；還：GeneralArt.release）；借出的圖用 release() 還。
 */
import { Rect, Size, SpriteFrame } from 'cc';
import { isFirstYearReworkOn } from '../../core/systems/FirstYearFlow';
import { borrowYouthArt, isYouthId, youthFaceCrop, type YouthArtSource } from '../../core/systems/YouthPortraitArt';
import { borrowGeneralPortrait, type BorrowedPortrait } from './GeneralAvatarLoader';
import { GeneralArt, loadExactArt } from './GeneralArt';

const _faces = new WeakMap<SpriteFrame, SpriteFrame>();

/** chibi 裁臉：另做一張 SpriteFrame 共用同一張貼圖（與原圖同一份，借用者要借著原圖） */
function cropFace(frame: SpriteFrame, path: string): SpriteFrame {
    const cached = _faces.get(frame);
    if (cached) return cached;
    const whole = frame.rect;
    const crop = whole ? youthFaceCrop(path, whole.width, whole.height) : null;
    if (!crop) return frame;
    const face = new SpriteFrame();
    face.packable = false;
    face.texture = frame.texture;
    face.rect = new Rect(whole.x + crop.x, whole.y + crop.y, crop.size, crop.size);
    face.originalSize = new Size(crop.size, crop.size);
    _faces.set(frame, face);
    return face;
}

/** 少年圖一律經 GeneralArt（只借指定種類；缺圖回 null，不退成年立繪或剪影） */
const source: YouthArtSource<SpriteFrame> = {
    load: async (id, kind) => {
        const hit = await loadExactArt(id, kind);
        return hit?.frame && hit.path ? { frame: hit.frame, path: hit.path } : null;
    },
    release: (loaded) => GeneralArt.release({ frame: loaded.frame, isPlaceholder: false, path: loaded.path }),
    face: cropFace,
};

/** 這位是不是開場少年（改造開關開著 ∧ 六少年名單）。只有這種情境才換圖。 */
export function isOpeningYouth(id: string): boolean {
    return isFirstYearReworkOn() && isYouthId(id);
}

/** 少年的 Q 版頭像（或裁臉）；沒有回 null（呼叫端改畫寫名字的暫代像）。不回成年圖。 */
export async function borrowYouthOpeningPortrait(id: string): Promise<BorrowedPortrait | null> {
    const art = await borrowYouthArt(id, source);
    return art ? { frame: art.frame, release: art.release } : null;
}

/** 亮相頁（PortraitBorrows）用：開場少年走少年圖，其餘照原本的立繪。 */
export function borrowShowcasePortrait(id: string): Promise<BorrowedPortrait | null> {
    return isOpeningYouth(id) ? borrowYouthOpeningPortrait(id) : borrowGeneralPortrait(id);
}
