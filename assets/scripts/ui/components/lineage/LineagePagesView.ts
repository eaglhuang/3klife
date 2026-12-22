// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12 傳承頁／道場頁
/**
 * LineagePagesView — 武將介紹頁的「傳承／道場」兩個分頁（取代舊 14 祖先樹）。
 * 人物頁命分頁與武將詳情血脈頁共用。
 *
 * 節點掛在宿主下，只建一次：換人、切分頁、換批都只改文字、顏色與顯示狀態，不重建節點。
 * 傳承頁資料由呼叫端用 LineageTreePageModel 備好；道場頁資料由 LineageHouseModel 組。
 * 版面全用宿主尺寸的比例，宿主尺寸變動時自動重排。
 *
 * Unity 對照：像一個掛在面板上的 TabGroup prefab，兩個 content 用 SetActive 切換。
 */
import { Button, Color, Graphics, Label, Node, UITransform } from 'cc';
import { DOJO_BROWSE_ENABLED, DOJO_VISIT_ENABLED, dojoCard, listDojoRows, type DojoBrowseRow, type DojoCard } from '../../../core/api/dojo/DojoBrowseModel';
import { isDojoVisitPort } from '../../../core/api/dojo/DojoSnapshotPort';
import type { DojoVisitStore } from '../../../core/api/dojo/DojoSnapshotPort';
import type { DojoSnapshotPort } from '../../../core/api/dojo/DojoSnapshotPort';
import { services } from '../../../core/managers/ServiceLoader';
import { buildLineageHouseViewModel, lineageHouseInputForGeneral, type LineageHouseViewModel } from '../../../core/systems/LineageHouseModel';
import { buildLineageTreePageViewModel, lineageTreeInputFromGeneral, type LineageTreePageViewModel, type LineageTreeText } from '../../../core/systems/LineageTreePageModel';
import { graduationTitleNameKeyOf } from '../../../core/systems/nurture/AcademyGraduationTitle';
import { readTeacherGratitude } from '../../../core/systems/nurture/AcademyTeacherGratitude';
import { buildHousePageLayout, HOUSE_CARD_NAMES, type HousePager } from './LineageHousePageLayout';
import { lineageCellCenter, lineageCellSize, LINEAGE_LEFT_RESERVE_FRAC, type LineageCellSize } from './LineageTreeCellLayout';
import { lineageCardDrawEntry } from './LineageCardDrawEntry';
import { dojoCandidateRowsFromSession, paintDojoCandidates } from './LineageDojoCandidates';
import {
    addLineageNode, drawLineageFrame, formatLineageText, lineageLabel, paintLineageCard, paintLineageTreePage,
    type LineageTextTranslator,
} from './LineageTreePageView';

export const LINEAGE_PAGES_NODE_NAME = 'LineagePages';
export type LineagePageTab = 'tree' | 'house';

/** 道場頁本人卡的師恩行顏色（比結業稱號淡一階，仍是傳承頁的暖金系） */
const GRATITUDE_COLOR = new Color().fromHEX('#E8C77A');

/** 分頁鈕列、頁尾（門第）各佔宿主高的比例，其餘是頁面內容 */
const TAB_BAR_FRAC = 0.09;
const FOOTER_FRAC = 0.05;
/** 單一分頁鈕佔宿主寬的比例 */
const TAB_WIDTH_FRAC = 0.16;
/** 傳承頁「尚未拜師」說明字的列中心（頁面內容高的比例，由上往下） */
const HINT_Y = 0.965;

const TABS: ReadonlyArray<{ tab: LineagePageTab; nodeName: string; labelKey: string }> = [
    { tab: 'tree', nodeName: 'Tab_Tree', labelKey: 'lineage.tree.page.title' },
    { tab: 'house', nodeName: 'Tab_House', labelKey: 'lineage.house.title' },
];

const TAB_FILL_ON = new Color(92, 74, 36, 255);
const TAB_FILL_OFF = new Color(38, 32, 24, 255);
const TAB_BORDER_ON = new Color().fromHEX('#FFE088');
const TAB_BORDER_OFF = new Color().fromHEX('#5A5448');
const TEXT_ON = new Color().fromHEX('#FFE088');
const TEXT_OFF = new Color().fromHEX('#B0A880');

