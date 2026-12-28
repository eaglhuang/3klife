/**
 * BigHeadUnitRenderer — 直屏大頭版：戰場單位的大頭顯示（不用 Spine、不算戰鬥數值）。
 *
 * 每個單位一個節點，依 worldPos 定位。generalId 有大頭圖（ui/bighead/battle_bighead_{id}）就顯示圖；
 * 沒有或載入失敗就顯示字牌（色塊＋label 前兩字，敵紅我藍）。
 * 節點重用（物件池）；sync 沒出現的單位會隱藏、釋放圖；setActive(false) 全部隱藏；destroy() 釋放全部已載的圖。
 * strike() 播一次「前進→撞擊→退回」演出（位移與受擊閃動由 BigHeadMotion 純計算），只動顯示節點，不改戰鬥狀態。
 * 演出的時間走 setScheduler 注入的排程（戰場 scheduleOnce），所以戰場加速與奧義暫停自動生效。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { reportBattleAtlasMiss } from '../../ui/components/BattleAtlasMiss';
import { type BigHeadMotionPlan, bigHeadMotionAt, bigHeadSkipState } from '../shared/BigHeadMotion';
import { bigHeadTroopArtPath } from '../shared/BigHeadTroopArt';

/** 直屏格寬基準（像素）：大頭節點邊長 */
export const BIGHEAD_CELL_PX = 60;
/** 大頭圖路徑前綴（資源目錄 assets/resources/ui/bighead/，檔名 battle_bighead_{generalId}.png） */
export const BIGHEAD_FRAME_PREFIX = 'ui/bighead/battle_bighead_';
/** 字牌字數（取 label 前幾個字） */
export const BIGHEAD_TILE_CHARS = 2;
/** 演出取樣間隔（秒）：每幀排一次，時間由排程本身（含戰場倍率）推進 */
export const BIGHEAD_STRIKE_FRAME_SEC = 1 / 30;

const ENEMY_COLOR = new Color(176, 48, 48, 255);
const ALLY_COLOR = new Color(48, 96, 176, 255);
const WHITE = new Color(255, 255, 255, 255);

export type BigHeadScheduler = (cb: () => void, sec: number) => void;

export interface BigHeadUnitInput {
    key: string;
    generalId?: string;
    /** 非武將單位的兵種（值同 TroopType）；有試作兵種圖就用圖，否則字牌 */
    troopType?: string;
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
    /** 格位基準座標（世界單位），演出偏移疊在上面 */
    baseX: number;
    baseY: number;
    /** 演出偏移與受擊閃動（演出結束歸零） */
    ox: number;
    oy: number;
    flash: number;
    isEnemy: boolean;
    /** 演出代次：換演出、離場、跳過時遞增，舊排程自動作廢 */
    motion: number;
}

export class BigHeadUnitRenderer {
    private readonly _root: Node;
    private readonly _used = new Map<string, Entry>();
    private readonly _free: Entry[] = [];
    private _on = true;
    private _destroyed = false;
    private _schedule: BigHeadScheduler | null = null;

    constructor(parent: Node) {
        this._root = new Node('BigHeadUnits');
        this._root.layer = parent.layer;
        parent.addChild(this._root);
    }

