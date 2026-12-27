// @spec-source → Q版生活技能與生活白因子同好相性規格書 QLIFE-03 §6（doc_spec_1499）；PROG-2-10343
/**
 * CharacterDs3LifeSkillCard — 人物頁總覽分頁的「生活技能」卡（執行期建立，布局 JSON 沒有這一卡）。
 *
 * 職責：把 LifeSkillRow 畫成兩欄格子（技能名＋等級名、經驗條、愛好標記）。
 * 版位全走 LifeSkillPresenter.layoutSkillCard 的比例，節點只建一次、換將時重用（最多 6 格），不新增圖集。
 * 不負責：資料查詢（呼叫端給列）、文字翻譯（呼叫端傳 t）。
 */
import { relayoutIgnoringPlates } from '../../core/PlateSafeLayout';
import { Color, Label, Layout, Node, UITransform } from 'cc';
import { SolidBackground } from '../SolidBackground';
import { placeDs3BarFill } from './Ds3BarFill';
import { SKILL_CARD, SKILL_POOL, layoutSkillCard, skillWindow } from '../../life/LifeSkillPresenter';
import type { LifeSkillRow } from '../../life/LifeSkillPresenter';

type Translate = (key: string, ...args: string[]) => string;

interface Cell { label: Label; track: Node; fill: Node; fillColor: SolidBackground }

const CARD_NAME = 'OverviewLifeSkills';
const GOLD = new Color(255, 224, 136, 255);
const TEXT = new Color(235, 228, 210, 255);
const TRACK = new Color(0, 0, 0, 120);
const FILL = new Color(200, 160, 70, 255);
const FILL_HOBBY = new Color(240, 130, 150, 255);

export class Ds3LifeSkillCard {
    private _root: Node | null = null;
    private _title: Label | null = null;
    private readonly _cells: Cell[] = [];
    private _all: readonly LifeSkillRow[] = [];
    private _t: Translate = (k) => k;
    private _key = '';
    private _scrollRow = 0;
    private _dragAcc = 0;

    /** 卡片根節點（測試與版面重算用）；尚未建立回 null */
    public get root(): Node | null { return this._root; }

    /**
     * 把卡片掛進 parent（總覽頁的垂直排版容器），放在 beforeName 那一列之前；沒有該列就放最後。
     * 沒有任何技能列時整卡隱藏，不佔版面。
     */
    public render(parent: Node, all: readonly LifeSkillRow[], t: Translate, beforeName?: string, key = ''): void {
        this._all = all;
        this._t = t;
        // 換人回到頂端
        if (key !== this._key) { this._key = key; this._scrollRow = 0; }
        this._draw(parent, beforeName);
    }

    /** 技能數量不限：只畫目前視窗內的格子（最多 SKILL_POOL），其餘靠上下拖曳捲動。 */
    private _draw(parent: Node, beforeName?: string): void {
        const t = this._t;
        const win = skillWindow(this._all.length, this._scrollRow);
        this._scrollRow = win.scrollRow;
        const rows = this._all.slice(win.start, win.end);
        const total = this._all.length;
        if (total === 0) {
            if (this._root) this._root.active = false;
            return;
        }
        const root = this._root ?? this._build(parent, beforeName);
        root.active = true;
        const width = root.getComponent(UITransform)!.width;
        const place = layoutSkillCard(width, rows.length);
        root.getComponent(UITransform)!.setContentSize(width, place.height);
        this._title!.node.setPosition(place.titleX, place.titleY, 0);
        this._title!.string = total > rows.length ? `${t('life.skill.panel.title')}  ${win.start + 1}-${win.end} / ${total}` : t('life.skill.panel.title');
        this._cells.forEach((cell, i) => {
            const row = rows[i];
            const p = place.cells[i];
            const on = !!row && !!p;
            cell.label.node.active = on;
            cell.track.active = on;
            if (!on) return;
            cell.label.node.setPosition(p.x, p.labelY, 0);
            cell.label.node.getComponent(UITransform)!.setContentSize(p.w, 20);
            const hobby = row.hobby ? ` ${t('life.skill.panel.hobby')}` : '';
            cell.label.string = `${row.nameText ?? t(row.nameKey)} ${t(row.levelNameKey)}${hobby}`;
            cell.label.color = row.hobby ? FILL_HOBBY : TEXT;
            cell.track.setPosition(p.x, p.barY, 0);
            cell.track.getComponent(UITransform)!.setContentSize(p.w, SKILL_CARD.barH);
            const fillTf = cell.fill.getComponent(UITransform)!;
            const placement = placeDs3BarFill(p.w, 0, fillTf.anchorX, row.progress);
            fillTf.setContentSize(placement.width, SKILL_CARD.barH);
            cell.fill.setPosition(placement.x, 0, 0);
            cell.fillColor.color = row.hobby ? FILL_HOBBY : FILL;
        });
        // 垂直排版容器要重算，後面的卡才會讓位
        relayoutIgnoringPlates(parent.getComponent(Layout));
    }

    private _build(parent: Node, beforeName?: string): Node {
        const root = new Node(CARD_NAME);
        root.layer = parent.layer;
        const width = parent.getComponent(UITransform)?.width ?? 520;
        root.addComponent(UITransform).setContentSize(width, 0);
        const before = beforeName ? parent.children.find((c) => c.name === beforeName) : undefined;
        parent.addChild(root);
        if (before) root.setSiblingIndex(before.getSiblingIndex());
        this._title = this._label(root, 'Title', 18, GOLD, width);
        for (let i = 0; i < SKILL_POOL; i++) {
            const label = this._label(root, `Skill${i}`, 16, TEXT, width);
            const track = new Node(`SkillBar${i}`);
            track.layer = root.layer;
            const tf = track.addComponent(UITransform);
            tf.anchorX = 0;
            track.addComponent(SolidBackground).color = TRACK;
            const fill = new Node('Fill');
            fill.layer = root.layer;
            const ftf = fill.addComponent(UITransform);
            ftf.anchorX = 0;
            const fillColor = fill.addComponent(SolidBackground);
            track.addChild(fill);
            root.addChild(track);
            this._cells.push({ label, track, fill, fillColor });
        }
        // 上下拖曳捲動（技能多時）；不吃點擊，短距離不動
        root.on(Node.EventType.TOUCH_MOVE, (e: { getDeltaY(): number }) => {
            this._dragAcc += e.getDeltaY();
            const step = SKILL_CARD.rowH;
            if (Math.abs(this._dragAcc) < step) return;
            const rows = Math.trunc(this._dragAcc / step);
            this._dragAcc -= rows * step;
            this._scrollRow -= rows;
            this._draw(parent, beforeName);
        });
        this._root = root;
        return root;
    }

    private _label(root: Node, name: string, size: number, color: Color, width: number): Label {
        const node = new Node(name);
        node.layer = root.layer;
        const tf = node.addComponent(UITransform);
        tf.anchorX = 0;
        tf.setContentSize(width, 22);
        const label = node.addComponent(Label);
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.color = color;
        label.cacheMode = Label.CacheMode.NONE;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        root.addChild(node);
        return label;
    }
}
