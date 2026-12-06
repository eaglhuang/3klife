/**
 * LifeSkillIllustrationPopup — 生活技能練習完成時跳出的技能插圖（PROG-2-10767 入庫的 48 張）。
 *
 * 圖檔路徑：assets/resources/life/skill-art/popups/<skillId>.png
 * 規則：
 *  - 點任一處即關閉（不放文字，免得動到四語系 i18n）；
 *  - 同時只存在一張：新的一張開啟前會先關掉舊的並釋放其貼圖；
 *  - 用完即 resources.release，節點銷毀時也會釋放，記憶體只留當前這一張；
 *  - 缺圖或載入失敗就直接略過，不擋結算流程。
 */
import { _decorator, Color, Component, EventTouch, Node, resources, Size, Sprite, SpriteFrame, UITransform } from 'cc';
import { makeBox, newUiNode, placeBox } from './LifeUiKit';

const { ccclass } = _decorator;

const POPUP_DIR = 'life/skill-art/popups/';
const C_SCRIM = new Color(0, 0, 0, 170);
/** 圖片最多佔父節點的比例（寬、高），其餘留白讓點擊關閉的區域看得出來 */
const FIT_W = 0.9;
const FIT_H = 0.85;

/** 只接受小寫英文與底線的技能代號，避免路徑被組成奇怪的字串。 */
export function skillIllustrationPath(skillId: string): string {
    return /^[a-z][a-z_]*$/.test(skillId) ? `${POPUP_DIR}${skillId}` : '';
}

@ccclass('LifeSkillIllustrationPopup')
export class LifeSkillIllustrationPopup extends Component {
    /** 目前在畫面上的那一張（全域只留一張） */
    private static current: LifeSkillIllustrationPopup | null = null;

    private artPath = '';
    private onDone: (() => void) | null = null;
    private closed = false;

    /**
     * 在 parent 上方跳出 skillId 的插圖；點掉後呼叫 onDone。
     * skillId 不合法或圖檔載入失敗時直接呼叫 onDone（不擋流程）。
     */
    public static show(parent: Node, skillId: string, onDone?: () => void): void {
        LifeSkillIllustrationPopup.dismissCurrent();
        const path = skillIllustrationPath(skillId);
        if (!path) { onDone?.(); return; }

        const root = newUiNode('LifeSkillIllustration', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const comp = root.addComponent(LifeSkillIllustrationPopup);
        comp.onDone = onDone ?? null;
        comp.artPath = path;
        LifeSkillIllustrationPopup.current = comp;

        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        placeBox(scrim, 0, 0, w, h);
        root.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            comp.dismiss();
        });

        resources.load(path, SpriteFrame, (err, frame) => {
            if (!root.isValid || comp.closed) {
                if (!err && frame) resources.release(path, SpriteFrame);
                return;
            }
            if (err || !frame) { comp.dismiss(); return; }
            comp.placeArt(root, frame, w, h);
        });
    }

    /** 立刻關掉目前這張（若有）。 */
    public static dismissCurrent(): void {
        LifeSkillIllustrationPopup.current?.dismiss();
    }

    private placeArt(root: Node, frame: SpriteFrame, w: number, h: number): void {
        const art = newUiNode('Art', root);
        const sp = art.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = frame;
        const os: Size = frame.originalSize;
        const scale = Math.min((w * FIT_W) / Math.max(1, os.width), (h * FIT_H) / Math.max(1, os.height));
        const dw = os.width * scale;
        const dh = os.height * scale;
        placeBox(art, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }

    /** 關閉並釋放貼圖；可重複呼叫。 */
    public dismiss(): void {
        if (this.closed) return;
        this.closed = true;
        if (LifeSkillIllustrationPopup.current === this) LifeSkillIllustrationPopup.current = null;
        resources.release(this.artPath, SpriteFrame);
        const done = this.onDone;
        this.onDone = null;
        if (this.node.isValid) this.node.destroy();
        done?.();
    }

    protected onDestroy(): void {
        if (LifeSkillIllustrationPopup.current === this) LifeSkillIllustrationPopup.current = null;
        if (!this.closed) {
            this.closed = true;
            resources.release(this.artPath, SpriteFrame);
        }
    }
}
