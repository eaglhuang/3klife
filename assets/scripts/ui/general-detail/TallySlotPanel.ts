// @spec-source → docs/ui-ux/tally-equip-spec.md；spec-1227b.md 第三節
/** TallySlotPanel — 武將詳情「裝備」分頁的虎符區塊、挑選清單與確認窗。規則在 TallySlotController。 */
import { Node } from 'cc';
import { EVENT_NAMES } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import type { TigerTallyCard } from '../../core/models/TigerTallyCard';
import {
    buildTallySlotState, previewTallyConfiscate, previewTallyEquip, previewTallyUnequip,
    TallySlotActions, type TallyPreview, type TallySlotSession, type TallySlotState,
} from '../../core/systems/TallySlotController';
import { buildSpiritInsertPlan, type SpiritInsertStageId } from '../../core/systems/SpiritInsertSequence';
import { resolveTallyName, troopNameOf } from '../../core/systems/TallySlotView';
import { readCardStarState } from '../../core/systems/TigerTallyStar';
import { MaterialPlate } from '../components/MaterialPlate';
import { setMaterialScope } from '../core/MaterialPlateLogic';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { uiHostSize, uiInk, uiLabel, uiNode, uiPlace, uiPx, uiString, uiWrite } from '../kit/UiKitNodes';
import type { UiText } from '../kit/UiKitTypes';
import { mountUiPopup, uiConfirm, type UiPopupHandle } from '../kit/UiPopup';
import { mountTallyCard } from '../kit/UiTallyCard';
import { mountTallyCardList } from '../kit/UiTallyList';
import type { TallyCardListView, TallyCardView } from '../kit/UiTallyTypes';
import {
    applyTallyPickFilter, parseTallyPickFilter, TALLY_PICK_FILTER_ENABLED, TALLY_PICK_FILTER_GROUP,
    TALLY_PICK_FILTER_UI, tallyPickFilterGroups, type TallyPickFilter,
} from './TallyPickFilter';
import { loyaltyText, TALLY_SLOT_UI } from './TallySlotText';

export interface TallySlotPanelOptions {
    /** 目前畫面上的武將（名冊 id 或模板 id） */
    detailId(): string;
    /** 彈窗掛載處（整個畫面大小的節點） */
    overlay: Node;
    /** 資料變了，外層重畫 */
    onChanged(): void;
}

type Role = 'primary' | 'secondary';

/** 插卡演出各段（語系鍵與舊版共用） */
const INSERT_STAGE: Readonly<Record<SpiritInsertStageId, UiText>> = {
    'sigil-ignite': { key: 'ui.battle.tally.stage_sigil_ignite', zhTW: '祖紋亮起' },
    'beast-shadow': { key: 'ui.battle.tally.stage_beast_shadow', zhTW: '靈獸虛影' },
    'spirit-face': { key: 'ui.battle.tally.stage_spirit_face', zhTW: '英靈面' },
    'army-enter': { key: 'ui.battle.tally.stage_army_enter', zhTW: '軍勢進場' },
};

export class TallySlotPanel {
    private readonly _root: Node;
    private _body: Node | null = null;
    private _picker: UiPopupHandle | null = null;
    private readonly _actions: TallySlotActions;

    constructor(host: Node, private readonly _options: TallySlotPanelOptions) {
        this._root = uiNode(host, 'TallySlotPanel');
        setMaterialScope(this._root, 'titan');
        this._actions = new TallySlotActions(this._session());
    }

    public get node(): Node { return this._root; }

