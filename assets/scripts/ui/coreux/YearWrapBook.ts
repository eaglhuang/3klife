/**
 * YearWrapBook — 換年年度結算冊（預覽版 ?yearWrap=1，預設關）。
 *
 * 把換年那季的收入窗與年度總結窗合成一本可翻的冊子，最後一頁立一個明年志向，下一年翻冊時回頭看。
 * 志向只記在記憶體（以 session 為鍵），重開遊戲就沒了；要保存需新增存檔欄位，另裁。
 */
import { Node } from 'cc';
import { buildYearReportRows, type YearReport } from '../../core/systems/YearReport';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import { mountUiPopup } from '../kit/UiPopup';
import { uxText, type UxLookup } from './UxText';

export function yearWrapEnabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]yearWrap=1(&|$)/.test(search);
}

/** 暫定：明年志向與「做到了沒」的判定；增減選項改這張表 */
export const YEAR_RESOLUTIONS: readonly { readonly id: string; readonly done: (r: YearReport) => boolean }[] = [
    { id: 'war', done: (r) => (r.battlesWon ?? 0) > 0 },
    { id: 'school', done: (r) => (r.graduates?.length ?? 0) > 0 },
    { id: 'home', done: (r) => (r.births?.length ?? 0) > 0 },
];

export const YEARBOOK_ZH: Readonly<Record<string, string>> = {
    'ui.yearbook.title_year': '第 {0} 年歲末冊',
    'ui.yearbook.battle': '這一年的戰事',
    'ui.yearbook.school': '學府裡的孩子',
    'ui.yearbook.family': '府裡的人',
    'ui.yearbook.calm': '這一年風平浪靜，沒什麼好記的。',
    'ui.yearbook.purse': '歲末盤點',
    'ui.yearbook.income': '本季入庫：黃金 +{0}、糧草 +{1}、兵力 +{2}',
    'ui.yearbook.mission': '大廳任務：辦成 {0} 件、沒辦成 {1} 件',
    'ui.yearbook.lookback': '回頭看',
    'ui.yearbook.lookback.done': '去年立的志向「{0}」，今年做到了。',
    'ui.yearbook.lookback.missed': '去年立的志向「{0}」，今年還沒做到。',
    'ui.yearbook.next': '明年想做什麼？',
    'ui.yearbook.resolve.war': '打出名聲',
    'ui.yearbook.resolve.school': '栽培後進',
    'ui.yearbook.resolve.home': '添丁旺家',
    'ui.yearbook.reply.war': '記下了：明年打贏一場才算數。',
    'ui.yearbook.reply.school': '記下了：明年要有人從學府結業。',
    'ui.yearbook.reply.home': '記下了：明年盼府裡添丁。',
    'ui.yearbook.prev_page': '上一頁',
    'ui.yearbook.next_page': '翻下一頁',
    'ui.yearbook.close': '闔上冊子',
    'ui.yearbook.toast': '新年志向：{0}',
};

export interface YearWrapInput {
    readonly report: YearReport;
    readonly income: { readonly gold: number; readonly food: number; readonly troops: number } | null;
    readonly hall: { readonly succeeded: number; readonly settled: number } | null;
    /** 去年立的志向代號；沒有就不出「回頭看」 */
    readonly lastResolution: string | null;
}

export interface YearWrapPageData {
    readonly id: string;
    readonly heading: string;
    readonly lines: readonly string[];
}

const SECTION_OF_KEY: Readonly<Record<string, string>> = {
    'ui.year_report.row_population': 'battle',
    'ui.year_report.row_turning_fifteen': 'school',
};

const CEREMONY_KEYS: ReadonlySet<string> = new Set(['ui.year_report.row_wins', 'ui.year_report.row_graduate']);
const fill = (text: string, args: readonly string[]): string => text.replace(/\{(\d+)\}/g, (all, i) => args[Number(i)] ?? all);

export function yearWrapPages(input: YearWrapInput, nameOf: (id: string) => string, lookup?: UxLookup): YearWrapPageData[] {
    const t = uxText(YEARBOOK_ZH, lookup);
    const sections: Record<string, string[]> = { battle: [], school: [], family: [] };
    for (const row of buildYearReportRows(input.report, nameOf)) {
        // 出戰勝場與結業在接著的典禮回顧頁會再出現，這裡不列，免得年末連看兩次
        if (CEREMONY_KEYS.has(row.key)) continue;
        const section = row.key.startsWith('ui.year_report.row_defense_') ? 'battle' : SECTION_OF_KEY[row.key] ?? 'family';
        const found = lookup?.(row.key);
        const value = row.value ? (row.value > 0 ? ` +${row.value}` : ` ${row.value}`) : '';
        sections[section].push(fill(found && found !== row.key ? found : row.zhTW, row.args) + value);
    }
    const pages: YearWrapPageData[] = Object.keys(sections)
        .filter((id) => sections[id].length > 0)
        .map((id) => ({ id, heading: t(`ui.yearbook.${id}`), lines: sections[id] }));
    if (!pages.length) pages.push({ id: 'calm', heading: t('ui.yearbook.battle'), lines: [t('ui.yearbook.calm')] });
    const purse: string[] = [];
    const income = input.income;
    if (income) purse.push(t('ui.yearbook.income', String(income.gold), String(income.food), String(income.troops)));
    if (input.hall && input.hall.settled > 0) purse.push(t('ui.yearbook.mission', String(input.hall.succeeded), String(input.hall.settled - input.hall.succeeded)));
    if (purse.length) pages.push({ id: 'purse', heading: t('ui.yearbook.purse'), lines: purse });
    const last = YEAR_RESOLUTIONS.find((r) => r.id === input.lastResolution);
    if (last) {
        const name = t(`ui.yearbook.resolve.${last.id}`);
        pages.push({ id: 'lookback', heading: t('ui.yearbook.lookback'), lines: [t(last.done(input.report) ? 'ui.yearbook.lookback.done' : 'ui.yearbook.lookback.missed', name)] });
    }
    pages.push({ id: 'resolve', heading: t('ui.yearbook.next'), lines: [] });
    return pages;
}

