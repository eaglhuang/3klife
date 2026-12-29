// @spec-source → 大廳系統規格書 doc_spec_0002 E-5（點武將聊天）；使用者裁定 2026-11-24「武將頭像點擊一定說話」；PROG-2-9885
/**
 * AvatarTalkBubble — 全遊戲共用的「點頭像說話」行為（View 層）。
 *
 * 用法：各畫面在頭像節點建好（或換人）後呼叫 bindAvatarTalk(node, generalId) 即可，其餘全共用：
 *   - 選句在 core/systems/AvatarTalk.ts（AI 快取 → 大廳台詞底稿 → i18n 保底，絕不沒聲）。
 *   - 全場只有一個泡泡節點（掛 Canvas 最上層、重複使用），同時最多一句；點泡泡立刻關掉，停留幾秒自動消失。
 *   - 同一個節點重複呼叫只更新 generalId，不重複掛監聽。事件不攔截，頭像原本的點擊功能（開詳情等）照常運作。
 * 戰場 HUD 頭像不在範圍（戰場交戰場專家）。
 *
 * Unity 對照：像一個全域 SpeechBubbleManager，頭像上掛 OnPointerClick → Manager.Show(general, anchor)。
 */
import { Button, Canvas, Color, Graphics, Label, Mask, Node, Sprite, UITransform, Vec2, Vec3, director, view, type SpriteFrame } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { sharedNpcDialogueCache } from '../../core/dialogue/NpcDialogueCache';
import { applyInsightFromDialogue } from '../../core/dialogue/InsightFlow';
import { FriendshipService } from '../../core/services/FriendshipService';
import {
    AVATAR_TALK_HOLD_SEC,
    AvatarTalkPicker,
    layoutAvatarBubble,
    rectsOverlap,
    talkAvoidCap,
    type CenterRect,
    type AvatarTalkResult,
    type AvatarTalkSituation,
} from '../../core/systems/AvatarTalk';
import { hallBubbleStyle } from '../../core/systems/HallPortraitLayout';
import { HallChatStore, parseChatBook } from '../../core/systems/HallChatLines';
import { parseCurrentEventBook, pickCurrentEventTalk, type CurrentEventBook } from '../../core/systems/HallCurrentEvents';
import { nationDef } from '../../core/systems/RivalNations';
import type { PairDialoguePick } from '../../core/dialogue/PairDialogueService';
import { LocalLobbyDialogueProvider, type LobbyDialogueProvider } from '../../core/systems/LobbyDialogueProvider';
import { UCUFLogger, LogCategory } from '../../core/utils/UCUFLogger';
import { tryToddlerBarkTap } from '../fun/FunToddlerBarkView';
import { generalGenderOf, borrowAvatarTalkHead } from './GeneralAvatarLoader';
import { borrowYouthOpeningPortrait } from './YouthPortraitLoader';
import { clearYouthStandIn, mountYouthStandIn, resolveYouthName } from './YouthStandIn';
import { avatarTalkHeadKey, loadAvatarTalkHead } from '../../core/systems/AvatarTalkHeadSource';
import { avatarTalkFrameColor, avatarTalkHeadSize, avatarTalkLeadingPx } from '../../core/systems/AvatarTalkHead';

const BUBBLE_NODE_NAME = 'AvatarTalkBubble';
const HEAD_NODE = 'AvatarTalkHead';
const HEAD_SPRITE_NODE = 'HeadSprite';
const HEAD_RING_NODE = 'HeadRing';
const HEAD_RING_WIDTH = 3;
/** 顯示後再把泡泡提到最上層的時間點（毫秒）：蓋過點擊後才開出的詳情面板 */
const RAISE_DELAYS_MS = [120, 400, 900, 1600];
/** 泡泡顯示期間，每隔這麼久檢查一次版面有沒有變（結果窗、操作列後來才出現）：壓到按鈕就重新擺位 */
const RELAYOUT_POLL_MS = 150;
const HALL_CHAT_PATH = 'data/hall-map/hall-chat-lines';
const HALL_CURRENT_EVENTS_PATH = 'data/hall-map/hall-current-events';
/** 閒聊時事句庫（PROG-2-11369）；第一次點頭像時非同步載入，之前不影響既有閒聊 */
let _currentEventBook: CurrentEventBook | null = null;
let _currentEventLoading = false;
const PADDING = 16;
const SCREEN_MARGIN = 12;
const FILL = new Color(28, 22, 16, 235);
const BORDER = new Color(214, 178, 96, 255);
const TEXT = new Color(250, 240, 214, 255);