export interface LineagePagesContent {
    treeVm: LineageTreePageViewModel;
    houseVm: LineageHouseViewModel;
    translate: LineageTextTranslator;
    /** 家族門第名稱；沒有就不畫頁尾 */
    clanName?: string;
    /** 「抽傳承卡」入口：呼叫端有給才顯示；按下開共用轉蛋並定位到 lineage-card 池（池未定，不扣費） */
    onDrawLineageCard?: () => void;
    /** 「看其他道場」按鈕（頁尾右側）；沒有回呼或 DOJO_BROWSE_ENABLED 關閉時不畫 */
    onBrowseDojos?: () => void;
    /** 看其他道場的資料來源與名單（道場 id）；沒有 port 或 DOJO_BROWSE_ENABLED 關閉時不畫「看其他道場」 */
    dojoPort?: DojoSnapshotPort;
    dojoIds?: readonly string[];
}

/** 看其他道場：名單頁碼；dojoId 有值＝看詳情（rows／summary 為非同步載入結果，null＝載入中） */
interface BrowseState {
    page: number;
    rows: DojoBrowseRow[] | null;
    dojoId: string | null;
    summary: DojoCard | null | false;
    /** 拜訪成功後顯示在摘要卡底下的提示；換道場或失敗時清空 */
    visitNotice: string | null;
}

interface PagesState {
    content: LineagePagesContent;
    tab: LineagePageTab;
    spousePage: number;
    childPage: number;
    browse: BrowseState | null;
}

const STATES = new WeakMap<Node, PagesState>();

/** 讀名冊與開蒙紀錄組傳承頁；沒開蒙過就只有本人一格 */
export function lineageTreeViewModelFor(general: { id: string; name: string; gender?: string | null }): LineageTreePageViewModel {
    const session = services().session;
    const slice = session.lineage;
    return buildLineageTreePageViewModel(lineageTreeInputFromGeneral(general, {
        kaimengRecord: slice.kaimeng[general.id],
        lookupPerson: (id) => {
            const person = session.roster.find((g) => g.id === id);
            return person ? { id, name: person.name, gender: person.gender ?? null, taughtCount: slice.teachLifetime[id] } : null;
        },
    }));
}

/** 讀名冊與家族登記表組道場頁；本人不在名冊時只畫本人、其餘走空狀態 */
export function lineageHouseViewModelFor(generalId: string, fallbackName: string): LineageHouseViewModel {
    const session = services().session;
    const input = lineageHouseInputForGeneral(generalId, session.roster, session.familyHost.service.members());
    return buildLineageHouseViewModel(input ?? { self: { id: generalId, name: fallbackName } });
}

/** 本人的學府結業稱號 i18n 鍵；沒有結業稱號或名冊找不到人就回傳 null */
export function graduationTitleKeyFor(generalId: string): string | null {
    const general = services().session.roster.find((g) => g.id === generalId);
    const titleId = general?.academyGraduationTitleId;
    return titleId ? graduationTitleNameKeyOf(titleId) : null;
}

/**
 * 本人的師恩行 i18n 鍵與參數（教官名＋交情）；沒有師恩，或教官名冊找不到，就回傳 null。
 * 師恩存在武將身上（academyTeacherGratitude），教官名從名冊查。
 */
export function gratitudeLineFor(generalId: string): LineageTreeText | null {
    const roster = services().session.roster;
    const general = roster.find((g) => g.id === generalId);
    const gratitude = readTeacherGratitude(general?.academyTeacherGratitude);
    if (!gratitude) return null;
    const teacher = roster.find((g) => g.id === gratitude.mentorId);
    if (!teacher) return null;
    return { key: 'ui.academy.gratitude.teacherLine', params: { name: teacher.name, bond: gratitude.bond } };
}

/** 卡片底部的師恩行；沒有文字就隱藏（節點重用，所以每次都要明確設定） */
function paintGratitudeLine(card: Node, text: string, size: LineageCellSize): void {
    if (!text) {
        const hidden = card.getChildByName('Gratitude');
        if (hidden) hidden.active = false;
        return;
    }
    const label = lineageLabel(card, 'Gratitude', 0, -size.height * 0.42, size.width - 12, size.height * 0.12, size.subFont, GRATITUDE_COLOR);
    label.string = text;
    label.node.active = true;
}

