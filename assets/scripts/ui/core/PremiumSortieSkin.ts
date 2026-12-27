// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)；尊爵外觀（樣稿甲）
/**
 * PremiumSortieSkin — 把出征編制畫面換成尊爵共用元件的外觀。
 * 只管外觀：版位全在 sortie-setup-main(.portrait).json，按鈕事件與文字仍是原本的節點。可重複呼叫。
 */
import { Button, Color, Graphics, ImageAsset, Label, Node, Sprite, SpriteFrame, Texture2D, UITransform, Widget } from 'cc';
import { GeneralArtView } from '../components/GeneralArtView';
import { MaterialPlate } from '../components/MaterialPlate';
import { PremiumKit } from '../components/PremiumKit';
import { PremiumPlaque } from '../components/PremiumPlaque';
import { paintTallyCard } from '../components/TallyCardPainter';
import { TallyVerdictTag } from '../components/TallyVerdictTag';
import type { TallyVerdict } from '../../core/systems/TallyMatchup';
import type { TallyCardData } from '../../shared/TallyCardContract';
import { services } from '../../core/managers/ServiceLoader';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { STAT_ICONS } from '../../shared/StatIconConfig';
import { currentScreenCssScale } from './ReadableText';
import { dressMarblePanel } from './MarblePanelSkin';
import { dressPremiumFrame, dressPremiumPlate, hidePremiumBackground } from './PremiumPageSkin';
import type { UITemplateBinder } from './UITemplateBinder';
import type { PremiumButtonKind } from './PremiumKitLogic';
import { PREMIUM_LINE_ICONS } from './PremiumLineIcons';
import { sortieMarblePanels } from './SortieMarblePanels';
import type { SortieLeadStats } from './SortieSetupController';
import { sortieTroopArtPath } from './SortieTroopArt';

/** 虎符圖鑑內容：兵種名 → 現有卡圖 */
const CODEX_JSON = 'ui-spec/content/elite-troop-codex-v1';

/** 重要的才有顏色：金只給「出戰」、寶藍只給「一鍵最佳」 */
const BUTTON_KINDS: Readonly<Record<string, PremiumButtonKind>> = { btnConfirmSortie: 'primary', btnBestLineup: 'secondary' };

/** 其餘按鈕一律白瓷 */
const WHITE_BUTTONS = ['btnMore', 'btnCloseSortie', 'btnUndoBestLineup'];

/** 按鈕 id → 字上方的線圖示 */
const BUTTON_ICONS: Readonly<Record<string, string>> = { btnCloseSortie: PREMIUM_LINE_ICONS.back };

/** 沒有底板的可點區：人物半身像、卡組 */
const BARE_BUTTONS = ['btnPickLead', 'btnPickStrategist', 'btnPickDeputy', 'btnPickDeck'];

/** 置中的文字；其餘照版面靠左 */
const CENTERED = ['sortieCommander', 'strategistTitle', 'strategistName', 'strategistEffect', 'strategistSkillHint', 'deputyTitle', 'deputyName', 'deputyEffect', 'deputySkillHint'];

/** 頁面底圖：戰場，壓暗一層讓面板跳出來 */
const BACKDROP_ART = 'textures/bg_normal_day';
const BACKDROP_TINT = new Color(168, 162, 152, 255);

/** 標題字級（版面單位）：手機上約 19px */
const TITLE_FONT = 54;

const INK = new Color(44, 38, 34, 255);
const PORTRAIT_BACK = new Color(214, 203, 182, 255);
const GOLD_LINE = new Color(196, 152, 74, 255);
const SWAP_INK = new Color(120, 84, 30, 255);

/** 主將四維的排列：統率、武力／智力、政治 */
const LEAD_STATS = ['lea', 'str', 'int', 'pol'] as const;


/** 會換行的長文字：放不下時自動縮字 */
const SHRINK_LABELS = [
    'sortieCommander', 'strategistTitle', 'strategistName', 'strategistEffect', 'deputyTitle', 'deputyName', 'deputyEffect', 'strategistSkillHint', 'deputySkillHint', 'pickDeckLabel', 'sortieSummary', 'sortiePredict', 'sortieNotice', 'sortieEncounter', 'sortieEncounterSub', 'sortieWeather',
    'recommendReasonLabel', 'deckTitleLabel', 'deckSlotLabel0', 'deckSlotLabel1', 'deckSlotLabel2', 'deckSlotLabel3',
];

