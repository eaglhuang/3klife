// @spec-source → 一週劇情資料格式（1226-f）；spec-1228a
/**
 * LifeWeekView — 把目前這一幕翻成版面要的資料（純 TS，不 import cc）：查翻譯、道具圖、按鈕。
 */
import { LIFE_WEEK_NEXT, LIFE_WEEK_PICK, type LifeWeekScene } from '../../core/life/LifeWeekPlay';
import { lifeWeekLabelKey, type LifeWeek, type LifeWeekProp, type LifeWeekSay } from '../../core/life/LifeWeek';
import { LIFE_WEEK_LEAVE, type LifeWeekPageView, type LifeWeekStageProp } from './LifeWeekLayout';

/** data/life-weeks/art.json */
export interface LifeWeekArt {
    readonly icons: Readonly<Record<string, string | null>>;
    readonly generals: Readonly<Record<string, { readonly weaponIcon?: string }>>;
}

export interface LifeWeekViewPorts {
    /** 查不到回原鍵 */
    t(key: string, ...args: string[]): string;
    genderOf(generalId: string): 'male' | 'female';
    nameOf(generalId: string): string;
    /** 劇情裡這位改用的美術 id（少年圖）；沒有就回 null 用原本的像 */
    youngArtOf?(generalId: string): string | null;
    /** 台詞庫那一句 */
    sayText(generalId: string, say: LifeWeekSay): string;
}

export const LIFE_WEEK_ZH_TEXT: Readonly<Record<string, string>> = {
    'ui.life_week.day': '第 {0} 天',
    'ui.life_week.ending': '這一週的結局',
    'ui.life_week.next': '下一天',
    'ui.life_week.done': '看完了',
    'ui.life_week.leave': '離開',
    'ui.life_week.badge': '有故事',
    'ui.life_week.yesterday': '昨天：{0}',
    'ui.life_week.earlier': '前幾天：{0}',
    'ui.life_week.says': '{0}說：「{1}」',
};

export function lifeWeekText(ports: Pick<LifeWeekViewPorts, 't'>, key: string, ...args: string[]): string {
    const text = ports.t(key, ...args);
    return text && text !== key ? text : args.reduce((s, v, i) => s.replace(`{${i}}`, v), LIFE_WEEK_ZH_TEXT[key] ?? key);
}

function propOf(week: LifeWeek, art: LifeWeekArt, prop: LifeWeekProp): LifeWeekStageProp | null {
    const [kind, who] = prop.icon.split(':');
    const path = kind === 'weapon' ? art.generals[week.cast[who]?.generalId ?? '']?.weaponIcon : art.icons[kind];
    return path ? { path, x: prop.x, h: prop.h, rot: prop.rot ?? 0, lift: prop.lift ?? 0, faded: !!prop.faded } : null;
}

export function lifeWeekPageView(week: LifeWeek, scene: LifeWeekScene, art: LifeWeekArt, ports: LifeWeekViewPorts): LifeWeekPageView {
    const tr = (key: string, ...args: string[]): string => lifeWeekText(ports, key, ...args);
    const labelOf = (day: number, optionId: string): string => {
        const option = week.days.find((d) => d.day === day)?.choice?.options.find((o) => o.id === optionId);
        return option ? tr(lifeWeekLabelKey(option, (who) => ports.genderOf(week.cast[who].generalId))) : '';
    };
    const screen = scene.view.screen;
    const previous = scene.view.previous;
    const buttons = scene.kind === 'ending'
        ? [{ action: LIFE_WEEK_LEAVE, label: tr('ui.life_week.done') }]
        : scene.view.options.length
            ? scene.view.options.map((o) => ({ action: `${LIFE_WEEK_PICK}${o.id}`, label: labelOf(scene.view.day, o.id) }))
            : [{ action: LIFE_WEEK_NEXT, label: tr('ui.life_week.next') }];
    // 結局優先用那一幕自己的旁白，沒寫才用短句
    const captionKey = scene.kind === 'ending' ? screen?.captionKey ?? scene.view.shortKey : screen?.captionKey;
    const noteKey = previous && previous.daysAgo === 1
        ? week.days.find((d) => d.day === previous.day)?.choice?.options.find((o) => o.id === previous.optionId)?.noteKey
        : undefined;
    const endingTitle = scene.kind === 'ending' && scene.view.titleKey ? tr(scene.view.titleKey) : '';
    return {
        bg: `life/scenes/${screen?.sceneId ?? week.fallbackSceneId}`,
        title: tr(week.titleKey),
        dayLabel: scene.kind === 'ending' ? endingTitle || tr('ui.life_week.ending') : tr('ui.life_week.day', String(scene.view.day)),
        previous: previous ? tr(previous.daysAgo === 1 ? 'ui.life_week.yesterday' : 'ui.life_week.earlier', labelOf(previous.day, previous.optionId)) : '',
        actors: (screen?.actors ?? []).map((a) => {
            const id = week.cast[a.who]?.generalId ?? '';
            // 只有少年故事（有年齡上限）才換少年圖
            const young = week.requires.maxAge === undefined ? null : ports.youngArtOf?.(id) ?? null;
            return young ? { headId: young, x: a.x, shared: true } : { headId: id, x: a.x };
        }),
        props: (screen?.props ?? []).map((p) => propOf(week, art, p)).filter((p): p is LifeWeekStageProp => p !== null),
        caption: captionKey ? tr(captionKey) : '',
        lines: (noteKey ? [tr(noteKey)] : []).concat((screen?.says ?? []).map((say) => {
            const id = week.cast[say.who].generalId;
            return tr('ui.life_week.says', ports.nameOf(id), ports.sayText(id, say));
        })),
        buttons,
        leave: tr('ui.life_week.leave'),
    };
}
