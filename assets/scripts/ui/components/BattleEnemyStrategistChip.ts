// @spec-source → docs/主戰場UI規格書.md §2.1 3a 敵方軍師小 chip；PROG-2-10391
/**
 * BattleEnemyStrategistChip — 頂部右側的敵方軍師小 chip（頭像縮圖 + 姓名，紅橘框）
 *
 * 只放敵方軍師，沒有軍師時整個 chip 不顯示（不留空位）；敵方資訊多半隱藏，
 * 點擊開啟 GeneralQuickView 敵方版（血量與四圍顯示 ???）。
 * 位置只用「距頂、距右」兩個錨點偏移（data/battle-support-row.json 的 enemyChip*），不寫死整體座標。
 * 節點只建一次、之後重用；底板用 Graphics，頭像沿用武將頭像快取。
 *
 * Unity 對照：HUD 上一個小 Badge prefab，點擊送出 OpenQuickView 事件。
 */
import { _decorator, Color, Component, EventTouch, Graphics, Label, Node, Sprite, UITransform, view, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { EVENT_NAMES } from '../../core/config/Constants';
import { DEFAULT_BATTLE_SUPPORT_ROW, clipTextToWidth, fitSupportFontSize, type BattleSupportRowConfig } from '../../core/systems/BattleSupportRow';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto } from '../core/AvatarBorrows';
import { designToScreenScale, enemyChipExtraHit } from '../core/TouchTargetMin';

const { ccclass } = _decorator;

export interface EnemyStrategistInfo {
    id: string;
    name: string;
}

@ccclass('BattleEnemyStrategistChip')
export class BattleEnemyStrategistChip extends Component {
    private _cfg: BattleSupportRowConfig = DEFAULT_BATTLE_SUPPORT_ROW;
    private _info: EnemyStrategistInfo | null = null;
    private _built = false;
    private _gfx: Graphics | null = null;
    private _avatar: Sprite | null = null;
    private _label: Label | null = null;
    private _hit: Node | null = null;
    private _seq = 0;
    private _avatarId: string | null = null;

    /** 設定／清除敵方軍師；null 隱藏整個 chip */
    public setInfo(info: EnemyStrategistInfo | null, cfg?: BattleSupportRowConfig): void {
        if (cfg) this._cfg = cfg;
        this._info = info;
        this._render();
    }

    public get visible(): boolean { return this.node.active && !!this._info; }

    private _build(): void {
        if (this._built) return;
        this._built = true;
        const node = this.node;
        const cfg = this._cfg;
        node.addComponent(UITransform).setContentSize(cfg.enemyChipWidth, cfg.enemyChipHeight);
        this._gfx = node.addComponent(Graphics);
        const widget = node.addComponent(Widget);
        widget.isAlignTop = true;
        widget.top = cfg.enemyChipTop;
        widget.isAlignRight = true;
        widget.right = cfg.enemyChipRight;
        const avatarNode = new Node('Avatar');
        avatarNode.layer = node.layer;
        node.addChild(avatarNode);
        avatarNode.addComponent(UITransform);
        this._avatar = avatarNode.addComponent(Sprite);
        this._avatar.sizeMode = Sprite.SizeMode.CUSTOM;
        const textNode = new Node('Name');
        textNode.layer = node.layer;
        node.addChild(textNode);
        textNode.addComponent(UITransform).setAnchorPoint(0, 0.5);
        const label = textNode.addComponent(Label);
        label.isBold = true;
        label.overflow = Label.Overflow.CLAMP;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.enableOutline = true;
        label.outlineColor = new Color(20, 12, 6, 255);
        label.outlineWidth = 2;
        this._label = label;
        node.on(Node.EventType.TOUCH_END, this._onTap, this);
    }

