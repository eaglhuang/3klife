/**
 * LifeFindSentence — 把一筆「看得到的內容」寫成白話（不依賴 cc）
 * 等級不夠就不寫：只知道在城裡、只知道哪一區、可能在某店、確定在某店（高等級才寫接著去哪）。
 */
import type { FindResultView } from '../FindPersonResolver';
import { LIFE_WHEREABOUTS_ZH } from './LifeWhereaboutsZh';

export interface FindSentence { title: string; sub: string; short: string }

export function findSentence(
    v: FindResultView,
    t: (key: string, ...args: string[]) => string,
    tr: (key: string, fallback: string, ...args: string[]) => string,
): FindSentence {
    const name = t(v.nameKey);
    const zh = (key: string, ...a: string[]): string => tr(key, LIFE_WHEREABOUTS_ZH[key] ?? key, ...a);
    if (v.away) {
        // 不在街上：「出征中，下一季回來」；頁面不給「帶我去」
        const short = zh('life.where.away', zh(v.away.placeKey), zh(v.away.backKey, ...v.away.backArgs));
        return { title: `${name}${short}`, sub: '', short };
    }
    const place = v.locationArgKeys.map((k) => t(k))[0];
    if (!place) {
        const short = tr('life.find.page.city_only', '在城裡，不知道在哪');
        return { title: `${name}${short}`, sub: tr('life.find.page.ask_more', '去茶館問問，這一季就知道他在哪'), short };
    }
    const short = v.questionMark ? tr('life.find.page.maybe', '可能在{0}', place) : tr('life.find.page.at', '在{0}', place);
    if (v.itinerary && v.itinerary.length > 0) {
        // 在街上：本日行程接在「在哪」後面
        const names = v.itinerary.map((e) => t(e.sceneNameKey));
        return { title: `${name}${short}`, sub: zh('life.where.itin', names.join(zh('life.where.itin_sep'))), short };
    }
    let sub = '';
    if (v.level === 1) sub = tr('life.find.page.which_shop', '還不知道在哪一間');
    else if (v.nextSceneNameKey) sub = tr('life.find.page.next', '接著去{0}', t(v.nextSceneNameKey));
    else if (v.friendBoost) sub = tr('life.find.page.friend', '你們熟，所以知道得多一點');
    return { title: `${name}${short}`, sub, short };
}
