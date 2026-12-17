// @spec-source → 直式大廳 B 版（總 PM 12/16、12/17）：還沒有直式版面的畫面，直拿時整頁縮放顯示、不擋
import { BlockInputEvents, Color, Node, UITransform, Widget } from 'cc';
import { SolidBackground } from '../components/SolidBackground';

/** 橫式版面的設計寬 */
export const LANDSCAPE_DESIGN_WIDTH = 1920;
/** 橫式版面的設計高 */
export const LANDSCAPE_DESIGN_HEIGHT = 1080;
/** 補滿畫布的底色節點名稱（放在宿主最底層） */
export const FIT_BACKDROP_NAME = '__fitBackdrop';
const FIT_BACKDROP_COLOR = new Color(14, 10, 6, 255);

export interface BackdropSize { width: number; height: number; }
/** 底色節點在宿主座標下要多大才剛好蓋滿畫布（縮放抵消） */
export function backdropSizeFor(canvasW: number, canvasH: number, scale: number): BackdropSize {
    return { width: canvasW / scale, height: canvasH / scale };
}

export interface ScaleFit { width: number; height: number; scale: number; }

/**
 * 直屏畫布（寬 canvasW、高 canvasH）放橫式版面要用的宿主尺寸與縮放：維持 1920x1080 的原比例，
 * 只縮到畫布寬、置中，不拉長也不裁切；上下空出的地方由宿主內的底色節點補滿（見 fitLandscapeHost）。
 * 畫布本來就夠寬則回 null。
 */
export function landscapeScaleFit(canvasW: number, canvasH: number): ScaleFit | null {
    if (!(canvasW > 0) || !(canvasH > 0) || canvasW >= LANDSCAPE_DESIGN_WIDTH) return null;
    const scale = canvasW / LANDSCAPE_DESIGN_WIDTH;
    return { width: LANDSCAPE_DESIGN_WIDTH, height: LANDSCAPE_DESIGN_HEIGHT, scale };
}

/** 宿主最底層的底色節點：蓋滿整個畫布並吃掉點擊，橫屏時移除 */
function syncBackdrop(host: Node, canvasW: number, canvasH: number, fit: ScaleFit | null): void {
    let node = host.getChildByName(FIT_BACKDROP_NAME);
    if (!fit) { node?.destroy(); return; }
    if (!node) {
        node = new Node(FIT_BACKDROP_NAME);
        node.layer = host.layer;
        node.addComponent(UITransform);
        node.addComponent(BlockInputEvents);
        node.addComponent(SolidBackground).color = FIT_BACKDROP_COLOR;
        host.addChild(node);
        node.setSiblingIndex(0);
    }
    const size = backdropSizeFor(canvasW, canvasH, fit.scale);
    node.getComponent(UITransform)!.setContentSize(size.width, size.height);
    node.setPosition(0, 0, 0);
}

const watched = new WeakSet<Node>();

/**
 * 宿主銷毀時解除對父節點的尺寸監聽。換場景時父節點常比宿主先銷毀，這時父節點的事件處理器已清掉，
 * 再呼叫 off 會丟 TypeError，換場景流程被打斷，畫面停在載入頁（直屏戰後返回首頁卡死）。父節點已銷毀就什麼都不做。
 */
export function releaseParentWatch(parent: Node, refit: () => void): void {
    if (!parent.isValid) return;
    parent.off(Node.EventType.SIZE_CHANGED, refit);
}

/**
 * 把宿主節點改成橫式設計尺寸再縮放；可重複呼叫。父節點尺寸改變（轉向、網址列收合）時自動重算，
 * 畫布變寬（轉橫）就還原成原本的滿版對齊。
 */
export function fitLandscapeHost(host: Node): void {
    const parent = host.parent;
    const canvas = parent?.getComponent(UITransform);
    if (!parent || !canvas) return;
    if (!watched.has(host)) {
        watched.add(host);
        const refit = (): void => { fitLandscapeHost(host); };
        parent.on(Node.EventType.SIZE_CHANGED, refit);
        host.once(Node.EventType.NODE_DESTROYED, () => releaseParentWatch(parent, refit));
    }
    const fit = landscapeScaleFit(canvas.width, canvas.height);
    const own = host.getComponent(Widget);
    if (own) own.enabled = !fit;
    syncBackdrop(host, canvas.width, canvas.height, fit);
    if (fit) {
        const transform = host.getComponent(UITransform) ?? host.addComponent(UITransform);
        transform.setContentSize(fit.width, fit.height);
        host.setScale(fit.scale, fit.scale, 1);
        host.setPosition((transform.anchorX - 0.5) * fit.width * fit.scale, (transform.anchorY - 0.5) * fit.height * fit.scale, 0);
    } else {
        host.setScale(1, 1, 1);
        own?.updateAlignment();
    }
    const realign = (n: Node): void => {
        for (const c of n.children) {
            c.getComponent(Widget)?.updateAlignment();
            realign(c);
        }
    };
    realign(host);
}