    /** 依 host 目前大小重畫；回傳 false 代表這位武將不在名冊（整區不顯示） */
    public render(host: Node): boolean {
        this._body?.destroy();
        this._body = null;
        const state = buildTallySlotState(this._session(), this._options.detailId());
        this._root.active = !!state;
        if (!state) return false;
        const { width, height } = uiHostSize(host);
        uiPlace(this._root, { x: 0, y: 0, w: width, h: height });
        const body = this._body = uiNode(this._root, 'Body');
        uiPlace(body, { x: 0, y: 0, w: width, h: height });
        MaterialPlate.attach(body, { kind: 'panel', material: 'titan' });

        const pad = uiPx(8);
        const cardW = uiPx(80);
        const cardX = -width / 2 + pad + cardW / 2;
        const left = -width / 2 + pad * 2 + cardW;
        const room = width / 2 - pad - left;
        const line = (name: string, value: UiText, y: number, h: number, font: number, bold: boolean): void => {
            const label = uiLabel(body, name);
            uiWrite(label, uiString(value), { x: left + room / 2, y, w: room, h }, font, true);
            uiInk(label, 'titan', bold);
        };
        const buttons = (list: Array<{ id: `${string}.${string}`; role: Role; text: UiText; press: () => void }>): void => {
            const gap = uiPx(8);
            const w = Math.min(uiPx(132), (room - gap * (list.length - 1)) / list.length);
            list.forEach((item, i) => {
                const button = this._button(body, item.id, item.role, item.text, item.press);
                button.place(left + w / 2 + i * (w + gap), -height / 2 + pad + uiPx(22), w, uiPx(44));
            });
        };
        const top = height / 2 - pad;
        /** 名稱品階和下面按鈕之間的提示 */
        const note = (name: string, value: UiText, below: number): void => {
            const h = Math.max(uiPx(20), height - pad * 2 - uiPx(below + 46));
            line(name, value, top - uiPx(below) - h / 2, h, 13, false);
        };

        if (!state.current) {
            const empty = uiNode(body, 'EmptyCard');
            uiPlace(empty, { x: cardX, y: 0, w: cardW, h: uiPx(112) });
            MaterialPlate.attach(empty, { kind: 'square', material: 'titan' });
            const mark = uiLabel(empty, 'Mark');
            uiWrite(mark, '＋', { x: 0, y: 0, w: cardW, h: uiPx(44) }, 28);
            uiInk(mark, 'titan');
            line('Empty', TALLY_SLOT_UI.empty, top - uiPx(14), uiPx(28), 16, true);
            const season = state.candidates.length > 0 && previewTallyEquip(this._session(), state, state.candidates[0].card).kind === 'season_limit';
            if (season) note('Season', TALLY_SLOT_UI.seasonUsed, 30);
            else buttons([{ id: 'tallySlot.equip', role: 'primary', text: TALLY_SLOT_UI.equip, press: () => this._openPicker(state) }]);
            return true;
        }

        const current = state.current;
        const card = mountTallyCard(body, this._view(current), { size: 'slot' }, (event) => {
            if (event.type === 'press' || event.type === 'longPress') this._openDetail(current);
        });
        card.place(cardX, 0, cardW);
        const view = this._view(current);
        line('Name', view.name, top - uiPx(13), uiPx(26), 16, true);
        line('Rank', TALLY_SLOT_UI.rank(current.quality, troopNameOf(current)), top - uiPx(36), uiPx(20), 13, false);
        const unequip = previewTallyUnequip(this._session(), state);
        if (unequip?.kind === 'season_limit') {
            note('Season', TALLY_SLOT_UI.seasonUsed, 48);
            buttons([{ id: 'tallySlot.confiscate', role: 'secondary', text: TALLY_SLOT_UI.confiscate, press: () => void this._confiscate(state) }]);
            return true;
        }
        if (unequip?.kind === 'locked') note('Locked', TALLY_SLOT_UI.locked, 48);
        buttons([
            { id: 'tallySlot.change', role: 'primary', text: TALLY_SLOT_UI.change, press: () => this._openPicker(state) },
            { id: 'tallySlot.unequip', role: 'secondary', text: TALLY_SLOT_UI.unequip, press: () => void this._unequip(state) },
        ]);
        return true;
    }

    /** 關掉挑選清單與詳情（換人、離開分頁、關畫面） */
    public closeOverlays(): void {
        const picker = this._picker;
        this._picker = null;
        picker?.destroy();
    }

    public destroy(): void {
        this.closeOverlays();
        this._root.destroy();
    }

    private _session(): TallySlotSession {
        return services().session;
    }

    private _button(parent: Node, id: `${string}.${string}`, role: Role, text: UiText, press: () => void): UiButtonHandle {
        return mountUiButton(parent, { id, role, text }, (event) => { if (event.type === 'press') press(); });
    }

    private _view(card: TigerTallyCard, holderName: string | null = null): TallyCardView {
        const nameOf = (id: string): string | undefined => this._session().roster.find((g) => g.id === id || g.templateId === id)?.name;
        const held: Pick<TallyCardView, 'state' | 'ownerName'> = holderName === null ? {} : {
            state: { kind: 'unavailable', short: TALLY_SLOT_UI.heldShort, reason: TALLY_SLOT_UI.heldBy(holderName) },
            ownerName: { literal: holderName },
        };
        return {
            id: card.uid,
            name: { literal: resolveTallyName(card, nameOf) },
            troopType: card.troopType ?? '',
            rarity: card.quality,
            stars: readCardStarState(card).star,
            ownership: { kind: 'owned', count: 1 },
            ...held,
        };
    }

    private _popup(key: string, title: UiText): Node | null {
        this.closeOverlays();
        const popup = mountUiPopup(this._options.overlay, { key, size: 'full', title, close: { corner: true, mask: true }, back: true }, (event) => {
            if (event.type === 'close') this.closeOverlays();
        });
        this._picker = popup;
        return popup.content;
    }