export interface SortieAvatarIds {
    enemy: string | null;
    lead: string | null;
    strategist: string | null;
    deputy: string | null;
}

const AVATAR_SLOTS: ReadonlyArray<[string, keyof SortieAvatarIds]> = [['sortieEnemyAvatar', 'enemy']];

/** 三個人物版位：放半身像，整張可點 */
const PORTRAIT_SLOTS: ReadonlyArray<[string, keyof SortieAvatarIds]> = [
    ['sortieLeadAvatar', 'lead'], ['sortieStrategistAvatar', 'strategist'], ['sortieDeputyAvatar', 'deputy'],
];

function shrink(label: Label | null | undefined): void {
    if (!label) return;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
}

/** 武將圖一律走全遊戲共用的 GeneralArtView（缺圖時它會顯示寫名字的暫代像） */
async function showGeneral(slot: Node | null | undefined, id: string, kind: 'bust' | 'avatar'): Promise<void> {
    if (!slot) return;
    const holder = childOf(slot, 'General');
    holder.getComponent(UITransform)!.setContentSize(slot.getComponent(UITransform)!.width, slot.getComponent(UITransform)!.height);
    const view = holder.getComponent(GeneralArtView) ?? holder.addComponent(GeneralArtView);
    if (id) await view.show(id, kind);
    else view.clear();
}

function childOf(parent: Node, name: string): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
    }
    return node;
}

/** 半身像加底色與金線框，裁切邊才不會像被切斷 */
function dressPortraitSlot(slot: Node): void {
    const { width, height } = slot.getComponent(UITransform)!;
    for (const [name, line] of [['PortraitBack', false], ['PortraitLine', true]] as const) {
        const node = childOf(slot, name);
        const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
        g.clear();
        g.rect(-width / 2, -height / 2, width, height);
        if (line) {
            g.strokeColor = GOLD_LINE;
            g.lineWidth = 4;
            g.stroke();
            node.setSiblingIndex(slot.children.length - 1);
        } else {
            g.fillColor = PORTRAIT_BACK;
            g.fill();
            node.setSiblingIndex(0);
        }
    }
}

/** 戰場底圖鋪滿整頁，卡片本身改成透明；底圖載不到就保留淺色卡片 */
async function dressBackdrop(card: Node): Promise<void> {
    // 出征卡銷毀（離開編制頁）時還掉底圖借用
    unitFrameUsers.set(BACKDROP_ART, (unitFrameUsers.get(BACKDROP_ART) ?? 0) + 1);
    card.once(Node.EventType.NODE_DESTROYED, () => releaseUnitFrame(BACKDROP_ART));
    const host = card.parent?.getChildByName('SortieSetupBackdrop');
    const frame = await unitFrame(BACKDROP_ART);
    if (!card.isValid) return;
    if (!host || !frame || !host.isValid) return;
    host.getComponent(Widget)?.updateAlignment();
    const size = host.getComponent(UITransform)!;
    const node = childOf(host, 'BattlefieldArt');
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    sprite.color = BACKDROP_TINT;
    const source = frame.originalSize;
    const k = Math.max(size.width / source.width, size.height / source.height);
    node.getComponent(UITransform)!.setContentSize(source.width * k, source.height * k);
    hidePremiumBackground(card);
}

const SUMMARY_PANEL = 'MarbleSummary';

/** 沒有自己節點的區塊（卡組、敵將、預測）在卡片最底層墊大理石面板 */
function dressCardPanels(card: Node, showSummary: boolean): Array<Promise<void>> {
    const size = card.getComponent(UITransform)!;
    return sortieMarblePanels(size.height > size.width).map((rect) => {
        const node = childOf(card, rect.name);
        node.getComponent(UITransform)!.setContentSize(rect.w, rect.h);
        node.setPosition(rect.x + rect.w / 2 - size.width / 2, size.height / 2 - rect.y - rect.h / 2, 0);
        node.setSiblingIndex(0);
        // 沒有出兵摘要也沒有「復原」時，不留空框
        node.active = rect.name !== SUMMARY_PANEL || showSummary;
        return dressMarblePanel(node);
    });
}

