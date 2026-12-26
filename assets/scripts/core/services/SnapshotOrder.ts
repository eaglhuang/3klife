/**
 * SnapshotOrder - remembers in which order save snapshots were captured (pure logic).
 *
 * A save can wait in the command queue while a later snapshot is written first (commands that
 * persist from inside their handler). The writer uses this to skip the older one.
 */
const orders = new WeakMap<object, number>();
let captured = 0;

/** Call right after capturing a snapshot; returns the same object. */
export function stampSnapshot<T extends object>(snapshot: T): T {
    orders.set(snapshot, ++captured);
    return snapshot;
}

/** Undefined for snapshots that did not come from the live session (import, tests). */
export function snapshotOrder(snapshot: object): number | undefined {
    return orders.get(snapshot);
}