    private _openDetail(card: TigerTallyCard): void {
        const popup = this._popup('tallySlot.detail', { literal: uiString(this._view(card).name) });
        if (!popup) return;
        const size = uiHostSize(popup);
        const width = Math.min(uiPx(200), size.width, size.height * 0.6);
        mountTallyCard(popup, this._view(card), { size: 'large' }, () => undefined).place(0, 0, width);
    }

    private _openPicker(state: TallySlotState): void {
        if (this._actions.busy) return;
        const popup = this._popup('tallySlot.pick', TALLY_SLOT_UI.pickTitle);
        if (!popup) return;
        if (TALLY_PICK_FILTER_ENABLED) {
            this._mountFilteredPicker(popup, state);
            return;
        }
        mountTallyCardList(popup, {
            key: `tallySlot:${state.generalId}`,
            size: 'cell',
            cards: state.candidates.map((c) => this._view(c.card, c.holderName)),
            empty: { text: TALLY_SLOT_UI.noneText, howTo: TALLY_SLOT_UI.noneHow },
        }, (event) => {
            if (event.type !== 'press') return;
            const picked = state.candidates.find((c) => c.card.uid === event.id && c.holderName === null);
            if (picked) void this._equip(state, picked.card);
        });
    }

    /** 挑選清單加上「全部／可裝上」籤；篩選只在本次開窗內有效，不寫入存檔 */
    private _mountFilteredPicker(popup: Node, state: TallySlotState): void {
        let filter: TallyPickFilter = 'all';
        const viewOf = (): TallyCardListView => {
            const free = filter === 'free';
            return {
                key: `tallySlot:${state.generalId}:${filter}`,
                size: 'cell',
                cards: applyTallyPickFilter(state.candidates, filter).map((c) => this._view(c.card, c.holderName)),
                filters: tallyPickFilterGroups(filter, state.candidates),
                empty: free
                    ? { text: TALLY_PICK_FILTER_UI.freeNone, howTo: TALLY_PICK_FILTER_UI.freeHow }
                    : { text: TALLY_SLOT_UI.noneText, howTo: TALLY_SLOT_UI.noneHow },
            };
        };
        const list = mountTallyCardList(popup, viewOf(), (event) => {
            if (event.type === 'filter') {
                const next = parseTallyPickFilter(event.option);
                if (event.group !== TALLY_PICK_FILTER_GROUP || next === null || next === filter) return;
                filter = next;
                list.update(viewOf());
                return;
            }
            if (event.type !== 'press') return;
            const picked = state.candidates.find((c) => c.card.uid === event.id && c.holderName === null);
            if (picked) void this._equip(state, picked.card);
        });
    }

    private async _ask(title: UiText, preview: TallyPreview): Promise<boolean> {
        const answer = await uiConfirm(this._options.overlay, {
            key: 'tallySlot', title, body: loyaltyText(preview), confirm: TALLY_SLOT_UI.yes, cancel: TALLY_SLOT_UI.no,
        });
        return answer === 'confirm' && this._root.isValid !== false;
    }

    private async _equip(state: TallySlotState, next: TigerTallyCard): Promise<void> {
        const title = state.current ? TALLY_SLOT_UI.changeTitle : TALLY_SLOT_UI.equipTitle;
        if (!await this._ask(title, previewTallyEquip(this._session(), state, next))) return;
        // 裝上成功時 GameSession 會發插卡事件，逐段用提示訊息演出
        const off = services().event.on(EVENT_NAMES.TallySpiritInserted, (data?: { sigilPatternId?: string }) => this._playInsert(data?.sigilPatternId ?? ''));
        let result;
        try {
            result = await this._actions.equip(state.generalId, next.uid);
        } finally {
            off();
        }
        if (result === null) return;
        this.closeOverlays();
        this._done(result.ok);
    }

    private async _unequip(state: TallySlotState): Promise<void> {
        const preview = previewTallyUnequip(this._session(), state);
        if (!preview || !await this._ask(TALLY_SLOT_UI.unequipTitle, preview)) return;
        const result = await this._actions.unequip(state.generalId);
        if (result !== null) this._done(result.ok);
    }

    private async _confiscate(state: TallySlotState): Promise<void> {
        if (!await this._ask(TALLY_SLOT_UI.confiscateTitle, previewTallyConfiscate(this._session(), state.generalId))) return;
        const done = await this._actions.confiscate(state.generalId);
        if (done !== null) this._done(done);
    }

    private _playInsert(sigilPatternId: string): void {
        for (const stage of buildSpiritInsertPlan(sigilPatternId)?.stages ?? []) {
            setTimeout(() => services().event.emit('SHOW_TOAST', { message: uiString(INSERT_STAGE[stage.id]) }), stage.startMs);
        }
    }

    private _done(ok: boolean): void {
        if (!ok) services().event.emit('SHOW_TOAST', { message: uiString(TALLY_SLOT_UI.failed) });
        this._options.onChanged();
    }
}
