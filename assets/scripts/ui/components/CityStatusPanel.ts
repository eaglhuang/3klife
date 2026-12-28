/**
 * CityStatusPanel — 城況頁（v66，假資料，開關 cityPagesOn 預設關）。
 *
 * 直式 390×844，由上而下：
 *   頂部城景框（寬 100%、高 240，色塊示意）→ 城名／都市等階／人口 → 分頁「城況」「官員」
 *   城市經驗升級卡（有升級階段才顯示）：標題、經驗條、本季加成、做事人、條件、花費、升後效果
 *   拇指區：「升為大城」大鈕（全部達成才出現，由玩家按，不自動升）／「已是最高規模」／「暫停成長」
 *   九項區（可捲動）：民政、產糧、生財三小組；最強標星、最弱標「可加強」
 *
 * 畫面不自己算數字：一律讀 core/economy/CityStatusFake.ts 的純函式。
 * 文字走 tr()，中文備援寫在這裡；其他語系不新增。本輪不掛入口：只提供 openCityStatus()。
 */
import { Color, Graphics, Label, Mask, Node, ScrollView, UITransform } from 'cc';
import { cityPagesOn } from '../../core/economy/CityPagesFlag';
import { performUpgrade, reasonZh } from '../../core/economy/CityUpgradeService';
import {
    buildFakeCityStatus,
    seasonGainSummary,
    stageRule,
    statRows,
    STAT_LABEL_ZH,
    TIER_NAME_ZH,
    topContributors,
    upgradeButton,
    upgradeChecklist,
    upgradeHeadline,
    type CityStatusFake,
    type NineStatRow,
    type StatKey,
    type UpgradeChecklist,
} from '../../core/economy/CityStatusFake';
import { officialsView, type OfficialCell } from '../../core/economy/CityOfficialsFake';
import { playUpgradeAnimation } from './CityUpgradeAnimation';
import { tr } from '../world/anim/WorldMapI18n';

const W = 390;
const H = 844;
const SCENE_H = 240;
const TAB_H = 44;
const NAME_H = 44;
const BTN_H = 56;
const THUMB_H = 104;
const PAD = 14;
const STAT_ROW_H = 26;
const GROUP_H = 22;
const FONT_NAME = 15;
const FONT_TITLE = 14;
const FONT_COND = 13;
const FONT_STAT = 12;
const INNER_W = W - PAD * 2;
const FONT_OFFICE = 16;
const FONT_OFFICIAL_NAME = 14;
const FONT_ATTR = 13;
const COLS = 4;
const CELL_W = 84;
const CELL_GAP = 8;
const CELL_H = 150;
const SECTION_H = 26;
const SECTION_GAP = 8;
const AVATAR_R = 22;

const COLOR_TEXT = new Color(40, 34, 28, 255);
const COLOR_SUB = new Color(120, 110, 96, 255);
const COLOR_OK = new Color(46, 150, 70, 255);
const COLOR_WARN = new Color(190, 60, 40, 255);
const COLOR_BAR_BG = new Color(222, 214, 198, 255);
const COLOR_BAR = new Color(180, 130, 60, 255);
const COLOR_SCENE = new Color(196, 214, 186, 255);
const COLOR_BTN = new Color(160, 90, 30, 255);
const COLOR_BTN_SMALL = new Color(120, 96, 60, 255);
const COLOR_WHITE = new Color(255, 255, 255, 255);

export interface CityStatusHandlers {
    /** 按「去做」：傳入未達成條件的九項鍵 */
    onGo?: (stat: StatKey) => void;
    /** 玩家按「升為大城」等大鈕 */
    onUpgrade?: () => void;
    /** 官員頁：按一格已開放的官位，傳入官職 id（本輪只回傳選取事件，不做武將清單 UI） */
    onPickSlot?: (officeId: string) => void;
    /** 官員頁：按「全部自動任命」（本輪只回傳事件） */
    onAutoAppoint?: () => void;
}

type Tab = 'overview' | 'officials';

function makeNode(parent: Node, name: string, cx: number, cy: number, w: number, h: number): Node {
    const n = new Node(name);
    n.addComponent(UITransform).setContentSize(w, h);
    n.setPosition(cx, cy, 0);
    parent.addChild(n);
    return n;
}

/** 文字：side 'l' 左、'r' 右、'c' 中；x 為該側的錨點 */
function makeLabel(parent: Node, text: string, x: number, cy: number, side: 'l' | 'r' | 'c', size: number, color: Color, w: number): Label {
    const n = makeNode(parent, 'label', x, cy, w, size + 8);
    n.getComponent(UITransform)!.setAnchorPoint(side === 'l' ? 0 : side === 'r' ? 1 : 0.5, 0.5);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 4;
    label.color = color;
    return label;
}

