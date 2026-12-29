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
import { fullBleedSide } from '../../core/FullBleedInsets';
import { Button, Graphics, Label, Node, UITransform } from 'cc';
import { DOJO_BROWSE_ENABLED, DOJO_VISIT_ENABLED, dojoCard, listDojoRows, type DojoBrowseRow, type DojoCard } from '../../../core/api/dojo/DojoBrowseModel';
import { GeneralArtView } from '../GeneralArtView';
import { generalIdByName } from '../../core/GeneralAvatarLoader';
import { lifeColor, roundHead, type LifeColorName } from '../../life/cocos/LifeLayerUi';
import { isDojoVisitPort } from '../../../core/api/dojo/DojoSnapshotPort';
import type { DojoVisitStore } from '../../../core/api/dojo/DojoSnapshotPort';
import type { DojoSnapshotPort } from '../../../core/api/dojo/DojoSnapshotPort';
import { services } from '../../../core/managers/ServiceLoader';
import { buildLineageHouseViewModel, lineageHouseInputForGeneral, type LineageHouseViewModel } from '../../../core/systems/LineageHouseModel';
import { buildLineageTreePageViewModel, lineageTreeInputFromGeneral, type LineageTreePageViewModel, type LineageTreeText } from '../../../core/systems/LineageTreePageModel';
import { graduationTitleNameKeyOf } from '../../../core/systems/nurture/AcademyGraduationTitle';
import { readTeacherGratitude } from '../../../core/systems/nurture/AcademyTeacherGratitude';
import { buildHousePageLayout, HOUSE_CARD_NAMES, type HousePager } from './LineageHousePageLayout';
import { lineageCellCenter, lineageFooterButtons, lineageHouseRows, lineagePageMetrics, type LineageCellSize, type LineagePageMetrics } from './LineageTreeCellLayout';
import { PHONE_MIN_FONT } from '../../life/cocos/LifeUiKit';
import { resolveMaterialScope } from '../../core/MaterialPlateLogic';
import { lineageCardDrawEntry } from './LineageCardDrawEntry';
import { dojoCandidateLines, dojoCandidateRowsFromSession, paintDojoCandidates } from './LineageDojoCandidates';
import { LifeFindButton, type LifeFindButtonHandle } from '../../life/cocos/LifeFindButton';
import { findButtonSize, unitOf } from '../../life/LifeFindButtonLayout';
import { isLineageDojoPageShown } from '../general-detail/DetailFindButtonRule';
import { PREVIEW } from 'cc/env';
import { qDuelEnabled } from '../../../core/life/duel/DuelSparFlow';
import { startDojoSpar, disposeDojoSpar, sparTranslate } from '../../life/cocos/DuelSparLaunch';
import {
    addLineageNode, dressLineageTitan, drawLineageFrame, formatLineageText, LINEAGE_TITAN_TEXT, lineageLabel, paintLineageCard, paintLineageTreePage,
    type LineageTextTranslator,
} from './LineageTreePageView';

export const LINEAGE_PAGES_NODE_NAME = 'LineagePages';
export type LineagePageTab = 'tree' | 'house';

/** 道場頁本人卡的師恩行顏色（比結業稱號淡一階，仍是傳承頁的暖金系） */
const GRATITUDE_COLOR = lifeColor('lifeTealDeep');

/** 傳承頁「尚未拜師」說明字的列中心（頁面內容高的比例，由上往下） */
const HINT_Y = 0.965;

const TABS: ReadonlyArray<{ tab: LineagePageTab; nodeName: string; labelKey: string }> = [
    { tab: 'tree', nodeName: 'Tab_Tree', labelKey: 'lineage.tree.page.title' },
    { tab: 'house', nodeName: 'Tab_House', labelKey: 'lineage.house.title' },
];