const resolutions = new WeakMap<object, string>();
export const lastYearResolution = (session: object): string | null => resolutions.get(session) ?? null;

export interface YearWrapBookView extends YearWrapInput {
    /** 志向記在這個物件上 */
    readonly session: object;
    readonly nameOf: (id: string) => string;
    /** 闔上冊子；有選志向時帶著一句提示 */
    onClose(toast: string | null): void;
}

export function openYearWrapBook(host: Node, view: YearWrapBookView, lookup?: UxLookup): void {
    const t = uxText(YEARBOOK_ZH, lookup);
    const pages = yearWrapPages(view, view.nameOf, lookup);
    let at = 0;
    let chosen: string | null = null;
    let width = 0;
    let height = 0;
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'year_wrap_book', size: 'full', // 頁碼只寫在內頁小標：彈窗標題掛上後不會跟著翻頁
        title: { literal: t('ui.yearbook.title_year', String(view.report.year)) },
        close: { corner: false, mask: false }, back: false,
    }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
    });
    if (popup.content.getChildByName('Body')) return;

    const button = (parent: Node, id: `${string}.${string}`, role: 'primary' | 'secondary', label: string, x: number, y: number, w: number, press: () => void): void => {
        mountUiButton(parent, { id, role, text: { literal: label } }, (event) => { if (event.type === 'press') press(); }).place(x, y, w, uiPx(44));
    };
    const turn = (step: number): void => { at = Math.max(0, Math.min(pages.length - 1, at + step)); draw(); };
    const close = (): void => {
        popup.destroy();
        if (chosen) resolutions.set(view.session, chosen); else resolutions.delete(view.session);
        view.onClose(chosen ? t('ui.yearbook.toast', t(`ui.yearbook.resolve.${chosen}`)) : null);
    };

    function draw(): void {
        if (width <= 0) return;
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const page = pages[at];
        const gap = uiPx(8);
        const headH = uiPx(32);
        const footH = uiPx(44);
        const listH = Math.max(uiPx(44), height - headH - footH - gap * 2);
        const heading = uiLabel(body, 'Heading');
        uiWrite(heading, `${page.heading}（${at + 1}／${pages.length}）`, { x: 0, y: height / 2 - headH / 2, w: width, h: headH }, 18, false);
        uiInk(heading, uiMaterial(popup.node), true);

        const list = uiScroll(body, 'List');
        const rows = uiNode(list.content, 'Rows');
        let used = 0;
        const line = (value: string): void => {
            const perLine = Math.max(1, Math.floor(width / uiPx(17)));
            const h = uiPx(26) * Math.max(1, Math.ceil(Array.from(value).length / perLine));
            const label = uiLabel(rows, 'Line');
            uiWrite(label, value, { x: 0, y: -used - h / 2, w: width, h }, 17, true);
            uiInk(label, uiMaterial(popup.node), false);
            used += h + gap;
        };
        page.lines.forEach(line);
        if (page.id === 'resolve') {
            for (const option of YEAR_RESOLUTIONS) {
                const name = t(`ui.yearbook.resolve.${option.id}`);
                button(rows, `yearbook.pick.${option.id}`, chosen === option.id ? 'primary' : 'secondary', chosen === option.id ? `◆ ${name}` : name,
                    0, -used - uiPx(22), width, () => { chosen = option.id; draw(); });
                used += uiPx(44) + gap;
            }
            if (chosen) line(t(`ui.yearbook.reply.${chosen}`));
        }
        uiScrollSize(list, { x: 0, y: height / 2 - headH - gap - listH / 2, w: width, h: listH }, used);

        const y = -height / 2 + footH / 2;
        const half = (width - gap) / 2;
        const lastPage = at === pages.length - 1;
        if (at > 0) button(body, 'yearbook.prev', 'secondary', t('ui.yearbook.prev_page'), -width / 2 + half / 2, y, half, () => turn(-1));
        button(body, lastPage ? 'yearbook.close' : 'yearbook.next', 'primary', t(lastPage ? 'ui.yearbook.close' : 'ui.yearbook.next_page'),
            at > 0 ? width / 2 - half / 2 : 0, y, at > 0 ? half : width, lastPage ? close : () => turn(1));
    }
    ({ width, height } = popup.contentSize());
    draw();
}