/** 節點目前綁的武將；同一節點換人只改這裡 */
const _boundIds = new WeakMap<Node, { id: string; youth: boolean }>();

let _provider: LobbyDialogueProvider | null = null;
let _providerLoading: Promise<void> | null = null;
let _bubble: Node | null = null;
let _hideTimer: ReturnType<typeof setTimeout> | null = null;
/** 泡泡該顯示到的時間點；換頁流程若順手把泡泡關掉，這段時間內會再打開（點掉泡泡或到時間才算真的收） */
let _holdUntil = 0;
/** 目前這句泡泡的來源，版面變動（按鈕後來才顯示、頭像被收起）時用來重新擺位 */
let _current: { anchor: Node; text: string; anchorSig: string; generalId?: string; headKey?: string } | null = null;
/** 說話武將的小 Q 頭快取（id → 圖與框色）；frame 為 null 表示沒有任何可用頭像，泡泡不留頭像位 */
interface HeadEntry { frame: SpriteFrame | null; color: Color; release?: () => void; /** 少年取不到 Q 版時畫寫名字的暫代像（issue 5478） */ standInName?: string }
const _headCache = new Map<string, HeadEntry>();
const _headPending = new Set<string>();
let _headEpoch = 0;

/** 只留 keep 那一位的小 Q 頭，其餘歸還 */
function dropHeads(keep?: string): void {
    if (!keep || _headPending.size > (_headPending.has(keep) ? 1 : 0)) {
        _headEpoch++;
        _headPending.clear();
    }
    const sprite = _bubble?.isValid ? _bubble.getChildByName(HEAD_NODE)?.getChildByName(HEAD_SPRITE_NODE)?.getComponent(Sprite) : null;
    if (sprite) sprite.spriteFrame = null;
    for (const [id, entry] of _headCache) {
        if (id === keep) continue;
        entry.release?.();
        _headCache.delete(id);
    }
}
let _watchTimer: ReturnType<typeof setTimeout> | null = null;

const _picker = new AvatarTalkPicker({
    provider: () => _provider,
    // 大廳武將小人情境台詞（PROG-2-11230）：情境檔未載入時回 null，下一次點擊起就有
    situationLine: (generalId, situation, lastLineId) => services().dialogue.lobbyLineSource(() => services().i18n.currentLocale).pick(generalId, situation, lastLineId),
    // 好感段台詞（PROG-2-11236）：依友誼段（陌生／熟識／好友／摯友）選 greet；情境檔未載入時回 null，退回底稿
    affinityLine: (generalId, kind, friendship, lastLineId) => services().dialogue.affinityLineSource(() => services().i18n.currentLocale).pick(generalId, kind, friendship, lastLineId),
    // 換季／節慶當天的應景句（PROG-2-11273）：今天不是應景日時回 null
    festiveLine: (generalId, lastLineId) => services().dialogue.festiveLineSource(() => services().i18n.currentLocale).pick(generalId, lastLineId),
    // 閒聊時改說天下時事（PROG-2-11369）：只讀本季事件；機率在 hall-current-events.json
    currentEventLine: (generalId, lastLineId) => pickCurrentEventTalk({
        events: services().session.peekWorldEvents(),
        book: _currentEventBook,
        nationName: (id) => nationDef(id)?.name ?? id,
        locale: services().i18n.currentLocale,
        lastLineId,
        random: () => services().session.randomSource(),
    }),
    // 先用中台 v2 台詞（心情、好感、天下大勢吻合的那句），沒有才退回舊的 AI 快取（PROG-2-9964）
    cacheLine: (generalId) => services().dialogue.cachedLine(generalId, 'avatar-tap') ?? sharedNpcDialogueCache.latestFor(generalId, services().i18n.currentLocale),
    friendship: (generalId) => FriendshipService.getInstance().get(generalId),
    translate: (key) => services().i18n.t(key),
    random: () => services().session.randomSource(),
    nowMs: () => Date.now(),
    hour: () => new Date().getHours(),
});