const TAB_FILL_ON = lifeColor('lifeTeal');
const TAB_FILL_OFF = lifeColor('lifeMist');
const TAB_BORDER_ON = lifeColor('lifeTeal');
const TAB_BORDER_OFF = lifeColor('lifeTeal');
const TEXT_ON = lifeColor('lifeWhite');
const TEXT_OFF = lifeColor('lifeInk');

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
    /** Called on every repaint with whether the dojo page (sub tab or browse list) is shown */
    onDojoPageChange?: (shown: boolean) => void;
    /** 「返回」：這頁蓋滿畫面，直橫都要有出口 */
    onBack?: () => void;
    /** 道場頁與道場名單右下的「找人」鈕（生活層共用外觀）；左區蓋住宿主，所以由本頁自己掛 */
    onFindPerson?: () => void;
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
    const height = Math.max(size.height * 0.12, Math.min(size.subFont * 1.3, size.height * 0.18));
    const ink = resolveMaterialScope(card) === 'titan' ? LINEAGE_TITAN_TEXT : GRATITUDE_COLOR;
    const y = size.slots ? -size.height * 0.375 : -size.height * 0.48 + height / 2;
    const label = lineageLabel(card, 'Gratitude', 0, y, size.width - 12, height, size.subFont, ink);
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

function paintButton(node: Node, text: string, x: number, y: number, width: number, height: number, selected: boolean, font?: number): void {
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)?.setContentSize(width, height);
    drawLineageFrame(node, width, height, selected ? TAB_FILL_ON : TAB_FILL_OFF, selected ? TAB_BORDER_ON : TAB_BORDER_OFF);
    const label = lineageLabel(node, 'Text', 0, 0, width - 12, height - 6, font ?? Math.round(Math.min(height * 0.45, 60)), selected ? TEXT_ON : TEXT_OFF);
    label.string = text;
    dressLineageTitan(node, selected ? 'main' : 'sub');
}

function paintHousePage(root: Node, body: Node, state: PagesState, metrics: LineagePageMetrics): void {
    const width = body.getComponent(UITransform)?.width ?? 0;
    const height = body.getComponent(UITransform)?.height ?? 0;
    const { translate } = state.content;
    const selfId = state.content.houseVm.self.id;
    const layout = buildHousePageLayout(
        state.content.houseVm, state.spousePage, state.childPage,
        graduationTitleKeyFor(selfId),
        gratitudeLineFor(selfId),
    );
    const candidates = dojoCandidateRowsFromSession();
    const pagedRows = new Set(layout.pagers.map((p) => p.row));
    // 直拿：名單疊在子女排下面；橫拿：放父母排右側空欄
    const maxShown = metrics.portrait ? 2 : 3;
    const lines = dojoCandidateLines(candidates.length, maxShown);
    const candidateFont = metrics.portrait ? metrics.hintFont : 26;
    const candidatesH = Math.round(candidateFont * 1.3) * lines;
    const rows = lineageHouseRows(height, metrics.cell.height, metrics.pagerH, pagedRows.has('spouse'), pagedRows.has('child'), metrics.portrait ? candidatesH : 0);
    const size = { ...metrics.cell, height: rows.cardH, slots: true };
    const rowY = (nodeName: string): number => nodeName.startsWith('Parent_') ? rows.parentY : nodeName.startsWith('Child_') ? rows.childY : rows.selfY;

    for (const name of HOUSE_CARD_NAMES) {
        const node = body.getChildByName(name);
        if (node) node.active = false;
    }
    for (const card of layout.cards) {
        const { x } = lineageCellCenter(card.xFrac, card.yFrac, width, height, metrics.reserve);
        const y = rowY(card.nodeName);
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
        const { x } = lineageCellCenter(pager.xFrac, pager.yFrac, width, height, metrics.reserve);
        const y = row === 'spouse' ? rows.spousePagerY : rows.childPagerY;
        const text = formatLineageText({ key: 'lineage.house.more', params: { page: pager.page + 1, total: pager.pageCount } }, translate);
        paintButton(button, text, x, y, size.width * 1.4, metrics.pagerH, false);
    }
    const column = (1 - metrics.reserve) * 0.25 * width;
    const side = lineageCellCenter(0.875, 0, width, height, metrics.reserve).x;
    paintDojoCandidates(body, candidates, metrics.portrait
        ? { x: 0, y: rows.candidatesY, width: width - 48, height: candidatesH, font: candidateFont, maxShown }
        : { x: side, y: rows.parentY, width: column - 8, height: candidatesH, font: candidateFont, maxShown }, translate);
}