/** 色條：底色＋填色（ratio 0–1） */
function makeBar(parent: Node, cx: number, cy: number, w: number, h: number, ratio: number, fill: Color): void {
    const n = makeNode(parent, 'bar', cx, cy, w, h);
    const g = n.addComponent(Graphics);
    g.fillColor = COLOR_BAR_BG;
    g.rect(-w / 2, -h / 2, w, h);
    g.fill();
    g.fillColor = fill;
    g.rect(-w / 2, -h / 2, w * Math.max(0, Math.min(1, ratio)), h);
    g.fill();
}

/** 點擊鈕：整塊可點，高度至少 44 */
function makeButton(parent: Node, text: string, cx: number, cy: number, w: number, h: number, color: Color, onTap: () => void): void {
    const height = Math.max(44, h);
    const n = makeNode(parent, 'button', cx, cy, w, height);
    const g = n.addComponent(Graphics);
    g.fillColor = color;
    g.rect(-w / 2, -height / 2, w, height);
    g.fill();
    makeLabel(n, text, 0, 0, 'c', FONT_COND, COLOR_WHITE, w);
    n.on(Node.EventType.TOUCH_END, onTap, n);
}

export class CityStatusPanel {
    readonly root: Node;
    private readonly city: CityStatusFake;
    private readonly handlers: CityStatusHandlers;
    private contributorsOpen = false;
    private tab: Tab = 'overview';
    /** 升級全螢幕頁的掛載點，由大廳注入（大廳彈窗最上層節點）；沒注入時不播，升級照常結算 */
    private upgradeHost: Node | null = null;

    constructor(parent: Node, city: CityStatusFake = buildFakeCityStatus(), handlers: CityStatusHandlers = {}) {
        this.city = city;
        this.handlers = handlers;
        this.root = makeNode(parent, 'CityStatusPanel', 0, 0, W, H);
        this.build();
    }

    /** 大廳注入升級頁掛載點（大廳彈窗最上層節點）；傳 null 即取消注入 */
    setUpgradeHost(node: Node | null): void {
        this.upgradeHost = node;
    }

    /** 點「看做事的人」展開／收合：只重建本面板 */
    toggleContributors(): void {
        this.contributorsOpen = !this.contributorsOpen;
        this.rebuild();
    }

    /** 切換分頁：城況／官員，只重建本面板 */
    setTab(tab: Tab): void {
        this.tab = tab;
        this.rebuild();
    }

    private rebuild(): void {
        this.root.removeAllChildren();
        this.build();
    }

    private build(): void {
        if (this.tab === 'officials') {
            const afterTabs = this.buildNameAndTabs(H / 2);
            this.buildOfficials(afterTabs, -H / 2 + THUMB_H);
            this.buildOfficialsThumb();
            return;
        }
        const top = this.buildScene(H / 2);
        const afterTabs = this.buildNameAndTabs(top);
        const cl = upgradeChecklist(this.city);
        const afterCard = cl ? this.buildUpgradeCard(afterTabs, cl) : this.buildMaxNote(afterTabs);
        this.buildStats(afterCard, -H / 2 + THUMB_H);
        this.buildThumb();
    }

    private buildScene(top: number): number {
        const scene = makeNode(this.root, 'CityScene', 0, top - SCENE_H / 2, W, SCENE_H);
        const g = scene.addComponent(Graphics);
        g.fillColor = COLOR_SCENE;
        g.rect(-W / 2, -SCENE_H / 2, W, SCENE_H);
        g.fill();
        makeLabel(scene, tr('city.status.scene_placeholder', '城景示意'), 0, 0, 'c', FONT_COND, COLOR_SUB, W);
        return top - SCENE_H;
    }

