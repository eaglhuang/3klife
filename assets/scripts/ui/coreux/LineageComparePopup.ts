/**
 * LineageComparePopup — 「親子比一比」彈窗（共用彈窗外框＋捲動表格）。
 * 直拿：頭像、像誰、五維、兵種、因子一欄往下捲；橫拿：左欄頭像與像誰固定，右欄表格可捲。字級 18 起。
 */
import { Label, Node } from 'cc';
import { GeneralArtView } from '../components/GeneralArtView';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiPopup } from '../kit/UiPopup';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import { buildLineageCompare, type CompareSide, type FactorFrom, type LineageCompare } from '../core/LineageCompareModel';
import { factorDetailVisible } from '../../core/systems/FamilyMilestone';
import { factorDisplayName } from '../../core/utils/PlayerFacingText';
import { TROOP_APTITUDE_LABEL_ZH } from '../../core/systems/AptitudeView';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { services } from '../../core/managers/ServiceLoader';

const FONT = 18;
const ROW = 44;
const FACE = 72;
/** 名字超過這麼多字用「…」，不縮字 */
const NAME_MAX = 5;

const t = (key: string, zh: string, ...args: string[]): string => services().i18n.tr(`ui.lineage_compare.${key}`, zh, ...args);
const STAT_ZH: Readonly<Record<string, string>> = { str: '武力', int: '智力', lea: '統率', pol: '政治', cha: '魅力', luk: '運氣' };
const statName = (key: string): string => t(`stat_${key}`, STAT_ZH[key] ?? key);
const clip = (s: string): string => (s.length > NAME_MAX ? `${s.slice(0, NAME_MAX)}…` : s);
const fromText = (from: FactorFrom | CompareSide | null): string => {
    if (from === 'father') return t('from_father', '爹傳');
    if (from === 'mother') return t('from_mother', '娘傳');
    if (from === 'both') return t('from_both', '爹娘都有');
    return from === 'other' ? t('from_other', '隔代或突變') : '—';
};

export interface LineageFamily { readonly child: GeneralConfig; readonly father?: GeneralConfig; readonly mother?: GeneralConfig }

/** 一格字：x 是左緣、y 是上緣（往下為負），回傳 Label */
function cell(parent: Node, text: string, x: number, y: number, w: number, h: number, bold = false, wrap = false): Label {
    const label = uiLabel(parent, 'Cell');
    uiWrite(label, text, { x: x + w / 2, y: y - h / 2, w, h }, FONT, wrap);
    uiInk(label, uiMaterial(parent), bold);
    return label;
}

function plate(parent: Node, name: string, x: number, y: number, w: number, h: number, kind: 'sub' | 'panel'): void {
    const node = uiNode(parent, name);
    uiPlace(node, { x: x + w / 2, y: y - h / 2, w, h });
    MaterialPlate.attach(node, { kind, material: uiMaterial(parent), width: w, height: h });
}

/** 三個頭像＋名字；回傳用掉的高度 */
function faces(parent: Node, family: LineageFamily, x: number, y: number, width: number): number {
    const col = width / 3;
    const size = Math.min(uiPx(FACE), col * 0.92);
    const line = uiPx(FONT * 1.5);
    [family.father, family.child, family.mother].forEach((g, i) => {
        const cx = x + col * i + col / 2;
        if (g) {
            const art = uiNode(parent, `Face_${i}`);
            uiPlace(art, { x: cx, y: y - size / 2, w: size, h: size });
            void art.addComponent(GeneralArtView).show(g.id, 'avatar').catch(() => undefined);
        }
        const age = i === 1 && typeof g?.age === 'number' ? ` ${t('age', '{0}歲', String(g.age))}` : '';
        cell(parent, g ? `${clip(g.name ?? '')}${age}` : '—', x + col * i, y - size, col, line, i === 1);
    });
    return size + line;
}

/** 「像誰」與超過父母的摘要；回傳用掉的高度 */
function verdict(parent: Node, model: LineageCompare, x: number, y: number, width: number): number {
    const lines: string[] = [];
    if (model.like) lines.push(model.like === 'father' ? t('like_father', '比較像爹') : model.like === 'mother' ? t('like_mother', '比較像娘') : t('like_both', '爹娘各像一半'));
    if (model.surpass.length > 0) lines.push(t('surpass', '超過父母：{0}', model.surpass.map(statName).join('、')));
    else if (model.growing) lines.push(t('growing', '還在長大，離爹娘最近的是{0}', statName(model.growing)));
    if (model.mystery) lines.push(t('mystery', '開獎後才看得到'));
    if (lines.length === 0) return 0;
    const line = uiPx(FONT * 2.6);
    const h = line * lines.length;
    plate(parent, 'Verdict', x, y, width, h, 'panel');
    lines.forEach((s, i) => cell(parent, s, x + width * 0.04, y - line * i, width * 0.92, line, i === 0, true));
    return h + uiPx(8);
}