/** 大廳建好台詞接口（含雲端殼）後交給這裡共用；沒呼叫過時頭像說話會自己載入本地底稿。 */
export function setAvatarTalkProvider(provider: LobbyDialogueProvider | null): void {
    _provider = provider;
}

/** 第一次需要時載入時事句庫；失敗就保持 null，閒聊照常 */
function ensureCurrentEventBook(): void {
    if (_currentEventBook || _currentEventLoading) return;
    _currentEventLoading = true;
    void services().resource.loadJson(HALL_CURRENT_EVENTS_PATH)
        .then((raw: unknown) => { _currentEventBook = parseCurrentEventBook(raw); })
        .catch(() => undefined)
        .finally(() => { _currentEventLoading = false; });
}

/** 還沒有台詞接口時載入本地底稿（內建＋本機快取）；載入期間點到的頭像先說保底句。 */
function ensureProvider(): void {
    if (_provider || _providerLoading) return;
    _providerLoading = services().resource.loadJson(HALL_CHAT_PATH)
        .then((raw: unknown) => {
            if (_provider) return;
            // 只讀內建底稿：本機快取與雲端同步由大廳建的那份接口負責（大廳一建好就會改用它）
            const store = new HallChatStore(parseChatBook(raw) ?? { version: 0, generic: [], generals: {} }, null);
            _provider = new LocalLobbyDialogueProvider(store);
        })
        .catch(() => undefined)
        .finally(() => { _providerLoading = null; });
}

/** 呼叫端明確帶入的頭像身分：youth 為 true 時小頭取少年圖（開場六位少年，issue 5478）；沒帶就是原本的成年頭像 */
export interface AvatarTalkBindOptions {
    readonly youth?: boolean;
}

/**
 * 讓這個頭像節點「點了就說話」。generalId 空白就不綁（沒有武將可說）。
 * 節點需有 UITransform 才收得到點擊（有 Sprite 的頭像都有）。
 */
export function bindAvatarTalk(node: Node | null | undefined, generalId: string | null | undefined, opts: AvatarTalkBindOptions = {}): void {
    if (!node || !node.isValid || !generalId) return;
    const first = !_boundIds.has(node);
    // 每次綁定都重寫身分旗標：換人或改綁成成年，不會沿用上一位的少年旗標
    _boundIds.set(node, { id: generalId, youth: opts.youth === true });
    if (!first) return;
    if (!node.getComponent(UITransform)) node.addComponent(UITransform);
    node.on(Node.EventType.TOUCH_END, () => {
        const bound = _boundIds.get(node);
        if (bound?.id) showAvatarTalk(node, bound.id, 'greet', { youth: bound.youth });
    });
}

/** 頭像上暫時沒有人（例如主將空缺）：點了不說話；之後再 bindAvatarTalk 即恢復 */
export function unbindAvatarTalk(node: Node | null | undefined): void {
    if (node && _boundIds.has(node)) _boundIds.set(node, { id: '', youth: false });
}

