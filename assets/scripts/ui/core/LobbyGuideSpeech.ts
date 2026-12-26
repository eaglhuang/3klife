// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/** LobbyGuideSpeech — 大廳裡的一句傳令：擺在首年目標牌正下方，跟著大廳一起開關。 */
import { LANDSCAPE_CARD_LEFT } from './Year1CardFit';
import { Node, UITransform, Vec3 } from 'cc';
import { mountUiSpeech, splitSpeaker, type UiSpeechFace, type UiSpeechHandle } from '../kit/UiSpeech';
import { uiHostInsets, uiHostSize, uiPx } from '../kit/UiKitNodes';

/** 直式左邊留給「許願／勢力圖」兩顆圓徽 */
const PORTRAIT_LEFT = 64;
/** 橫式夾在左右任務牆之間 */
const LANDSCAPE_WIDTH = 256;
/** 沒有目標牌時，從安全區往下留多少 */
const NO_CARD_TOP = 150;

let shown: UiSpeechHandle | null = null;

/** message 可帶「說話的人：」，畫面只顯示後面那句（角色圖還沒定，先不露名字）；card＝首年目標牌，沒開就給 null */
export function showLobbyGuideSpeech(hall: Node, card: Node | null, message: string, seconds: number, face: UiSpeechFace | null = null): UiSpeechHandle {
    shown?.destroy();
    const { line } = splitSpeaker(message);
    const mine = mountUiSpeech(hall, { text: { literal: line }, seconds }, face, () => { if (shown === mine) shown = null; });
    shown = mine;
    const size = uiHostSize(hall);
    const gap = uiPx(8);
    const landscape = size.width > size.height;
    const width = landscape ? Math.min(uiPx(LANDSCAPE_WIDTH), size.width * 0.5) : size.width - uiPx(PORTRAIT_LEFT) - gap;
    // 橫拿靠左上（名牌、目標牌下面，讓開祭／圖鈕），不壓畫面中間
    mine.place(landscape ? -size.width / 2 + LANDSCAPE_CARD_LEFT : -size.width / 2 + uiPx(PORTRAIT_LEFT), (bottomOf(hall, card) ?? size.height / 2 - uiHostInsets(hall).top - uiPx(landscape ? NO_CARD_TOP / 2 : NO_CARD_TOP)) - gap, width);
    return mine;
}

function bottomOf(hall: Node, card: Node | null): number | null {
    const box = card?.activeInHierarchy ? card.getComponent(UITransform)?.getBoundingBoxToWorld() : null;
    const space = hall.getComponent(UITransform);
    return box && space ? space.convertToNodeSpaceAR(new Vec3(box.x, box.y, 0)).y : null;
}
