// @spec-source → 諸侯榜（PROG-2-12410）；國力公式 RivalRiseFall.nationPowerScore
/**
 * LordsBoardModel — 把玩家與各國排成一張榜（純 TS）。只讀現況、不存檔、不給獎勵。
 * 國力沿用外交畫面同一條公式；已經滅亡的國家不上榜。
 */
import { nationDef, type RivalWorld } from '../../core/systems/RivalNations';
import { nationPowerScore } from '../../core/systems/RivalRiseFall';
import type { LordsBoardT, LordsBoardTextKey } from './LordsBoardText';
import { lordHighlights } from '../../core/world/LordHighlights';
import { leaderNameZh } from './LeaderNames';

export interface LordsBoardSource {
    world: RivalWorld;
    /** 各國現任君主；沒有紀錄就用開局君主 */
    rulerIds: Readonly<Record<string, string>>;
    me: { id: string; name: string; troops: number; generalCount: number; territories: number };
    nameOf: (generalId: string) => string | undefined;
    /** 勢力 id（玩家 'player'）→ 城數；天下征戰開局表開著才給。沒給就照舊用領地數。國力排名不受影響 */
    cityCounts?: Readonly<Record<string, number>>;
}

export interface LordRow { rank: number; id: string; name: string; line: string; /** 亮點小字；查不到就是空字串，畫面不顯示那一行 */ hl: string; cities: number; me: boolean }
export interface LordsBoardView { rows: LordRow[]; myIndex: number; say: string }

export function lordsBoardView(src: LordsBoardSource, t: LordsBoardT): LordsBoardView {
    const lords = src.world.nations.filter((n) => !n.fallen).map((n) => {
        const def = nationDef(n.id);
        const id = src.rulerIds[n.id] ?? def?.leaderId ?? '';
        return {
            id, name: src.nameOf(id) || leaderNameZh(id) || def?.name || n.id, me: false, profile: def?.profile as string | undefined,
            troops: n.troops, generalCount: n.officerRoster?.officers.length ?? 0, territories: n.territories,
            cities: src.cityCounts ? src.cityCounts[n.id] ?? 0 : n.territories,
        };
    });
    const mine = src.cityCounts ? src.cityCounts.player ?? 0 : src.me.territories;
    const all = [{ ...src.me, cities: mine, me: true, profile: undefined as string | undefined }, ...lords]
        .map((l) => ({ ...l, power: nationPowerScore({ troops: l.troops, generalCount: l.generalCount, territories: l.territories, fame: 0 }) }))
        .sort((a, b) => b.power - a.power);
    const topOf = (key: 'cities' | 'troops' | 'generalCount') => {
        const max = Math.max(...all.map((l) => l[key]));
        const holders = all.filter((l) => l[key] === max);
        // 並列第一就不說「最多」
        return max > 0 && holders.length === 1 ? holders[0] : undefined;
    };
    const [cities, troops, generals] = [topOf('cities'), topOf('troops'), topOf('generalCount')];
    const lineOf = (l: (typeof all)[number]): string => {
        if (l === cities) return t('ui.lords.line.cities');
        if (l === troops) return t('ui.lords.line.troops');
        if (l === generals) return t('ui.lords.line.generals');
        if (l.me || !l.profile) return l.me ? t('ui.lords.line.me') : '';
        return t(`ui.lords.line.${l.profile}` as LordsBoardTextKey);
    };
    const hlOf = (l: (typeof all)[number]): string => {
        const h = l.me ? undefined : lordHighlights(l.name)[0];
        return h ? t(h.key as LordsBoardTextKey) : '';
    };
    const rows = all.map((l, i) => ({ rank: i + 1, id: l.id, name: l.name, line: lineOf(l), hl: hlOf(l), cities: l.cities, me: l.me }));
    const myIndex = rows.findIndex((r) => r.me);
    return { rows, myIndex, say: sayOf(rows, myIndex, t) };
}

function sayOf(rows: readonly LordRow[], myIndex: number, t: LordsBoardT): string {
    if (rows.length < 2) return t('ui.lords.say.alone');
    if (myIndex === 0) return t('ui.lords.say.top', rows[1].name);
    const ahead = rows[myIndex - 1];
    const more = ahead.cities - rows[myIndex].cities;
    return more > 0 ? t('ui.lords.say.cities', String(myIndex + 1), ahead.name, String(more)) : t('ui.lords.say.army', String(myIndex + 1), ahead.name);
}