/** 建一次、之後重用的按鈕；點擊事件只在建立時掛上 */
function ensureButton(parent: Node, name: string, onClick: () => void): Node {
    const existing = parent.getChildByName(name);
    if (existing) return existing;
    const node = addLineageNode(parent, name, 0, 0, 0, 0);
    node.addComponent(Graphics);
    const button = node.addComponent(Button);
    button.transition = Button.Transition.SCALE;
    node.on(Button.EventType.CLICK, onClick);
    return node;
}

function paintButton(node: Node, text: string, x: number, y: number, width: number, height: number, selected: boolean): void {
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)?.setContentSize(width, height);
    drawLineageFrame(node, width, height, selected ? TAB_FILL_ON : TAB_FILL_OFF, selected ? TAB_BORDER_ON : TAB_BORDER_OFF);
    const label = lineageLabel(node, 'Text', 0, 0, width - 12, height - 6, Math.round(height * 0.45), selected ? TEXT_ON : TEXT_OFF);
    label.string = text;
}

function paintHousePage(root: Node, body: Node, state: PagesState): void {
    const width = body.getComponent(UITransform)?.width ?? 0;
    const height = body.getComponent(UITransform)?.height ?? 0;
    const { translate } = state.content;
    const selfId = state.content.houseVm.self.id;
    const layout = buildHousePageLayout(
        state.content.houseVm, state.spousePage, state.childPage,
        graduationTitleKeyFor(selfId),
        gratitudeLineFor(selfId),
    );
    const size = lineageCellSize(width, height);

    for (const name of HOUSE_CARD_NAMES) {
        const node = body.getChildByName(name);
        if (node) node.active = false;
    }
    for (const card of layout.cards) {
        const { x, y } = lineageCellCenter(card.xFrac, card.yFrac, width, height);
        const node = paintLineageCard(body, card.nodeName, {
            empty: card.empty,
            gender: card.gender,
            name: card.name,
            title: card.title ? formatLineageText(card.title, translate) : '',
            summary: card.summary ? formatLineageText(card.summary, translate) : '',
        }, x, y, size);
        node.active = true;
        paintGratitudeLine(node, card.gratitude ? formatLineageText(card.gratitude, translate) : '', size);
    }

    const shown = new Map<HousePager['row'], HousePager>(layout.pagers.map((p) => [p.row, p]));
    for (const row of ['spouse', 'child'] as const) {
        const button = ensureButton(body, `Pager_${row}`, () => {
            const current = STATES.get(root);
            if (!current) return;
            if (row === 'spouse') current.spousePage += 1;
            else current.childPage += 1;
            render(root);
        });
        const pager = shown.get(row);
        button.active = !!pager;
        if (!pager) continue;
        const { x, y } = lineageCellCenter(pager.xFrac, pager.yFrac, width, height);
        const text = formatLineageText({ key: 'lineage.house.more', params: { page: pager.page + 1, total: pager.pageCount } }, translate);
        paintButton(button, text, x, y, size.width * 1.4, height * 0.07, false);
    }
    paintDojoCandidates(body, dojoCandidateRowsFromSession(), width, height, translate);
}

/** 拜訪次數接到目前存檔（session.dojoVisitCounts／recordDojoVisit）；道場畫面用 localFakeDojoPort(dojoVisitStoreFromSession()) */
export function dojoVisitStoreFromSession(): DojoVisitStore {
    return {
        read: () => services().session.dojoVisitCounts,
        write: (dojoId, count) => services().session.recordDojoVisit(dojoId, count),
    };
}

const DOJO_ROWS_PER_PAGE = 5;

