/**
 * 舊地新戰：第 4 年冬起六關全破後，每季從六關輪一關，換敵將、兵種、天氣當新的一仗。
 * 純函式。關卡 id `rematch~<季數>~<原關id>~<敵將id>` 本身就決定全部變化，重試、接續讀到的都一樣。
 * 打過＝現有通關紀錄裡有這個 id，不加存檔欄位。
 */

export interface RematchStageConfig {
    stageId: string;
    weathers: string[];
    enemies: { generalId: string; era: string }[];
}

export interface RematchConfig {
    stages: RematchStageConfig[];
    /** 勝率調整：指定某一季（totalSeasons）的敵將、天氣、兵種；沒寫的照輪替 */
    overrides?: Record<string, { enemy?: string; weather?: string; troops?: string[] }>;
}

/** 主翻譯檔還沒併入時用的繁中關名 */
export const REMATCH_PENDING_TEXT: Readonly<Record<string, string>> = {
    'stage.rematch.name': '舊地新戰・{0}',
};

const PREFIX = 'rematch~';

type Deploy = { type: string; lane: number };

/** 兵種輪替：槽位與人數照原關，只換兵種 */
const TROOP_SETS: readonly (readonly string[])[] = [
    ['cavalry', 'infantry', 'archer'],
    ['pikeman', 'shield', 'archer'],
    ['shield', 'cavalry', 'infantry'],
    ['archer', 'pikeman', 'cavalry'],
    ['infantry', 'archer', 'shield'],
];

export interface RematchBase {
    id: string;
    name: string;
    nameKey?: string;
    chainId?: string;
    order?: number;
    enemyGeneralId: string;
    enemyInitialDeployment?: readonly Deploy[];
    weather?: unknown;
    weatherSchedule?: unknown;
    captiveGeneralIds?: readonly string[];
}

export function parseRematchId(id: string): { season: number; baseId: string; enemyGeneralId: string } | null {
    if (!id.startsWith(PREFIX)) return null;
    const [season, baseId, enemyGeneralId] = id.slice(PREFIX.length).split('~');
    const n = Number(season);
    return Number.isInteger(n) && n >= 0 && baseId && enemyGeneralId ? { season: n, baseId, enemyGeneralId } : null;
}

/** 非 rematch id 原樣回傳 */
export function rematchBaseId(id: string): string {
    return parseRematchId(id)?.baseId ?? id;
}

/** 用 id 從原關套出這一仗；不是 rematch id 或原關不存在回 null */
export function buildRematchEncounter<T extends RematchBase>(id: string, encounters: readonly T[], config: RematchConfig, name?: string): T | null {
    const parsed = parseRematchId(id);
    if (!parsed) return null;
    const base = encounters.find((e) => e.id === parsed.baseId);
    const stage = config.stages.find((s) => s.stageId === parsed.baseId);
    if (!base || !stage) return null;
    const override = config.overrides?.[parsed.season];
    const troops = override?.troops ?? TROOP_SETS[parsed.season % TROOP_SETS.length];
    const out: T = {
        ...base,
        id,
        name: name ?? REMATCH_PENDING_TEXT['stage.rematch.name'].replace('{0}', base.name),
        enemyGeneralId: parsed.enemyGeneralId,
        enemyInitialDeployment: (base.enemyInitialDeployment ?? []).map((d, i) => ({ ...d, type: troops[i % troops.length] })),
        weather: override?.weather ?? stage.weathers[Math.floor(parsed.season / 6) % stage.weathers.length],
    };
    // 不進連環破、不抓原關的俘虜、不沿用原關的語系關名與逐回合天氣
    delete out.chainId;
    delete out.order;
    delete out.nameKey;
    delete out.weatherSchedule;
    delete out.captiveGeneralIds;
    return out;
}

/**
 * 這一季的舊地新戰 id；不該出現回 null。
 * 條件：第 4 年冬（含）以後、六關全破、本季還沒打贏、敵將池有人可上。
 */
export function rematchIdFor(input: {
    config: RematchConfig;
    year: number;
    season: number;
    totalSeasons: number;
    cleared: ReadonlySet<string>;
    /** 已入冊（含已死）與在押的武將 id */
    unavailable: ReadonlySet<string>;
}): string | null {
    const { config, year, season, totalSeasons, cleared, unavailable } = input;
    if (year < 4 || (year === 4 && season < 4)) return null;
    if (!config.stages.length || !config.stages.every((s) => cleared.has(s.stageId))) return null;
    const won = `${PREFIX}${totalSeasons}~`;
    for (const id of cleared) if (id.startsWith(won)) return null;
    const stage = config.stages[totalSeasons % config.stages.length];
    const pool = stage.enemies.filter((e) => !unavailable.has(e.generalId));
    // 指定的敵將已入冊或在押時，退回輪替
    const fixed = config.overrides?.[totalSeasons]?.enemy;
    const enemy = fixed && !unavailable.has(fixed) ? fixed
        : pool[Math.floor(totalSeasons / config.stages.length) % pool.length]?.generalId;
    return enemy ? `${won}${stage.stageId}~${enemy}` : null;
}
