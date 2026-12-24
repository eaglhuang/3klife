/**
 * LifeDailyActs — 生活圈日常動作排程（純邏輯，不依賴 cc）
 *
 * 動作：吃東西、買東西提著走、下棋（兩人）、練武、結伴同行（兩人）、看到熟人招手。
 * 本檔只決定「誰在做什麼、站哪、拿什麼圖示、做多久」；不畫、不走路、不寫台詞。
 *
 * 用法（呼叫端每次 tick 呼叫一次，建議每 1～2 秒）：
 *   const next = planDailyActs({ people, prev, now, slot, affinity, rng, spots });
 *   // 之後以 dailyActOf(next, id, now) 取得每人目前動作。
 *
 * 規則：
 *  - 時間（now，秒）與亂數（rng）由呼叫端注入；同樣輸入得到同樣輸出。
 *  - 任何動作最長 DAILY_ACT_MAX_SECONDS（15 秒）。到 endsAt 就不再出現在結果裡，圖示隨之清除。
 *  - 站立間距由呼叫端守；本模組只從呼叫端給的站位表（spots）挑點，沒給就 target 為 null。
 *  - 圖示只用專案現有資源路徑（無圖的動作為 null，見 DAILY_ACT_ICONS）。
 */
import type { LifeSlot } from '../../core/life/types';
import type { CityEmote } from './LifeCityQHeadModel';

export type DailyActKind = 'eat' | 'buy' | 'chess' | 'drill' | 'escort' | 'greet';

/** 任何動作的上限秒數。 */
export const DAILY_ACT_MAX_SECONDS = 15;

/** 每個空閒的人，每次 tick 開始一個動作的機率（候選成立時）。 */
export const DAILY_ACT_START_CHANCE = 0.45;

/** 持物圖示（cc.resources 路徑，不含 assets/resources 前綴與副檔名）。null＝缺圖，回報用。 */
export const DAILY_ACT_ICONS: Record<DailyActKind, string | null> = {
    eat: 'life/skill-art/noodles',
    buy: 'life/skill-art/trading',
    chess: 'life/skill-art/chess_art',
    drill: 'life/skill-art/sword_dance',
    escort: null, // 缺圖：結伴同行無持物圖
    greet: null, // 缺圖：招手無圖示
};

/** 找事做時頭上的念頭小圖（沿用城市地圖表情，Graphics 畫）。greet 已有招手的 music 表情，不重複。 */
export const DAILY_ACT_THOUGHTS: Record<DailyActKind, CityEmote | null> = {
    eat: 'hungry',
    buy: 'coin',
    chess: 'question', // 缺專用圖：棋盤念頭
    drill: 'exclaim', // 缺專用圖：刀劍念頭
    escort: 'heart', // 缺專用圖：同行念頭
    greet: null,
};

/** 各動作持續秒數區間（含頭尾），實際值會再被 DAILY_ACT_MAX_SECONDS 夾住。 */
export const DAILY_ACT_DURATION: Record<DailyActKind, [number, number]> = {
    eat: [8, 12],
    buy: [6, 10],
    chess: [12, 15],
    drill: [8, 12],
    escort: [10, 14],
    greet: [2, 3],
};

/** 兩人動作的好感門檻（0～100）。下棋不看好感，只要有另一個空閒的人。 */
export const DAILY_ACT_MIN_AFFINITY: Record<DailyActKind, number> = {
    eat: 0,
    buy: 0,
    chess: 0,
    drill: 0,
    escort: 40,
    greet: 70,
};

export interface DailyActSpot {
    x: number;
    y: number;
}

/** 呼叫端給的站位表（已由呼叫端保證間距）。缺的動作 target 為 null。 */
export type DailyActSpotTable = Partial<Record<DailyActKind, DailyActSpot[]>>;

export interface DailyActPerson {
    id: string;
}

/** 好感 0～100；呼叫端自行查表。 */
export type DailyActAffinityFn = (a: string, b: string) => number;

