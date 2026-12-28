/**
 * GeneralWeaponBadge — ?gearLook=1：我方主將名牌旁掛身上那件兵器的圖。開關關著時不建任何節點。
 *
 * Unity 對照：名牌 Prefab 上動態掛一個 Image child。
 */
import { Node, Sprite, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { gearLookOn, shownWeaponOf, type WeaponLook } from '../../core/systems/GearLook';

const BADGE_NODE = 'GearWeaponBadge';
const BADGE_SIZE = 44;
const wanted = new WeakMap<Node, string>();

/** 我方武將身上的兵器；開關關著或沒裝備回 null */
export function playerShownWeapon(generalId: string): WeaponLook | null {
    return gearLookOn() ? shownWeaponOf(services().session.inventoryRecords, generalId) : null;
}

export function syncGeneralWeaponBadge(host: Node, generalId: string | undefined, x: number): void {
    if (!gearLookOn()) return;
    const path = (generalId && playerShownWeapon(generalId)?.icon) || '';
    if (wanted.get(host) === path) return;
    wanted.set(host, path);
    const old = host.getChildByName(BADGE_NODE);
    if (old) old.active = false;
    if (!path) return;
    void services().resource.loadSpriteFrame(path, { tags: ['battle'] }).then((frame) => {
        if (!host.isValid || wanted.get(host) !== path) return;
        let node = host.getChildByName(BADGE_NODE);
        if (!node) {
            node = new Node(BADGE_NODE);
            node.layer = host.layer;
            host.addChild(node);
            node.addComponent(UITransform);
            node.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
        }
        node.getComponent(UITransform)!.setContentSize(BADGE_SIZE, BADGE_SIZE);
        node.setPosition(x, 0, 0);
        node.getComponent(Sprite)!.spriteFrame = frame;
        node.active = true;
    }).catch(() => { if (wanted.get(host) === path) wanted.delete(host); });
}
