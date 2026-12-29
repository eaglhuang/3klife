/**
 * LifeStreetLongArt — 玩家大街的商店街長街底圖與店名牌（第二層版面）
 *
 *  - art 節點墊在最底下；plates 節點由呼叫端放在小人下面。
 *  - 店名牌只做點擊轉交，進不進店由宿主判斷；打烊的店牌子變灰。
 */
import { Color, EventTouch, Graphics, LabelOutline, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../../core/systems/ResourceScope';
import mapJson from '../../../../resources/data/life-market-street.json';
import { SIGN_FONT, signBox } from '../LifeMarketMapModel';
import type { MarketMapFile } from '../LifeMarketMapModel';
import { loadLongStreetArt, longStreetFit, LONG_STREET } from '../LifeStreetStyle';
import { lifeColor } from './LifeLayerUi';
import { makeLabel, newUiNode } from './LifeUiKit';

const MAP = mapJson as unknown as MarketMapFile;
const ART = (mapJson as unknown as { art: string[] }).art;

export interface LongArtHost {
    /** 這家店的牌子字；null＝不掛牌 */
    nameOf(spot: string): string | null;
    closedText(): string;
    onTap(spot: string, e: EventTouch): void;
}

/** 店招牌字樣：打烊的字放大（不超過 1.3 倍）、加深色外框，灰底上看得清；營業中不變 */
export function closedSignStyle(base: number, closed: boolean): { fontSize: number; outlineWidth: number } {
    return closed ? { fontSize: Math.round(base * 1.2), outlineWidth: 3 } : { fontSize: base, outlineWidth: 0 };
}

export class LifeStreetLongArt {
    public readonly art: Node;
    public readonly plates: Node;
    private readonly items: { spot: string; node: Node; g: Graphics; text: string; w: number; h: number; closed: boolean; label: ReturnType<typeof makeLabel> }[] = [];
    private readonly pics: { sp: Sprite; frame: SpriteFrame | null }[] = [];
    private readonly res = services().resource.scope('LifeStreetLongArt');
    private shown: ResourceScope | null = null;
    private season = '';
    private loadSeq = 0;
    private disposed = false;

    public constructor(parent: Node, private readonly host: LongArtHost) {
        this.art = newUiNode('LongStreetArt', parent);
        this.plates = newUiNode('LongStreetPlates', parent);
        ART.forEach((_, i) => this.picture((LONG_STREET.w / ART.length) * i, LONG_STREET.w / ART.length));
        for (const s of MAP.shops) {
            const spot = s.spot;
            const text = spot ? host.nameOf(spot) : null;
            if (!spot || !text) continue;
            const { x, y, w, h } = signBox(s, text, { w: LONG_STREET.w, h: LONG_STREET.h });
            const node = newUiNode(`Plate_${s.id}`, this.plates);
            node.setPosition(x, y, 0);
            node.getComponent(UITransform)!.setContentSize(w, h);
            const g = node.addComponent(Graphics);
            const label = makeLabel(node, 'Text', SIGN_FONT, lifeColor('lifeWhite'));
            label.node.getComponent(UITransform)!.setContentSize(w, h);
            node.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.host.onTap(spot, e));
            const item = { spot, node, g, text, w, h, closed: false, label };
            this.paint(item);
            this.items.push(item);
        }
        this.setVisible(false);
    }

    /** 各店名牌中心在長街上的位置（0～1），給「往右滑還有幾家」用 */
    public shopXs(): number[] {
        return this.items.map((it) => (it.node.position.x + it.w / 2) / LONG_STREET.w);
    }

    /** 各店名牌佔的框（世界座標） */
    public plateRects(): { x: number; y: number; w: number; h: number }[] {
        const k = this.plates.scale.x;
        const o = this.plates.position;
        return this.items.map((it) => ({ x: o.x + it.node.position.x * k, y: o.y + it.node.position.y * k, w: it.w * k, h: it.h * k }));
    }

    /** 店名牌中心（世界座標），抓起武將丟到店用；沒掛牌回 null */
    public plateCenter(spot: string): { x: number; y: number } | null {
        const it = this.items.find((v) => v.spot === spot);
        if (!it) return null;
        const k = this.plates.scale.x;
        return { x: this.plates.position.x + (it.node.position.x + it.w / 2) * k, y: this.plates.position.y + (it.node.position.y + it.h / 2) * k };
    }

    public setVisible(on: boolean): void {
        this.art.active = on;
        this.plates.active = on;
    }

    /** 依季節換底圖；新圖載好才換上（舊圖先留著，不黑畫面） */
    public setSeason(season: string): void {
        if (this.disposed || season === this.season) return;
        this.season = season;
        const seq = ++this.loadSeq;
        const scope = this.res.child(`season-${seq}`);
        loadLongStreetArt<Lease<Texture2D>>(ART, season, (path, done) => {
            scope.load<Texture2D>(path, 'texture').then(done, () => {
                console.warn(`[LifeStreetLongArt] 圖片載入失敗：${path}`);
                done(null);
            });
        }, (lease) => lease.release(), (leases) => {
            if (this.disposed || seq !== this.loadSeq) { scope.dispose(); return; }
            leases.forEach((lease, i) => { if (lease) this.show(i, lease.asset); });
            // 缺的那格還留著舊圖，舊的借用就不能還
            if (leases.every((l) => l !== null)) { this.shown?.dispose(); this.shown = scope; }
        });
    }

    public relayout(worldW: number, viewH: number): void {
        const fit = longStreetFit(worldW, viewH);
        for (const n of [this.art, this.plates]) {
            n.setPosition(fit.x, fit.y, 0);
            n.setScale(fit.k, fit.k, 1);
        }
    }

    public setClosed(isClosed: (spot: string) => boolean): void {
        for (const it of this.items) {
            const closed = isClosed(it.spot);
            if (closed === it.closed) continue;
            it.closed = closed;
            this.paint(it);
        }
    }

    public dispose(): void {
        this.disposed = true;
        for (const p of this.pics) {
            if (p.sp.isValid) p.sp.spriteFrame = null; // 先拆掉再還貼圖
            p.frame?.destroy();
        }
        this.pics.length = 0;
        this.res.dispose(); // 各季子範圍一起還
    }

    private paint(it: LifeStreetLongArt['items'][number]): void {
        const fill: Color = it.closed ? lifeColor('lifeGrayDeep', 235) : lifeColor('lifeTealDeep', 235);
        it.g.clear();
        it.g.fillColor = fill;
        it.g.strokeColor = lifeColor('lifeMist');
        it.g.lineWidth = 1.5;
        it.g.roundRect(0, 0, it.w, it.h, 6);
        it.g.fill();
        it.g.stroke();
        it.label.string = it.closed ? `${it.text}・${this.host.closedText()}` : it.text;
        const st = closedSignStyle(SIGN_FONT, it.closed);
        it.label.fontSize = st.fontSize;
        it.label.lineHeight = st.fontSize;
        const outline = it.label.node.getComponent(LabelOutline) ?? it.label.node.addComponent(LabelOutline);
        outline.color = lifeColor('lifeInk');
        outline.width = st.outlineWidth;
    }

    private picture(x: number, w: number): void {
        const n = newUiNode('Pic', this.art);
        n.setPosition(x, 0, 0);
        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        n.getComponent(UITransform)!.setContentSize(w, LONG_STREET.h);
        this.pics.push({ sp, frame: null });
    }

    private show(i: number, tex: Texture2D): void {
        const p = this.pics[i];
        if (!p || !p.sp.isValid) return;
        const f = new SpriteFrame();
        f.packable = false;
        f.texture = tex;
        p.sp.spriteFrame = f;
        p.frame?.destroy();
        p.frame = f;
    }
}
