/**
 * SandtableFlagPage — 沙盤插旗頁與教學（預覽版 ?sandtableV2=1，預設關；PROG-2-10095）。
 * 每州兩行：州名＋插旗鈕、插旗後的好處。插不插、插哪州由玩家決定。
 */
import { Node, Vec2 } from 'cc';
import { SANDTABLE_MARKER_LIMIT } from '../../core/systems/SandtableMarkers';
import type { SandtableEffectTable } from '../../core/systems/SandtableEffects';
import type { SandtableTerritory } from '../../core/systems/SandtableTerritories';
import type { OfficerUnlocks } from '../../core/systems/OfficerSnapshot';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import { mountUiPopup } from '../kit/UiPopup';
import { uxText, type UxLookup } from './UxText';

export function sandtableV2Enabled(preview: boolean, search = ''): boolean {
    return preview && /[?&]sandtableV2=1(&|$)/.test(search);
}

export const SANDFLAG_ZH: Readonly<Record<string, string>> = {
    'ui.sandflag.title': '天下沙盤・插旗佔地',
    'ui.sandflag.left': '可插旗 {0} 面（共 {1} 面）；一州最多插一面，插了不能拔',
    'ui.sandflag.upgrade': '官位再升一級可多插旗',
    'ui.sandflag.plant': '插旗',
    'ui.sandflag.planted': '已插旗',
    'ui.sandflag.full': '旗子用完了',
    'ui.sandflag.close': '收起沙盤',
    'ui.sandflag.after': '插旗後：{0}',
    'ui.sandflag.active': '已生效：{0}',
    'ui.sandflag.none': '（暫無好處，先放著）',
    'ui.sandflag.grain_per_season': '每季多收 {0} 軍糧',
    'ui.sandflag.recruit_pct': '本城兵源上限提高百分之 {0}',
    'ui.sandflag.fame_per_season': '每季多 {0} 點名聲',
    'ui.sandflag.cup': '{0}陣容戰力提高百分之 {1}',
    'ui.sandflag.done': '{0}插旗成功，下一季起開始收好處',
    'ui.academy.opportunity.confirm': '知道了',
    'sandtable.guide.title': '天下沙盤怎麼玩',
    'sandtable.guide.p1': '恭喜主公撐過第一年！這是「天下沙盤」，就是你桌上那堆小旗子，終於有人教你怎麼玩了。',
    'sandtable.guide.p2': '規則簡單：挑一個州，插一面旗，那個州每季就會上繳點好處。不用開會、不用簽名、不用寫週報。',
    'sandtable.guide.p3': '旗子數量有限，因為軍師說竹簡不夠削旗桿。請看準了再插。',
    'sandtable.guide.p4': '每個州底下那行小字，就是插旗後的好處。看完再插，不吃虧。順便提醒：荊州那面旗，跟赤壁盃有點交情。',
};

export interface SandtableFlagView {
    readonly territories: readonly SandtableTerritory[];
    readonly table: SandtableEffectTable;
    readonly stage: OfficerUnlocks['sandtableStage'];
    markers(): readonly string[];
    nameOf(territoryId: string): string;
    /** 插旗；false 表示被拒絕 */
    onPlace(territoryId: string): boolean;
    onToast(message: string): void;
}

export function sandtableEffectText(id: string, table: SandtableEffectTable, lookup?: UxLookup): string {
    const t = uxText(SANDFLAG_ZH, lookup);
    const effect = table.effects[id];
    if (!effect) return t('ui.sandflag.none');
    const parts = [t(`ui.sandflag.${effect.type}`, String(effect.value))];
    if (effect.cups.length && effect.cupValue) parts.push(t('ui.sandflag.cup', effect.cups.join('、'), String(effect.cupValue)));
    return parts.join('；');
}

