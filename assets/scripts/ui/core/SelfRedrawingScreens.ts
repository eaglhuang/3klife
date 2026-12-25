/**
 * SelfRedrawingScreens — which screen roots lay themselves out again when the design size changes (pure, no cc).
 *
 * The lobby's orientation gate reads this: a root registered here may stay open while the design size follows,
 * because it redraws from its own parent size. The hall behind it reloads once it is closed.
 */

/** Anything with identity can be registered; the lobby gate only asks by node. */
const selfRedrawingRoots = new WeakSet<object>();

/** Registers a screen root that redraws itself on a size change */
export function markSelfRedrawing(root: object): void {
    selfRedrawingRoots.add(root);
}

/** True for a root registered with markSelfRedrawing */
export function redrawsOnResize(root: object): boolean {
    return selfRedrawingRoots.has(root);
}