/** 拜訪次數接到目前存檔（session.dojoVisitCounts／recordDojoVisit）；道場畫面用 localFakeDojoPort(dojoVisitStoreFromSession()) */
export function dojoVisitStoreFromSession(): DojoVisitStore {
    return {
        read: () => services().session.dojoVisitCounts,
        write: (dojoId, count) => services().session.recordDojoVisit(dojoId, count),
    };
}

const DOJO_ROWS_PER_PAGE = 5;

/** 生活模擬風圓角鈕：畫在同一個節點上（中心原點），字色隨底色 */
function paintLifePill(node: Node, text: string, x: number, y: number, w: number, h: number, fill: LifeColorName, ink: LifeColorName, fontSize: number): void {
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)?.setContentSize(w, h);
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    g.clear();
    g.fillColor = lifeColor(fill);
    g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.45);
    g.fill();
    lineageLabel(node, 'Text', 0, 0, w - 24, h - 6, fontSize, lifeColor(ink)).string = text;
}

/** 名單上的鈕與列：金鈦寶藍畫面套皮，主要動作用金鈦（main）；頭像節點保留 */
function dressPill(node: Node, kind: 'main' | 'sub' | 'plate'): void {
    dressLineageTitan(node, kind, node.children.filter((c) => c.name.startsWith('Head_')).map((c) => c.name));
}

/** 道場列左側的道場主頭像：走全遊戲共用讀取器，沒圖顯示共用暫代像。同一人不重畫 */
function paintRowHead(row: Node, ownerName: string, d: number, x: number): void {
    const name = `Head_${ownerName}_${Math.round(d)}`;
    for (const child of row.children) if (child.name.startsWith('Head_') && child.name !== name) child.destroy();
    let head = row.getChildByName(name);
    if (!head) {
        const person = services().session.roster.find((g) => g.name === ownerName);
        head = roundHead(row, name, d, null, person?.gender === '女');
        const art = new Node('Art');
        art.layer = head.layer;
        art.addComponent(UITransform).setContentSize(d * 0.86, d * 0.86);
        head.addChild(art);
        const view = art.addComponent(GeneralArtView);
        // 道場主多半還沒招募到，名冊沒有就查武將索引；索引也沒有就用名字出暫代像
        void generalIdByName(ownerName).then((id) => { if (art.isValid) void view.show(id ?? ownerName, 'avatar'); });
    }
    head.setPosition(x, 0, 0);
}