    /** 注入演出排程（戰場 scheduleOnce）；沒注入就不播演出。 */
    setScheduler(schedule: BigHeadScheduler | null): void {
        this._schedule = schedule;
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
            e.baseX = u.worldPos.x;
            e.baseY = u.worldPos.y;
            this._place(e);
            this._paintPlate(e, u);
            this._setImage(e, this._artPath(u));
            e.node.active = this._on;
        }
        for (const key of Array.from(this._used.keys())) {
            if (!wanted.has(key)) this._release(key);
        }
    }

    /** 全部顯示或全部隱藏（狀態保留，開回來時照最後一次 sync 的結果）。隱藏時中止演出並歸位。 */
    setActive(on: boolean): void {
        this._on = on;
        if (!on) this.settleStrikes();
        this._root.active = on;
        for (const e of this._used.values()) e.node.active = on;
    }

    /**
     * 攻擊者前進撞向目標、退回；目標依 struck 閃動。struck 由呼叫端以真實結算換算（傷害＞0 才為 true）。
     * 只在顯示中（前景）且有排程時作用；其他情況不動。
     */
    strike(attackerKey: string, targetKey: string, struck: boolean): void {
        if (this._destroyed || !this._on || !this._schedule) return;
        const a = this._used.get(attackerKey);
        const t = this._used.get(targetKey);
        if (!a || !t || a === t) return;
        const plan: BigHeadMotionPlan = {
            startX: a.baseX, startY: a.baseY,
            targetX: t.baseX, targetY: t.baseY,
            cellWidthPx: BIGHEAD_CELL_PX,
            struck,
        };
        const token = ++a.motion;
        const schedule = this._schedule;
        let elapsedMs = 0;
        const step = (): void => {
            if (this._destroyed || a.motion !== token || this._used.get(attackerKey) !== a) return;
            const s = bigHeadMotionAt(plan, elapsedMs);
            a.ox = s.offsetX;
            a.oy = s.offsetY;
            this._place(a);
            if (this._used.get(targetKey) === t) this._setFlash(t, s.flash);
            if (s.done) {
                a.ox = 0;
                a.oy = 0;
                this._place(a);
                if (this._used.get(targetKey) === t) this._setFlash(t, 0);
                return;
            }
            elapsedMs += BIGHEAD_STRIKE_FRAME_SEC * 1000;
            schedule(step, BIGHEAD_STRIKE_FRAME_SEC);
        };
        step();
    }

    /** 跳過：中止所有進行中的演出，直接回終點（偏移歸零、閃動為 0）。 */
    settleStrikes(): void {
        for (const e of this._used.values()) this._endMotion(e);
    }

    /** 釋放所有已載的圖並銷毀節點；之後的 sync 不再作用。 */
    destroy(): void {
        if (this._destroyed) return;
        for (const key of Array.from(this._used.keys())) this._release(key);
        for (const e of this._free) this._dropFrame(e);
        this._free.length = 0;
        this._destroyed = true;
        this._schedule = null;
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

        const e: Entry = {
            node, face, faceSprite, plate, text, key: '', path: null, frame: null, token: 0,
            baseX: 0, baseY: 0, ox: 0, oy: 0, flash: 0, isEnemy: false, motion: 0,
        };
        return e;
    }

    /** 大頭圖路徑：武將用武將圖；兵種用試作兵種圖（沒有就 null，走字牌）。 */
    private _artPath(u: BigHeadUnitInput): string | null {
        if (u.generalId) return BIGHEAD_FRAME_PREFIX + u.generalId;
        return u.troopType ? bigHeadTroopArtPath(u.troopType, u.isEnemy) : null;
    }

    /** 把基準座標加上演出偏移寫回節點。 */
    private _place(e: Entry): void {
        e.node.setWorldPosition(new Vec3(e.baseX + e.ox, e.baseY + e.oy, 0));
    }

    private _paintPlate(e: Entry, u: BigHeadUnitInput): void {
        e.isEnemy = u.isEnemy;
        e.text.string = Array.from(u.label ?? '').slice(0, BIGHEAD_TILE_CHARS).join('');
        this._drawPlate(e);
    }

    /** 畫色塊；受擊閃動時往白色混（flash 0＝原色）。 */
    private _drawPlate(e: Entry): void {
        const half = BIGHEAD_CELL_PX / 2;
        const base = e.isEnemy ? ENEMY_COLOR : ALLY_COLOR;
        const f = e.flash;
        e.plate.clear();
        e.plate.fillColor = f > 0
            ? new Color(
                Math.round(base.r + (255 - base.r) * f),
                Math.round(base.g + (255 - base.g) * f),
                Math.round(base.b + (255 - base.b) * f),
                255)
            : base;
        e.plate.rect(-half, -half, BIGHEAD_CELL_PX, BIGHEAD_CELL_PX);
        e.plate.fill();
    }

    /** 受擊閃動：大頭圖染白、色塊提亮（f 0..1）。 */
    private _setFlash(e: Entry, f: number): void {
        const clamped = Math.max(0, Math.min(1, f));
        const v = Math.round(255 - clamped * 110);
        e.flash = clamped;
        e.faceSprite.color = clamped > 0 ? new Color(255, v, v, 255) : WHITE;
        this._drawPlate(e);
    }

    /** 結束演出：遞增代次（作廢排程）、偏移與閃動歸零。 */
    private _endMotion(e: Entry): void {
        e.motion++;
        if (e.ox === 0 && e.oy === 0 && e.flash === 0) return;
        const done = bigHeadSkipState();
        e.ox = done.offsetX;
        e.oy = done.offsetY;
        this._place(e);
        this._setFlash(e, done.flash);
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
        this._endMotion(e);
        this._dropFrame(e);
        e.node.active = false;
        e.key = '';
        this._free.push(e);
    }
}
