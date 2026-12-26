/**
 * AcademyFinalAllocOverlay.ts — 期末加點畫面（PROG-2-12508，程式動態建節點，不用 prefab）
 *
 * 全螢幕 UxPage，版面見 coreux/AcademyFinalAllocLayout（直拿、橫拿各一套，轉向會重畫）。
 * ＋／－可長按連加，數字變動時放大跳一下；沒分完按確定先提醒（仍要確定／繼續分配）。
 * open() 回傳玩家確定時的分配；節點關閉即銷毀。
 */
import { Node } from 'cc';
import type { AcademyFinalAllocState, AcademyOugiResult } from '../../core/systems/nurture/AcademyFinalAllocation';
import type { AcademyStatKey, AcademyStats } from '../../core/systems/nurture/AcademyTypes';
import { academyFinalAllocLayout } from '../coreux/AcademyFinalAllocLayout';
import { UxPage } from '../coreux/UxPage';
import { AcademyFinalAllocFlow, AcademyHoldRepeater } from './AcademyFinalAllocFlow';
import { academyFinalAllocPageView } from './AcademyFinalAllocPageModel';
import { markWidePage } from './SelfRedrawingScreens';

/** 數字放大停留毫秒 */
const PULSE_MS = 180;
/** 跳出提醒後這段時間內的確定不算（避免連點直接過關） */
const WARN_GUARD_MS = 400;

export interface AcademyFinalAllocOverlayInput {
    readonly stats: AcademyStats;
    readonly state: AcademyFinalAllocState;
    readonly ougi: AcademyOugiResult;
    readonly lookup: (key: string) => string;
    /** 技能 id 轉顯示名；沒給就顯示 id */
    readonly skillName?: (id: string) => string;
    readonly studentPaths?: readonly string[];
    readonly studentShadow?: string;
}

export function openAcademyFinalAllocOverlay(parent: Node, input: AcademyFinalAllocOverlayInput): Promise<AcademyFinalAllocState> {
    return new Promise((resolve) => {
        const flow = new AcademyFinalAllocFlow(input.stats, input.state, input.ougi);
        const hold = new AcademyHoldRepeater();
        const hooked = new WeakSet<Node>();
        let pulse = new Set<string>();
        let pulseTimer: ReturnType<typeof setTimeout> | null = null;
        let warnedAt = 0;

        const view = () => academyFinalAllocPageView(flow, {
            lookup: input.lookup, skillName: input.skillName,
            studentPaths: input.studentPaths ?? [], studentShadow: input.studentShadow ?? '', pulse,
        });

        /** 做一個操作，把變動的數字放大跳一下；回傳有沒有真的變 */
        const apply = (change: () => void): boolean => {
            const before = flow.state;
            change();
            const changed = new Set<string>();
            for (const row of flow.view().rows) if (before.alloc[row.key] !== flow.state.alloc[row.key]) changed.add(row.key);
            if (changed.size > 0) changed.add('remaining');
            pulse = changed;
            page.render();
            if (pulseTimer !== null) clearTimeout(pulseTimer);
            pulseTimer = setTimeout(() => { pulse = new Set(); if (page.node.isValid !== false) page.render(); }, PULSE_MS);
            return changed.size > 0;
        };
        const step = (key: AcademyStatKey, delta: number): boolean => apply(() => flow.add(key, delta));

        const close = (): void => {
            hold.stop();
            if (pulseTimer !== null) clearTimeout(pulseTimer);
            page.hide();
            page.node.destroy();
            resolve(flow.state);
        };

        const onAction = (action: string): void => {
            const [kind, key] = action.split(':') as [string, AcademyStatKey];
            if (kind === 'plus' || kind === 'minus') {
                if (!hold.consumeClick()) step(key, kind === 'plus' ? 1 : -1);
            } else if (kind === 'plus10') {
                step(key, 10);
            } else if (kind === 'recommend') {
                apply(() => flow.recommend());
            } else if (kind === 'reset') {
                apply(() => { if (flow.warning) flow.cancelWarning(); else flow.reset(); });
            } else if (kind === 'confirm') {
                if (flow.warning && Date.now() - warnedAt < WARN_GUARD_MS) return;
                if (flow.confirm() === 'done') { close(); return; }
                warnedAt = Date.now();
                page.render();
            }
        };

        const page = new UxPage(parent, 'AcademyFinalAllocOverlay', (s) => academyFinalAllocLayout(s.width, s.height, view(), s.insets), onAction);
        // 按鈕節點是物件池重複使用的：每顆只掛一次，按下當時看節點名稱決定加哪一項
        page.afterRender = (painter) => {
            for (const node of painter.children) {
                if (hooked.has(node)) continue;
                hooked.add(node);
                node.on(Node.EventType.TOUCH_START, () => {
                    const m = /^(Plus|Minus)_(\w+)$/.exec(node.name);
                    if (m) hold.start(() => step(m[2] as AcademyStatKey, m[1] === 'Plus' ? 1 : -1));
                });
                node.on(Node.EventType.TOUCH_END, () => hold.stop());
                node.on(Node.EventType.TOUCH_CANCEL, () => hold.stop());
            }
        };
        page.node.on(Node.EventType.NODE_DESTROYED, () => hold.stop());
        markWidePage(page.node);
        page.show();
        page.render();
    });
}
