// @spec-source → 內政新畫面設計（PROG-2-12384）
/**
 * DomesticScreenView — 把 DomesticMainModel 的內容對到版面節點，並算每格要縮放多少。純邏輯，不依賴 cc。
 *
 * 橫式與直式兩份版面用同一組節點 id，所以這裡不用分方向。
 *
 * Unity 對照：Presenter 交給 View 的 ViewModel 轉換。
 */
import type { DomesticActionState, DomesticMainView, DomesticSeat } from './DomesticMainModel';

export const DOMESTIC_SEAT_NODE: Readonly<Record<DomesticSeat, string>> = Object.freeze({
    farming: 'Farming', commerce: 'Commerce', diplomacy: 'Diplomacy', arms: 'Arms', scouting: 'Scouting', magistrate: 'Magistrate',
});

export interface DomesticScreenNodes {
    texts: Record<string, string>;
    actives: Record<string, boolean>;
    /** 文字顏色（hex） */
    colors: Record<string, string>;
}

const INK = '#2D1B0C';
const DO_COLOR: Readonly<Record<DomesticActionState, string>> = Object.freeze({ go: INK, done: '#EAFFEA', off: '#DDD3C4', full: '#DDD3C4' });

export function domesticScreenNodes(view: DomesticMainView, extra: { eventLine?: string | null; journalPending?: boolean; journalLabel?: string } = {}): DomesticScreenNodes {
    const texts: Record<string, string> = {
        seasonLabel: `${view.season}　${view.slots}`,
        hintLabel: view.hint.text + (extra.eventLine ? `　${extra.eventLine}` : ''),
        autoTitle: view.auto.title,
        autoDesc: view.auto.desc,
    };
    const actives: Record<string, boolean> = {
        autoOn: view.auto.on, autoOff: !view.auto.on, raiseStrip: !!view.raise, hintLabel: !view.raise,
    };
    const colors: Record<string, string> = { hintLabel: view.hint.done ? '#A5EEB0' : '#FFE3A0' };
    if (extra.journalLabel) texts.btnOpenJournalHubLabel = extra.journalLabel + (extra.journalPending ? ' ●' : '');
    for (const item of view.stock) {
        const id = `stock${item.resource.charAt(0).toUpperCase()}${item.resource.slice(1)}`;
        texts[`${id}Label`] = item.label;
        texts[`${id}Value`] = item.value;
        actives[`${id}Low`] = item.low;
        colors[`${id}Value`] = item.low ? '#FFB59B' : '#F6EAD0';
    }
    if (view.raise) {
        texts.raiseWho = view.raise.who;
        texts.raiseLine = view.raise.line;
        texts.btnRaiseYesLabel = view.raise.yes;
        texts.btnRaiseNoLabel = view.raise.no;
    }
    for (const tile of view.tiles) {
        const s = DOMESTIC_SEAT_NODE[tile.seat];
        texts[`title${s}`] = tile.title;
        texts[`who${s}`] = tile.sub;
        texts[`tag${s}Label`] = tile.faceTag;
        actives[`tag${s}`] = tile.faceTag !== '';
        texts[`rib${s}Label`] = view.suggestedTag;
        actives[`rib${s}`] = tile.suggested;
        actives[`tip${s}`] = tile.suggested;
        if (!tile.action) continue;
        const { state, label, sub } = tile.action;
        texts[`do${s}Label`] = label;
        texts[`do${s}Sub`] = sub;
        actives[`do${s}Gold`] = state === 'go';
        actives[`do${s}Done`] = state === 'done';
        actives[`do${s}Off`] = state === 'off' || state === 'full';
        colors[`do${s}Label`] = DO_COLOR[state];
        colors[`do${s}Sub`] = DO_COLOR[state];
    }
    return { texts, actives, colors };
}

/** 每格內容整塊等比縮放：格子大就放大（最多 1.3 倍），格子小就縮小，四周留一點邊 */
export function domesticTileScale(tile: { width: number; height: number }, body: { width: number; height: number }, margin = 8): number {
    if (body.width <= 0 || body.height <= 0) return 1;
    return Math.max(0.1, Math.min(1.3, (tile.width - margin * 2) / body.width, (tile.height - margin * 2) / body.height));
}