/** 主將四維：圖示＋數字排成一列 */
async function dressLeadStats(row: Node | null | undefined, lead: SortieLeadStats | undefined): Promise<void> {
    const box = row?.getComponent(UITransform);
    if (!row || !box || !lead) return;
    const icons = await Promise.all(LEAD_STATS.map((id) => {
        const path = STAT_ICONS.find((stat) => stat.id === id)!.icon.replace(/\/texture$/, '');
        return unitFrame(path);
    }));
    if (!row.isValid) return;
    const cellW = box.width / LEAD_STATS.length;
    LEAD_STATS.forEach((id, i) => {
        const cell = childOf(row, `Stat_${id}`);
        cell.setPosition(-box.width / 2 + cellW * i + 16, 0, 0);
        const size = 56;
        const icon = childOf(cell, 'Icon');
        const sprite = icon.getComponent(Sprite) ?? icon.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = icons[i];
        icon.getComponent(UITransform)!.setContentSize(size, size);
        icon.setPosition(size / 2, 0, 0);
        const text = childOf(cell, 'Value');
        const value = text.getComponent(Label) ?? text.addComponent(Label);
        value.string = lead[id];
        value.fontSize = 44;
        value.lineHeight = 54;
        value.isBold = true;
        value.color = INK;
        value.overflow = Label.Overflow.SHRINK;
        value.horizontalAlign = Label.HorizontalAlign.LEFT;
        value.verticalAlign = Label.VerticalAlign.CENTER;
        const width = cellW - size - 32;
        text.getComponent(UITransform)!.setContentSize(width, box.height);
        text.setPosition(size + 8 + width / 2, 0, 0);
    });
}

let codexArt: Promise<ReadonlyMap<string, string>> | null = null;
const unitFrames = new Map<string, Promise<SpriteFrame | null>>();
/** 卡圖 ImageAsset 的租約（走資源管理器 scope，歸還時 release） */
const heldUnitImages = new Map<string, Lease<ImageAsset>>();
let unitScope: ResourceScope | null = null;
/** 有人數才需要歸還的底圖：最後一個用的節點銷毀才放 */
const unitFrameUsers = new Map<string, number>();

interface CodexContent { states?: Record<string, { entries?: Array<{ troopName?: string; cardArtResource?: string; artReady?: boolean }> }> }

function codexArtByTroop(): Promise<ReadonlyMap<string, string>> {
    codexArt ??= services().resource.loadJson<CodexContent>(CODEX_JSON).then((json) => {
        const found = new Map<string, string>();
        for (const state of Object.values(json.states ?? {})) {
            for (const e of state.entries ?? []) {
                if (e.troopName && e.cardArtResource && e.artReady !== false) found.set(e.troopName, e.cardArtResource);
            }
        }
        return found;
    }).catch(() => new Map<string, string>());
    return codexArt;
}

/** 圖鑑卡圖是 image 匯入（沒有 spriteFrame 子資源），這裡自己包一層 */
function unitFrame(path: string): Promise<SpriteFrame | null> {
    let frame = unitFrames.get(path);
    if (!frame) {
        unitScope ??= services().resource.scope('PremiumSortieSkin');
        frame = unitScope.load<ImageAsset>(path, 'image').then((lease) => {
            if (!lease) return null;
            if (heldUnitImages.has(path)) lease.release();
            else heldUnitImages.set(path, lease);
            const image = heldUnitImages.get(path)!.asset;
            const texture = new Texture2D();
            texture.image = image;
            const made = new SpriteFrame();
            made.texture = texture;
            made.packable = false;
            return made;
        }).catch(() => null);
        unitFrames.set(path, frame);
    }
    return frame;
}

/** 還掉某張卡圖的借用，並忘掉快取（下次再開會重新載入） */
function releaseUnitFrame(path: string): void {
    const users = (unitFrameUsers.get(path) ?? 1) - 1;
    if (users > 0) { unitFrameUsers.set(path, users); return; }
    unitFrameUsers.delete(path);
    // 自己包的貼圖不會跟著租約走；等這幀收完再銷毀
    void unitFrames.get(path)?.then((made) => {
        if (!made) return;
        const texture = made.texture;
        setTimeout(() => { made.destroy(); texture?.destroy(); }, 0);
    });
    unitFrames.delete(path);
    const lease = heldUnitImages.get(path);
    if (!lease) return;
    heldUnitImages.delete(path);
    lease.release();
}

