/**
 * WorldMapQFaces — 大地圖行軍與交戰用的君主 Q 頭素材（按需載入）。
 *
 * - 君主 id／勢力 id／旗色 → 面孔 id（faceIdFor）；表內沒有的鍵走雜湊代替（只用有素材的曹操、劉備）。
 * - 素材放 assets/resources/sprites/generals/qhead/<id>_qhead.png（512 圖約 0.25～0.5 MB 檔、解碼後 1 MB 顯存）。
 *   十四位君主不一次全載：只預載兩顆代替臉，其他在該君主第一次出場（或排進佇列）時才載，
 *   且同時最多留 MAX_LORD_CACHE（8，約 8 MB 顯存，等於 4 組同時演出各兩位君主）顆，超過就釋放最久沒用的（LRU）。
 * - 素材尚未存在或載入失敗的君主，退回代替臉；載入中先回 null（播放器退回彩色方塊頭）。
 * - Q 頭 png 的 meta 是 texture 型（沒有 spriteFrame 子資源），載成 ImageAsset 自己包 SpriteFrame。
 */
import { ImageAsset, SpriteFrame, Texture2D, resources } from 'cc';
import { QHEAD_DIR } from '../../../core/systems/AvatarTalkHead';

/** 代替用的兩顆（一直常駐，順序固定：0＝曹操、1＝劉備）。 */
export const STAND_IN_FACE_IDS = ['cao_cao', 'liu_bei'] as const;

/** 十二位其他君主的素材 id（檔名 <id>_qhead）。 */
export const LORD_FACE_IDS = [
    'sun_quan', 'yuan_shao', 'liu_zhang', 'ma_teng', 'lu_bu', 'meng_huo',
    'dong_zhuo', 'sun_jian', 'liu_biao', 'gong_sun_zan', 'tao_qian', 'kong_rong',
] as const;

/** 同時留在記憶體的君主臉（不含兩顆常駐代替臉）。 */
export const MAX_LORD_CACHE = 8;

/**
 * 最近這麼久（毫秒）內被取用過的君主臉視為「還掛在畫面上」，淘汰時不銷毀。
 * 呼叫端取臉後會把圖掛在 Sprite 上直到該段演出結束，引擎沒有可查的使用計數，所以用最近取用時間保護。
 * 保護中的臉會讓快取暫時超過 MAX_LORD_CACHE，過了保護期的下一次載入再補清。
 */
export const FACE_IN_USE_MS = 30000;

/** 君主 id／勢力 id（nation-ruler-map.json、NATION_DEFS）→ 面孔 id。 */
const RULER_FACE_ID: Readonly<Record<string, string>> = {
    cao_cao: 'cao_cao', wei: 'cao_cao',
    liu_bei: 'liu_bei', shu: 'liu_bei',
    sun_quan: 'sun_quan', wu: 'sun_quan',
    yuan_shao: 'yuan_shao', yuan: 'yuan_shao',
    liu_zhang: 'liu_zhang', liuzhang: 'liu_zhang',
    ma_teng: 'ma_teng', mateng: 'ma_teng',
    lu_bu: 'lu_bu', lvbu: 'lu_bu',
    meng_huo: 'meng_huo', nanman: 'meng_huo',
    dong_zhuo: 'dong_zhuo', dongzhuo: 'dong_zhuo',
    sun_jian: 'sun_jian', sunjian: 'sun_jian',
    liu_biao: 'liu_biao', liubiao: 'liu_biao',
    gong_sun_zan: 'gong_sun_zan', gongsun_zan: 'gong_sun_zan', gongsunzan: 'gong_sun_zan',
    tao_qian: 'tao_qian', taoqian: 'tao_qian',
    kong_rong: 'kong_rong', kongrong: 'kong_rong',
};

function hashIndex(key: string): number {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return h % STAND_IN_FACE_IDS.length;
}

/** 君主 id／勢力 id／沒有 id 時的旗色 → 面孔 id。 */
export function faceIdFor(key: string): string {
    return RULER_FACE_ID[key] ?? STAND_IN_FACE_IDS[hashIndex(key)];
}

/** 兩顆代替臉互換（同一場兩邊撞臉時，B 方換另一顆）。 */
export function otherStandIn(id: string): string {
    return id === STAND_IN_FACE_IDS[0] ? STAND_IN_FACE_IDS[1] : STAND_IN_FACE_IDS[0];
}

type FaceState = 'pending' | 'ready' | 'failed';

