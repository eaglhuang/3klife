// @spec-source → 武將詳情皮膚約 12MB 常駐：關頁後歸還（資源盤點第二版）
/**
 * DetailSkinArt — 詳情頁皮膚貼圖的借與還（走資源範圍）。
 * 只還本頁專用資料夾（ui/general-detail-sapphire）；
 * 和別處共用、別人可能沒記引用的圖（ui/premium、屬性圖示）照舊留著。
 * 關頁後等一下才還：馬上再開不重載、不閃；換場景（節點銷毀）當場還。
 */
import { SpriteFrame, Texture2D } from 'cc';
import type { ResourceScope } from '../../core/systems/ResourceScope';

export const DETAIL_SKIN_KEEP_MS = 20000;
const OWN_DIR = 'ui/general-detail-sapphire/';

export interface DetailSkinImage { readonly path: string; readonly left?: number; readonly right?: number; readonly top?: number; readonly bottom?: number }

export class DetailSkinArt {
    private readonly _held = new Map<string, SpriteFrame>();
    private readonly _pending = new Set<string>();
    private _timer: ReturnType<typeof setTimeout> | null = null;
    /** 本頁專用圖掛在 _own，歸還＝整個關掉；共用圖掛在 _shared，不還 */
    private _own: ResourceScope | null = null;
    private _shared: ResourceScope | null = null;

    constructor(
        private readonly _scope: (name: string) => ResourceScope,
        private readonly _images: readonly DetailSkinImage[],
        private readonly _alive: () => boolean,
        private readonly _loaded: () => void,
        /** 還圖前：把畫面上還指著這些 frame 的地方拿掉 */
        private readonly _detach: (frames: ReadonlySet<SpriteFrame>) => void,
    ) {}

    get(path: string): SpriteFrame | undefined {
        return this._held.get(path);
    }

    /** 開頁：取消待還，缺的補載 */
    ensure(): void {
        this._cancel();
        for (const image of this._images) this._load(image);
    }

    /** 關頁：過一陣子沒再開才還 */
    releaseLater(): void {
        this._cancel();
        this._timer = setTimeout(() => this.release(), DETAIL_SKIN_KEEP_MS);
    }

    release(): void {
        this._cancel();
        const gone = Array.from(this._held).filter(([path]) => path.startsWith(OWN_DIR));
        if (gone.length) this._detach(new Set(gone.map(([, frame]) => frame)));
        for (const [path, frame] of gone) {
            this._held.delete(path);
            frame.destroy();
        }
        for (const path of Array.from(this._pending)) if (path.startsWith(OWN_DIR)) this._pending.delete(path);
        // 還沒載完的那幾份，範圍關掉後載到會自己歸還
        this._own?.dispose();
        this._own = null;
    }

    private _cancel(): void {
        if (this._timer !== null) clearTimeout(this._timer);
        this._timer = null;
    }

    private _load(image: DetailSkinImage): void {
        const path = image.path;
        if (this._held.has(path) || this._pending.has(path)) return;
        this._pending.add(path);
        const scope = path.startsWith(OWN_DIR)
            ? this._own ??= this._scope('GeneralDetail')
            : this._shared ??= this._scope('GeneralDetailShared');
        scope.load<Texture2D>(path.replace(/\/texture$/, ''), 'texture').then((lease) => {
            // 範圍關掉後才回來的是 null（已代為歸還）
            if (!lease || scope.disposed) return;
            this._pending.delete(path);
            if (!this._alive()) return;
            const frame = new SpriteFrame();
            // 進了動態合圖會佔著合圖空間、還掉也收不回
            frame.packable = false;
            frame.texture = lease.asset;
            if (image.left !== undefined) {
                frame.insetLeft = image.left;
                frame.insetRight = image.right!;
                frame.insetTop = image.top!;
                frame.insetBottom = image.bottom!;
            }
            this._held.set(path, frame);
            this._loaded();
        }, () => {
            if (!scope.disposed) this._pending.delete(path);
        });
    }
}