/** 立即讓某位武將在頭像節點旁說一句（也供測試與其他入口呼叫）。回傳實際說的結果。 */
export function showAvatarTalk(anchor: Node, generalId: string, situation: AvatarTalkSituation = 'greet', opts: AvatarTalkBindOptions = {}): AvatarTalkResult {
    // 未滿 5 歲的孩子：改出童言童語＋小動作（新手樂趣 FUN-01，PROG-2-10177），不走成人台詞
    if (tryToddlerBarkTap(anchor, generalId)) return { kind: 'cooldown' };
    ensureProvider();
    // 情境檔預載（非同步）：這次若還沒載好就走底稿，下一次點擊起用情境句
    void services().dialogue.lobbyLineSource(() => services().i18n.currentLocale).ensure(situation);
    // 好感段 greet 檔同樣預載（第一次點擊若還沒載好就走底稿，下一次起用好感句）
    if (situation === 'greet') void services().dialogue.affinityLineSource(() => services().i18n.currentLocale).ensure('greet');
    void services().dialogue.festiveLineSource(() => services().i18n.currentLocale).ensureCurrent();
    ensureCurrentEventBook();
    const result = _picker.speak(generalId, situation);
    if (result.kind === 'cooldown') return result;
    services().dialogue.prefetch(generalId, 'avatar-tap');
    const name = services().session.roster.find((general) => general.id === generalId)?.name;
    const text = name ? services().i18n.t('ui.avatarTalk.format', name, result.text) : result.text;
    presentBubble(anchor, text, AVATAR_TALK_HOLD_SEC, generalId, opts.youth === true);
    // AI 快取來的新台詞：沿用既有「有感而發」成就（同句、每日上限、友誼加成都在 recordInsightDialogue 裡判）
    if (result.source === 'cache') void applyInsightFromDialogue(generalId, result.text, name ?? generalId);
    return result;
}

/**
 * 兩位相鄰武將的同僚閒聊（PROG-2-11283）：由大廳在兩位武將相鄰時呼叫，節點 anchor 旁說甲方那一句。
 * 語系檔第一次需要時非同步載入，載入前回 null（下一次相鄰時就有句子），與情境台詞同一套延遲載入。
 */
export function showPairTalk(anchor: Node, generalId: string, partnerId: string): PairDialoguePick | null {
    const svc = services().dialogue.pairDialogueSource(() => services().i18n.currentLocale);
    void svc.ensure();
    const pick = svc.pick(generalId, partnerId);
    if (!pick) return null;
    presentBubble(anchor, pick.text, AVATAR_TALK_HOLD_SEC, pick.first);
    return pick;
}

/** 在任意節點旁顯示一句指定文字（任務派出等非「點頭像」的觸發點共用同一個泡泡；PROG-2-9966） */
export function showAvatarBubbleText(anchor: Node, text: string, holdSec: number = AVATAR_TALK_HOLD_SEC, generalId?: string): void {
    if (!anchor.isValid || !text) return;
    presentBubble(anchor, text, holdSec, generalId);
}

/** 立刻關掉泡泡（離開畫面、開面板時可呼叫） */
export function hideAvatarTalk(): void {
    closeBubble('hide');
}

/** 泡泡收掉的原因：點泡泡（tap）、停留時間到（timeout）、程式呼叫隱藏（hide） */
export type AvatarBubbleCloseReason = 'tap' | 'timeout' | 'hide';

function closeBubble(reason: AvatarBubbleCloseReason): void {
    _holdUntil = 0;
    _current = null;
    stopWatch();
    if (_hideTimer) {
        clearTimeout(_hideTimer);
        _hideTimer = null;
    }
    if (_bubble?.isValid) _bubble.active = false;
    dropHeads();
}

/**
 * 泡泡要掛的根節點：優先是頭像所在的 Canvas（多個 Canvas／畫面宿主時，座標與層級才跟頭像一致），
 * 找不到就用場景的 Canvas，再不行用頭像最上層的祖先。
 */
function rootOf(anchor: Node): Node | null {
    let cursor: Node | null = anchor.parent;
    let top: Node | null = null;
    while (cursor) {
        if (cursor.getComponent(Canvas)) return cursor;
        if (cursor.parent && !cursor.parent.parent) top = cursor;
        cursor = cursor.parent;
    }
    return anchor.scene?.getComponentInChildren(Canvas)?.node ?? director.getScene()?.getComponentInChildren(Canvas)?.node ?? top;
}

