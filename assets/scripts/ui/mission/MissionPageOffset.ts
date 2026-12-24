/**
 * MissionPageOffset - where a full page sits inside its parent (pure logic).
 *
 * Pages are drawn around their own centre. A parent anchored elsewhere (for example 0,0)
 * needs the page moved to the parent's centre.
 */
export function pageOffsetInParent(width: number, height: number, anchorX: number, anchorY: number): { x: number; y: number } {
    const along = (size: number, anchor: number): number => (Number.isFinite(anchor) ? size * (0.5 - anchor) : 0);
    return { x: along(width, anchorX), y: along(height, anchorY) };
}
