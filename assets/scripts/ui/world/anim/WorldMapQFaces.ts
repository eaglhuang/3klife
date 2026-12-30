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

/** 面孔 id → 姓氏（臉還沒載好時圓徽章上的字）。 */
const FACE_SURNAME: Readonly<Record<string, string>> = {
    cao_cao: '曹', liu_bei: '劉', sun_quan: '孫', yuan_shao: '袁', liu_zhang: '劉', ma_teng: '馬',
    lu_bu: '呂', meng_huo: '孟', dong_zhuo: '董', sun_jian: '孫', liu_biao: '劉', gong_sun_zan: '公',
    tao_qian: '陶', kong_rong: '孔',
};

/** 君主 id／勢力 id → 姓氏；查不到回空字串（徽章只剩旗色圓）。 */
export function surnameFor(key: string): string {
    return RULER_FACE_ID[key] ? FACE_SURNAME[RULER_FACE_ID[key]] ?? '' : '';
}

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
    /** 目前把這張臉掛在畫面上的使用者（頭像視圖等）；有人用就不銷毀 */
    holders: Set<object>;
}

export class WorldMapFaces {
    private readonly _slots = new Map<string, FaceSlot>();
    private _tick = 0;
    private _requested = false;

    /**
     * 載入一張臉的 ImageAsset（測試可覆寫）；交出前先 addRef，之後由 _releaseImage 歸還。
     * 同一張 ImageAsset 會被別人一起用（SeasonShowLayer 與 WorldMapAnimLayer 各有一份本快取，大廳／大街也用同圖的 Texture2D），
     * 所以只能用引用計數歸還。不可用 resources.release：它不看引用計數直接銷毀，別人手上的 Texture2D 還指著被清空的圖，
     * Sprite 打進動態圖集時每一幀都會丟「Cannot read properties of null (reading 'width')」。
     */
    protected _loadImage(id: string, cb: (err: unknown, img: ImageAsset | null) => void): void {
        resources.load(`${QHEAD_DIR}/${id}_qhead`, ImageAsset, (err, img) => {
            if (!err && img) img.addRef();
            cb(err, img ?? null);
        });
    }

    /** 歸還一次引用；沒有別人在用時引擎才會卸載。 */
    protected _releaseImage(_id: string, img: ImageAsset): void {
        img.decRef();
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
     * @param owner 把圖掛上畫面的使用者（頭像視圖）；傳了就登記，直到 releaseOwner(owner) 為止這張圖不會被淘汰銷毀
     */
    public frameFor(key: string, flip = false, owner?: object): SpriteFrame | null {
        this.ensureLoaded();
        let id = faceIdFor(key);
        if (flip) id = otherStandIn(id);
        const slot = this._load(id);
        slot.lastUse = ++this._tick;
        if (owner) this.releaseOwner(owner);
        if (slot.state === 'ready') {
            if (owner) slot.holders.add(owner);
            return slot.frame;
        }
        if (slot.state === 'failed') {
            const sid = STAND_IN_FACE_IDS[hashIndex(id)];
            const s = this._slots.get(sid);
            if (s?.state === 'ready') {
                if (owner) s.holders.add(owner);
                return s.frame;
            }
            return null;
        }
        return null;
    }

    /** 這張臉已有結果（載好或載失敗）；載入中回 false。給演出前「等臉」用。 */
    public settled(key: string): boolean {
        this.ensureLoaded();
        const slot = this._load(faceIdFor(key));
        return slot.state !== 'pending';
    }

    /** 使用者不再顯示任何臉（頭像還回池、節點銷毀、換成別張前）時歸還；沒登記過安全。 */
    public releaseOwner(owner: object): void {
        this._slots.forEach((s) => { s.holders.delete(owner); });
    }

    private _load(id: string): FaceSlot {
        const hit = this._slots.get(id);
        if (hit) return hit;
        const slot: FaceSlot = { state: 'pending', frame: null, tex: null, img: null, lastUse: ++this._tick, holders: new Set() };
        this._slots.set(id, slot);
        this._evict(id);
        this._loadImage(id, (err, img) => {
            // 期間被釋放掉的槽不再接收
            if (this._slots.get(id) !== slot) {
                if (img) this._releaseImage(id, img);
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
     * 還有使用者登記著（holders 非空）的不銷毀，所以同時在畫面的君主多於上限時快取會暫時超量，全部歸還後的下一次載入補清回上限。
     */
    private _evict(keepId: string): void {
        const lords: [string, FaceSlot][] = [];
        this._slots.forEach((slot, id) => {
            if (id !== keepId && !(STAND_IN_FACE_IDS as readonly string[]).includes(id)) lords.push([id, slot]);
        });
        const loaded = lords.length;
        if (loaded < MAX_LORD_CACHE) return;
        lords.sort((a, b) => a[1].lastUse - b[1].lastUse);
        let toFree = loaded - MAX_LORD_CACHE + 1;
        for (const [id, s] of lords) {
            if (toFree <= 0) break;
            // 載入中的沒有東西可釋放；淘汰了又會被 settled() 每幀重新要求載入，互相擠掉
            if (s.holders.size > 0 || s.state === 'pending') continue;
            toFree--;
            this._slots.delete(id);
            s.frame?.destroy();
            s.tex?.destroy();
            if (s.img) this._releaseImage(id, s.img);
        }
    }

    /** 面板銷毀時釋放全部。 */
    public dispose(): void {
        this._slots.forEach((s, id) => {
            s.frame?.destroy();
            s.tex?.destroy();
            if (s.img) this._releaseImage(id, s.img);
        });
        this._slots.clear();
        this._requested = false;
    }
}