export interface DailyActAssignment {
    personId: string;
    act: DailyActKind;
    /** 兩人動作的另一方；單人動作為 null。greet 的 partnerId 是被招手的熟人（對方不被指派動作）。 */
    partnerId: string | null;
    startedAt: number;
    endsAt: number;
    durationSec: number;
    target: DailyActSpot | null;
    /** 只有下棋、結伴同行有；對方站在相鄰的下一格。 */
    partnerTarget: DailyActSpot | null;
    holdIcon: string | null;
}

export interface DailyActInput {
    people: DailyActPerson[];
    /** 上一次 planDailyActs 的結果（呼叫端保存）。 */
    prev: DailyActAssignment[];
    /** 目前時間（秒，單調遞增）。 */
    now: number;
    slot: LifeSlot;
    affinity: DailyActAffinityFn;
    /** [0,1) 亂數。 */
    rng: () => number;
    spots?: DailyActSpotTable;
}

/** 各時段的動作權重（slot 1～7 對應 LifeClock 的時段）。 */
function actWeight(kind: DailyActKind, slot: LifeSlot): number {
    switch (kind) {
        case 'eat':
            return slot === 2 || slot === 3 || slot === 5 || slot === 6 ? 3 : 1;
        case 'buy':
            return slot === 2 || slot === 3 || slot === 4 ? 3 : 1;
        case 'chess':
            return slot === 5 || slot === 6 || slot === 7 ? 2 : 1;
        case 'drill':
            return slot === 1 || slot === 2 ? 2 : 1;
        case 'escort':
            return slot === 6 || slot === 7 ? 2 : 1;
        case 'greet':
            return 1;
    }
}

const ALL_KINDS: DailyActKind[] = ['eat', 'buy', 'chess', 'drill', 'escort', 'greet'];
const PAIR_KINDS: DailyActKind[] = ['chess', 'escort', 'greet'];

function isPairKind(kind: DailyActKind): boolean {
    return PAIR_KINDS.indexOf(kind) >= 0;
}

/** 兩人都會動（站位要分開）的動作。greet 只有招手的人動。 */
function isBothMovingKind(kind: DailyActKind): boolean {
    return kind === 'chess' || kind === 'escort';
}

/** 把一筆動作的結束時間夾在上限內。 */
function clampEnd(startedAt: number, endsAt: number): number {
    return Math.min(endsAt, startedAt + DAILY_ACT_MAX_SECONDS);
}

/** 取得目前仍在進行中的動作（找不到或已過期回 null）。 */
export function dailyActOf(list: DailyActAssignment[], personId: string, now: number): DailyActAssignment | null {
    for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.personId === personId && now >= a.startedAt && now < a.endsAt) return a;
    }
    return null;
}

/** 目前持物圖示（沒有則 null）。 */
export function dailyActHoldIcon(list: DailyActAssignment[], personId: string, now: number): string | null {
    const a = dailyActOf(list, personId, now);
    return a ? a.holdIcon : null;
}

/** 剩餘秒數（0 起算，不會超過 15）。 */
export function dailyActRemainSec(a: DailyActAssignment, now: number): number {
    return Math.max(0, Math.min(DAILY_ACT_MAX_SECONDS, a.endsAt - now));
}

function pickWeighted(kinds: DailyActKind[], slot: LifeSlot, r: number): DailyActKind {
    let sum = 0;
    for (let i = 0; i < kinds.length; i++) sum += actWeight(kinds[i], slot);
    let acc = r * sum;
    for (let i = 0; i < kinds.length; i++) {
        acc -= actWeight(kinds[i], slot);
        if (acc < 0) return kinds[i];
    }
    return kinds[kinds.length - 1];
}

function durationFor(kind: DailyActKind, rng: () => number): number {
    const range = DAILY_ACT_DURATION[kind];
    const span = range[1] - range[0];
    const d = range[0] + Math.floor(rng() * (span + 1));
    return Math.min(d, DAILY_ACT_MAX_SECONDS);
}

function spotFor(table: DailyActSpotTable | undefined, kind: DailyActKind, rng: () => number): { idx: number; list: DailyActSpot[] } | null {
    if (!table) return null;
    const list = table[kind];
    if (!list || list.length === 0) return null;
    return { idx: Math.floor(rng() * list.length) % list.length, list };
}

