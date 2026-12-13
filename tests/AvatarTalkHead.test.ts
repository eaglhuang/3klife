/**
 * AvatarTalkHead — 台詞泡泡小 Q 頭的純邏輯測試（PROG-2-10470）
 */
import { TestSuite, assert } from './TestRunner';
import {
    avatarTalkFrameColor,
    avatarTalkHeadGap,
    avatarTalkHeadSize,
    avatarTalkLeadingPx,
    qheadCandidates,
} from '../assets/scripts/core/systems/AvatarTalkHead';
import { layoutAvatarBubble } from '../assets/scripts/core/systems/AvatarTalk';

export function createAvatarTalkHeadSuite(): TestSuite {
    const suite = new TestSuite('AvatarTalkHead 台詞泡泡小 Q 頭 (PROG-2-10470)');

    suite.test('頭像尺寸跟字級走，沒頭像時不占寬', () => {
        assert.equals(53, avatarTalkHeadSize(24), '24 字級頭像約 53px');
        assert.equals(0, avatarTalkLeadingPx(24, false), '沒頭像左側寬度為 0');
        assert.equals(avatarTalkHeadSize(24) + avatarTalkHeadGap(24), avatarTalkLeadingPx(24, true), '有頭像＝頭像＋間距');
    });

    suite.test('Q 頭路徑：連字號轉底線，先扁平檔後 texture 子路徑', () => {
        const c = qheadCandidates('cao-cao');
        assert.equals('sprites/generals/qhead/cao_cao_qhead', c[0]);
        assert.equals('sprites/generals/qhead/cao_cao_qhead/texture', c[1]);
    });

    suite.test('框色：女粉紅、男與未知淺藍', () => {
        assert.equals(255, avatarTalkFrameColor('女').r, '女用粉紅');
        assert.equals(125, avatarTalkFrameColor('F').g, '英文 F 也是粉紅');
        assert.equals(120, avatarTalkFrameColor('男').r, '男用淺藍');
        assert.equals(120, avatarTalkFrameColor(undefined).r, '未知性別當男');
    });

    suite.test('有頭像時短句泡泡變寬；長句總寬仍不超過 maxWidth；leadingPx=0 與舊行為一致', () => {
        const base = { anchor: { x: 0, y: 0, width: 80, height: 80 }, canvasWidth: 1280, canvasHeight: 720, textLength: 4, fontSize: 24, maxWidth: 420, padding: 16, margin: 12 };
        const plain = layoutAvatarBubble(base);
        const withHead = layoutAvatarBubble({ ...base, leadingPx: avatarTalkLeadingPx(24, true) });
        assert.isTrue(withHead.width > plain.width, '短句有頭像時泡泡更寬');
        const longWithHead = layoutAvatarBubble({ ...base, textLength: 60, leadingPx: avatarTalkLeadingPx(24, true) });
        assert.isTrue(longWithHead.width <= 420, '長句總寬不超過 maxWidth');
        const none = layoutAvatarBubble({ ...base, leadingPx: 0 });
        assert.equals(plain.width, none.width, 'leadingPx=0 寬度不變');
        assert.equals(plain.height, none.height, 'leadingPx=0 高度不變');
    });

    return suite;
}