    private buildNameAndTabs(top: number): number {
        const c = this.city;
        const nameY = top - NAME_H / 2;
        const tierName = tr(`city.status.tier.${c.tier}`, TIER_NAME_ZH[c.tier]);
        const popText = tr('city.status.pop', '人口 {0}').replace('{0}', String(c.pop));
        makeLabel(this.root, c.name, -W / 2 + PAD, nameY + 9, 'l', FONT_NAME, COLOR_TEXT, INNER_W);
        makeLabel(this.root, `${tierName}　${popText}`, -W / 2 + PAD, nameY - 11, 'l', FONT_COND, COLOR_SUB, INNER_W);
        const tabY = top - NAME_H - TAB_H / 2;
        const onOverview = this.tab === 'overview';
        makeButton(this.root, tr('city.status.tab.overview', '城況'), -W / 4, tabY, W / 2 - PAD, TAB_H,
            onOverview ? COLOR_BTN_SMALL : COLOR_BAR_BG, () => this.setTab('overview'));
        makeButton(this.root, tr('city.status.tab.officials', '官員'), W / 4, tabY, W / 2 - PAD, TAB_H,
            onOverview ? COLOR_BAR_BG : COLOR_BTN_SMALL, () => this.setTab('officials'));
        return top - NAME_H - TAB_H;
    }

    /** 升級卡：標題、經驗條、本季加成、做事人、條件、花費、升後效果；回傳卡底的 y */
    private buildUpgradeCard(top: number, cl: UpgradeChecklist): number {
        const c = this.city;
        const rule = stageRule(c.tier)!;
        let y = top - 6;
        const next = (h: number): number => {
            const cy = y - h / 2;
            y -= h;
            return cy;
        };
        this.text(next(28), upgradeHeadline(c) ?? '', FONT_TITLE, COLOR_TEXT);

        const ratio = cl.expCurrent / cl.expNeed;
        makeBar(this.root, 0, next(14), INNER_W, 14, ratio, cl.expDone ? COLOR_OK : COLOR_BAR);
        this.text(next(18), tr('city.status.exp', '城市經驗 {0}／{1}').replace('{0}', String(cl.expCurrent)).replace('{1}', String(cl.expNeed)), FONT_COND, COLOR_SUB);

        const gainCy = next(24);
        this.text(gainCy, seasonGainSummary(c), FONT_COND, COLOR_TEXT, INNER_W - 120);
        makeButton(this.root, this.contributorsOpen ? tr('city.status.hide', '收合') : tr('city.status.who', '看做事的人'),
            W / 2 - PAD - 52, gainCy, 104, 40, COLOR_BTN_SMALL, () => this.toggleContributors());
        if (this.contributorsOpen) {
            for (const p of topContributors(c, 3)) {
                const kind = p.kind === 'general' ? '武將' : '市民';
                this.text(next(18), `${p.name}（${kind}）${p.task} +${p.amount}`, FONT_COND, COLOR_SUB);
            }
        }

        for (const cond of cl.conditions) {
            const cy = next(44);
            const label = tr(`city.status.stat.${cond.stat}`, STAT_LABEL_ZH[cond.stat]);
            const line = cond.done
                ? `✓ ${label} ${cond.have}／${cond.need}`
                : `${label} ${cond.have}／${cond.need}，還差 ${cond.gap}`;
            this.text(cy, line, FONT_COND, cond.done ? COLOR_OK : COLOR_TEXT, INNER_W - 110);
            if (!cond.done) {
                makeButton(this.root, tr('city.status.go', '去做'), W / 2 - PAD - 50, cy, 100, 44, COLOR_BTN_SMALL,
                    () => this.handlers.onGo?.(cond.stat));
            }
        }

        this.text(next(20), `${tr('city.status.cost.silver', '銀兩')} ${cl.costSilver}`, FONT_COND, COLOR_TEXT);
        this.text(next(20), `${tr('city.status.cost.grain', '糧草')} ${cl.costGrain}`, FONT_COND, COLOR_TEXT);
        this.text(next(20), `${tr('city.status.after_prefix', '升後：')}${tr(rule.afterKey, rule.afterZh)}`, FONT_COND, COLOR_SUB);
        return y - 4;
    }

    private buildMaxNote(top: number): number {
        this.text(top - 24, tr('city.status.max', '已是最高規模'), FONT_TITLE, COLOR_SUB);
        return top - 48;
    }

    /** 九項區：可捲動；最強標星、最弱標「可加強」 */
    private buildStats(top: number, bottom: number): void {
        const h = top - bottom;
        const area = makeNode(this.root, 'StatArea', 0, (top + bottom) / 2, W, h);
        area.addComponent(Mask);
        const scroll = area.addComponent(ScrollView);
        const rows = statRows(this.city);
        const contentH = this.statContentHeight(rows);
        const content = makeNode(area, 'StatContent', 0, h / 2, W, Math.max(contentH, h));
        content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        scroll.content = content;
        scroll.vertical = true;
        scroll.horizontal = false;

        let y = 0;
        let lastGroup = '';
        for (const r of rows) {
            if (r.group !== lastGroup) {
                lastGroup = r.group;
                makeLabel(content, tr(`city.status.group.${r.group}`, r.group), -W / 2 + PAD, -y - GROUP_H / 2, 'l', FONT_STAT, COLOR_SUB, INNER_W);
                y += GROUP_H;
            }
            this.statRow(content, -y - STAT_ROW_H / 2, r);
            y += STAT_ROW_H;
        }
    }

