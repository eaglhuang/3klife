/**
 * EventModalLayout — pure layout of the shared event modal. No cc dependency.
 *
 * Every size is in css px so the 16 px floor holds on any phone; the card node is then scaled by
 * `scale` (design units per css px) to fit the host.
 */

/** Smallest text size on screen, css px */
export const EVENT_MODAL_MIN_CSS_PX = 16;
/** On big screens the card grows with the screen, up to this factor over its css size */
const MAX_GROW = 1.4;

export interface ModalBox {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

export interface EventModalLayout {
    readonly scale: number;
    readonly card: ModalBox;
    readonly portrait: ModalBox;
    readonly heading: ModalBox;
    readonly line: ModalBox;
    /** Left and right option buttons, relative to the card */
    readonly buttons: readonly [ModalBox, ModalBox];
    /** Parts of a button, relative to the button */
    readonly icon: ModalBox;
    readonly title: ModalBox;
    readonly cost: ModalBox;
    readonly benefit: ModalBox;
}

const box = (x: number, y: number, w: number, h: number): ModalBox => ({ x, y, w, h });

/** 說明文字貼齊花費下方：頂端對齊（置中會讓短說明漂在框中間，跟花費之間空一大段） */
export const OPTION_BENEFIT_VALIGN = 'top' as const;

const TALL: Omit<EventModalLayout, 'scale'> = {
    card: box(0, 0, 360, 600),
    portrait: box(0, 208, 160, 160),
    heading: box(0, 108, 336, 30),
    line: box(0, 52, 336, 76),
    buttons: [box(-87, -143, 166, 290), box(87, -143, 166, 290)],
    icon: box(0, 115, 44, 44),
    title: box(0, 68, 150, 44),
    cost: box(0, 32, 150, 22),
    benefit: box(0, -58, 150, 144),
};

const WIDE: Omit<EventModalLayout, 'scale'> = {
    card: box(0, 0, 660, 360),
    portrait: box(-248, 90, 140, 140),
    heading: box(78, 148, 480, 30),
    line: box(78, 90, 480, 76),
    buttons: [box(-163, -80, 316, 186), box(163, -80, 316, 186)],
    icon: box(0, 68, 36, 36),
    title: box(0, 36, 296, 24),
    cost: box(0, 10, 296, 22),
    benefit: box(0, -44, 296, 82),
};

/**
 * hostW/hostH are design units; cssPerUnit is how many css px one design unit covers.
 * The scale never drops below one css px per layout px, so text stays readable.
 */
export function eventModalLayout(hostW: number, hostH: number, cssPerUnit: number): EventModalLayout {
    const perUnit = cssPerUnit > 0 ? cssPerUnit : 1;
    const base = hostH * perUnit >= TALL.card.h || hostH >= hostW ? TALL : WIDE;
    const floor = 1 / perUnit;
    const fit = Math.min(hostW / base.card.w, hostH / base.card.h) * 0.96;
    return { ...base, scale: Math.max(floor, Math.min(fit, floor * MAX_GROW)) };
}