/** 看其他道場：白底圓角名單（返回右上、翻頁與拜訪在右下），點一間看摘要卡 */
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
    // 內容避開左側功能鈕欄
    const metrics = lineagePageMetrics(width, root.getComponent(UITransform)?.height ?? 0);
    const titan = resolveMaterialScope(body) === 'titan';
    const ink = titan ? LINEAGE_TITAN_TEXT : lifeColor('lifeInk');
    const left = (metrics.reserve - 0.5) * width;
    const areaW = width / 2 - left - 8;
    const cx = left + areaW / 2;
    const right = left + areaW;
    const font = Math.round(Math.min(bodyH * 0.03, areaW * 0.05));
    // 金鈦畫面整頁已經是寶藍底板，不再墊白底
    if (!titan) drawLifeBack(body, cx, areaW, bodyH);
    const btn = (name: string, text: string, x: number, y: number, w: number, h: number, fill: LifeColorName, onClick: () => void): Node => {
        const node = ensureButton(body, name, onClick);
        node.active = true;
        paintLifePill(node, text, x, y, w, h, fill, 'lifeWhite', font);
        dressPill(node, fill === 'lifeCoral' ? 'main' : 'sub');
        return node;
    };
    const backW = areaW * 0.34;
    const barH = metrics.portrait ? Math.max(metrics.footerButtonH, bodyH * 0.085) : bodyH * 0.085;
    const topY = bodyH / 2 - barH / 2 - 16;
    const bottomY = -bodyH / 2 + barH / 2 + 16;
    const bump = (apply: (b: BrowseState) => void): void => {
        const current = STATES.get(root);
        if (!current?.browse) return;
        apply(current.browse);
        render(root);
    };
    const status = (text: string): void => {
        const label = lineageLabel(body, 'DojoStatus', cx, 0, areaW * 0.9, bodyH * 0.08, font, ink);
        label.string = text;
        label.node.active = true;
    };
    const exit = btn('DojoExit', formatLineageText({ key: 'lineage.dojo.exit' }, translate), right - backW / 2 - 12, topY, backW, barH, 'lifeBlue', () => {
        const current = STATES.get(root);
        if (!current) return;
        current.browse = null;
        render(root);
    });

    exit.active = browse.dojoId === null;

    if (browse.dojoId === null) {
        hide(['DojoCardBg', 'DojoSummary', 'DojoBack', 'DojoVisit']);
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
            const rowH = bodyH * 0.12;
            const rowW = areaW - 24;
            // 同一列節點翻頁後換道場，點擊時讀節點上記的目前道場
            const node = ensureButton(body, `DojoRow_${i}`, () => bump((b) => {
                const pageRows = b.rows?.slice(b.page * DOJO_ROWS_PER_PAGE) ?? [];
                const target = pageRows[i];
                if (!target) return;
                b.dojoId = target.dojoId;
                b.summary = null;
                b.visitNotice = null;
            }));
            node.active = true;
            paintLifePill(node, text, cx, topY - barH / 2 - rowH * (i + 0.5) - 16 - i * 12, rowW, rowH, 'lifeMist', 'lifeInk', font);
            const head = rowH * 0.82;
            node.getChildByName('Text')?.setPosition(head / 2, 0, 0);
            node.getChildByName('Text')?.getComponent(UITransform)?.setContentSize(rowW - head - 40, rowH - 8);
            paintRowHead(node, row.ownerName, head, -rowW / 2 + head / 2 + 12);
            dressPill(node, 'sub');
        }
        if (rows.length === 0) status(formatLineageText({ key: 'lineage.dojo.empty' }, translate));
        const pageW = areaW * 0.3;
        btn('DojoPrev', formatLineageText({ key: 'lineage.dojo.prev' }, translate), right - pageW * 1.5 - 24, bottomY, pageW, barH, 'lifeTeal', () => bump((b) => { b.page = Math.max(0, b.page - 1); }));
        btn('DojoNext', formatLineageText({ key: 'lineage.dojo.next' }, translate), right - pageW / 2 - 12, bottomY, pageW, barH, 'lifeTeal', () => bump((b) => { b.page += 1; }));
        const prev = body.getChildByName('DojoPrev');
        const next = body.getChildByName('DojoNext');
        if (prev) prev.active = page > 0;
        if (next) next.active = page < pageCount - 1;
        return;
    }

    // 詳情
    hide(Array.from({ length: DOJO_ROWS_PER_PAGE }, (_, i) => `DojoRow_${i}`).concat(['DojoPrev', 'DojoNext', 'DojoStatus', 'DojoVisit']));
    const cardBg = addLineageNode(body, 'DojoCardBg', cx, 0, areaW - 24, bodyH * 0.5);
    cardBg.setSiblingIndex(1);
    cardBg.active = true;
    const cardG = cardBg.getComponent(Graphics) ?? cardBg.addComponent(Graphics);
    cardG.clear();
    cardG.fillColor = lifeColor('lifeMist');
    cardG.roundRect(-(areaW - 24) / 2, -bodyH * 0.25, areaW - 24, bodyH * 0.5, 32);
    cardG.fill();
    dressLineageTitan(cardBg, 'panel');
    btn('DojoBack', formatLineageText({ key: 'lineage.dojo.back_list' }, translate), right - backW / 2 - 12, topY, backW, barH, 'lifeBlue', () => bump((b) => { b.dojoId = null; }));
    const summary = browse.summary;
    if (summary === null) {
        const dojoId = browse.dojoId;
        const requested = browse;
        const loading = lineageLabel(body, 'DojoSummary', cx, 0, areaW * 0.85, bodyH * 0.42, font, ink);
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
    const label = lineageLabel(body, 'DojoSummary', cx, 0, areaW * 0.85, bodyH * 0.42, font, ink);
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
        btn('DojoVisit', formatLineageText({ key: 'lineage.dojo.visit' }, translate), right - areaW * 0.3 - 12, bottomY + barH * 0.2, areaW * 0.6, barH * 1.4, 'lifeCoral', () => visitCurrentDojo(root));
        const visit = body.getChildByName('DojoVisit');
        if (visit) visit.active = DOJO_VISIT_ENABLED && isDojoVisitPort(port) && summary.canVisit;
    }
    label.node.active = true;
}

