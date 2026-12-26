// @spec-source → 天下征戰開戰前提醒（總PM 2026-12-26；docs/design/conquest-war-preview.md）
/**
 * WarPreview — 對還沒交戰的勢力出征前，算出開戰後的局面（純 TS，不讀寫存檔、不接畫面）。
 * Unity 對照：一個靜態查詢類別；畫面只負責把回傳值排成幾行字。
 * 「前線」＝自家城路路相鄰著交戰中敵人的城。圍城判定沿用 SiegeRules，不另寫一套。
 */
import { afterCapture, besiegedNow, HOME_GROUP_MAX, type SiegeWorld } from './SiegeRules';

/** 主城要出事時的紅字；畫面寫「再打這座，主城 {sides} 面受敵」 */
export interface HomeAlert {
    /** besieged＝主城這一群符合被圍；lastExit＝只剩一座不是敵人的鄰城，再丟就被圍 */
    readonly kind: 'besieged' | 'lastExit';
    /** always＝打贏打輸都會；loseOnly＝只有沒打下才會（打贏就沒事）；winOnly＝打下來才會 */
    readonly when: 'always' | 'loseOnly' | 'winOnly';
    /** 主城這一群的鄰城裡，屬於交戰敵人的座數 */
    readonly sides: number;
}

export interface WarPreview {
    /** 主城沒事、本來就已被圍、或沒有主城＝null */
    readonly homeAlert: HomeAlert | null;
    /** 這一仗會新增的交戰對象 */
    readonly enemyId: string;
    /** 開戰後全部交戰中的勢力（含新的這一家） */
    readonly enemies: readonly string[];
    /** 其中和自家城接壤的（能直接打過來） */
    readonly bordering: readonly string[];
    /** 開戰但沒打下來時，變成前線的自家城（打贏後的看 newFrontsIfWin） */
    readonly newFronts: readonly string[];
    /** 打贏後的前線裡，現在還不是前線的城（可能含打下的那座） */
    readonly newFrontsIfWin: readonly string[];
    /** 開戰但沒打下來：新符合被圍條件的自家城（下一季末還是這樣才生效） */
    readonly besiegedIfLose: readonly string[];
    /** 打下來之後：新符合被圍條件的自家城（同上） */
    readonly besiegedIfWin: readonly string[];
}

const NO_OWNER = 'none';

function fronts(world: SiegeWorld, nation: string): string[] {
    return Object.keys(world.owners)
        .filter((c) => world.owners[c] === nation && (world.adjacency[c] ?? []).some((n) => {
            const other = world.owners[n] ?? NO_OWNER;
            return other !== NO_OWNER && other !== nation && world.atWar(nation, other);
        }))
        .sort();
}

/** 主城這一群對外的鄰城：敵人幾座、不是敵人的幾座；主城群超過上限（不會被圍）或沒有主城回 null */
function homeSides(world: SiegeWorld, nation: string, homeGroupMax: number): { enemy: number; open: number } | null {
    const home = world.homes[nation];
    if (!home || world.owners[home] !== nation) return null;
    const group = [home];
    for (let i = 0; i < group.length; i++) {
        for (const n of world.adjacency[group[i]] ?? []) {
            if (world.owners[n] === nation && group.indexOf(n) < 0) group.push(n);
        }
    }
    if (group.length > homeGroupMax) return null;
    const outer = Array.from(new Set(group.flatMap((c) => world.adjacency[c] ?? []))).filter((c) => world.owners[c] !== nation);
    const enemy = outer.filter((c) => {
        const other = world.owners[c] ?? NO_OWNER;
        return other !== NO_OWNER && world.atWar(nation, other);
    }).length;
    return { enemy, open: outer.length - enemy };
}

/** 目標沒有主人、是自家城、或原城主已經在交戰中 → null（不用提醒） */
export function warPreview(world: SiegeWorld, attacker: string, targetCityId: string, homeGroupMax = HOME_GROUP_MAX): WarPreview | null {
    const enemyId = world.owners[targetCityId] ?? NO_OWNER;
    if (enemyId === NO_OWNER || enemyId === attacker || world.atWar(attacker, enemyId)) return null;
    const pair = (a: string, b: string): boolean => (a === attacker && b === enemyId) || (a === enemyId && b === attacker);
    const declared: SiegeWorld = {
        ...world,
        atWar: (a, b) => pair(a, b) || world.atWar(a, b),
        trades: (a, b) => !pair(a, b) && world.trades(a, b),
    };
    const won = afterCapture(world, targetCityId, attacker);

    const holders = Array.from(new Set(Object.values(world.owners))).filter((n) => n !== NO_OWNER && n !== attacker).sort();
    const enemies = holders.filter((n) => declared.atWar(attacker, n));
    const mine = Object.keys(world.owners).filter((c) => world.owners[c] === attacker);
    const touching = new Set(mine.flatMap((c) => world.adjacency[c] ?? []).map((c) => world.owners[c] ?? NO_OWNER));

    const nowFront = new Set(fronts(world, attacker));
    // 只排除「本來就是我的、已經符合被圍」；敵方原本被圍的城打下來仍被圍時要列出來
    const nowSieged = new Set(besiegedNow(world, homeGroupMax).filter((c) => world.owners[c] === attacker));
    const newlySieged = (w: SiegeWorld): string[] => besiegedNow(w, homeGroupMax).filter((c) => w.owners[c] === attacker && !nowSieged.has(c));

    const home = world.homes[attacker];
    const ifLose = newlySieged(declared);
    const ifWin = newlySieged(won);
    const alertOf = (): HomeAlert | null => {
        if (!home || nowSieged.has(home)) return null;
        const worst = (hit: (w: SiegeWorld, sieged: readonly string[]) => boolean, kind: HomeAlert['kind']): HomeAlert | null => {
            const lose = hit(declared, ifLose);
            const win = hit(won, ifWin);
            if (!lose && !win) return null;
            const sides = homeSides(lose ? declared : won, attacker, homeGroupMax)?.enemy ?? 0;
            return { kind, when: lose && win ? 'always' : lose ? 'loseOnly' : 'winOnly', sides };
        };
        const sieged = worst((_w, list) => list.indexOf(home) >= 0, 'besieged');
        if (sieged) return sieged;
        const before = homeSides(world, attacker, homeGroupMax);
        if (before && before.open <= 1) return null; // 本來就只剩一面，不是這一仗造成的
        return worst((w) => {
            const sides = homeSides(w, attacker, homeGroupMax);
            return !!sides && sides.enemy > 0 && sides.open <= 1;
        }, 'lastExit');
    };

    return {
        homeAlert: alertOf(),
        enemyId,
        enemies,
        bordering: enemies.filter((n) => touching.has(n)),
        newFronts: fronts(declared, attacker).filter((c) => !nowFront.has(c)),
        newFrontsIfWin: fronts(won, attacker).filter((c) => !nowFront.has(c)),
        besiegedIfLose: ifLose,
        besiegedIfWin: ifWin,
    };
}
