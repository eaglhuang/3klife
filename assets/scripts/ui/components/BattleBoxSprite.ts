/**
 * BattleBoxSprite — 戰鬥卡面的單色圓角框改用圖集九宮格（取代 Graphics 每次重畫）。
 *
 * 白色九宮格圖（ui/battle-atlas/tally_box_white_9s）由 Sprite 染色，任意尺寸都能貼。
 * 缺兵膠囊（tally_short_capsule）邊色與描邊已烘進圖內，不染色。
 * 圖還沒載到時呼叫端退回 Graphics，外觀相同，只是多一次繪製。
 */
import { Color, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { reportBattleAtlasMiss } from './BattleAtlasMiss';

export const BATTLE_BOX_FRAME = 'ui/battle-atlas/tally_box_white_9s';
export const BATTLE_CAPSULE_FRAME = 'ui/battle-atlas/tally_short_capsule';

const frames = new Map<string, SpriteFrame | null>();
const pending = new Set<string>();

/** 取得已載入的圖框；第一次呼叫會在背景載入，此時回傳 null（呼叫端走 Graphics）。 */
export function peekBattleBoxFrame(path: string): SpriteFrame | null {
    const cached = frames.get(path);
    if (cached !== undefined) return cached;
    if (!pending.has(path)) {
        pending.add(path);
        services().resource.loadSpriteFrame(path)
            .then((frame) => {
                frames.set(path, frame ?? null);
                if (!frame) reportBattleAtlasMiss(path);
            })
            .catch(() => {
                frames.set(path, null);
                reportBattleAtlasMiss(path);
            })
            .finally(() => { pending.delete(path); });
    }
    return null;
}

/**
 * 在 parent 底下放（或更新）一個九宮格子節點。
 * frame 為 null 或 on 為 false 時只把節點藏起來，回傳 false 代表沒畫，呼叫端應改畫 Graphics。
 * index 只在新建時生效，用來控制與同層其他節點的前後順序（框要在字的下面）。
 */
export function paintBoxSprite(
    parent: Node,
    name: string,
    frame: SpriteFrame | null,
    color: Color,
    w: number,
    h: number,
    x: number,
    y: number,
    on: boolean,
    index: number,
): boolean {
    let node = parent.getChildByName(name);
    if (!node) {
        if (!frame || !on) return false;
        node = new Node(name);
        node.layer = parent.layer;
        parent.addChild(node);
        node.addComponent(UITransform);
        node.setSiblingIndex(Math.min(index, parent.children.length - 1));
    }
    if (!frame || !on) {
        node.active = false;
        return false;
    }
    const sprite = node.getComponent(Sprite) ?? node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SLICED;
    sprite.spriteFrame = frame;
    sprite.color = color;
    node.getComponent(UITransform)!.setContentSize(w, h);
    node.setPosition(x, y, 0);
    node.active = true;
    return true;
}

/** 戰鬥圖集（ui/battle-atlas）內的白色基底圖，全部由 Sprite.color 染色；與其他戰場 UI 同圖集才能合批。 */
export const BATTLE_PX_FRAME = 'ui/battle-atlas/battle_px_white';
export const BATTLE_DISC_FRAME = 'ui/battle-atlas/battle_disc_white';
export const BATTLE_RING_FRAME = 'ui/battle-atlas/battle_ring_white';
export const BATTLE_PLATE_FRAME = 'ui/battle-atlas/battle_plate_white_9s';
export const BATTLE_PLATE_RING_FRAME = 'ui/battle-atlas/battle_plate_ring_9s';

/** 直接載入一張戰場圖集圖（失敗回 null，呼叫端退回舊做法）。 */
export function loadBattleBoxFrame(path: string): Promise<SpriteFrame | null> {
    return services().resource.loadSpriteFrame(path)
        .then((f) => {
            if (!f) reportBattleAtlasMiss(path);
            return f ?? null;
        })
        .catch(() => {
            reportBattleAtlasMiss(path);
            return null;
        });
}