/** 名單與詳情共用的白底圓角板（墊在最底層） */
function drawLifeBack(body: Node, cx: number, areaW: number, bodyH: number): void {
    const bg = addLineageNode(body, 'DojoLifeBg', cx, 0, areaW, bodyH);
    bg.setSiblingIndex(0);
    const g = bg.getComponent(Graphics) ?? bg.addComponent(Graphics);
    g.clear();
    g.fillColor = lifeColor('lifeWhite');
    g.roundRect(-areaW / 2, -bodyH / 2, areaW, bodyH, 36);
    g.fill();
}

function visitFailedText(): string {
    return services().i18n.tr('lineage.dojo.visit.failed', '這次沒拜訪成，再試一次');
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
            requested.visitNotice = visitFailedText();
        }
        render(root);
    }).catch(() => {
        if (STATES.get(root)?.browse !== requested) return;
        requested.summary = null;
        requested.visitNotice = visitFailedText();
        render(root);
    });
}

function render(root: Node): void {
    const state = STATES.get(root);
    if (!state) return;
    const fullWidth = root.getComponent(UITransform)?.width ?? 0;
    // 背景鋪滿時底板仍是整寬，其餘照讓出左右安全區後的寬排
    const width = fullWidth - fullBleedSide() * 2;
    const height = root.getComponent(UITransform)?.height ?? 0;
    const { translate, treeVm, clanName } = state.content;

    // 整頁底板（墊在最底層）
    const sheet = addLineageNode(root, 'LifeSheet', 0, 0, fullWidth, height);
    sheet.setSiblingIndex(0);
    drawLineageFrame(sheet, fullWidth, height, lifeColor('lifeWhite'), lifeColor('lifeMist'));
    dressLineageTitan(sheet, 'panel');
    const textInk = resolveMaterialScope(root) === 'titan' ? LINEAGE_TITAN_TEXT : TEXT_OFF;

    const findShown = !!state.content.onFindPerson && isLineageDojoPageShown(state.tab, !!state.browse);
    const metrics = lineagePageMetrics(width, height, findShown);
    const { tabH, footerH, reserve, portrait } = metrics;
    const bodyH = height - tabH - footerH;
    const bodyY = (footerH - tabH) / 2;
    // 橫拿時分頁鈕與頁尾避開左側功能鈕欄
    const leftEdge = portrait ? -width / 2 + 24 : (reserve - 0.5) * width;
    const tabW = metrics.tabW;

    TABS.forEach((entry, i) => {
        const button = ensureButton(root, entry.nodeName, () => {
            const current = STATES.get(root);
            if (!current || current.tab === entry.tab) return;
            current.tab = entry.tab;
            render(root);
        });
        button.active = !state.browse;
        paintButton(button, translate(entry.labelKey), leftEdge + tabW * (i + 0.5) + i * 16, (height - tabH) / 2, tabW, metrics.tabButtonH, state.tab === entry.tab);
    });

    const treeBody = addLineageNode(root, 'TreeBody', 0, bodyY, width, bodyH);
    const houseBody = addLineageNode(root, 'HouseBody', 0, bodyY, width, bodyH);
    // 名單打開時分頁鈕收起，橫拿往上吃掉分頁列；直拿那一列右上是武將台詞，不佔用
    const browseH = portrait ? bodyH : bodyH + tabH;
    const browseBody = addLineageNode(root, 'DojoBrowseBody', 0, portrait ? bodyY : footerH / 2, width, browseH);
    treeBody.active = !state.browse && state.tab === 'tree';
    houseBody.active = !state.browse && state.tab === 'house';
    browseBody.active = !!state.browse;

    if (state.browse) {
        paintDojoBrowse(root, browseBody, state, width, browseH);
    } else if (state.tab === 'tree') {
        paintLineageTreePage(treeBody, treeVm, translate, { size: metrics.cell, reserve });
        const { x, y } = lineageCellCenter(0.5, HINT_Y, width, bodyH, reserve);
        const hint = lineageLabel(treeBody, 'PickHint', x, y, width * (1 - reserve) - 24, Math.max(bodyH * 0.06, metrics.hintFont * 1.4), metrics.hintFont, textInk);
        const hintText = treeVm.unlockHint ?? treeVm.pickHint;
        hint.string = hintText ? formatLineageText(hintText, translate) : '';
    } else {
        paintHousePage(root, houseBody, state, metrics);
    }

    const browseButton = ensureButton(root, 'BrowseDojos', () => {
        const current = STATES.get(root);
        if (!current) return;
        current.browse = { page: 0, rows: null, dojoId: null, summary: null, visitNotice: null };
        render(root);
    });
    const backButton = ensureButton(root, 'PageBack', () => {
        disposeDojoSpar(root);
        STATES.get(root)?.content.onBack?.();
    });
    const showBrowse = DOJO_BROWSE_ENABLED && !!state.content.dojoPort && !state.browse;
    const drawEntry = lineageCardDrawEntry(state.content.onDrawLineageCard, translate);
    const drawNode = ensureButton(root, 'DrawLineageCard', () => state.content.onDrawLineageCard?.());
    // 找人切磋：?qduel=1＋PREVIEW 才開（預設關）；只在道場頁顯示
    const sparNode = ensureButton(root, 'DojoSpar', () => { void startDojoSpar(root); });
    const sparShown = qDuelEnabled(PREVIEW, typeof location === 'undefined' ? '' : location.search) && isLineageDojoPageShown(state.tab, !!state.browse);
    sparNode.active = sparShown;
    browseButton.active = showBrowse;
    drawNode.active = drawEntry.visible;
    backButton.active = !!state.content.onBack;
    // 直拿頁尾三等分：返回／抽傳承卡／看其他道場；橫拿返回在左下，另外兩顆在右下
    const third = (width - 64) / 3;
    const footerY = -height / 2 + metrics.footerButtonY;
    const buttonW = portrait ? third : width * (findShown ? 0.16 : 0.22);
    // 直拿三鈕：依字數分配鈕寬（返回最窄），三鈕同一字級，字級不低於 PHONE_MIN_FONT
    const pRow = portrait ? lineageFooterButtons([translate('common.back'), drawEntry.label, translate('lineage.dojo.browse')], width, 60, PHONE_MIN_FONT) : null;
    const pFont = pRow?.font;
    // 找人鈕固定在右下角：橫拿時另外兩顆往左讓位
    const find = findButtonSize(width, height);
    const beside = findShown && !portrait;
    const browseW = pRow ? pRow.widths[2] : buttonW;
    const drawW = pRow ? pRow.widths[1] : buttonW;
    const browseX = beside ? width / 2 - 14 * unitOf(width, height) - find.w - 16 - buttonW / 2 : pRow ? pRow.xs[2] : width * 0.36;
    const drawX = beside ? browseX - buttonW - 16 : pRow ? pRow.xs[1] : width * 0.12;
    const backW = pRow ? pRow.widths[0] : width * 0.16;
    const backX = pRow ? pRow.xs[0] : -width / 2 + 24 + backW / 2;
    if (backButton.active) paintButton(backButton, translate('common.back'), backX, footerY, backW, metrics.footerButtonH, false, pFont);
    if (showBrowse) paintButton(browseButton, translate('lineage.dojo.browse'), browseX, footerY, browseW, metrics.footerButtonH, false, pFont);
    // 抽傳承卡在「看其他道場」左邊，避免重疊
    if (drawEntry.visible) paintButton(drawNode, drawEntry.label, drawX, footerY, drawW, metrics.footerButtonH, false, pFont);
    // 找人切磋：橫拿放在抽傳承卡左邊，直拿放在頁尾上一列（三顆已佔滿頁尾）
    if (sparShown) {
        const sparLabel = sparTranslate('life.qduel.dojo.button');
        if (portrait) paintButton(sparNode, sparLabel, 0, footerY + metrics.footerButtonH + 12, buttonW, metrics.footerButtonH, false);
        else paintButton(sparNode, sparLabel, drawX - buttonW - 16, footerY, buttonW, metrics.footerButtonH, false);
    }

    // 門第文字：直拿讓出找人鈕、同一列靠左；橫拿放在返回和抽傳承卡之間
    let clanX = 0;
    let clanW = width - 48;
    if (findShown || !portrait) {
        const left = portrait || !backButton.active ? -width / 2 + 24 : backX + backW / 2 + 16;
        const right = portrait ? width / 2 - 14 * unitOf(width, height) - find.w - 16 : drawX - buttonW / 2 - 16;
        clanW = Math.max(0, right - left);
        clanX = left + clanW / 2;
    }
    const footer = lineageLabel(root, 'ClanLine', clanX, -height / 2 + metrics.clanY,
        clanW, portrait || findShown ? metrics.footerFont * 1.4 : footerH, metrics.footerFont, textInk);
    footer.string = clanName ? formatLineageText({ key: 'lineage.house.clanTier', params: { name: clanName } }, translate) : '';

    paintFindButton(root, state, findShown, width, height, portrait ? metrics.footerButtonY * 2 : 0);

    // Report the dojo page state so the host can show or hide its find-person button
    state.content.onDojoPageChange?.(isLineageDojoPageShown(state.tab, !!state.browse));
}