/**
 * 推進一次排程：保留仍在進行中的動作，為空閒的人依時段權重排新動作。
 * 回傳的陣列只含「現在仍進行中」的動作。
 */
export function planDailyActs(input: DailyActInput): DailyActAssignment[] {
    const now = input.now;
    const known: Record<string, boolean> = {};
    for (let i = 0; i < input.people.length; i++) known[input.people[i].id] = true;

    const busy: Record<string, boolean> = {};
    const out: DailyActAssignment[] = [];
    for (let i = 0; i < input.prev.length; i++) {
        const a = input.prev[i];
        if (!known[a.personId]) continue;
        const endsAt = clampEnd(a.startedAt, a.endsAt);
        if (now >= endsAt) continue;
        const kept: DailyActAssignment = { ...a, endsAt, durationSec: endsAt - a.startedAt };
        out.push(kept);
        busy[a.personId] = true;
        if (kept.partnerId !== null && isBothMovingKind(kept.act)) busy[kept.partnerId] = true;
    }

    // 空閒的人，打亂順序（Fisher-Yates，用注入的亂數）
    const order: DailyActPerson[] = input.people.slice();
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(input.rng() * (i + 1)) % (i + 1);
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
    }

    for (let i = 0; i < order.length; i++) {
        const p = order[i];
        if (busy[p.id]) continue;
        if (input.rng() >= DAILY_ACT_START_CHANCE) continue;

        // 找出每種動作的可行性與夥伴候選
        const partnersOf: Record<string, string[]> = {};
        const eligible: DailyActKind[] = [];
        for (let k = 0; k < ALL_KINDS.length; k++) {
            const kind = ALL_KINDS[k];
            if (!isPairKind(kind)) {
                eligible.push(kind);
                continue;
            }
            const cand: string[] = [];
            for (let q = 0; q < input.people.length; q++) {
                const other = input.people[q].id;
                if (other === p.id || busy[other]) continue;
                if (input.affinity(p.id, other) >= DAILY_ACT_MIN_AFFINITY[kind]) cand.push(other);
            }
            if (cand.length > 0) {
                partnersOf[kind] = cand;
                eligible.push(kind);
            }
        }

        const kind = pickWeighted(eligible, input.slot, input.rng());
        const startedAt = now;
        const durationSec = durationFor(kind, input.rng);
        const endsAt = startedAt + durationSec;

        let partnerId: string | null = null;
        if (isPairKind(kind)) {
            const cand = partnersOf[kind];
            if (kind === 'greet') {
                // 招手找好感最高的熟人
                let best = cand[0];
                for (let c = 1; c < cand.length; c++) {
                    if (input.affinity(p.id, cand[c]) > input.affinity(p.id, best)) best = cand[c];
                }
                partnerId = best;
            } else {
                partnerId = cand[Math.floor(input.rng() * cand.length) % cand.length];
            }
        }

        const pick = spotFor(input.spots, kind, input.rng);
        const target = pick ? pick.list[pick.idx] : null;
        const partnerTarget = pick && partnerId !== null && isBothMovingKind(kind) && pick.list.length > 1
            ? pick.list[(pick.idx + 1) % pick.list.length]
            : null;

        out.push({
            personId: p.id,
            act: kind,
            partnerId,
            startedAt,
            endsAt: clampEnd(startedAt, endsAt),
            durationSec: clampEnd(startedAt, endsAt) - startedAt,
            target,
            partnerTarget,
            holdIcon: DAILY_ACT_ICONS[kind],
        });
        busy[p.id] = true;
        if (partnerId !== null && isBothMovingKind(kind)) busy[partnerId] = true;

        // 雙人動作：兩人都會動者，對方也要一條動作紀錄（同一時段、同圖示）
        if (partnerId !== null && isBothMovingKind(kind)) {
            out.push({
                personId: partnerId,
                act: kind,
                partnerId: p.id,
                startedAt,
                endsAt: clampEnd(startedAt, endsAt),
                durationSec: clampEnd(startedAt, endsAt) - startedAt,
                target: partnerTarget,
                partnerTarget: target,
                holdIcon: DAILY_ACT_ICONS[kind],
            });
        }
    }

    return out;
}
