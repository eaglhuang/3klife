/**
 * SelfRedrawingScreens — which screen roots lay themselves out again when the design size changes (pure, no cc).
 *
 * The lobby's orientation gate reads this: a root registered here may stay open while the design size follows,
 * because it redraws from its own parent size. The hall behind it reloads once it is closed.
 */

/** Anything with identity can be registered; the lobby gate only asks by node. */
const selfRedrawingRoots = new WeakMap<object, () => boolean>();

/** Registers a screen root that redraws itself on a size change */
export function markSelfRedrawing(root: object, ready: () => boolean = () => true): void {
    selfRedrawingRoots.set(root, ready);
}

/** True for a root registered with markSelfRedrawing */
export function redrawsOnResize(root: object): boolean {
    return selfRedrawingRoots.get(root)?.() ?? false;
}

/** Self-redrawing pages that also have a landscape layout of their own (academy event / final allocation pages) */
const widePages = new WeakSet<object>();

/** Registers a full-screen page that switches to its landscape layout when the player turns the phone */
export function markWidePage(root: object): void {
    markSelfRedrawing(root);
    widePages.add(root);
}

/**
 * Wraps the lobby rotation gate. Once a wide page has turned the design landscape, turning back to portrait is
 * always allowed: it only restores the design everything underneath was built for. Without this, closing the page
 * while landscape would leave the landscape design held inside a portrait screen.
 */
export function withWidePageReturn<T extends 'portrait' | 'landscape'>(
    children: () => ReadonlyArray<{ readonly activeInHierarchy: boolean }>,
    gate: (to?: T) => boolean,
): (to?: T) => boolean {
    let turnedForWidePage = false;
    return (to) => {
        if (to === 'portrait' && turnedForWidePage) {
            turnedForWidePage = false;
            return true;
        }
        const ok = gate(to);
        if (ok && to) turnedForWidePage = to === 'landscape' && children().some((c) => c.activeInHierarchy && widePages.has(c));
        return ok;
    };
}
