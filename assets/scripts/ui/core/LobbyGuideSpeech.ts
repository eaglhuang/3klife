// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/** LobbyGuideSpeech — 大廳裡的一句傳令：擺在首年目標牌正下方，跟著大廳一起開關。 */
import { LANDSCAPE_CARD_LEFT } from './Year1CardFit';
import { Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { mountUiSpeech, splitSpeaker, type UiSpeechFace, type UiSpeechHandle } from '../kit/UiSpeech';
import { uiHostInsets, uiHostSize, uiPx } from '../kit/UiKitNodes';

/** 直式左邊留給「許願／勢力圖」兩顆圓徽 */
const PORTRAIT_LEFT = 64;
/** 橫式底欄佔的高度（css px） */
const LANDSCAPE_DOCK = 60;
/** 橫式夾在左右任務牆之間 */
const LANDSCAPE_WIDTH = 256;
/** 沒有目標牌時，從安全區往下留多少 */
const NO_CARD_TOP = 150;

let shown: UiSpeechHandle | null = null;
const waiting = {};

/** 傳令上緣（大廳中心座標）：放在幾張牌「最低的下緣」再留 gap；放下去會壓到 floor（底欄）回 null */
export function guideSpeechTop(bottoms: ReadonlyArray<number | null>, fallback: number, height: number, gap: number, floor: number): number | null {
    const found = bottoms.filter((b): b is number => b !== null);
    const top = (found.length ? Math.min(...found) : fallback) - gap;
    return top - height >= floor ? top : null;
}

/** 顯示中玩家展開今日三事：往下讓；讓不下就收起，等三事收起再出現 */
function watchCards(hall: Node, cards: ReadonlyArray<Node | null>, mine: UiSpeechHandle, at: { x: number; top: number; width: number; height: number; fallback: number; gap: number; floor: number }, again: () => void): void {
    let top = at.top;
    const back = (): void => {
        if (!hall.isValid) return;
        if (!hall.activeInHierarchy) { tween(waiting).delay(0.5).call(back).start(); return; }
        again();
    };
    const look = (): void => {
        if (shown !== mine || !hall.isValid) return;
        const next = guideSpeechTop(cards.map((card) => bottomOf(hall, card)), at.fallback, at.height, at.gap, at.floor);
        if (next === null) {
            mine.destroy();
            shown = null;
            tween(waiting).delay(0.5).call(back).start();
            return;
        }
        if (next !== top) { top = next; mine.place(at.x, top, at.width); }
        tween(waiting).delay(0.25).call(look).start();
    };
    tween(waiting).delay(0.25).call(look).start();
}

/** 大廳場景銷毀時呼叫：大廳畫面跨場景保留，等待中的重試要跟著停 */
export function cancelLobbyGuideSpeech(): void {
    Tween.stopAllByTarget(waiting);
}

/** message 可帶「說話的人：」，畫面只顯示後面那句（角色圖還沒定，先不露名字）；cards＝首年目標牌、今日三事（沒開給 null）。橫拿放不下（三事展開中）就等它收起再出現 */
export function showLobbyGuideSpeech(hall: Node, cards: ReadonlyArray<Node | null>, message: string, seconds: number, face: UiSpeechFace | null = null): UiSpeechHandle {
    shown?.destroy();
    Tween.stopAllByTarget(waiting);
    const { line } = splitSpeaker(message);
    const mine = mountUiSpeech(hall, { text: { literal: line }, seconds }, face, () => { if (shown === mine) shown = null; });
    shown = mine;
    const size = uiHostSize(hall);
    const gap = uiPx(8);
    const landscape = size.width > size.height;
    const width = landscape ? Math.min(uiPx(LANDSCAPE_WIDTH), size.width * 0.5) : size.width - uiPx(PORTRAIT_LEFT) - gap;
    // 橫拿靠左上（名牌、目標牌下面，讓開祭／圖鈕），不壓畫面中間
    const x = landscape ? -size.width / 2 + LANDSCAPE_CARD_LEFT : -size.width / 2 + uiPx(PORTRAIT_LEFT);
    const fallback = size.height / 2 - uiHostInsets(hall).top - uiPx(landscape ? NO_CARD_TOP / 2 : NO_CARD_TOP);
    // 直拿維持原樣：只看目標牌
    const bottoms = (landscape ? cards : cards.slice(0, 1)).map((card) => bottomOf(hall, card));
    const height = mine.place(x, fallback, width);
    const top = guideSpeechTop(bottoms, fallback, height, gap, landscape ? -size.height / 2 + uiPx(LANDSCAPE_DOCK) : -Infinity);
    if (top === null) {
        mine.destroy();
        shown = null;
        const retry = (): void => {
            if (!hall.isValid) return;
            // 大廳藏著（開了整頁、進戰鬥）就繼續等，不在看不到的地方播掉
            if (!hall.activeInHierarchy) { tween(waiting).delay(0.5).call(retry).start(); return; }
            showLobbyGuideSpeech(hall, cards, message, seconds, face);
        };
        tween(waiting).delay(0.5).call(retry).start();
        return mine;
    }
    mine.place(x, top, width);
    if (landscape) watchCards(hall, cards, mine, { x, top, width, height, fallback, gap, floor: -size.height / 2 + uiPx(LANDSCAPE_DOCK) }, () => showLobbyGuideSpeech(hall, cards, message, seconds, face));
    return mine;
}

function bottomOf(hall: Node, card: Node | null): number | null {
    const box = card?.activeInHierarchy ? card.getComponent(UITransform)?.getBoundingBoxToWorld() : null;
    const space = hall.getComponent(UITransform);
    return box && space ? space.convertToNodeSpaceAR(new Vec3(box.x, box.y, 0)).y : null;
}