/** 看其他道場（最簡版）：名單分頁，點一間看三行摘要，可返回名單或傳承頁 */
function paintDojoBrowse(root: Node, body: Node, state: PagesState, width: number, bodyH: number): void {
    const browse = state.browse;
    const port = state.content.dojoPort;
    const translate = state.content.translate;
    const ids = state.content.dojoIds ?? [];
    if (!browse || !port) return;
    const hide = (names: string[]): void => {
        for (const n of names) {
            const node = body.getChildByName(n);
            if (node) node.active = false;
        }
    };
    const btn = (name: string, text: string, xFrac: number, yFrac: number, w: number, h: number, onClick: () => void): void => {
        const node = ensureButton(body, name, onClick);
        node.active = true;
        const { x, y } = lineageCellCenter(xFrac, yFrac, width, bodyH);
        paintButton(node, text, x, y, width * w, bodyH * h, false);
    };
    const bump = (apply: (b: BrowseState) => void): void => {
        const current = STATES.get(root);
        if (!current?.browse) return;
        apply(current.browse);
        render(root);
    };
    const status = (text: string): void => {
        const label = lineageLabel(body, 'DojoStatus', 0, 0, width * 0.8, bodyH * 0.08, Math.round(bodyH * 0.03), TEXT_OFF);
        label.string = text;
        label.node.active = true;
    };
    btn('DojoExit', formatLineageText({ key: 'lineage.dojo.exit' }, translate), 0.5, 0.06, 0.5, 0.07, () => {
        const current = STATES.get(root);
        if (!current) return;
        current.browse = null;
        render(root);
    });

    if (browse.dojoId === null) {
        hide(['DojoSummary', 'DojoBack', 'DojoVisit']);
        if (browse.rows === null) {
            status(formatLineageText({ key: 'lineage.dojo.loading' }, translate));
            hide(Array.from({ length: DOJO_ROWS_PER_PAGE }, (_, i) => `DojoRow_${i}`).concat(['DojoPrev', 'DojoNext']));
            const requested = browse;
            listDojoRows(port, ids).then((rows) => {
                if (STATES.get(root)?.browse !== requested) return;
                requested.rows = rows;
                render(root);
            }).catch(() => {
                if (STATES.get(root)?.browse !== requested) return;
                requested.rows = [];
                render(root);
            });
            return;
        }
        hide(['DojoStatus']);
        const rows = browse.rows;
        const pageCount = Math.max(1, Math.ceil(rows.length / DOJO_ROWS_PER_PAGE));
        const page = Math.min(browse.page, pageCount - 1);
        const shown = rows.slice(page * DOJO_ROWS_PER_PAGE, page * DOJO_ROWS_PER_PAGE + DOJO_ROWS_PER_PAGE);
        for (let i = 0; i < DOJO_ROWS_PER_PAGE; i++) {
            const row = shown[i];
            if (!row) {
                hide([`DojoRow_${i}`]);
                continue;
            }
            const text = formatLineageText({ key: 'lineage.dojo.row', params: { name: row.dojoName, owner: row.ownerName, reputation: String(row.reputation) } }, translate);
            btn(`DojoRow_${i}`, text, 0.5, 0.8 - i * 0.12, 0.7, 0.085, () => bump((b) => {
                b.dojoId = row.dojoId;
                b.summary = null;
                b.visitNotice = null;
            }));
        }
        if (rows.length === 0) status(formatLineageText({ key: 'lineage.dojo.empty' }, translate));
        // 名單列 yFrac 0.8 → 0.32（y-up，數字越大越靠下）：最下一列底緣約 y=-0.34bodyH，翻頁鈕放在 yFrac 0.92（y≈-0.42bodyH）
        btn('DojoPrev', formatLineageText({ key: 'lineage.dojo.prev' }, translate), 0.32, 0.92, 0.2, 0.07, () => bump((b) => { b.page = Math.max(0, b.page - 1); }));
        btn('DojoNext', formatLineageText({ key: 'lineage.dojo.next' }, translate), 0.68, 0.92, 0.2, 0.07, () => bump((b) => { b.page += 1; }));
        const prev = body.getChildByName('DojoPrev');
        const next = body.getChildByName('DojoNext');
        if (prev) prev.active = page > 0;
        if (next) next.active = page < pageCount - 1;
        return;
    }

    // 詳情
    hide(Array.from({ length: DOJO_ROWS_PER_PAGE }, (_, i) => `DojoRow_${i}`).concat(['DojoPrev', 'DojoNext', 'DojoStatus', 'DojoVisit']));
    btn('DojoBack', formatLineageText({ key: 'lineage.dojo.back_list' }, translate), 0.5, 0.2, 0.5, 0.07, () => bump((b) => { b.dojoId = null; }));
    const summary = browse.summary;
    if (summary === null) {
        const dojoId = browse.dojoId;
        const requested = browse;
        const loading = lineageLabel(body, 'DojoSummary', 0, 0, width * 0.7, bodyH * 0.3, Math.round(bodyH * 0.03), TEXT_OFF);
        loading.string = formatLineageText({ key: 'lineage.dojo.loading' }, translate);
        loading.node.active = true;
        dojoCard(port, dojoId).then((res) => {
            if (STATES.get(root)?.browse !== requested || requested.dojoId !== dojoId) return;
            requested.summary = res.ok ? res.card : false;
            render(root);
        }).catch(() => {
            if (STATES.get(root)?.browse !== requested) return;
            requested.summary = false;
            render(root);
        });
        return;
    }
    const label = lineageLabel(body, 'DojoSummary', 0, 0, width * 0.7, bodyH * 0.3, Math.round(bodyH * 0.03), TEXT_ON);
    if (summary === false) {
        label.string = formatLineageText({ key: 'lineage.dojo.summary.unavailable' }, translate);
        hide(['DojoVisit']);
    } else {
        label.string = [
            formatLineageText({ key: 'lineage.dojo.card.title', params: { name: summary.dojoName } }, translate),
            formatLineageText({ key: 'lineage.dojo.card.owner', params: { name: summary.ownerName } }, translate),
            formatLineageText({ key: 'lineage.dojo.card.pupil', params: { name: summary.pupilName } }, translate),
            formatLineageText({ key: 'lineage.dojo.card.visits', params: { used: String(summary.visitsToday), limit: String(summary.visitLimit) } }, translate),
            formatLineageText({ key: 'lineage.dojo.card.generation', params: { n: String(summary.generation) } }, translate),
            ...(browse.visitNotice ? [browse.visitNotice] : []),
        ].join('\n');
        // 拜訪：旗標關或 port 不支援時不畫；點擊時讀目前狀態（ensureButton 只保留第一次的 handler）
        btn('DojoVisit', formatLineageText({ key: 'lineage.dojo.visit' }, translate), 0.5, 0.42, 0.6, 0.08, () => visitCurrentDojo(root));
        const visit = body.getChildByName('DojoVisit');
        if (visit) visit.active = DOJO_VISIT_ENABLED && isDojoVisitPort(port) && summary.canVisit;
    }
    label.node.active = true;
    const { x, y } = lineageCellCenter(0.5, 0.62, width, bodyH);
    label.node.setPosition(x, y, 0);
}