const FIND_BUTTONS = new WeakMap<Node, LifeFindButtonHandle>();

/** 道場頁右下的找人鈕；bottomStrip 是要讓出的底部按鈕列高 */
function paintFindButton(root: Node, state: PagesState, shown: boolean, width: number, height: number, bottomStrip: number): void {
    let handle = FIND_BUTTONS.get(root);
    if (!handle || !handle.node.isValid) {
        if (!shown) return;
        handle = LifeFindButton.mount(root, width, height, {
            t: state.content.translate,
            onTap: () => STATES.get(root)?.content.onFindPerson?.(),
        });
        FIND_BUTTONS.set(root, handle);
    }
    handle.relayout(width, height, bottomStrip > 0 ? [{ x: -width / 2, y: -height / 2, w: width, h: bottomStrip }] : []);
    handle.setVisible(shown);
    handle.toFront();
}

/** 宿主上已畫好的分頁直接切到「看其他道場」（大廳道場總覽用）；還沒畫過回 false */
export function openLineageDojoBrowse(host: Node): boolean {
    const root = host.getChildByName(LINEAGE_PAGES_NODE_NAME);
    const state = root ? STATES.get(root) : undefined;
    if (!root || !state || !DOJO_BROWSE_ENABLED || !state.content.dojoPort) return false;
    state.tab = 'house';
    state.browse = { page: 0, rows: null, dojoId: null, summary: null, visitNotice: null };
    render(root);
    return true;
}

const SPAR_HOOKED = new WeakSet<Node>();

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
    if (!SPAR_HOOKED.has(root)) {
        // 頁面銷毀時放掉道場切磋的面板（等待中的選將流程以 null 結束）
        SPAR_HOOKED.add(root);
        root.once(Node.EventType.NODE_DESTROYED, () => disposeDojoSpar(root));
    }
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