/** 五維、兵種、因子三張表；回傳用掉的高度 */
function tables(parent: Node, model: LineageCompare, x: number, y: number, width: number, showStars: boolean): number {
    const row = uiPx(ROW);
    // 項目、父、孩子、母、誰傳
    const share = [0.18, 0.22, 0.24, 0.22, 0.14];
    const left = share.map((_, i) => x + width * share.slice(0, i).reduce((a, b) => a + b, 0));
    const widths = share.map((s) => width * s);
    let used = 0;
    const line = (texts: readonly string[], bold: boolean): void => {
        texts.forEach((s, i) => { if (s !== '') cell(parent, s, left[i], y - used, widths[i], row, bold || i === 2); });
        used += row;
    };
    const head = (first: string, last: string): void => {
        line([first, t('father', '父'), t('child', '孩子'), t('mother', '母'), last], true);
    };
    const shade = (rows: number): void => plate(parent, 'ChildColumn', left[2], y - used, widths[2], row * rows, 'sub');

    shade(model.stats.length + 1);
    head(t('head_stat', '五維'), '');
    for (const r of model.stats) {
        const show = (v: number | null, side: 'father' | 'child' | 'mother'): string => (r.hidden?.[side] ? '???' : v === null ? '—' : String(v));
        const over = r.over === null ? '' : ` ▲+${r.over}`;
        line([statName(r.key), show(r.father, 'father'), `${show(r.child, 'child')}${over}`, show(r.mother, 'mother'), ''], false);
    }
    used += uiPx(8);
    shade(model.troops.length + 1);
    head(t('head_troop', '兵種'), t('head_from', '誰傳'));
    for (const r of model.troops) {
        const source = r.trained ? t('trained', '後天練的') : fromText(r.from);
        line([t(`troop_${r.code.toLowerCase()}`, TROOP_APTITUDE_LABEL_ZH[r.code] ?? r.code), r.father ?? '—', `${r.child ?? '—'}${r.over ? ' ▲' : ''}`, r.mother ?? '—', source], false);
    }
    used += uiPx(8);
    if (model.factors.length === 0) return used;
    cell(parent, t('head_factor', '因子'), x, y - used, width * 0.55, row, true);
    cell(parent, t('head_from_guess', '誰傳（推測）'), x + width * 0.55, y - used, width * 0.45, row, true);
    used += row;
    for (const f of model.factors) {
        const stars = showStars && f.level ? ` ★${f.level}` : '';
        cell(parent, f.name === null ? '???' : `${f.name}${stars}`, x, y - used, width * 0.55, row);
        const up = f.starUp && showStars ? `・${t('star_up', '升星')}` : '';
        cell(parent, f.from === null ? '—' : `${fromText(f.from)}${up}`, x + width * 0.55, y - used, width * 0.45, row);
        used += row;
    }
    return used;
}

export function openLineageCompare(host: Node, family: LineageFamily): void {
    const session = services().session;
    const model = buildLineageCompare(family.child, family.father, family.mother, session.discoveryLevel,
        (gene) => gene.displayName || factorDisplayName(gene.id ?? '', (id) => session.factorDictionary?.get(id)?.displayName));
    const showStars = factorDetailVisible(session.displayStage);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'lineage_compare', size: 'full', title: { key: 'ui.lineage_compare.title', zhTW: '親子比一比' },
        buttons: [{ id: 'lineage.close', role: 'primary', text: { key: 'ui.lineage_compare.close', zhTW: '知道了' } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'lineage.close')) popup.destroy();
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const wide = width > height;
        const fixed = wide ? Math.max(uiPx(260), width * 0.34) : width;
        const scroll = uiScroll(body, 'Table');
        if (wide) {
            const used = faces(body, family, -width / 2, height / 2, fixed);
            verdict(body, model, -width / 2, height / 2 - used - uiPx(8), fixed);
        }
        const tableW = wide ? width - fixed - uiPx(12) : width;
        let used = 0;
        if (!wide) {
            used += faces(scroll.content, family, -tableW / 2, 0, tableW) + uiPx(8);
            used += verdict(scroll.content, model, -tableW / 2, -used, tableW);
        }
        if (!model.mystery) used += tables(scroll.content, model, -tableW / 2, -used, tableW, showStars);
        uiScrollSize(scroll, { x: wide ? width / 2 - tableW / 2 : 0, y: 0, w: tableW, h: height }, used);
    }
    const first = popup.contentSize();
    if (first.width > 0) draw(first.width, first.height);
}
