/**
 * LifeStreetBigHead — 玩家大街的彈跳 Q 版大頭（第二層版面）
 *
 *  - 頭像走 QHeadView.setFullBody，所以走路、點頭、搖晃、翻面等動作與表情照舊作用在頭上。
 *  - 圓框墊在頭像後面；名牌掛在根節點（不跟著翻面）。
 *  - 貼圖由呼叫端持有與歸還。
 */
import { Graphics, Node, Rect, resources, SpriteFrame, Texture2D, UITransform } from 'cc';
import type { QHeadView } from '../../../shared/presentation/anim/cocos/QAnimCocosView';
import { faceCropOf, pickActorHeadPath } from '../LifeActorHead';
import { qheadCast } from './LifeCityQHeadLayer';
import { lifeColor } from './LifeLayerUi';
import { makeLabel, newUiNode } from './LifeUiKit';

/** 圓框以這個直徑畫一次，之後用縮放配合遠近 */
const REF = 100;
const TOKEN = 'BigHeadToken';
const NAME = 'BigHeadName';

/** 這位武將用哪張頭像（含 /texture）；沒有回 null */
export function bigHeadPathOf(realId: string): string | null {
    const cast = qheadCast(realId.replace(/-/g, '_'));
    if (cast) return `${cast.path}/texture`;
    return pickActorHeadPath(realId, (p) => resources.getInfoWithPath(p, Texture2D) !== null);
}

export class LifeStreetBigHead {
    private beat = 0;
    private size = 0;

    private constructor(private readonly view: QHeadView, private readonly token: Node, private readonly tag: Node, private readonly phase: number) {}

    public static attach(view: QHeadView, tex: Texture2D, path: string, who: { realId: string; name: string; female: boolean }, unit: number, size: number): LifeStreetBigHead {
        const cast = qheadCast(who.realId.replace(/-/g, '_'));
        const f = new SpriteFrame();
        f.texture = tex;
        const face = cast?.box ? null : faceCropOf(path, tex.width, tex.height);
        if (cast?.box) f.rect = new Rect(cast.box[0], cast.box[1], cast.box[2], cast.box[3]);
        else if (face) f.rect = new Rect(face.x, face.y, face.size, face.size);
        const aspect = cast?.box ? cast.box[2] / cast.box[3] : face ? 1 : tex.width / Math.max(1, tex.height);
        view.setFullBody(f, aspect, unit, size, { scale: 0.86, footDrop: -0.07, centerX: 0.5 });

        const token = newUiNode(TOKEN, view.head);
        token.layer = view.head.layer;
        token.setSiblingIndex(0);
        const g = token.addComponent(Graphics);
        g.fillColor = lifeColor('lifeWhite');
        g.circle(0, REF / 2, REF / 2);
        g.fill();
        g.strokeColor = lifeColor(who.female ? 'lifeCoral' : 'lifeTeal');
        g.lineWidth = 6;
        g.circle(0, REF / 2, REF / 2);
        g.stroke();

        const tag = newUiNode(NAME, view.root);
        const fs = 16;
        const w = Array.from(who.name).length * fs + fs * 0.8;
        const h = fs * 1.35;
        const bg = tag.addComponent(Graphics);
        bg.fillColor = lifeColor('lifeTealDeep', 220);
        bg.roundRect(-w / 2, -h - 2, w, h, 4);
        bg.fill();
        const lb = makeLabel(tag, 'Text', fs, lifeColor('lifeWhite'));
        lb.string = who.name;
        lb.node.setPosition(-w / 2, -h - 2, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, h);

        const head = new LifeStreetBigHead(view, token, tag, who.realId.length * 1.3);
        head.follow(size, 0);
        return head;
    }

    /** 每幀：配合遠近大小，並持續彈跳 */
    public follow(size: number, dt: number): void {
        this.beat += dt;
        if (!this.token.isValid) return;
        if (Math.abs(size - this.size) > 0.5) {
            this.size = size;
            this.view.setFullBodyHeight(size);
            this.token.setScale(size / REF, size / REF, 1);
            this.tag.setScale(Math.max(0.8, size / 72), Math.max(0.8, size / 72), 1);
        }
        const hop = Math.abs(Math.sin(this.beat * 4.5 + this.phase)) * this.size * 0.14;
        this.token.setPosition(0, hop, 0);
        this.view.head.getChildByName('FullBody')?.setPosition(0, hop, 0);
    }

    /** 拆掉圓框與名牌（節點回池前） */
    public destroy(): void {
        for (const n of [this.token, this.tag]) if (n.isValid) { n.removeFromParent(); n.destroy(); }
        if (this.view.head.isValid) this.view.head.getChildByName('FullBody')?.setPosition(0, 0, 0);
    }
}
