// @spec-source → PROG-2-12792（開場邀約小卡）
/**
 * OpeningInviteCard — 開場邀約小卡（大廳疊層；判斷全在 OpeningStory，這裡只畫與接線）
 *
 *  - 樣式沿用路人泡泡（PasserbyTalkLayer）：米白底、棕邊、棕字；女主角未成年，只放名字，不放立繪。
 *  - 「前往」一律開大街直接叫做豆腐（開場版），不經店面、與店開不開無關。豆腐載得進 → 開；玩完才記完成。
 *  - 豆腐載不進 → 跳過（收卡、不記完成）；路線不通 → 根本不顯示卡。
 *  - 「關閉」：卡收起，不算完成；正事清單的「前往」仍可用。
 */
import { BlockInputEvents, Color, director, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { canOpenTofuLayer, dismissInvite, inviteDoneAfterTofu, freshInviteVisit, goInvite, openingLetterFlagged, openingLineVars, openingLineZh, planInviteEntry } from '../../../core/systems/OpeningStory';
import type { InviteEntry, InviteModel, InviteVisitMemory } from '../../../core/systems/OpeningStory';
import { TofuInstance, TOFU_DEF } from '../../../core/life/skillplay/games/TofuPlay';
import type { SkillPlayEntry } from '../../../core/life/skillplay/SkillPlayTypes';
import { withPlayFallback } from '../../../core/life/skillplay/SkillPlayZhFallback';
import generalsJson from '../../../../resources/data/generals.json';
import { LifeSkillPlayView } from './LifeSkillPlayView';
import { LifeProtoScene } from './LifeProtoScene';
import { LAYER_NODE, openStreetEntry } from './LifeStreetEntry';
import { hexToColor, makeBox, makeButtonLabel, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

const CARD_W = 640;
const CARD_H = 420;
const BTN_W = 240;
const BTN_H = 70;
const INK = new Color(52, 36, 22, 255);
const CREAM = new Color(255, 250, 236, 245);
const EDGE = new Color(150, 112, 62, 255);
const GO_FILL = hexToColor('8A5A2B');
const CLOSE_FILL = new Color(214, 196, 158, 255);
/** 等大街場景掛上來的次數與間隔（秒）：約 3 秒，超過就放棄，卡留著 */
const WAIT_TRIES = 30;
const WAIT_SEC = 0.1;
/** 開場版豆腐的玩法區（相對覆蓋層的比例） */
const TOFU_RECT: readonly [number, number, number, number] = [0.12, 0.12, 0.76, 0.76];
const TOFU_OPENING_ENTRY: SkillPlayEntry = { def: TOFU_DEF, create: (rng) => new TofuInstance(rng, true) };

/** 本次大廳訪問的邀約記憶（不存檔）；回大廳時由 resetOpeningInviteVisit 一次清回空白 */
let inviteVisit: InviteVisitMemory = freshInviteVisit();
/** 修正 5：「前往」進行中（等大街、或豆腐層還開著）→ 不再開第二層；豆腐拆層、或等不到大街時清掉 */
let tofuPending = false;
export function openingInviteVisit(): InviteVisitMemory { return inviteVisit; }
export function resetOpeningInviteVisit(): void { inviteVisit = freshInviteVisit(); }

/** 卡片收掉（跳過、關閉或完成）：卡 destroy、記下已結束（跳過另記 skipped），並通知掛載端把欄位清成 null */
function settle(card: Node, model: InviteModel, onGone: () => void, skipped: boolean): void {
    inviteVisit = dismissInvite(model, inviteVisit, skipped).memory;
    if (card.isValid) card.destroy();
    onGone();
}

/** 小遊戲載得進來：能建出開場版的豆腐實例就算 */
function tofuLoadable(): boolean {
    try {
        return new TofuInstance(Math.random, true) instanceof TofuInstance;
    } catch {
        return false;
    }
}

/** 按「前往」當下的路線：只看豆腐載不載得進（不看店開與否、不經店面） */
function planNow(): InviteEntry {
    return planInviteEntry({ tofuLoadable: tofuLoadable() });
}

/** 台詞裡的 {變數} 換掉（稱呼目前固定「主公」） */
function lineText(keys: readonly string[]): string {
    const vars = openingLineVars('');
    return keys.map((k) => openingLineZh(k).replace(/\{([^}]+)\}/g, (m, name: string) => vars[name] ?? m)).join('\n');
}

function heroineNameOf(heroineId: string): string {
    const list = generalsJson as unknown as { id: string; name: string }[];
    return list.find((g) => g.id === heroineId)?.name ?? heroineId;
}

/** 大街層掛上來後才能叫店；等不到就回 null */
function whenStreetReady(canvas: Node, done: (scene: LifeProtoScene) => void, tries = WAIT_TRIES, giveUp?: () => void): void {
    if (!canvas.isValid) { giveUp?.(); return; }
    const scene = canvas.getChildByName(LAYER_NODE)?.getComponent(LifeProtoScene);
    if (scene) { done(scene); return; }
    if (tries <= 0) { giveUp?.(); return; }
    setTimeout(() => whenStreetReady(canvas, done, tries - 1, giveUp), WAIT_SEC * 1000);
}

/** 開場版豆腐：蓋一層暗幕，玩法區照 LifeSkillPlayView 的版面，每幀 tick，結束即拆 */
function startOpeningTofu(canvas: Node, onFinish?: () => void): void {
    const cui = canvas.getComponent(UITransform);
    if (!cui) return;
    const overlay = newUiNode('OpeningTofuPlay', canvas);
    overlay.getComponent(UITransform)!.setContentSize(cui.width, cui.height);
    overlay.setPosition(-cui.width * cui.anchorX, -cui.height * cui.anchorY, 0);
    // 修正 3：暗幕擋住點擊，不穿到後面的大廳
    const scrim = makeBox(overlay, 'Scrim', new Color(0, 0, 0, 160));
    scrim.addComponent(BlockInputEvents);
    placeBox(scrim, 0, 0, cui.width, cui.height);
    const s = services();
    const t = withPlayFallback((k, ...a) => s.i18n.t(k, ...a));
    const stop = (): void => {
        director.getScheduler().unschedule(tick, overlay);
        if (overlay.isValid) overlay.destroy();
        tofuPending = false;
    };
    const finish = (): void => {
        stop();
        // 豆腐玩完才記邀約完成（修正 2：onFinish 一律傳入，由 inviteDoneAfterTofu 把關）
        onFinish?.();
    };
    const view = new LifeSkillPlayView(overlay, TOFU_RECT, TOFU_OPENING_ENTRY, t, Math.random, finish);
    const tick = (dt: number): void => {
        if (!overlay.isValid) { director.getScheduler().unschedule(tick, overlay); return; }
        view.tick(dt);
    };
    director.getScheduler().schedule(tick, overlay, 0);
    // 修正 4：豆腐層右上角「離開」：拆層、不記完成（中途離開沿用跳過規則）
    const leaveBtn = makeBox(overlay, 'LeaveButton', CLOSE_FILL);
    placeBox(leaveBtn, cui.width - 20 - BTN_W, cui.height - 20 - BTN_H, BTN_W, BTN_H);
    makeButtonLabel(leaveBtn, INK, s.i18n.t('life.shop_roster.leave'), BTN_W, BTN_H, 32);
    onTapButton(leaveBtn, () => stop());
}

/** 按「前往」：一律開大街叫豆腐（不經店面）；豆腐載不進就跳過收卡；豆腐開得起來才收卡（完成，玩完才記） */
function goFromCard(canvas: Node, card: Node, model: InviteModel, onGone: () => void): void {
    const { venueId } = goInvite(model);
    if (venueId === null) return;
    // 修正 5：已有一次「前往」在跑（等大街或豆腐層開著）→ 忽略連按，不疊第二層
    if (!canOpenTofuLayer({ pending: tofuPending })) return;
    const entry = planNow();
    if (entry.kind === 'skip') { settle(card, model, onGone, true); return; }
    // 第一封信旗標開：豆腐玩完才記完成（GameSession 掛鉤寫入；中途離開→邀約還在）
    const flagOn = openingLetterFlagged();
    if (flagOn) services().session.setOpeningInviteRoute(entry.kind);
    if (!flagOn) void services().session.markOpeningInviteDone();
    tofuPending = true;
    openStreetEntry(canvas);
    whenStreetReady(canvas, () => {
        // 修正 2：豆腐玩完一定記邀約完成（寫既有 seen 鍵，重複寫不影響）；中途離開不記
        startOpeningTofu(canvas, () => {
            if (inviteDoneAfterTofu({ finished: true, leftEarly: false })) void services().session.markOpeningInviteDone();
        });
        settle(card, model, onGone, false);
    }, WAIT_TRIES, () => { tofuPending = false; });
}

/** 大廳重排（直橫屏切換）：只改尺寸與位置，不重建節點 */
export function relayoutOpeningInviteCard(root: Node): void {
    const cui = root.parent?.getComponent(UITransform);
    const rui = root.getComponent(UITransform);
    if (!cui || !rui || !root.isValid) return;
    const W = cui.width;
    const H = cui.height;
    rui.setContentSize(W, H);
    root.setPosition(-W * cui.anchorX, -H * cui.anchorY, 0);
    const scrim = root.getChildByName('Scrim');
    if (scrim) placeBox(scrim, 0, 0, W, H);
    const panel = root.getChildByName('Panel');
    if (panel) placeBox(panel, (W - CARD_W) / 2, (H - CARD_H) / 2, CARD_W, CARD_H);
}

/** 掛上一張邀約小卡；路線全不通（skip）或模型不是 shown 時回 null、不顯示。卡收掉（跳過、關閉、完成）時呼叫 onGone */
export function openOpeningInviteCard(canvas: Node, model: InviteModel, onGone: () => void): Node | null {
    if (model.state !== 'shown' || planNow().kind === 'skip') return null;
    const cui = canvas.getComponent(UITransform);
    if (!cui) return null;
    const W = cui.width;
    const H = cui.height;
    const root = newUiNode('OpeningInviteCard', canvas);
    root.getComponent(UITransform)!.setContentSize(W, H);
    root.setPosition(-W * cui.anchorX, -H * cui.anchorY, 0);
    // 修正 3：卡片暗幕擋住點擊
    const scrim = makeBox(root, 'Scrim', new Color(0, 0, 0, 110));
    scrim.addComponent(BlockInputEvents);
    placeBox(scrim, 0, 0, W, H);

    const px = (W - CARD_W) / 2;
    const py = (H - CARD_H) / 2;
    const panel = newUiNode('Panel', root);
    placeBox(panel, px, py, CARD_W, CARD_H);
    const g = panel.addComponent(Graphics);
    g.fillColor = CREAM;
    g.strokeColor = EDGE;
    g.lineWidth = 4;
    g.roundRect(2, 2, CARD_W - 4, CARD_H - 4, 24);
    g.fill();
    g.stroke();

    // 名字牌（未成年：不放立繪）
    const name = makeLabel(panel, 'Name', 40, INK);
    placeBox(name.node, 40, CARD_H - 84, CARD_W - 80, 56);
    name.string = heroineNameOf(model.heroineId);

    const body: Label = makeLabel(panel, 'Line', 30, INK, 'left');
    body.enableWrapText = true;
    body.verticalAlign = Label.VerticalAlign.TOP;
    placeBox(body.node, 40, BTN_H + 60, CARD_W - 80, CARD_H - BTN_H - 60 - 110);
    body.string = lineText(model.lineKeys);

    const goBtn = makeBox(panel, 'GoButton', GO_FILL);
    placeBox(goBtn, 60, 36, BTN_W, BTN_H);
    makeButtonLabel(goBtn, CREAM, '前往', BTN_W, BTN_H, 32);
    onTapButton(goBtn, () => goFromCard(canvas, root, model, onGone));

    const closeBtn = makeBox(panel, 'CloseButton', CLOSE_FILL);
    placeBox(closeBtn, CARD_W - 60 - BTN_W, 36, BTN_W, BTN_H);
    makeButtonLabel(closeBtn, INK, '關閉', BTN_W, BTN_H, 32);
    onTapButton(closeBtn, () => settle(root, model, onGone, false));
    return root;
}
