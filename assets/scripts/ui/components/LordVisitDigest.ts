/**
 * LordVisitDigest — 同一次有 2 則以上諸侯來訪時合成一頁清單，逐列自己選（預覽版 ?visitDigest=1，預設關）。
 *
 * 只換呈現：每列的按鈕呼叫原本面板的同一個 onChoose（LordInteractionFlow.choose），不代選、沒有全部接受。
 * 黃金不夠時扣到 0，回覆順序會影響結果，所以只有最上面那一則未回覆的能按，順序與逐個跳相同。
 * 沒回覆的留在原本的待抉擇存放處，重整畫面會再列出來。
 * 清單掛在原面板節點底下，季節事件彈窗開著時由 LordInteractionGate 一起藏起來。
 */
import { Color, Graphics, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { MaterialPlate } from './MaterialPlate';
import { currentScreenCssScale } from '../core/ReadableText';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import type { UiButtonView } from '../kit/UiKitTypes';
import { uiHostInsets, uiHostSize, uiInk, uiLabel, uiLifetime, uiMaterial, uiNode, uiPlace, uiWrite } from '../kit/UiKitNodes';
import { uxText, type UxLookup } from '../coreux/UxText';
import type { FloatLine } from '../core/LordInteractionController';
import type { LordInteractionViewPort, UpcomingVisit } from '../core/LordInteractionFlow';

export function visitDigestEnabled(preview: boolean, search = ''): boolean {
    // 年度結算冊（?yearWrap=1）要一起把換年的諸侯來訪收成一頁
    return preview && /[?&](visitDigest|yearWrap)=1(&|$)/.test(search);
}

export const VISIT_DIGEST_ZH: Readonly<Record<string, string>> = {
    'ui.visit_digest.title': '諸侯來訪（{0} 則）',
    'ui.visit_digest.note': '已回覆 {0}／{1}，請照順序一則一則回覆',
    'ui.visit_digest.done': '已回覆：{0}',
    'ui.visit_digest.locked': '（前一則回覆後才能選）',
    'ui.visit_digest.page': '第 {0}／{1} 頁',
    'ui.visit_digest.prev': '上一頁',
    'ui.visit_digest.next': '下一頁',
};

const TITLE_CSS = 28;
const NOTE_CSS = 20;
const INFO_CSS = 120;
const BUTTON_CSS = 44;
const PAGER_CSS = 44;
const GAP_CSS = 6;
const FONT_CSS = 13;

export interface DigestHost {
    /** 原面板的根節點（讓位時整個被藏起來） */
    readonly panel: Node;
    /** 量螢幕大小用 */
    readonly screen: Node;
    readonly upcoming: () => readonly UpcomingVisit[];
    /** 交出目前這一則的 onChoose 並讓面板顯示 */
    readonly open: (onChoose: (choiceId: string) => void) => void;
    readonly lookup?: UxLookup;
}

interface Answered {
    readonly visit: UpcomingVisit;
    readonly label: string;
    result: string;
}

/** 包住原面板的顯示介面：只有一則時照舊走原面板 */
export function digestViewPort(inner: LordInteractionViewPort, host: DigestHost): LordInteractionViewPort {
    const t = uxText(VISIT_DIGEST_ZH, host.lookup ?? ((key, ...args) => services().i18n.t(key, ...args)));
    let root: Node | null = null;
    let buttons: UiButtonHandle[] = [];
    let answered: Answered[] = [];
    let choose: ((choiceId: string) => void) | null = null;
    let waiting = false;
    /** 玩家自己翻到的頁；null＝跟著目前這一則 */
    let page: number | null = null;

    const clear = (): void => {
        for (const button of buttons) button.destroy();
        buttons = [];
    };

    function draw(): void {
        if (!root || !root.isValid) return;
        const size = uiHostSize(host.screen);
        if (size.width <= 0) return;
        clear();
        for (const c of [...root.children]) c.destroy();
        const css = currentScreenCssScale();
        const px = (value: number): number => value / Math.max(0.01, css);
        const insets = uiHostInsets(host.screen);
        uiPlace(host.panel, { x: 0, y: 0, w: size.width, h: size.height });
        uiPlace(root, { x: 0, y: 0, w: size.width, h: size.height });
        const mask = root.getComponent(Graphics) ?? root.addComponent(Graphics);
        mask.clear();
        mask.fillColor = new Color(0, 0, 0, 150);
        mask.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        mask.fill();

        const pad = px(10);
        const width = Math.min(size.width - insets.left - insets.right - px(16), px(640));
        const height = size.height - insets.top - insets.bottom - px(16);
        const center = { x: (insets.left - insets.right) / 2, y: (insets.bottom - insets.top) / 2 };
        const material = uiMaterial(root);
        const panel = uiNode(root, 'Panel');
        uiPlace(panel, { ...center, w: width, h: height });
        MaterialPlate.attach(panel, { kind: 'panel', material });
        const content = uiNode(root, 'Content');
        const w = width - pad * 2;
        const h = height - pad * 2;
        uiPlace(content, { ...center, w, h });

        const current = waiting ? [] : host.upcoming().slice(0, 1);
        const rest = waiting ? host.upcoming() : host.upcoming().slice(1);
        const rows = [
            ...answered.map((a) => ({ visit: a.visit, done: a })),
            ...current.map((visit) => ({ visit, done: null })),
            ...rest.map((visit) => ({ visit, done: null })),
        ];
        const active = current.length ? answered.length : -1;

        const text = (name: string, value: string, y: number, high: number, font: number, strong = false): void => {
            const label = uiLabel(content, name);
            uiWrite(label, value, { x: 0, y, w, h: high }, font, true);
            uiInk(label, material, strong);
        };
        const titleH = px(TITLE_CSS);
        const noteH = px(NOTE_CSS);
        const infoH = px(INFO_CSS);
        const buttonH = px(BUTTON_CSS);
        const gap = px(GAP_CSS);
        const rowH = infoH + buttonH + gap * 2;
        const head = titleH + noteH + gap;
        const paged = head + rows.length * rowH > h;
        const perPage = Math.max(1, Math.floor((h - head - (paged ? px(PAGER_CSS) + gap : 0)) / rowH));
        const pages = Math.max(1, Math.ceil(rows.length / perPage));
        const shown = Math.min(pages - 1, page ?? Math.floor(Math.min(answered.length, rows.length - 1) / perPage));
        text('Title', t('ui.visit_digest.title', String(rows.length)), h / 2 - titleH / 2, titleH, 18, true);
        text('Note', t('ui.visit_digest.note', String(answered.length), String(rows.length)), h / 2 - titleH - noteH / 2, noteH, FONT_CSS);

        const button = (view: UiButtonView, x: number, y: number, bw: number, onPress: () => void): void => {
            const handle = mountUiButton(content, view, (event) => { if (event.type === 'press') onPress(); });
            handle.place(x, y, bw, buttonH);
            buttons.push(handle);
        };

        rows.slice(shown * perPage, (shown + 1) * perPage).forEach((row, i) => {
            const index = shown * perPage + i;
            const top = h / 2 - head - i * rowH;
            const { view, effects } = row.visit;
            const who = `${index + 1}. ${view.lordName}｜${view.title}`;
            const list = (lines: readonly FloatLine[]): string => lines.map((l) => l.text).join('、') || '—';
            if (row.done) {
                text(`Row${index}`, `${who}\n${view.body}\n${t('ui.visit_digest.done', row.done.label)}\n${row.done.result}`, top - infoH / 2, infoH, FONT_CSS);
                return;
            }
            const outcome = view.options.map((o, n) => `${o.label}：${list(effects[n] ?? [])}`).join('\n');
            const locked = index === active ? '' : t('ui.visit_digest.locked');
            text(`Row${index}`, `${who}${locked}\n${view.body}\n${outcome}`, top - infoH / 2, infoH, FONT_CSS, index === active);
            const bw = (w - gap * (view.options.length - 1)) / view.options.length;
            view.options.forEach((option, n) => button(
                {
                    id: `lordVisit.digest.r${index}o${n}`, role: 'secondary', text: { literal: option.label },
                    ...(index === active ? {} : { state: { kind: 'disabled' as const } }),
                },
                -w / 2 + bw / 2 + n * (bw + gap), top - infoH - gap - buttonH / 2, bw,
                () => {
                    if (index !== active || waiting || !choose) return;
                    waiting = true;
                    answered.push({ visit: row.visit, label: option.label, result: '' });
                    page = null;
                    choose(option.id);
                    draw();
                },
            ));
        });

        if (pages > 1) {
            const y = -h / 2 + px(PAGER_CSS) / 2;
            const bw = w / 4;
            button({ id: 'lordVisit.digestPrev', role: 'tertiary', text: { literal: t('ui.visit_digest.prev') } }, -w / 2 + bw / 2, y, bw,
                () => { page = (shown + pages - 1) % pages; draw(); });
            button({ id: 'lordVisit.digestNext', role: 'tertiary', text: { literal: t('ui.visit_digest.next') } }, w / 2 - bw / 2, y, bw,
                () => { page = (shown + 1) % pages; draw(); });
            const label = uiLabel(content, 'Page');
            uiWrite(label, t('ui.visit_digest.page', String(shown + 1), String(pages)), { x: 0, y, w: w - bw * 2 - gap * 2, h: px(PAGER_CSS) }, FONT_CSS);
            uiInk(label, material, false);
        }
    }

    const close = (): void => {
        clear();
        root?.destroy();
        root = null;
        answered = [];
        waiting = false;
        page = null;
        choose = null;
    };

    return {
        show: (view, onChoose) => {
            if (!root?.isValid) {
                close();
                if (host.upcoming().length < 2) { inner.show(view, onChoose); return; }
                root = uiNode(host.panel, 'LordVisitDigest');
                uiLifetime(host.screen, root, draw, clear);
            }
            choose = onChoose;
            waiting = false;
            host.open(onChoose);
            draw();
        },
        showReaction: (reaction) => { if (!root) inner.showReaction(reaction); },
        showFloatLines: (lines) => {
            if (!root) { inner.showFloatLines(lines); return; }
            const last = answered[answered.length - 1];
            if (last) last.result = lines.map((l) => l.text).join('、');
        },
        hide: () => { close(); inner.hide(); },
    };
}