/** 編制頁用的卡圖：兵種自己的卡圖優先，沒有就借同類圖 */
export async function sortieTallyArt(unitName: string): Promise<SpriteFrame | null> {
    const path = sortieTroopArtPath(unitName, await codexArtByTroop());
    return path ? unitFrame(path) : null;
}

const DECK_FONT = 36;

/** 出戰卡組的一格；data 是戰場同一份虎符資料 */
export interface SortieDeckFace { data: TallyCardData; verdict: TallyVerdict; verdictText: string }

/** 卡組槽：畫成戰場那張虎符卡，左側加優劣勢角標；空槽只留「空位」 */
async function dressDeckSlot(binder: UITemplateBinder, index: number, face: SortieDeckFace | null): Promise<void> {
    const label = binder.getNode(`deckSlotLabel${index}`);
    const slot = label?.parent;
    const box = slot?.getComponent(UITransform);
    if (!label || !slot || !box) return;
    const holder = childOf(slot, 'TallyCard');
    holder.getComponent(UITransform)!.setContentSize(box.width, box.height);
    holder.active = !!face;
    label.active = !face;
    const empty = label.getComponent(Label);
    if (empty) {
        empty.horizontalAlign = Label.HorizontalAlign.CENTER;
        empty.verticalAlign = Label.VerticalAlign.CENTER;
    }
    TallyVerdictTag.show(slot, face?.verdict ?? 'even', face?.verdictText ?? '', DECK_FONT);
    if (face) await paintTallyCard(holder, face.data, { font: DECK_FONT, art: () => sortieTallyArt(face.data.unitName) });
}

/** 標題換寶藍金匾（共用元件）：照標題版位高度整塊縮放；元件載不到就留原本文字 */
async function dressTitle(card: Node, title: Label | null | undefined): Promise<void> {
    const kit = await PremiumKit.load();
    const box = title?.node.getComponent(UITransform);
    if (!kit || !title || !box || !title.isValid || !card.isValid) return;
    let holder = card.getChildByName('TitlePlaque');
    if (!holder) {
        holder = new Node('TitlePlaque');
        holder.layer = card.layer;
        holder.parent = card;
        holder.addComponent(UITransform);
    }
    title.node.getComponent(Widget)?.updateAlignment();
    holder.setPosition(title.node.position);
    const plaqueCss = kit.manifest.kit.plaque.cssSize[1];
    const scale = box.height / (plaqueCss / currentScreenCssScale());
    holder.setScale(scale, scale, 1);
    PremiumPlaque.attach(holder, {
        text: { key: 'sortie.title', zhTW: '出征編制' }, width: box.width / scale, material: 'titan',
        fontCssPx: TITLE_FONT * plaqueCss / box.height, sideInset: 20,
    });
    title.node.active = false;
}

/** 圖示在上、原本的字移到下方；圖示跟字同色，停用時淡掉。圖示載不到就維持只有字 */
async function dressLineIcon(node: Node, path: string): Promise<void> {
    const frame = await PremiumKit.loadIcon(path);
    const box = node.getComponent(UITransform);
    const label = node.children.map((child) => child.getComponent(Label)).find((found) => !!found);
    if (!frame || !box || !label || !node.isValid) return;
    let icon = node.getChildByName('LineIcon');
    if (!icon) {
        icon = new Node('LineIcon');
        icon.layer = node.layer;
        icon.parent = node;
        icon.addComponent(UITransform);
        icon.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
    }
    const sprite = icon.getComponent(Sprite)!;
    sprite.spriteFrame = frame;
    const tint = label.color;
    const enabled = node.getComponent(Button)?.interactable ?? true;
    sprite.color = new Color(tint.r, tint.g, tint.b, enabled ? 255 : 128);
    const size = Math.min(box.width, box.height) * 0.42;
    icon.getComponent(UITransform)!.setContentSize(size, size);
    icon.setPosition(0, box.height * 0.16, 0);
    const widget = label.node.getComponent(Widget);
    if (widget) widget.enabled = false;
    label.node.getComponent(UITransform)!.setContentSize(box.width * 0.86, box.height * 0.34);
    label.node.setPosition(0, -box.height * 0.22, 0);
}

