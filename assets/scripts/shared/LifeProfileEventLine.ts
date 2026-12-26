/**
 * LifeProfileEventLine — 打工、吵架、和好、得獎四類大事的一句白話：回翻譯鍵與參數（純 TS，不依賴 cc）。
 * 畫面用 t(key, ...args)；翻譯還沒進四語檔時用 LIFE_EVENT_ZH 墊底。
 */
import type { LifeEvent } from './LifeProfileCodec';

export const LIFE_EVENT_ZH: Readonly<Record<string, string>> = Object.freeze({
    'life.event.worked': '{0}第一次到店裡打工。',
    'life.event.work_great': '{0}打工大成功，老闆讚不絕口。',
    'life.event.quarrel': '{0}和{1}吵了一架。',
    'life.event.quarrel_alone': '{0}跟人吵了一架。',
    'life.event.reconcile': '{0}和{1}和好了。',
    'life.event.reconcile_alone': '{0}跟人和好了。',
    'life.event.rewarded': '{0}在年終典禮上拿下榜首。',
    'life.event.beauty_first': '{0}在美女大會奪下第一。',
    'life.event.beauty_place': '{0}在美女大會上榜。',
});

export interface LifeEventLine {
    key: string;
    args: string[];
}

/** 其他類別回 null。對象在容量壓縮時被拿掉的吵架、和好，改用沒有對象的句子 */
export function lifeEventLine(event: LifeEvent, nameOf: (id: string) => string, selfId: string): LifeEventLine | null {
    const self = nameOf(selfId);
    switch (event.type) {
        case 'worked': return { key: 'life.event.worked', args: [self] };
        case 'workGreat': return { key: 'life.event.work_great', args: [self] };
        case 'rewarded': return { key: 'life.event.rewarded', args: [self] };
        case 'beautyFirst': return { key: 'life.event.beauty_first', args: [self] };
        case 'beautyPlace': return { key: 'life.event.beauty_place', args: [self] };
        case 'quarrel':
        case 'reconcile':
            return event.target
                ? { key: `life.event.${event.type}`, args: [self, nameOf(event.target)] }
                : { key: `life.event.${event.type}_alone`, args: [self] };
        default: return null;
    }
}
