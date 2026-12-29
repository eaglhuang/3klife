/**
 * FirstYearPancakeEntry — 大街上的「陳伯餅攤」鈕：點開吃胡麻餅，再回小院歇歇。面板用場景現成的資訊面板。
 */
import type { Node } from 'cc';
import { markPancakeStep, PANCAKE_ZH, pancakeSignRect, pancakeStep, type PancakeSignRect, type PancakeStep } from '../../core/life/FirstYearPancake';
import { seasonKeyOf } from '../../core/life/LifeSkillPracticeQuota';
import { services } from '../../core/managers/ServiceLoader';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { currentScreenCssScale } from '../core/ReadableText';

export interface PancakePanel {
    title: string; body: string; buttons: { label: string; onTap?: () => void }[];
}

export class FirstYearPancakeEntry {
    private button: UiButtonHandle | null = null;
    private placed = '';
    private rect: PancakeSignRect | null = null;

    /** 牌子現在蓋住的範圍（場景中心原點）；沒顯示＝null。街上泡泡要避開它 */
    signRect(): PancakeSignRect | null {
        return this.button?.node.isValid && this.button.node.active ? this.rect : null;
    }

    constructor(private readonly parent: Node, private readonly open: (panel: PancakePanel) => void) {}

    /** onStreet＝現在看的是大街；做完或不是第一年春季就收起來 */
    sync(onStreet: boolean, w: number, h: number): void {
        const step = onStreet ? this.step() : null;
        const show = step === 'eat' || step === 'rest';
        if (show && !this.button) {
            this.button = mountUiButton(this.parent, { id: 'life.pancake', role: 'secondary', text: { key: 'life.pancake.stall', zhTW: PANCAKE_ZH['life.pancake.stall'] } }, (event) => {
                if (event.type === 'press') this.show();
            });
        }
        if (!this.button?.node.isValid) return;
        // 每幀呼叫：狀態或畫面尺寸變了才動
        const scale = currentScreenCssScale();
        const key = show ? `${w}x${h}@${scale}` : '';
        if (key === this.placed) return;
        this.placed = key;
        this.button.node.active = show;
        if (show) {
            const rect = pancakeSignRect(w, h, scale);
            this.button.place(rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h);
            this.rect = rect;
        } else this.rect = null;
    }

    private step(): PancakeStep | null {
        const session = services().session;
        const t = session.gameTime;
        return pancakeStep(session.isCivilianYear(), t.currentSeason, session.lifeWorkQuota, seasonKeyOf(t.currentYear, t.currentSeason));
    }

    private show(): void {
        const step = this.step();
        if (step !== 'eat' && step !== 'rest') return;
        const tr = (key: string): string => services().i18n.tr(key, PANCAKE_ZH[key]);
        this.open({
            title: tr('life.pancake.stall'),
            body: step === 'eat' ? tr('life.pancake.offer') : tr('life.pancake.after'),
            buttons: [
                {
                    label: step === 'eat' ? tr('life.pancake.eat') : tr('life.pancake.home'),
                    onTap: () => this.advance(step),
                },
                { label: tr('life.street_shop.close') },
            ],
        });
    }

    private advance(step: 'eat' | 'rest'): void {
        const session = services().session;
        const t = session.gameTime;
        session.commitLifeQuota(markPancakeStep(step, session.lifeWorkQuota, seasonKeyOf(t.currentYear, t.currentSeason)));
        if (step === 'eat') { this.show(); return; }
        services().event.emit('SHOW_TOAST', { message: services().i18n.tr('life.pancake.rested', PANCAKE_ZH['life.pancake.rested']), duration: 2.5 });
    }
}
