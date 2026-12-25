/**
 * LifeFestivalDecor — 節慶街景布置（現有燈籠、旗、攤位圖；圖沒載到就不畫，不用色塊頂替）
 */
import { Node, resources, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { ArtRefKeeper } from '../ArtRefKeeper';
import type { FestivalArt, FestivalDecorItem } from '../LifeFestival';
import { newUiNode } from './LifeUiKit';

const ART: Readonly<Record<FestivalArt, string>> = {
    lantern: 'life/festival-stage/lantern/spriteFrame',
    stall: 'life/skill-art/street_stall/spriteFrame',
    flag: 'life/skill-art/play/wind_flag/texture', // 這張的匯入型別是 texture
};

/** 布置要疊在天氣與帶字的層下面 */
const ABOVE: readonly string[] = ['MapWeatherFx', 'Names', 'BuildingSigns', 'LongStreetPlates', 'PasserbyTalk', 'Actors'];

export class LifeFestivalDecor {
    private readonly keeper = new ArtRefKeeper<SpriteFrame>(Object.keys(ART).length);

    public mount(world: Node, items: readonly FestivalDecorItem[]): Node {
        const root = newUiNode('FestivalDecor', world);
        const above = ABOVE.map((n) => world.getChildByName(n)).filter((n): n is Node => !!n).map((n) => n.getSiblingIndex());
        if (above.length > 0) root.setSiblingIndex(Math.min(...above));
        for (const art of Object.keys(ART) as FestivalArt[]) {
            const mine = items.filter((i) => i.art === art);
            if (mine.length === 0) continue;
            this.load(art, (frame) => {
                if (!root.isValid) return;
                this.keeper.adopt(ART[art], frame);
                for (const it of mine) {
                    const node = newUiNode(`Festival_${art}`, root);
                    const sprite = node.addComponent(Sprite);
                    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                    sprite.spriteFrame = frame;
                    const ui = node.getComponent(UITransform)!;
                    ui.setAnchorPoint(0.5, 0);
                    ui.setContentSize(it.w, it.h);
                    node.setPosition(it.x, it.y, 0);
                }
            });
        }
        return root;
    }

    public release(): void { this.keeper.releaseAll(); }

    private load(art: FestivalArt, done: (frame: SpriteFrame) => void): void {
        if (art !== 'flag') {
            resources.load(ART[art], SpriteFrame, (err, frame) => { if (!err && frame) done(frame); });
            return;
        }
        resources.load(ART[art], Texture2D, (err, tex) => {
            if (err || !tex) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            done(frame);
        });
    }
}