/** 泡泡節點只建一次（場景換掉被銷毀時才重建）；掛在頭像所屬根節點最上層 */
function ensureBubble(root: Node): Node {
    if (_bubble?.isValid) {
        if (_bubble.parent !== root) {
            _bubble.removeFromParent();
            root.addChild(_bubble);
        }
        return _bubble;
    }
    const node = new Node(BUBBLE_NODE_NAME);
    node.layer = root.layer;
    node.addComponent(UITransform);
    node.addComponent(Graphics);
    const labelNode = new Node('Text');
    labelNode.layer = root.layer;
    labelNode.addComponent(UITransform);
    const label = labelNode.addComponent(Label);
    label.color = TEXT;
    label.overflow = Label.Overflow.RESIZE_HEIGHT;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableWrapText = true;
    node.addChild(labelNode);
    // 說話武將的小 Q 頭：圓形遮罩＋Sprite，預設隱藏（沒有頭像就不顯示）；金框另一層蓋在頭像上
    const head = new Node(HEAD_NODE);
    head.layer = root.layer;
    head.addComponent(UITransform);
    head.addComponent(Mask).type = Mask.Type.GRAPHICS_ELLIPSE;
    const headSprite = new Node(HEAD_SPRITE_NODE);
    headSprite.layer = root.layer;
    headSprite.addComponent(UITransform);
    headSprite.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
    head.addChild(headSprite);
    head.active = false;
    node.addChild(head);
    const ring = new Node(HEAD_RING_NODE);
    ring.layer = root.layer;
    ring.addComponent(UITransform);
    ring.addComponent(Graphics);
    ring.active = false;
    node.addChild(ring);
    // 點泡泡就關掉（泡泡只吃泡泡範圍內的點擊，不擋其他按鈕）
    node.on(Node.EventType.TOUCH_END, () => closeBubble('tap'));
    root.addChild(node);
    _bubble = node;
    return node;
}

/** 世界座標矩形 → 根節點本地的中心矩形 */
function toLocalRect(root: Node, ui: UITransform): CenterRect {
    const box = ui.getBoundingBoxToWorld();
    const center = new Vec3();
    root.inverseTransformPoint(center, new Vec3(box.x + box.width / 2, box.y + box.height / 2, 0));
    const scale = root.getWorldScale();
    return { x: center.x, y: center.y, width: box.width / (scale.x || 1), height: box.height / (scale.y || 1) };
}

/** 收集畫面上可見的按鈕範圍（排除包含頭像的整列按鈕與大面積容器），泡泡擺位時避開 */
function collectButtonRects(root: Node, anchor: Node | null, bubble: Node, maxW: number, maxH: number): CenterRect[] {
    const rects: CenterRect[] = [];
    const stack: Node[] = [root];
    while (stack.length > 0) {
        const node = stack.pop()!;
        if (!node.activeInHierarchy || node === bubble) continue;
        const button = node.getComponent(Button);
        if (button && button.enabled && button.interactable && (!anchor || (!anchor.isChildOf(node) && node !== anchor))) {
            const ui = node.getComponent(UITransform);
            if (ui) {
                const rect = toLocalRect(root, ui);
                if (rect.width > 0 && rect.height > 0 && rect.width <= maxW && rect.height <= maxH) rects.push(rect);
            }
        }
        for (const child of node.children) stack.push(child);
    }
    return rects;
}

/** 根節點的畫布尺寸與原點偏移（有 UITransform 時以其錨點換算，讓座標原點落在畫面中心） */
interface CanvasInfo { w: number; h: number; shift: Vec2 }
function canvasInfo(root: Node): CanvasInfo {
    const rootUi = root.getComponent(UITransform);
    const visible = view.getVisibleSize();
    const w = rootUi && rootUi.width > 0 ? rootUi.width : visible.width;
    const h = rootUi && rootUi.height > 0 ? rootUi.height : visible.height;
    return { w, h, shift: rootUi ? new Vec2((0.5 - rootUi.anchorX) * w, (0.5 - rootUi.anchorY) * h) : new Vec2(0, 0) };
}