/** 人物右下角的對調記號（圓底＋一左一右兩支箭頭），提示「點這張就能換人」；沒有人時改成大加號 */
function dressSwapMark(slot: Node, filled: boolean): void {
    const { width, height } = slot.getComponent(UITransform)!;
    const node = childOf(slot, 'SwapMark');
    node.setSiblingIndex(slot.children.length - 1);
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    g.strokeColor = GOLD_LINE;
    if (!filled) {
        node.setPosition(0, 0, 0);
        g.lineWidth = 8;
        g.moveTo(-34, 0); g.lineTo(34, 0); g.moveTo(0, -34); g.lineTo(0, 34);
        g.stroke();
        return;
    }
    node.setPosition(width / 2 - 44, -height / 2 + 44, 0);
    g.fillColor = new Color(255, 255, 255, 240);
    g.lineWidth = 4;
    g.circle(0, 0, 36);
    g.fill();
    g.stroke();
    g.strokeColor = SWAP_INK;
    g.lineWidth = 5;
    for (const [y, dir] of [[9, 1], [-9, -1]]) {
        g.moveTo(-18 * dir, y); g.lineTo(18 * dir, y);
        g.moveTo(9 * dir, y + 8); g.lineTo(18 * dir, y); g.lineTo(9 * dir, y - 8);
    }
    g.stroke();
}

/** 上鎖的按鈕：右上角一把鎖；按鈕仍可按，按了說原因 */
function dressLock(node: Node, locked: boolean): void {
    const mark = childOf(node, 'LockMark');
    mark.active = locked;
    if (!locked) return;
    const { width, height } = node.getComponent(UITransform)!;
    mark.setSiblingIndex(node.children.length - 1);
    mark.setPosition(width / 2 - 34, height / 2 - 34, 0);
    const g = mark.getComponent(Graphics) ?? mark.addComponent(Graphics);
    g.clear();
    g.fillColor = new Color(255, 255, 255, 245);
    g.strokeColor = GOLD_LINE;
    g.lineWidth = 3;
    g.circle(0, 0, 28);
    g.fill();
    g.stroke();
    g.strokeColor = SWAP_INK;
    g.lineWidth = 5;
    g.arc(0, 3, 9, 0, Math.PI, true);
    g.stroke();
    g.fillColor = SWAP_INK;
    g.roundRect(-14, -16, 28, 20, 4);
    g.fill();
}

/** 名單頁（程式建的節點）：標題換大理石匾、列加共用金框、翻頁寶藍、返回金 */
async function dressComboSheet(card: Node): Promise<void> {
    const sheet = card.getChildByName('ComboRosterPanel')?.getChildByName('Sheet');
    const size = sheet?.getComponent(UITransform);
    const kit = await PremiumKit.load();
    if (!sheet || !size || !kit || !sheet.isValid) return;
    const title = sheet.getChildByName('Title');
    if (title) {
        let holder = sheet.getChildByName('TitlePlaque');
        if (!holder) {
            holder = new Node('TitlePlaque');
            holder.layer = sheet.layer;
            holder.parent = sheet;
            holder.addComponent(UITransform);
        }
        holder.setPosition(title.position);
        const scale = Math.min(110, size.height * 0.09) / (kit.manifest.kit.plaque.cssSize[1] / currentScreenCssScale());
        holder.setScale(scale, scale, 1);
        PremiumPlaque.attach(holder, { text: { key: 'combo.title', zhTW: '合攻與組合奧義' }, width: (size.width * 0.5) / scale });
        title.active = false;
    }
    await Promise.all([
        dressPremiumFrame(sheet),
        ...sheet.children.filter((child) => /^Row\d+$/.test(child.name)).map((row) => dressPremiumFrame(row)),
        dressPremiumPlate(sheet.getChildByName('Prev'), 'secondary'),
        dressPremiumPlate(sheet.getChildByName('Next'), 'secondary'),
        dressPremiumPlate(sheet.getChildByName('Close'), 'primary'),
    ]);
}

