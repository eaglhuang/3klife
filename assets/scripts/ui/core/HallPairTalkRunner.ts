// @spec-source → 大廳相鄰武將互聊（PROG-2-11395）
/**
 * HallPairTalkRunner — 大廳兩位相鄰、好感夠高的武將互相說一組一問一答。
 *
 * 由大廳的自言自語排程（LobbyAvatarTalkController.tick）呼叫：找出相鄰組合、擲機率、
 * 先讓甲方說一句，約 2 秒後乙方回一句。句庫與機率在 data/hall-map/hall-pair-talk.json。
 * 純挑句邏輯在 core/systems/HallPairTalk.ts；這裡只負責讀檔、找錨點、顯示泡泡。
 */
import type { Node } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { FriendshipService } from '../../core/services/FriendshipService';
import { AVATAR_TALK_HOLD_SEC } from '../../core/systems/AvatarTalk';
import { nearbyPairIds, parseHallPairBook, pickHallPairTalk, type HallPairBook, type HallPairPoint } from '../../core/systems/HallPairTalk';
import { isAdultId } from '../../core/systems/AdultGate';
import { showAvatarBubbleText } from './AvatarTalkBubble';

const HALL_PAIR_TALK_PATH = 'data/hall-map/hall-pair-talk';
/** 甲方說完後，乙方回話的延遲（毫秒） */
const REPLY_DELAY_MS = 2200;

/** 大廳舞台（HallStageCrowd）提供的最小介面：在場武將的座標與頭像錨點 */
export interface HallPairCrowd {
    nearbyPoints(): readonly HallPairPoint[];
    talkAnchorOf(generalId: string): Node | null;
}

let _book: HallPairBook | null = null;
let _bookLoading = false;

function ensureBook(): void {
    if (_book || _bookLoading) return;
    _bookLoading = true;
    void services().resource.loadJson(HALL_PAIR_TALK_PATH)
        .then((raw: unknown) => { _book = parseHallPairBook(raw); })
        .catch(() => undefined)
        .finally(() => { _bookLoading = false; });
}

/** 試著讓一對相鄰武將互聊；成功說出第一句回 true，沒說成（機率沒中、沒有符合的對、找不到錨點）回 false。 */
export function tryHallPairTalk(crowd: HallPairCrowd): boolean {
    ensureBook();
    if (!_book) return false;
    const svc = services().dialogue.pairDialogueSource(() => services().i18n.currentLocale);
    void svc.ensure();
    const pick = pickHallPairTalk({
        pairs: nearbyPairIds(crowd.nearbyPoints(), _book.minDistance).filter(([a, b]) => isAdultId(a) && isAdultId(b)),
        book: _book,
        relationOf: (a, b) => svc.relationOf(a, b),
        friendshipOf: (a, b) => FriendshipService.getInstance().getPair(a, b),
        locale: services().i18n.currentLocale,
        random: () => services().session.randomSource(),
    });
    if (!pick) return false;
    const anchorA = crowd.talkAnchorOf(pick.first);
    const anchorB = crowd.talkAnchorOf(pick.second);
    if (!anchorA || !anchorB) return false;
    showAvatarBubbleText(anchorA, pick.firstText, AVATAR_TALK_HOLD_SEC, pick.first);
    setTimeout(() => {
        if (anchorB.isValid) showAvatarBubbleText(anchorB, pick.secondText, AVATAR_TALK_HOLD_SEC, pick.second);
    }, REPLY_DELAY_MS);
    return true;
}