    private _render(): void {
        if (!this._info) { this.node.active = false; return; }
        this._build();
        const cfg = this._cfg;
        const w = cfg.enemyChipWidth; const h = cfg.enemyChipHeight;
        this.node.active = true;
        this.node.getComponent(UITransform)!.setContentSize(w, h);
        const widget = this.node.getComponent(Widget)!;
        widget.top = cfg.enemyChipTop; widget.right = cfg.enemyChipRight;
        widget.updateAlignment();
        this._layoutExtraHit();
        const g = this._gfx!;
        g.clear();
        const fill = new Color().fromHEX(cfg.enemyChipFill); fill.a = 220;
        g.fillColor = fill;
        g.roundRect(-w / 2, -h / 2, w, h, 10); g.fill();
        g.lineWidth = 2;
        g.strokeColor = new Color().fromHEX(cfg.enemyChipRing);
        g.roundRect(-w / 2, -h / 2, w, h, 10); g.stroke();
        const pad = 5; const size = h - pad * 2;
        const avatarTf = this._avatar!.node.getComponent(UITransform)!;
        avatarTf.setContentSize(size, size);
        this._avatar!.node.setPosition(-w / 2 + pad + size / 2, 0, 0);
        const font = Math.round(h * 0.5);
        const textX = -w / 2 + pad * 2 + size;
        const textW = w - (pad * 3 + size);
        const label = this._label!;
        // 長名字（英文）先縮字（最多到 65%），仍放不下才截字
        const fit = fitSupportFontSize([this._info.name], font, textW, Math.round(font * 0.65));
        label.fontSize = fit; label.lineHeight = font + 4;
        label.color = new Color().fromHEX('#FFD9C9');
        label.string = clipTextToWidth(this._info.name, fit, textW);
        label.node.getComponent(UITransform)!.setContentSize(textW, h);
        label.node.setPosition(textX, 0, 0);
        const id = this._info.id;
        if (this._avatarId === id && this._avatar!.spriteFrame) return;
        this._avatarId = id;
        const seq = ++this._seq;
        void borrowInto(this._avatar!.node, () => borrowGeneralAvatar(id)).then((frame) => {
            if (seq !== this._seq || !frame || !this._avatar?.isValid) return;
            this._avatar.spriteFrame = frame;
        }).catch(() => undefined);
    }

    /** 窄螢幕 chip 只有約 15px 高：另掛一塊透明熱區子節點，視覺不變（PROG-2-11210） */
    private _layoutExtraHit(): void {
        const frame = view.getFrameSize();
        const design = view.getDesignResolutionSize();
        const cfg = this._cfg;
        // 這塊只在寬螢幕比例的手機啟用（FIXED_HEIGHT），倍率以高為準
        const scale = designToScreenScale(frame.width, frame.height, design.width, design.height, false);
        const box = enemyChipExtraHit(view.getVisibleSize().width, scale,
            { width: cfg.enemyChipWidth, height: cfg.enemyChipHeight, top: cfg.enemyChipTop, right: cfg.enemyChipRight });
        if (!box) { if (this._hit) this._hit.active = false; return; }
        if (!this._hit) {
            const hit = new Node('TouchHit');
            hit.layer = this.node.layer;
            this.node.addChild(hit);
            hit.addComponent(UITransform);
            hit.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
                event.propagationStopped = true; // 不再冒泡到 chip，避免開兩次
                this._onTap();
            }, this);
            this._hit = hit;
        }
        this._hit.active = true;
        this._hit.getComponent(UITransform)!.setContentSize(box.size, box.size);
        this._hit.setPosition(box.x, box.y, 0);
    }

    /** 敵方版快覽：未知項顯示「???」（GeneralQuickViewTexts 對 isEnemy 的遮蔽規則） */
    private _onTap(): void {
        const info = this._info;
        if (!info) return;
        const t = (key: string) => services().i18n.t(key);
        services().event.emit(EVENT_NAMES.ShowGeneralQuickView, {
            name: info.name, title: t('battle.support.enemy.title'), generalId: info.id, faction: t('battle.support.enemy.side'),
            hp: 0, maxHp: 0, atk: 0, def: 0, skills: [], isEnemy: true, buffs: [],
        });
    }
}
