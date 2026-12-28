/**
 * AvatarBorrows — 把借到的頭像綁在顯示它的節點上。
 * 換圖時還舊的、節點銷毀時全還、晚到的回應當場還。停放中的畫面節點沒銷毀，所以不會被還。
 * Unity 對照：掛在 GameObject 上的元件，OnDestroy 時 Release 自己的 Addressables handle。
 */
import { Node, Sprite, SpriteFrame } from 'cc';
import type { LoadOptions } from '../../core/systems/ResourceManager';
import type { BorrowedPortrait } from './GeneralAvatarLoader';

interface Slot { seq: number; release: (() => void) | null }

const _slots = new WeakMap<Node, Map<string, Slot>>();
const STALE = new Promise<never>(() => undefined);

function dropSlot(slot: Slot): void {
    slot.seq++;
    const release = slot.release;
    slot.release = null;
    release?.();
}

function slotOf(node: Node, key: string): Slot {
    let slots = _slots.get(node);
    if (!slots) {
        const created = new Map<string, Slot>();
        slots = created;
        _slots.set(node, created);
        // 不帶 target：大廳停放時 purgeForeignListeners 會保留
        node.on?.(Node?.EventType?.NODE_DESTROYED ?? 'node-destroyed', () => {
            created.forEach(dropSlot);
            _slots.delete(node);
        });
    }
    let slot = slots.get(key);
    if (!slot) slots.set(key, slot = { seq: 0, release: null });
    return slot;
}

/**
 * 替 node 借一張圖。回傳的 promise 只在這次仍有效時完成（被新的一次、dropBorrow 或銷毀蓋掉就永不完成）。
 * 沒有圖回 null，原本借著的那張留著（畫面上可能還掛著它）。
 */
export function borrowInto(node: Node, borrow: () => Promise<BorrowedPortrait | null>, key = 'art'): Promise<SpriteFrame | null> {
    if (node.isValid === false) return STALE;
    const slot = slotOf(node, key);
    const seq = ++slot.seq;
    return borrow().then((art) => {
        if (seq !== slot.seq || node.isValid === false) {
            art?.release();
            return STALE;
        }
        if (!art) return null;
        const old = slot.release;
        slot.release = art.release;
        old?.();
        return art.frame;
    });
}

/** 還掉 node 借著的圖；呼叫端同時要把畫面上的 spriteFrame 拿掉 */
export function dropBorrow(node: Node | null | undefined, key = 'art'): void {
    const slot = node ? _slots.get(node)?.get(key) : undefined;
    if (slot) dropSlot(slot);
}

/** 窗關起來只是隱藏、節點不銷毀時用：拿掉畫面上的圖並歸還（停用中的節點也可以） */
export function dropSpriteBorrow(sprite: Sprite | null | undefined): void {
    if (!sprite?.isValid) return;
    dropBorrow(sprite.node);
    sprite.spriteFrame = null;
}

/** 借一張指定路徑的圖綁在節點上：節點銷毀時歸還。載不到照樣丟例外 */
export function borrowFrameInto(
    node: Node,
    res: { loadSpriteFrame(path: string, opts?: LoadOptions): Promise<SpriteFrame | null>; releaseSpriteFrame(path: string, frame: SpriteFrame): void },
    path: string,
    opts?: LoadOptions,
    key = 'art',
): Promise<SpriteFrame | null> {
    return borrowInto(node, () => res.loadSpriteFrame(path, opts).then((frame) => (frame ? { frame, release: () => res.releaseSpriteFrame(path, frame) } : null)), key);
}