/** 節點在根節點裡的矩形（以畫面中心為原點） */
function centeredRect(root: Node, node: Node, info: CanvasInfo): CenterRect | null {
    const ui = node.getComponent(UITransform);
    if (!ui) return null;
    const raw = toLocalRect(root, ui);
    return { ...raw, x: raw.x - info.shift.x, y: raw.y - info.shift.y };
}

/** 目前要避開的按鈕範圍（以畫面中心為原點） */
function avoidRects(root: Node, anchor: Node | null, bubble: Node, info: CanvasInfo): CenterRect[] {
    const cap = talkAvoidCap(info.w, info.h);
    return collectButtonRects(root, anchor, bubble, cap.maxW, cap.maxH)
        .map((r) => ({ ...r, x: r.x - info.shift.x, y: r.y - info.shift.y }));
}

/**
 * 依「錨點矩形」與目前的按鈕範圍擺好泡泡並畫出來。
 * 錨點可以是真的頭像，也可以是頭像被收起時改用的畫面頂端虛擬錨點。
 */
/** 目前這句泡泡要帶的小 Q 頭（已載入且有圖才有） */
function currentHead(): HeadEntry | null {
    const key = _current?.headKey;
    if (!key) return null;
    const entry = _headCache.get(key);
    return entry?.frame || entry?.standInName !== undefined ? entry : null;
}

/** 依泡泡矩形擺頭像與金框（沒有頭像就整組隱藏） */
/** 目前泡泡的字級與寬度：跟大廳小人講話時放大 */
function currentStyle(): { fontSize: number; maxWidth: number } {
    return hallBubbleStyle(_current?.anchor.name);
}

function paintHead(bubble: Node, rect: { width: number }, head: HeadEntry | null): void {
    const headNode = bubble.getChildByName(HEAD_NODE);
    const ringNode = bubble.getChildByName(HEAD_RING_NODE);
    if (!headNode || !ringNode) return;
    headNode.active = !!head;
    ringNode.active = !!head;
    if (!head) { clearYouthStandIn(headNode); return; }
    const size = avatarTalkHeadSize(currentStyle().fontSize);
    const x = -rect.width / 2 + PADDING + size / 2;
    headNode.setPosition(x, 0, 0);
    headNode.getComponent(UITransform)!.setContentSize(size, size);
    const spriteNode = headNode.getChildByName(HEAD_SPRITE_NODE)!;
    if (head.frame) {
        clearYouthStandIn(headNode);
        spriteNode.active = true;
        spriteNode.getComponent(UITransform)!.setContentSize(size, size);
        spriteNode.getComponent(Sprite)!.spriteFrame = head.frame;
    } else {
        // 少年取不到 Q 版：寫名字的圓底暫代像（不留成年圖；名字太長在小頭裡縮字）
        spriteNode.active = false;
        mountYouthStandIn(headNode, size, size, head.standInName ?? '');
    }
    ringNode.setPosition(x, 0, 0);
    const g = ringNode.getComponent(Graphics)!;
    g.clear();
    g.strokeColor = head.color;
    g.lineWidth = HEAD_RING_WIDTH;
    g.circle(0, 0, size / 2);
    g.stroke();
}

/** 性別 → 框色（純邏輯回傳 rgb，這裡轉成 cc Color，不完整物件 alpha 會是 NaN 而看不到金框） */
function frameColorOf(gender?: string | null): Color {
    const c = avatarTalkFrameColor(gender);
    return new Color(c.r, c.g, c.b, 255);
}