    private statContentHeight(rows: readonly NineStatRow[]): number {
        let h = 0;
        let lastGroup = '';
        for (const r of rows) {
            if (r.group !== lastGroup) {
                lastGroup = r.group;
                h += GROUP_H;
            }
            h += STAT_ROW_H;
        }
        return h + PAD;
    }

    private statRow(parent: Node, cy: number, r: NineStatRow): void {
        const name = tr(`city.status.stat.${r.key}`, STAT_LABEL_ZH[r.key]);
        const star = r.tag === 'strong' ? '★ ' : '';
        makeLabel(parent, `${star}${name}`, -W / 2 + PAD, cy, 'l', FONT_STAT, COLOR_TEXT, 110);
        makeBar(parent, -10, cy, 140, 10, r.value / 100, r.tag === 'strong' ? COLOR_OK : COLOR_BAR);
        makeLabel(parent, String(r.value), W / 2 - 100, cy, 'r', FONT_STAT, COLOR_TEXT, 40);
        if (r.tag === 'weak') {
            makeLabel(parent, tr('city.status.weak', '可加強'), W / 2 - PAD, cy, 'r', FONT_STAT, COLOR_WARN, 70);
        }
    }

    /** 拇指區：升級大鈕／最高規模／暫停成長；不被九項區擠掉 */
    private buildThumb(): void {
        const cy = -H / 2 + THUMB_H / 2;
        const state = upgradeButton(this.city);
        if (state === 'upgrade') {
            makeButton(this.root, tr('city.status.upgrade', '升為大城'), 0, cy, INNER_W, BTN_H, COLOR_BTN, () => this.onUpgradeTap());
        } else if (state === 'max') {
            this.text(cy, tr('city.status.max', '已是最高規模'), FONT_TITLE, COLOR_SUB, INNER_W, 'c');
        } else if (state === 'paused') {
            this.text(cy, tr('city.status.paused', '暫停成長'), FONT_TITLE, COLOR_WARN, INNER_W, 'c');
        }
    }

    /**
     * 官員頁：文官、武官兩區，各排 4 欄格子；可捲動。
     * 內容高度依格數計算，設定在 content 的 contentSize 上。
     */
    private buildOfficials(top: number, bottom: number): void {
        const h = top - bottom;
        const area = makeNode(this.root, 'OfficialsArea', 0, (top + bottom) / 2, W, h);
        area.addComponent(Mask);
        const scroll = area.addComponent(ScrollView);
        const content = makeNode(area, 'OfficialsContent', 0, h / 2, W, h);
        content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        scroll.content = content;
        scroll.vertical = true;
        scroll.horizontal = false;

        const view = officialsView(this.city.tier);
        let y = 0;
        const sections: Array<[string, string, OfficialCell[]]> = [
            ['civil', '文官', view.civil],
            ['military', '武官', view.military],
        ];
        for (const [key, fallback, cells] of sections) {
            if (cells.length === 0) continue;
            makeLabel(content, tr(`city.officials.branch.${key}`, fallback), -W / 2 + PAD, -y - SECTION_H / 2, 'l', FONT_COND, COLOR_SUB, INNER_W);
            y += SECTION_H;
            cells.forEach((cell, i) => {
                const cx = -W / 2 + PAD + CELL_W / 2 + (i % COLS) * (CELL_W + CELL_GAP);
                const cy = -y - Math.floor(i / COLS) * CELL_H - CELL_H / 2;
                this.officeCell(content, cx, cy, cell);
            });
            y += Math.ceil(cells.length / COLS) * CELL_H + SECTION_GAP;
        }
        if (view.summary) {
            makeLabel(content, view.summary, -W / 2 + PAD, -y - 14, 'l', FONT_COND, COLOR_SUB, INNER_W);
            y += 28;
        }
        content.getComponent(UITransform)!.setContentSize(W, Math.max(y + PAD, h));
    }