export async function dressSortiePage(binder: UITemplateBinder, avatars: SortieAvatarIds, deck: ReadonlyArray<SortieDeckFace | null>, leadStats?: SortieLeadStats, locked: Readonly<Record<string, boolean>> = {}): Promise<void> {
    for (const id of SHRINK_LABELS) shrink(binder.getLabel(id));
    for (const id of CENTERED) {
        const label = binder.getLabel(id);
        if (label) label.horizontalAlign = Label.HorizontalAlign.CENTER;
    }
    centerEnemyRow(binder);
    const hint = binder.getLabel('pickDeckLabel');
    if (hint) hint.horizontalAlign = Label.HorizontalAlign.RIGHT;
    const name = binder.getLabel('sortieCommander');
    if (name && leadStats) name.string = leadStats.name;
    const card = binder.getNode('sortieCard');
    const jobs: Promise<void>[] = AVATAR_SLOTS.map(([slot, who]) => {
        return showGeneral(binder.getNode(slot), avatars[who] ?? '', 'avatar');
    });
    for (const [slotId, who] of PORTRAIT_SLOTS) {
        const slot = binder.getNode(slotId);
        if (!slot) continue;
        const id = avatars[who] ?? '';
        jobs.push(showGeneral(slot, id, 'bust'));
        dressPortraitSlot(slot);
        dressSwapMark(slot, id !== '');
    }
    for (const id of BARE_BUTTONS) {
        const node = binder.getNode(id);
        if (node) hidePremiumBackground(node);
    }
    jobs.push(dressLeadStats(binder.getNode('sortieLeadStats'), leadStats));
    deck.forEach((unit, index) => { jobs.push(dressDeckSlot(binder, index, unit)); });
    if (card) jobs.push(dressTitle(card, binder.getLabel('sortieTitle')));
    for (const [id, kind] of Object.entries(BUTTON_KINDS)) {
        const node = binder.getNode(id);
        if (!node) continue;
        fitButtonLabel(node);
        const button = node.getComponent(Button);
        jobs.push(dressPremiumPlate(node, kind, { disabled: !!locked[id] || (button ? !button.interactable : false) }));
        dressLock(node, !!locked[id]);
    }
    for (const id of WHITE_BUTTONS) {
        const node = binder.getNode(id);
        if (!node) continue;
        fitButtonLabel(node);
        const plate = MaterialPlate.attach(node, { kind: 'sub', material: 'porcelain', keep: ['LineIcon'] });
        const icon = BUTTON_ICONS[id];
        if (plate && icon) jobs.push(plate.refresh().then(() => dressLineIcon(node, icon)));
    }
    if (card) jobs.push(...dressCardPanels(card, !!binder.getLabel('sortieSummary')?.string || !!binder.getNode('btnUndoBestLineup')?.active), dressBackdrop(card), dressComboSheet(card));
    await Promise.all(jobs);
}

/** 敵將列：右側提示上下置中；沒有第二行時，敵將名字也對齊頭像中線 */
function centerEnemyRow(binder: UITemplateBinder): void {
    for (const id of ['sortiePredict', 'sortieNotice', 'sortieEncounter']) {
        const label = binder.getLabel(id);
        if (label) label.verticalAlign = Label.VerticalAlign.CENTER;
    }
    const name = binder.getLabel('sortieEncounter')?.node;
    const avatar = binder.getNode('sortieEnemyAvatar');
    const place = name?.getComponent(Widget);
    const anchor = avatar?.getComponent(Widget);
    if (!name || !avatar || !place || !anchor) return;
    const spare = avatar.getComponent(UITransform)!.height - name.getComponent(UITransform)!.height;
    place.top = anchor.top + (binder.getLabel('sortieEncounterSub')?.string ? 0 : spare / 2);
    place.updateAlignment();
}

function fitButtonLabel(node: Node): void {
    const { width, height } = node.getComponent(UITransform)!;
    for (const child of node.children) {
        const label = child.getComponent(Label);
        if (!label) continue;
        // 左右留白要寫進 Widget，不然下一次對齊又會把字撐滿整顆按鈕
        const widget = child.getComponent(Widget);
        if (widget) {
            widget.left = widget.right = width * 0.07;
            widget.updateAlignment();
        }
        child.getComponent(UITransform)!.setContentSize(width * 0.86, height * 0.8);
        shrink(label);
    }
}