/** 拜訪目前詳情頁的道場；成功後更新次數，失敗（次數用完、找不到）則重新讀摘要 */
function visitCurrentDojo(root: Node): void {
    const current = STATES.get(root);
    const browse = current?.browse;
    const port = current?.content.dojoPort;
    if (!current || !browse || !port || browse.dojoId === null || !isDojoVisitPort(port)) return;
    if (!DOJO_VISIT_ENABLED) return;
    const requested = browse;
    const dojoId = browse.dojoId;
    const translate = current.content.translate;
    port.visitDojo(dojoId).then((res) => {
        if (STATES.get(root)?.browse !== requested || requested.dojoId !== dojoId) return;
        const card = requested.summary;
        if (res.ok && card) {
            requested.summary = { ...card, visitsToday: res.visitsToday, canVisit: res.visitsToday < res.visitLimit };
            const left = Math.max(0, res.visitLimit - res.visitsToday);
            requested.visitNotice = formatLineageText({ key: 'lineage.dojo.visit.done', params: { left: String(left) } }, translate);
        } else {
            requested.summary = null;
            requested.visitNotice = null;
        }
        render(root);
    }).catch(() => {
        if (STATES.get(root)?.browse !== requested) return;
        requested.summary = null;
        requested.visitNotice = null;
        render(root);
    });
}

