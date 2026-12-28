/**
 * GeneralMountBadge — ?mount=1：有馬的武將（敵我同查）名牌右邊掛馬圖與馬名。開關關著時不建任何節點。
 *
 * Unity 對照：名牌 Prefab 上動態掛一個 Image 與一個 Text child。
 */
import { Color, Label, Node, Sprite, UITransform } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { services } from '../../core/managers/ServiceLoader';
import { mountOn } from '../../core/systems/mount/MountData';
import { shownMountOf } from '../../core/systems/mount/MountStable';

const ICON_NODE = 'MountBadgeIcon';
const NAME_NODE = 'MountBadgeName';
const ICON_SIZE = 44;
const NAME_WIDTH = 130;
const wanted = new WeakMap<Node, string>();

function child(host: Node, name: string, width: number, height: number): Node {
    let node = host.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = host.layer;
        host.addChild(node);
        node.addComponent(UITransform).setContentSize(width, height);
    }
    return node;
}

/** left＝名牌右緣再留一點空（host 本地座標） */
export function syncGeneralMountBadge(host: Node, general: { id: string; templateId?: string | null } | null | undefined, left: number): void {
    if (!mountOn()) return;
    const def = general ? shownMountOf(general) : undefined;
    const key = def?.k ?? '';
    if (wanted.get(host) === key) return;
    wanted.set(host, key);
    const oldIcon = host.getChildByName(ICON_NODE);
    if (oldIcon) oldIcon.active = false;
    const oldName = host.getChildByName(NAME_NODE);
    if (oldName) oldName.active = false;
    if (!def) return;

    const nameNode = child(host, NAME_NODE, NAME_WIDTH, 24);
    const label = nameNode.getComponent(Label) ?? nameNode.addComponent(Label);
    label.fontSize = 18;
    label.lineHeight = 22;
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.color = new Color(255, 232, 170, 255);
    label.enableOutline = true;
    label.outlineColor = new Color(0, 0, 0, 220);
    label.string = battleTr(def.nameKey, def.name);
    nameNode.setPosition(left + NAME_WIDTH / 2, 0, 0);
    nameNode.active = true;

    // 沒有圖的馬只顯示名字；載入失敗也一樣
    if (!def.artKey) return;
    void services().resource.loadSpriteFrame(`sprites/items/${def.artKey}`, { tags: ['battle'] }).then((frame) => {
        if (!host.isValid || wanted.get(host) !== key) return;
        const icon = child(host, ICON_NODE, ICON_SIZE, ICON_SIZE);
        const sprite = icon.getComponent(Sprite) ?? icon.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        icon.getComponent(UITransform)!.setContentSize(ICON_SIZE, ICON_SIZE);
        icon.setPosition(left + ICON_SIZE / 2, 0, 0);
        icon.active = true;
        nameNode.setPosition(left + ICON_SIZE + 4 + NAME_WIDTH / 2, 0, 0);
    }).catch(() => { /* 沒圖就只留名字 */ });
}
