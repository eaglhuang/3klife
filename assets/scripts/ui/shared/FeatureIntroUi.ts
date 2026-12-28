/** 功能開放引導的畫面端：入口名稱加標記、第一次打開時跳一句（走既有的 SHOW_TOAST） */
import { PREVIEW } from 'cc/env';
import { FEATURE_INTRO_ZH, featureIntroEnabled, featureIntroPending, takeFeatureIntro, type FeatureIntroId } from '../../core/systems/FeatureIntro';
import { services } from '../../core/managers/ServiceLoader';

const on = (): boolean => featureIntroEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search);

function text(key: string, ...args: string[]): string {
    const found = services().i18n.t(key, ...args);
    if (found && found !== key) return found;
    return FEATURE_INTRO_ZH[key].replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
}

export function featureIntroLabel(id: FeatureIntroId, label: string): string {
    return featureIntroPending(on(), id) ? text('ui.feature_intro.mark', label) : label;
}

export function featureIntroOpened(id: FeatureIntroId): void {
    if (takeFeatureIntro(on(), id)) services().event.emit('SHOW_TOAST', { message: text(`ui.feature_intro.${id}`), duration: 4 });
}