/** 載入說話武將的小 Q 頭；載好後若還是同一位武將的泡泡，就重擺一次把頭像位留出來 */
function loadHeadFor(generalId: string, youth: boolean, key: string): void {
    if (_headCache.has(key) || _headPending.has(key)) return;
    _headPending.add(key);
    const epoch = _headEpoch;
    // 呼叫端明確帶 youth（開場少年，issue 5478）才取少年圖；沒帶就取原本成年頭像。快取鍵已依身分分開。
    Promise.all([loadAvatarTalkHead(generalId, youth, { youth: borrowYouthOpeningPortrait, adult: borrowAvatarTalkHead }), generalGenderOf(generalId), youth ? resolveYouthName(generalId) : Promise.resolve('')])
        .then(([art, gender, name]) => {
            // 泡泡已收掉：晚到的圖當場還
            if (epoch !== _headEpoch) { art?.release(); return; }
            // 少年頁沒拿到 Q 版（art 為 null）：改畫寫名字的暫代像，絕不退回成年圖
            // 名字拿不到就空字串（只畫圓底），絕不把 id 畫上去
            const standInName = youth && !art ? name : undefined;
            _headCache.set(key, { frame: art?.frame ?? null, color: frameColorOf(gender), release: art?.release, standInName });
        })
        .catch(() => { if (epoch === _headEpoch) _headCache.set(key, { frame: null, color: frameColorOf(undefined), standInName: youth ? '' : undefined }); })
        .finally(() => {
            if (epoch !== _headEpoch) return;
            _headPending.delete(key);
            if (_current?.headKey === key) refreshBubble(true);
        });
}

function layoutBubble(root: Node, bubble: Node, anchorRect: CenterRect, text: string, avoid: readonly CenterRect[], info: CanvasInfo): void {
    const head = currentHead();
    const { fontSize, maxWidth } = currentStyle();
    const leading = avatarTalkLeadingPx(fontSize, head !== null);
    const rect = layoutAvatarBubble({
        anchor: anchorRect,
        canvasWidth: info.w,
        canvasHeight: info.h,
        textLength: text.length,
        fontSize,
        maxWidth,
        padding: PADDING,
        margin: SCREEN_MARGIN,
        avoid,
        leadingPx: leading,
    });
    const labelNode = bubble.getChildByName('Text')!;
    const label = labelNode.getComponent(Label)!;
    const font = services().i18n.getFont('body');
    if (font) label.font = font;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.3);
    label.string = text;
    // 文字區扣掉左側頭像位，中心右移半個頭像位
    labelNode.setPosition(leading / 2, 0, 0);
    labelNode.getComponent(UITransform)!.setContentSize(rect.width - PADDING * 2 - leading, rect.height - PADDING * 2);
    paintHead(bubble, rect, head);

    bubble.getComponent(UITransform)!.setContentSize(rect.width, rect.height);
    bubble.setPosition(rect.x + info.shift.x, rect.y + info.shift.y, 0);
    const g = bubble.getComponent(Graphics)!;
    g.clear();
    g.fillColor = FILL;
    g.strokeColor = BORDER;
    g.lineWidth = 3;
    g.roundRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height, 14);
    g.fill();
    g.stroke();
    UCUFLogger.info(LogCategory.UI, `[AvatarTalk] root=${root.name} side=${rect.side} overlap=${Math.round(rect.overlap)} → ${text.slice(0, 24)}`);
}

function anchorSignature(rect: CenterRect): string {
    return [rect.x, rect.y, rect.width, rect.height].map((v) => Math.round(v)).join(',');
}

function presentBubble(anchor: Node, text: string, holdSec: number = AVATAR_TALK_HOLD_SEC, generalId?: string, youth = false): void {
    const root = rootOf(anchor);
    if (!root || !anchor.getComponent(UITransform)) return;
    const bubble = ensureBubble(root);
    const info = canvasInfo(root);
    const anchorRect = centeredRect(root, anchor, info)!;
    const headKey = generalId ? avatarTalkHeadKey(generalId, youth) : undefined;
    _current = { anchor, text, anchorSig: anchorSignature(anchorRect), generalId, headKey };
    dropHeads(headKey);
    if (generalId && headKey) loadHeadFor(generalId, youth, headKey);
    layoutBubble(root, bubble, anchorRect, text, avoidRects(root, anchor, bubble, info), info);

    bubble.active = true;
    _holdUntil = Date.now() + holdSec * 1000;
    raiseBubble(root);
    // 點頭像可能同時開了詳情／換頁（新面板會蓋在上面）：稍後再提到最上層，讓泡泡不被蓋掉，順便依新版面重擺
    for (const delay of RAISE_DELAYS_MS) {
        setTimeout(() => {
            if (!_bubble?.isValid || Date.now() >= _holdUntil) return;
            if (!_bubble.active) _bubble.active = true;
            refreshBubble();
            raiseBubble(_bubble.parent);
        }, delay);
    }
    startWatch();
    if (_hideTimer) clearTimeout(_hideTimer);
    _hideTimer = setTimeout(() => {
        _hideTimer = null;
        closeBubble('timeout');
    }, holdSec * 1000);
}