function render(root: Node): void {
    const state = STATES.get(root);
    if (!state) return;
    const width = root.getComponent(UITransform)?.width ?? 0;
    const height = root.getComponent(UITransform)?.height ?? 0;
    const { translate, treeVm, clanName } = state.content;

    const tabH = height * TAB_BAR_FRAC;
    const footerH = height * FOOTER_FRAC;
    const bodyH = height - tabH - footerH;
    const bodyY = (footerH - tabH) / 2;
    // 分頁鈕與頁尾避開左側功能鈕欄
    const leftEdge = (LINEAGE_LEFT_RESERVE_FRAC - 0.5) * width;
    const tabW = width * TAB_WIDTH_FRAC;

    TABS.forEach((entry, i) => {
        const button = ensureButton(root, entry.nodeName, () => {
            const current = STATES.get(root);
            if (!current || current.tab === entry.tab) return;
            current.tab = entry.tab;
            render(root);
        });
        paintButton(button, translate(entry.labelKey), leftEdge + tabW * (i + 0.5) + i * 8, (height - tabH) / 2, tabW, tabH * 0.75, state.tab === entry.tab);
    });

    const treeBody = addLineageNode(root, 'TreeBody', 0, bodyY, width, bodyH);
    const houseBody = addLineageNode(root, 'HouseBody', 0, bodyY, width, bodyH);
    const browseBody = addLineageNode(root, 'DojoBrowseBody', 0, bodyY, width, bodyH);
    treeBody.active = !state.browse && state.tab === 'tree';
    houseBody.active = !state.browse && state.tab === 'house';
    browseBody.active = !!state.browse;

    if (state.browse) {
        paintDojoBrowse(root, browseBody, state, width, bodyH);
    } else if (state.tab === 'tree') {
        paintLineageTreePage(treeBody, treeVm, translate);
        const { x, y } = lineageCellCenter(0.5, HINT_Y, width, bodyH);
        const hint = lineageLabel(treeBody, 'PickHint', x, y, width * (1 - LINEAGE_LEFT_RESERVE_FRAC), bodyH * 0.06, Math.round(bodyH * 0.026), TEXT_OFF);
        const hintText = treeVm.unlockHint ?? treeVm.pickHint;
        hint.string = hintText ? formatLineageText(hintText, translate) : '';
    } else {
        paintHousePage(root, houseBody, state);
    }

    const browseButton = ensureButton(root, 'BrowseDojos', () => {
        const current = STATES.get(root);
        if (!current) return;
        current.browse = { page: 0, rows: null, dojoId: null, summary: null, visitNotice: null };
        render(root);
    });
    const showBrowse = DOJO_BROWSE_ENABLED && !!state.content.dojoPort && !state.browse;
    browseButton.active = showBrowse;
    if (showBrowse) {
        paintButton(browseButton, translate('lineage.dojo.browse'), width * 0.36, (footerH - height) / 2, width * 0.22, footerH * 0.75, false);
    }

    const footer = lineageLabel(root, 'ClanLine', (LINEAGE_LEFT_RESERVE_FRAC / 2) * width, (footerH - height) / 2,
        width * (1 - LINEAGE_LEFT_RESERVE_FRAC), footerH, Math.round(footerH * 0.45), TEXT_ON);
    footer.string = clanName ? formatLineageText({ key: 'lineage.house.clanTier', params: { name: clanName } }, translate) : '';

    // 抽傳承卡小入口：頁尾（看其他道場左側）；沒有開啟函式就隱藏（節點重用，所以每次都要明確設定）
    const drawEntry = lineageCardDrawEntry(state.content.onDrawLineageCard, translate);
    const drawNode = ensureButton(root, 'DrawLineageCard', () => state.content.onDrawLineageCard?.());
    drawNode.active = drawEntry.visible;
    if (drawEntry.visible) {
        const drawW = width * 0.22;
        const drawH = footerH * 0.8;
        // 頁尾中心偏右是「看其他道場」（0.36 寬起算），抽傳承卡放在它左邊，避免重疊
        paintButton(drawNode, drawEntry.label, width * 0.12, (footerH - height) / 2, drawW, drawH, false);
    }
}

/** 在宿主下建立（或更新）傳承／道場兩分頁；選過的分頁會保留，換人時換批頁碼歸零。 */
export function paintLineagePages(host: Node, content: LineagePagesContent): Node {
    const hostTransform = host.getComponent(UITransform);
    const isNew = !host.getChildByName(LINEAGE_PAGES_NODE_NAME);
    const root = addLineageNode(host, LINEAGE_PAGES_NODE_NAME, 0, 0, hostTransform?.width ?? 0, hostTransform?.height ?? 0);
    const prev = STATES.get(root);
    const samePerson = prev?.content.houseVm.self.id === content.houseVm.self.id;
    STATES.set(root, {
        content,
        tab: prev?.tab ?? 'tree',
        spousePage: samePerson ? prev.spousePage : 0,
        childPage: samePerson ? prev.childPage : 0,
        browse: samePerson ? prev?.browse ?? null : null,
    });
    if (isNew) {
        host.on(Node.EventType.SIZE_CHANGED, () => {
            const size = host.getComponent(UITransform);
            if (!size || !root.isValid) return;
            root.getComponent(UITransform)?.setContentSize(size.width, size.height);
            render(root);
        });
    }
    render(root);
    return root;
}
