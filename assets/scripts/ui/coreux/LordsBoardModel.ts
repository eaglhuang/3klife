// @spec-source → 諸侯榜（PROG-2-12410）；國力公式 RivalRiseFall.nationPowerScore
/**
 * LordsBoardModel — 把玩家與各國排成一張榜（純 TS）。只讀現況、不存檔、不給獎勵。
 * 國力沿用外交畫面同一條公式；已經滅亡的國家不上榜。
 */
import { nationDef, type RivalWorld } from '../../core/systems/RivalNations';
import { nationPowerScore } from '../../core/systems/RivalRiseFall';
import type { LordsBoardT, LordsBoardTextKey } from './LordsBoardText';
import { lordHighlights } from '../../core/world/LordHighlights';

/** 各國君主的本名（榜上顯示用）；遊戲資料查不到時的保底，對應 nation-defs 的 leaderId。 */
const LEADER_NAME_ZH: Readonly<Record<string, string>> = {
    'cao-cao': '曹操', 'liu-bei': '劉備', 'sun-quan': '孫權', 'lu-bu': '呂布', 'yuan-shao': '袁紹',
    'liu-zhang': '劉璋', 'ma-teng': '馬騰', 'meng-huo': '孟獲', 'dong-zhuo': '董卓', 'sun-jian': '孫堅',
    'liu-biao': '劉表', 'gongsun-zan': '公孫瓚', 'tao-qian': '陶謙', 'kong-rong': '孔融',
};

export interface LordsBoardSource {
    world: RivalWorld;
    /** 各國現任君主；沒有紀錄就用開局君主 */
    rulerIds: Readonly<Record<string, string>>;
    me: { id: string; name: string; troops: number; generalCount: number; territories: number };
    nameOf: (generalId: string) => string | undefined;
}

export interface LordRow { rank: number; id: string; name: string; line: string; /** 亮點小字；查不到就是空字串，畫面不顯示那一行 */ hl: string; cities: number; me: boolean }
export interface LordsBoardView { rows: LordRow[]; myIndex: number; say: string }

export function lordsBoardView(src: LordsBoardSource, t: LordsBoardT): LordsBoardView {
    const lords = src.world.nations.filter((n) => !n.fallen).map((n) => {
        const def = nationDef(n.id);
        const id = src.rulerIds[n.id] ?? def?.leaderId ?? '';
        return {
            id, name: src.nameOf(id) ?? LEADER_NAME_ZH[id] ?? def?.name ?? n.id, me: false, profile: def?.profile as string | undefined,
            troops: n.troops, generalCount: n.officerRoster?.officers.length ?? 0, territories: n.territories,
        };
    });
    const all = [{ ...src.me, me: true, profile: undefined as string | undefined }, ...lords]
        .map((l) => ({ ...l, power: nationPowerScore({ troops: l.troops, generalCount: l.generalCount, territories: l.territories, fame: 0 }) }))
        .sort((a, b) => b.power - a.power);
    const topOf = (key: 'territories' | 'troops' | 'generalCount') => {
        const max = Math.max(...all.map((l) => l[key]));
        const holders = all.filter((l) => l[key] === max);
        // 並列第一就不說「最多」
        return max > 0 && holders.length === 1 ? holders[0] : undefined;
    };
    const [cities, troops, generals] = [topOf('territories'), topOf('troops'), topOf('generalCount')];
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
    const rows = all.map((l, i) => ({ rank: i + 1, id: l.id, name: l.name, line: lineOf(l), hl: hlOf(l), cities: l.territories, me: l.me }));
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
