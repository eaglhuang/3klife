/**
 * BigHeadUnitRenderer — 直屏大頭版：戰場單位的靜態大頭顯示（不播動畫、不用 Spine、不算戰鬥數值）。
 *
 * 每個單位一個靜態節點，依 worldPos 定位。generalId 有大頭圖（ui/bighead/battle_bighead_{id}）就顯示圖；
 * 沒有或載入失敗就顯示字牌（色塊＋label 前兩字，敵紅我藍）。
 * 節點重用（物件池）；sync 沒出現的單位會隱藏、釋放圖；setActive(false) 全部隱藏；destroy() 釋放全部已載的圖。
 * 只讀外部傳入的位置與身分，戰鬥狀態不經過這裡。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { reportBattleAtlasMiss } from '../../ui/components/BattleAtlasMiss';

/** 直屏格寬基準（像素）：大頭節點邊長 */
export const BIGHEAD_CELL_PX = 60;
/** 大頭圖路徑前綴（資源目錄 assets/resources/ui/bighead/，檔名 battle_bighead_{generalId}.png） */
export const BIGHEAD_FRAME_PREFIX = 'ui/bighead/battle_bighead_';
/** 字牌字數（取 label 前幾個字） */
export const BIGHEAD_TILE_CHARS = 2;

const ENEMY_COLOR = new Color(176, 48, 48, 255);
const ALLY_COLOR = new Color(48, 96, 176, 255);
const WHITE = new Color(255, 255, 255, 255);

export interface BigHeadUnitInput {
    key: string;
    generalId?: string;
    label: string;
    isEnemy: boolean;
    worldPos: Vec3;
}

interface Entry {
    node: Node;
    face: Node;
    faceSprite: Sprite;
    plate: Graphics;
    text: Label;
    key: string;
    path: string | null;
    frame: SpriteFrame | null;
    token: number;
}

export class BigHeadUnitRenderer {
    private readonly _root: Node;
    private readonly _used = new Map<string, Entry>();
    private readonly _free: Entry[] = [];
    private _on = true;
    private _destroyed = false;

    constructor(parent: Node) {
        this._root = new Node('BigHeadUnits');
        this._root.layer = parent.layer;
        parent.addChild(this._root);
    }

    /** 依單位清單同步：新單位取節點、既有單位更新位置與圖、沒出現的單位隱藏並釋放圖。 */
    sync(units: Array<BigHeadUnitInput>): void {
        if (this._destroyed) return;
        const wanted = new Set<string>();
        for (const u of units) {
            if (wanted.has(u.key)) continue;
            wanted.add(u.key);
            let e = this._used.get(u.key);
            if (!e) {
                e = this._take(u.key);
                this._used.set(u.key, e);
            }
            e.node.setWorldPosition(u.worldPos);
            this._paintPlate(e, u);
            this._setImage(e, u.generalId ? BIGHEAD_FRAME_PREFIX + u.generalId : null);
            e.node.active = this._on;
        }
        for (const key of Array.from(this._used.keys())) {
            if (!wanted.has(key)) this._release(key);
        }
    }

    /** 全部顯示或全部隱藏（狀態保留，開回來時照最後一次 sync 的結果）。 */
    setActive(on: boolean): void {
        this._on = on;
        this._root.active = on;
        for (const e of this._used.values()) e.node.active = on;
    }

    /** 釋放所有已載的圖並銷毀節點；之後的 sync 不再作用。 */
    destroy(): void {
        if (this._destroyed) return;
        for (const key of Array.from(this._used.keys())) this._release(key);
        for (const e of this._free) this._dropFrame(e);
        this._free.length = 0;
        this._destroyed = true;
        this._root.destroy();
    }

    private _take(key: string): Entry {
        const reused = this._free.pop();
        const e = reused ?? this._build();
        e.key = key;
        e.node.active = this._on;
        return e;
    }

    private _build(): Entry {
        const node = new Node('BigHeadUnit');
        node.layer = this._root.layer;
        this._root.addChild(node);
        node.addComponent(UITransform).setContentSize(BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);

        const plateNode = new Node('Plate');
        plateNode.layer = node.layer;
        node.addChild(plateNode);
        plateNode.addComponent(UITransform).setContentSize(BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);
        const plate = plateNode.addComponent(Graphics);

        const face = new Node('Face');
        face.layer = node.layer;
        node.addChild(face);
        face.addComponent(UITransform).setContentSize(BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);
        const faceSprite = face.addComponent(Sprite);
        faceSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        faceSprite.type = Sprite.Type.SIMPLE;
        face.active = false;

        const textNode = new Node('Text');
        textNode.layer = node.layer;
        node.addChild(textNode);
        textNode.addComponent(UITransform).setContentSize(BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);
        const text = textNode.addComponent(Label);
        text.fontSize = 20;
        text.lineHeight = 22;
        text.overflow = Label.Overflow.NONE;
        text.horizontalAlign = Label.HorizontalAlign.CENTER;
        text.verticalAlign = Label.VerticalAlign.CENTER;
        text.color = WHITE;

        const e: Entry = { node, face, faceSprite, plate, text, key: '', path: null, frame: null, token: 0 };
        return e;
    }

    private _paintPlate(e: Entry, u: BigHeadUnitInput): void {
        const half = BIGHEAD_CELL_PX / 2;
        const color = u.isEnemy ? ENEMY_COLOR : ALLY_COLOR;
        e.plate.clear();
        e.plate.fillColor = color;
        e.plate.rect(-half, -half, BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);
        e.plate.fill();
        e.text.string = Array.from(u.label ?? '').slice(0, BIGHEAD_TILE_CHARS).join('');
    }

    /** 換圖：路徑不變就不動；換了就先釋放舊圖，再非同步載入新圖（載入中先顯示字牌）。 */
    private _setImage(e: Entry, path: string | null): void {
        if (e.path === path) return;
        this._dropFrame(e);
        e.path = path;
        if (!path) {
            this._showTile(e);
            return;
        }
        this._showTile(e);
        const token = e.token;
        services().resource.loadSpriteFrame(path)
            .then((frame) => {
                const stale = token !== e.token || e.path !== path || this._destroyed;
                if (stale) {
                    if (frame) services().resource.releaseSpriteFrame(path, frame);
                    return;
                }
                if (!frame) {
                    reportBattleAtlasMiss(path);
                    return;
                }
                e.frame = frame;
                e.faceSprite.spriteFrame = frame;
                e.face.active = true;
                e.plate.node.active = false;
                e.text.node.active = false;
            })
            .catch(() => {
                if (token === e.token && e.path === path) reportBattleAtlasMiss(path);
            });
    }

    private _showTile(e: Entry): void {
        e.face.active = false;
        e.plate.node.active = true;
        e.text.node.active = true;
    }

    /** 釋放此節點持有的圖（只放自己載的那張，同時作廢還在載入中的請求）。 */
    private _dropFrame(e: Entry): void {
        e.token++;
        if (e.path && e.frame) {
            services().resource.releaseSpriteFrame(e.path, e.frame);
        }
        e.frame = null;
        e.faceSprite.spriteFrame = null;
        e.path = null;
    }

    private _release(key: string): void {
        const e = this._used.get(key);
        if (!e) return;
        this._used.delete(key);
        this._dropFrame(e);
        e.node.active = false;
        e.key = '';
        this._free.push(e);
    }
}