function stopWatch(): void {
    if (_watchTimer) {
        clearTimeout(_watchTimer);
        _watchTimer = null;
    }
}

/** 泡泡還在時定期檢查版面：通用規則「彈出泡泡要避開主要操作列」，操作列比泡泡晚出現也一樣 */
function startWatch(): void {
    stopWatch();
    const tick = (): void => {
        _watchTimer = null;
        if (!_bubble?.isValid || !_bubble.active || Date.now() >= _holdUntil) return;
        refreshBubble();
        _watchTimer = setTimeout(tick, RELAYOUT_POLL_MS);
    };
    _watchTimer = setTimeout(tick, RELAYOUT_POLL_MS);
}

/**
 * 重新檢查泡泡位置：
 *   - 頭像還在畫面上：頭像移動了，或泡泡壓到按鈕，才重擺（沒變就不動，避免每次都重畫）。
 *   - 頭像被收起（例如宿命十連從高光轉結果窗、武將展示區收起）：搬到畫面頂端，同樣避開按鈕。
 */
function refreshBubble(force: boolean = false): void {
    const bubble = _bubble;
    const current = _current;
    if (!bubble?.isValid || !current || !bubble.active) return;
    const { anchor, text } = current;
    if (!anchor.isValid || !anchor.activeInHierarchy) {
        rehomeBubble(text);
        return;
    }
    const root = rootOf(anchor);
    if (!root) return;
    if (bubble.parent !== root) ensureBubble(root);
    const info = canvasInfo(root);
    const anchorRect = centeredRect(root, anchor, info);
    const bubbleRect = centeredRect(root, bubble, info);
    if (!anchorRect || !bubbleRect) return;
    const avoid = avoidRects(root, anchor, bubble, info);
    const moved = anchorSignature(anchorRect) !== current.anchorSig;
    if (!force && !moved && !avoid.some((box) => rectsOverlap(bubbleRect, box))) return;
    current.anchorSig = anchorSignature(anchorRect);
    layoutBubble(root, bubble, anchorRect, text, avoid, info);
}

/**
 * 點頭像同時換了頁（例如名冊列頭像 → 進詳情、宿命十連轉結果窗）：原頁整個收起，掛在那頁底下的泡泡會跟著看不到。
 * 這時把泡泡搬到目前還在畫面上的最上層 Canvas，優先擺在上方正中（詳情頁此處是空的），並避開畫面上的按鈕，讓話仍然看得到。
 */
function rehomeBubble(text: string): void {
    const bubble = _bubble;
    const scene = director.getScene();
    if (!bubble?.isValid || !scene) return;
    const canvases = scene.getComponentsInChildren(Canvas).filter((c) => c.node.activeInHierarchy);
    const root = canvases.length > 0 ? canvases[canvases.length - 1].node : null;
    if (!root) return;
    if (bubble.parent !== root) {
        bubble.removeFromParent();
        root.addChild(bubble);
    }
    const info = canvasInfo(root);
    // 虛擬錨點：畫面頂端的一個點，泡泡優先排在它下方
    const topAnchor: CenterRect = { x: 0, y: info.h / 2 - SCREEN_MARGIN - 40, width: 1, height: 1 };
    layoutBubble(root, bubble, topAnchor, text, avoidRects(root, null, bubble, info), info);
}

function raiseBubble(root: Node | null): void {
    if (root?.isValid && _bubble?.isValid) _bubble.setSiblingIndex(root.children.length - 1);
}