interface FaceSlot {
    state: FaceState;
    frame: SpriteFrame | null;
    tex: Texture2D | null;
    img: ImageAsset | null;
    lastUse: number;
    /** 最近一次被 frameFor 取用的時間（毫秒） */
    usedAt: number;
}

export class WorldMapFaces {
    private readonly _slots = new Map<string, FaceSlot>();
    private _tick = 0;
    private _requested = false;

    protected _now(): number { return Date.now(); }

    /** 載入一張臉的 ImageAsset（測試可覆寫） */
    protected _loadImage(id: string, cb: (err: unknown, img: ImageAsset | null) => void): void {
        resources.load(`${QHEAD_DIR}/${id}_qhead`, ImageAsset, cb);
    }

    protected _releaseImage(id: string): void {
        resources.release(`${QHEAD_DIR}/${id}_qhead`, ImageAsset);
    }

    /** 第一次呼叫才載入兩顆代替臉（兩張小圖，常駐）。 */
    public ensureLoaded(): void {
        if (this._requested) return;
        this._requested = true;
        for (const id of STAND_IN_FACE_IDS) this._load(id);
    }

    /** 事件排進佇列時先開始載入（還沒載過才載），第一幀就有臉。 */
    public prefetch(keys: readonly (string | undefined)[]): void {
        for (const k of keys) {
            if (k) this._load(faceIdFor(k));
        }
    }

    /**
     * 取面孔：已載入回圖；載入中回 null；沒有素材（載入失敗）退回代替臉。
     * @param flip 撞臉時換成另一顆代替臉
     */
    public frameFor(key: string, flip = false): SpriteFrame | null {
        this.ensureLoaded();
        let id = faceIdFor(key);
        if (flip) id = otherStandIn(id);
        const slot = this._load(id);
        slot.lastUse = ++this._tick;
        slot.usedAt = this._now();
        if (slot.state === 'ready') return slot.frame;
        if (slot.state === 'failed') {
            const sid = STAND_IN_FACE_IDS[hashIndex(id)];
            const s = this._slots.get(sid);
            if (s) s.usedAt = this._now();
            return s?.state === 'ready' ? s.frame : null;
        }
        return null;
    }

    private _load(id: string): FaceSlot {
        const hit = this._slots.get(id);
        if (hit) return hit;
        const slot: FaceSlot = { state: 'pending', frame: null, tex: null, img: null, lastUse: ++this._tick, usedAt: this._now() };
        this._slots.set(id, slot);
        this._evict(id);
        this._loadImage(id, (err, img) => {
            // 期間被釋放掉的槽不再接收
            if (this._slots.get(id) !== slot) {
                if (img) this._releaseImage(id);
                return;
            }
            if (err || !img) {
                slot.state = 'failed';
                return;
            }
            const tex = new Texture2D();
            tex.image = img;
            const sf = new SpriteFrame();
            sf.texture = tex;
            slot.img = img;
            slot.tex = tex;
            slot.frame = sf;
            slot.state = 'ready';
        });
        return slot;
    }

    /**
     * 君主臉超過上限就釋放最久沒用的（代替臉與剛要載的不動）。
     * 最近 FACE_IN_USE_MS 內取用過的不銷毀（可能還掛在畫面上），所以同時在畫面的君主多於上限時快取會暫時超量。
     */
    private _evict(keepId: string): void {
        const lords: [string, FaceSlot][] = [];
        this._slots.forEach((slot, id) => {
            if (id !== keepId && !(STAND_IN_FACE_IDS as readonly string[]).includes(id)) lords.push([id, slot]);
        });
        const loaded = lords.length;
        if (loaded < MAX_LORD_CACHE) return;
        const now = this._now();
        lords.sort((a, b) => a[1].lastUse - b[1].lastUse);
        let toFree = loaded - MAX_LORD_CACHE + 1;
        for (const [id, s] of lords) {
            if (toFree <= 0) break;
            if (now - s.usedAt < FACE_IN_USE_MS) continue;
            toFree--;
            this._slots.delete(id);
            s.frame?.destroy();
            s.tex?.destroy();
            if (s.img) this._releaseImage(id);
        }
    }

    /** 面板銷毀時釋放全部。 */
    public dispose(): void {
        this._slots.forEach((s, id) => {
            s.frame?.destroy();
            s.tex?.destroy();
            if (s.img) this._releaseImage(id);
        });
        this._slots.clear();
        this._requested = false;
    }
}