export function openSandtableFlagPage(host: Node, view: SandtableFlagView, lookup?: UxLookup): void {
    const t = uxText(SANDFLAG_ZH, lookup);
    let body: Node | null = null;
    let width = 0;
    let height = 0;
    let scrolled = 0;
    const popup = mountUiPopup(host, {
        key: 'sandtable_flags', size: 'full', title: { literal: t('ui.sandflag.title') },
        buttons: [{ id: 'sandflag.close', role: 'primary', text: { literal: t('ui.sandflag.close') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'sandflag.close')) popup.destroy();
    });
    if (popup.content.getChildByName('Body')) return;

    function draw(): void {
        if (width <= 0) return;
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const gap = uiPx(8);
        const headH = uiPx(48);
        const markers = view.markers();
        const limit = view.stage ? SANDTABLE_MARKER_LIMIT[view.stage] : 0;
        const left = Math.max(0, limit - markers.length);
        const head = uiLabel(body, 'Left');
        const upgrade = left === 0 && view.stage !== 'S3' ? `\n${t('ui.sandflag.upgrade')}` : '';
        uiWrite(head, t('ui.sandflag.left', String(left), String(limit)) + upgrade, { x: 0, y: height / 2 - headH / 2, w: width, h: headH }, 14, true);
        uiInk(head, uiMaterial(popup.node), true);

        const list = uiScroll(body, 'List');
        const rows = uiNode(list.content, 'Rows');
        let used = 0;
        for (const territory of view.territories) {
            const id = territory.id;
            const planted = markers.includes(id);
            const nameH = uiPx(44);
            const name = uiLabel(rows, 'Name');
            uiWrite(name, view.nameOf(id), { x: -width / 4, y: -used - nameH / 2, w: width / 2, h: nameH }, 17, false);
            uiInk(name, uiMaterial(popup.node), true);
            const state = planted ? 'planted' : left > 0 ? 'plant' : 'full';
            const button = mountUiButton(rows, {
                id: `sandflag.row.${id}`, role: state === 'plant' ? 'primary' : 'secondary', text: { literal: t(`ui.sandflag.${state}`) },
            }, (event) => {
                if (event.type !== 'press' || state !== 'plant') return;
                if (!view.onPlace(id)) return;
                view.onToast(t('ui.sandflag.done', view.nameOf(id)));
                scrolled = list.scroll.getScrollOffset?.().y ?? scrolled;
                draw();
            });
            button.place(width / 4, -used - nameH / 2, width / 2 - gap, nameH);
            used += nameH;
            const text = t(planted ? 'ui.sandflag.active' : 'ui.sandflag.after', sandtableEffectText(id, view.table, lookup));
            const perLine = Math.max(1, Math.floor(width / uiPx(13)));
            const lineH = uiPx(19) * Math.max(1, Math.ceil(Array.from(text).length / perLine));
            const effect = uiLabel(rows, 'Effect');
            uiWrite(effect, text, { x: 0, y: -used - lineH / 2, w: width, h: lineH }, 13, true);
            uiInk(effect, uiMaterial(popup.node), false);
            used += lineH + gap;
        }
        const box = { x: 0, y: -headH / 2 - gap / 2, w: width, h: Math.max(uiPx(44), height - headH - gap) };
        uiScrollSize(list, box, used);
        const offset = Math.min(scrolled, Math.max(0, used - box.h));
        if (offset > 0) list.scroll.scrollToOffset?.(new Vec2(0, offset), 0);
    }
    ({ width, height } = popup.contentSize());
    draw();
}

export function openSandtableGuide(host: Node, onDone: () => void, lookup?: UxLookup): void {
    const t = uxText(SANDFLAG_ZH, lookup);
    let body: Node | null = null;
    const popup = mountUiPopup(host, {
        key: 'sandtable_guide', size: 'full', title: { literal: t('sandtable.guide.title') },
        buttons: [{ id: 'sandflag.guide.ok', role: 'primary', text: { literal: t('ui.academy.opportunity.confirm') } }],
        close: { corner: true, mask: false },
    }, (event) => {
        if (event.type === 'relayout') draw(event.width, event.height);
        else if (event.type === 'close' || (event.type === 'press' && event.id === 'sandflag.guide.ok')) { popup.destroy(); onDone(); }
    });
    function draw(width: number, height: number): void {
        body?.destroy();
        body = uiNode(popup.content, 'Body');
        const label = uiLabel(body, 'Text');
        uiWrite(label, ['p1', 'p2', 'p3', 'p4'].map((p) => t(`sandtable.guide.${p}`)).join('\n\n'), { x: 0, y: 0, w: width, h: height }, 16, true);
        uiInk(label, uiMaterial(popup.node), false);
    }
    if (popup.content.getChildByName('Body')) return;
    const size = popup.contentSize();
    draw(size.width, size.height);
}
