// @spec-source → 出征編制視窗重新設計規格書 (doc_spec_1603)；尊爵外觀（樣稿甲）
/**
 * PremiumSortieSkin — 把出征編制畫面換成尊爵共用元件的外觀。
 * 只管外觀：版位全在 sortie-setup-main(.portrait).json，按鈕事件與文字仍是原本的節點。可重複呼叫。
 */
import { Button, Label, Node, Sprite, UITransform, Widget } from 'cc';
import { loadGeneralAvatar } from './GeneralAvatarLoader';
import { dressPremiumFrame, dressPremiumPlate } from './PremiumPageSkin';
import type { UITemplateBinder } from './UITemplateBinder';
import type { PremiumButtonKind } from './PremiumKitLogic';

/** 按鈕 id → 材質（primary 金、secondary 寶藍） */
const BUTTON_KINDS: Readonly<Record<string, PremiumButtonKind>> = {
    btnCloseSortie: 'primary', btnPickLead: 'primary', btnConfirmSortie: 'primary',
    btnPrevStrategist: 'primary', btnNextStrategist: 'primary', btnPrevDeputy: 'primary', btnNextDeputy: 'primary',
    btnSavePreset: 'primary', btnApplyPreset: 'primary', btnUndoBestLineup: 'primary',
    btnClearStrategist: 'secondary', btnClearDeputy: 'secondary', btnBestLineup: 'secondary', btnPickDeck: 'secondary',
    btnInvite: 'secondary', btnToggleSceneGambit: 'secondary',
    btnLeadHelp: 'secondary', btnStrategistHelp: 'secondary', btnDeputyHelp: 'secondary',
};

const FRAMED_PANELS = ['SortieLeaderFrame', 'StrategistColumn', 'DeputyColumn'];

/** 說明改收進「？」的文字節點 */
const HIDDEN_INFO = ['strategistInfo', 'deputyInfo'];

/** 會換行的長文字：放不下時自動縮字 */
const SHRINK_LABELS = [
    'sortieCommander', 'sortieSummary', 'sortiePredict', 'sortieNotice', 'sortieEncounter', 'sortieEncounterSub',
    'recommendReasonLabel', 'deckTitleLabel', 'deckSlotLabel0', 'deckSlotLabel1', 'deckSlotLabel2', 'deckSlotLabel3',
];

export interface SortieAvatarIds {
    enemy: string | null;
    lead: string | null;
    strategist: string | null;
    deputy: string | null;
}

const AVATAR_SLOTS: ReadonlyArray<[string, keyof SortieAvatarIds]> = [
    ['sortieEnemyAvatar', 'enemy'], ['sortieLeadAvatar', 'lead'],
    ['sortieStrategistAvatar', 'strategist'], ['sortieDeputyAvatar', 'deputy'],
];

/** 每個版位目前要顯示的武將；非同步載圖回來時用來擋掉過期的結果 */
const boundAvatar = new WeakMap<Node, string>();

function shrink(label: Label | null | undefined): void {
    if (!label) return;
    label.enableWrapText = true;
    label.overflow = Label.Overflow.SHRINK;
}

async function setAvatar(slot: Node | null | undefined, id: string | null): Promise<void> {
    if (!slot) return;
    let art = slot.getChildByName('Avatar');
    if (!art) {
        art = new Node('Avatar');
        art.layer = slot.layer;
        art.parent = slot;
        art.addComponent(UITransform);
        art.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
    }
    const size = slot.getComponent(UITransform)!;
    art.getComponent(UITransform)!.setContentSize(size.width, size.height);
    const sprite = art.getComponent(Sprite)!;
    const key = id ?? '';
    if (boundAvatar.get(slot) === key && sprite.spriteFrame) return;
    if (boundAvatar.get(slot) !== key) sprite.spriteFrame = null;
    boundAvatar.set(slot, key);
    if (!id) return;
    const frame = await loadGeneralAvatar(id);
    if (frame && art.isValid && boundAvatar.get(slot) === key) sprite.spriteFrame = frame;
}

/** 合攻組合入口鈕（程式建的節點）搬到版面預留的位置並換材質 */
async function dressComboEntry(card: Node, slot: Node | null | undefined): Promise<void> {
    const entry = card.getChildByName('ComboRosterPanel')?.getChildByName('Entry');
    const size = slot?.getComponent(UITransform);
    if (!entry || !slot || !size) return;
    slot.getComponent(Widget)?.updateAlignment();
    entry.getComponent(UITransform)!.setContentSize(size.width, size.height);
    // 版位與 ComboRosterPanel 都是卡片的直接子節點（面板在原點），座標可直接沿用
    entry.setPosition(slot.position);
    const text = entry.getChildByName('Text');
    text?.getComponent(UITransform)?.setContentSize(size.width * 0.86, size.height * 0.8);
    await dressPremiumPlate(entry, 'secondary');
}

export async function dressSortiePage(binder: UITemplateBinder, avatars: SortieAvatarIds): Promise<void> {
    for (const id of HIDDEN_INFO) {
        const node = binder.getNode(id);
        if (node) node.active = false;
    }
    for (const id of SHRINK_LABELS) shrink(binder.getLabel(id));
    const card = binder.getNode('sortieCard');
    const jobs: Promise<void>[] = AVATAR_SLOTS.map(([slot, who]) => setAvatar(binder.getNode(slot), avatars[who]));
    for (const [id, kind] of Object.entries(BUTTON_KINDS)) {
        const node = binder.getNode(id);
        if (!node) continue;
        const height = node.getComponent(UITransform)?.height ?? 0;
        for (const child of node.children) {
            const label = child.getComponent(Label);
            if (!label) continue;
            const width = node.getComponent(UITransform)!.width;
            child.getComponent(Widget)?.updateAlignment();
            child.getComponent(UITransform)!.setContentSize(width * 0.86, height * 0.8);
            shrink(label);
        }
        const button = node.getComponent(Button);
        jobs.push(dressPremiumPlate(node, kind, { disabled: button ? !button.interactable : false }));
    }
    // 面板沒有對應的共用元件：底色沿用版面 skin，只加共用金框
    for (const name of FRAMED_PANELS) {
        const panel = name === 'SortieLeaderFrame'
            ? binder.getNode('sortieLeaderFrame')
            : binder.getNode('sortiePanel')?.getChildByName(name) ?? null;
        jobs.push(dressPremiumFrame(panel));
    }
    if (card) jobs.push(dressComboEntry(card, binder.getNode('sortieComboSlot')));
    await Promise.all(jobs);
}