    /** 一格官位：頭像（圓，示意）、官名、姓名或「當地官吏」、管的兩項；鎖定格顯示「升為 X／後開放」 */
    private officeCell(parent: Node, cx: number, cy: number, cell: OfficialCell): void {
        const open = cell.state === 'open';
        const box = makeNode(parent, `Office_${cell.id}`, cx, cy, CELL_W, CELL_H);
        const top = CELL_H / 2;

        const av = makeNode(box, 'Avatar', 0, top - AVATAR_R - 4, AVATAR_R * 2, AVATAR_R * 2);
        const g = av.addComponent(Graphics);
        g.fillColor = open ? COLOR_BAR : COLOR_BAR_BG;
        g.circle(0, 0, AVATAR_R);
        g.fill();
        makeLabel(av, cell.title.charAt(0), 0, 0, 'c', FONT_OFFICE, open ? COLOR_WHITE : COLOR_SUB, AVATAR_R * 2);

        makeLabel(box, cell.title, 0, top - 60, 'c', FONT_OFFICE, open ? COLOR_TEXT : COLOR_SUB, CELL_W);
        if (open) {
            const who = cell.name ?? tr('city.officials.local', '當地官吏');
            makeLabel(box, who, 0, top - 84, 'c', FONT_OFFICIAL_NAME, COLOR_TEXT, CELL_W);
            makeLabel(box, cell.attrs, 0, top - 108, 'c', FONT_ATTR, COLOR_SUB, CELL_W);
            box.on(Node.EventType.TOUCH_END, () => this.handlers.onPickSlot?.(cell.id), box);
        } else {
            const line1 = `${tr('city.officials.after', '升為')}${cell.lockedBy ?? ''}`;
            makeLabel(box, line1, 0, top - 84, 'c', FONT_OFFICIAL_NAME, COLOR_SUB, CELL_W);
            makeLabel(box, tr('city.officials.open_later', '後開放'), 0, top - 104, 'c', FONT_OFFICIAL_NAME, COLOR_SUB, CELL_W);
            makeLabel(box, cell.attrs, 0, top - 128, 'c', FONT_ATTR, COLOR_SUB, CELL_W);
        }
    }

    /**
     * 升級鈕。旗標關：維持原行為（不播動畫，立即回報）。
     * 旗標開：按下當刻由 performUpgrade 重驗；ok 才播全螢幕頁，失敗顯示 reasons（不改狀態、不播）。
     */
    private onUpgradeTap(): void {
        if (!cityPagesOn()) {
            const rule = stageRule(this.city.tier);
            if (!rule || !rule.target) return;
            void Promise.resolve().then(() => this.handlers.onUpgrade?.());
            return;
        }
        const res = performUpgrade(this.city.id);
        if (!res.ok) {
            this.showUpgradeReasons(res.reasons);
            return;
        }
        void playUpgradeAnimation(res.before, res.after, res.gained, this.upgradeHost).then(() => this.handlers.onUpgrade?.());
    }

    /** 失敗原因：i18n 鍵 city.upgrade.reason.<代碼>，中文備援來自 reasonZh；舊的提示先清掉 */
    private showUpgradeReasons(reasons: readonly string[]): void {
        this.root.getChildByName('UpgradeReason')?.destroy();
        const text = reasons.map((r) => tr(`city.upgrade.reason.${r}`, reasonZh(r))).join('、');
        const lbl = makeLabel(this.root, text, 0, -H / 2 + THUMB_H + 18, 'c', FONT_COND, COLOR_WARN, INNER_W);
        lbl.node.name = 'UpgradeReason';
    }

    /** 官員頁拇指區：「全部自動任命」大鈕與「返回」 */
    private buildOfficialsThumb(): void {
        const cy = -H / 2 + THUMB_H / 2;
        makeButton(this.root, tr('city.officials.auto', '全部自動任命'), -68, cy, 230, BTN_H, COLOR_BTN,
            () => this.handlers.onAutoAppoint?.());
        makeButton(this.root, tr('city.officials.back', '返回'), 135, cy, 110, BTN_H, COLOR_BTN_SMALL,
            () => this.setTab('overview'));
    }

    /** 左側單行文字（預設）；side 可改為置中 */
    private text(cy: number, s: string, size: number, color: Color, w = INNER_W, side: 'l' | 'c' = 'l'): void {
        const x = side === 'l' ? -W / 2 + PAD : 0;
        makeLabel(this.root, s, x, cy, side, size, color, w);
    }
}

/** 開關關閉時回 null，不改既有畫面 */
export function openCityStatus(parent: Node, city: CityStatusFake = buildFakeCityStatus(), handlers: CityStatusHandlers = {}): CityStatusPanel | null {
    if (!cityPagesOn()) return null;
    return new CityStatusPanel(parent, city, handlers);
}
