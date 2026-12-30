/**
 * LobbyScene pure/stateless helpers (split step 1). Moved verbatim from LobbyScene.ts.
 */
import { BlockInputEvents, Node, UITransform, Widget } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { withBreedFallback, type BreedTextLookup } from '../../core/BreedingTexts';
import { seasonDisplayText } from '../../core/SeasonTexts';
import { computeSubMenuCenterX, type LobbyHallDockId, type LobbyHallScreenBinder } from '../../core/LobbyHallScreenBinder';
import type { LobbyCategoryId, SubMenuLayout } from '../../core/LobbyCityHubController';

/** 結緣與開獎文案：走 i18n，語系表未載入時退回 zh-TW 預設（PROG-2-0526 / 0527） */
export function breedText(): BreedTextLookup {
    return withBreedFallback((key, ...args) => services().i18n.t(key, ...args));
}

/** 結緣：選中待產的母方時顯示劇本提示（PROG-2-0732） */
export function toastPregnantMother(bonding: { pregnantMotherHint(): string | null }): void {
    const hint = bonding.pregnantMotherHint();
    if (hint) services().event.emit('SHOW_TOAST', { message: hint, duration: 2 });
}

/** 由目前時鐘倒推某季（totalSeasonsElapsed）的年份與季序；歷史卷軸的標題用（PROG-2-2206） */
export function seasonClockOf(now: { currentYear: number; currentSeason: number; totalSeasonsElapsed: number }, season: number): { currentYear: number; currentSeason: number } {
    const index = now.currentYear * 4 + (now.currentSeason - 1) - (now.totalSeasonsElapsed - season);
    return { currentYear: Math.floor(index / 4), currentSeason: (((index % 4) + 4) % 4) + 1 };
}

/** 季節字串：走 i18n（ui.season.display），語系表未載入時退回 zh-TW 預設（PROG-2-0730） */
export function seasonText(state: Parameters<typeof seasonDisplayText>[1]): string {
    return seasonDisplayText((key, ...args) => services().i18n.t(key, ...args), state);
}

/** 面板改尺寸後，依可見數量把按鈕 Widget.left 設好，並遞迴重新對齊所有子孫 Widget（Widget 預設只在視窗縮放時才更新） */
export function applySubMenuLayout(menu: Node, layout: SubMenuLayout): void {
    for (let i = 0; i < layout.buttonLefts.length; i++) {
        const btn = menu.getChildByName(`BtnSub${i}`);
        const widget = btn?.getComponent(Widget);
        if (widget) widget.left = layout.buttonLefts[i];
        if (btn && layout.buttonWidth !== undefined) btn.getComponent(UITransform)?.setContentSize(layout.buttonWidth, btn.getComponent(UITransform)?.height ?? 64);
    }
    const realign = (node: Node): void => {
        node.getComponent(Widget)?.updateAlignment();
        for (const child of node.children) realign(child);
    };
    for (const child of menu.children) realign(child);
}

export function alignSubMenuToHall(
    menu: Node,
    hall: Node | undefined,
    overHall: boolean,
    category: LobbyCategoryId | null | undefined,
    lobbyHall: LobbyHallScreenBinder | null | undefined,
): void {
    if (BlockInputEvents && overHall && !menu.getComponent(BlockInputEvents)) menu.addComponent(BlockInputEvents);
    const widget = menu.getComponent(Widget);
    if (!widget) return;
    if (overHall && hall && category) {
        const dockId: LobbyHallDockId = category === 'nurture' ? 'training' : category;
        const buttonX = lobbyHall?.getDockButtonCenterX(dockId);
        const hallW = hall.getComponent(UITransform)?.width ?? 1920;
        const menuW = menu.getComponent(UITransform)?.width ?? 480;
        widget.isAlignHorizontalCenter = true;
        widget.horizontalCenter = buttonX !== null && buttonX !== undefined
            ? computeSubMenuCenterX(buttonX, hallW, menuW)
            : 0;
        widget.bottom = 120;
        return;
    }
    widget.isAlignHorizontalCenter = true;
    widget.horizontalCenter = 0;
    widget.bottom = 156;
}
