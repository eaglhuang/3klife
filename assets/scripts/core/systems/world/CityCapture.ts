/**
 * CityCapture.ts — 諸侯宣戰打玩家時的失城與奪回純邏輯（不依賴 cc，不接畫面）
 *
 * 規格：doc_spec_0020（治理模式他國AI系統）末節「諸侯宣戰打玩家與失城（12/09 使用者裁決）」。
 * - 首年不失城，只會騷擾（protectedYears）。
 * - 戰敗失一座城：挑最邊境（frontierDistance 最小）、守備最弱（defense 最低）的非主城。
 * - 失城武將不死：駐城武將撤回最近的玩家城（依使用者指示，不走俘虜流程）。
 * - 失去的城可再打回來：間隔 minSeasonsAfterLoss 季後才可判定，成功與否由強弱與季數決定。
 * 數值全部由呼叫端傳入 CityCaptureTuning（資料來源 city-capture-tuning.json）。
 * 本檔回傳新狀態，不修改傳入物件；宣戰觸發、戰鬥結果、畫面與文案播放留給呼叫端。
 */

/** 城池（呼叫端傳入的快照）。 */
export interface CityCaptureCity {
    cityId: string;
    /** 持有者：玩家為 tuning.playerId，其餘為諸侯國 id。 */
    ownerId: string;
    isCapital: boolean;
    /** 距最前線的距離，0 = 邊境。 */
    frontierDistance: number;
    /** 守備值（城防＋城內駐軍），越低越弱。 */
    defense: number;
    /** 地圖座標，用於撤回最近的城。 */
    x: number;
    y: number;
    garrisonGeneralIds: string[];
}

/** 失城紀錄，奪回後移除。 */
export interface LostCityRecord {
    cityId: string;
    lostSeason: number;
    holderNationId: string;
}

/** 存檔欄位（失城紀錄）。 */
export interface CityCaptureSave {
    version: 1;
    lost: LostCityRecord[];
}

export interface CityCaptureTuning {
    playerId: string;
    seasonsPerYear: number;
    protectedYears: number;
    recapture: {
        minSeasonsAfterLoss: number;
        baseChance: number;
        strengthSwingWeight: number;
        perSeasonHeldBonus: number;
        pMin: number;
        pMax: number;
    };
    textKeys: {
        harass: string;
        noTarget: string;
        lost: string;
        recaptured: string;
        recaptureFailed: string;
    };
}

export interface GarrisonRelocation {
    generalId: string;
    toCityId: string;
}

export type DefeatOutcome =
    | { kind: 'harass'; textKey: string }
    | { kind: 'no_target'; textKey: string }
    | {
          kind: 'lost';
          cityId: string;
          holderNationId: string;
          relocations: GarrisonRelocation[];
          textKey: string;
      };

export interface ResolveDefeatResult {
    outcome: DefeatOutcome;
    cities: CityCaptureCity[];
    save: CityCaptureSave;
}

export interface RecaptureRoll {
    won: boolean;
    chance: number;
}

/** 建立空存檔。 */
export function createDefaultCityCaptureSave(): CityCaptureSave {
    return { version: 1, lost: [] };
}

/** 季序 → 年（從 1 起算）。 */
export function yearOfSeason(season: number, tuning: CityCaptureTuning): number {
    return Math.floor((season - 1) / tuning.seasonsPerYear) + 1;
}

/** 首年（受保護年）內不失城。 */
export function isProtectedSeason(season: number, tuning: CityCaptureTuning): boolean {
    return yearOfSeason(season, tuning) <= tuning.protectedYears;
}

/**
 * 挑選要失去的城：玩家持有、非主城中，邊境優先（frontierDistance 小），
 * 同距離取守備最弱（defense 小），最後以 cityId 字典序定序，確保同輸入同結果。
 * 沒有可失城時回傳 null。
 */
export function selectCityToLose(cities: CityCaptureCity[], tuning: CityCaptureTuning): CityCaptureCity | null {
    const candidates = cities
        .filter((c) => c.ownerId === tuning.playerId && !c.isCapital)
        .slice()
        .sort((a, b) => {
            if (a.frontierDistance !== b.frontierDistance) return a.frontierDistance - b.frontierDistance;
            if (a.defense !== b.defense) return a.defense - b.defense;
            return a.cityId < b.cityId ? -1 : a.cityId > b.cityId ? 1 : 0;
        });
    return candidates[0] ?? null;
}

/** 在指定城池清單中找離 (x, y) 最近的城（同距離取 cityId 字典序較小者）。 */
export function findNearestCity(
    from: { x: number; y: number },
    cities: CityCaptureCity[],
): CityCaptureCity | null {
    let best: CityCaptureCity | null = null;
    let bestD = Infinity;
    for (const c of cities) {
        const d = Math.hypot(c.x - from.x, c.y - from.y);
        if (
            d < bestD ||
            (d === bestD && best !== null && c.cityId < best.cityId)
        ) {
            best = c;
            bestD = d;
        }
    }
    return best;
}

export interface ResolvePlayerDefeatInput {
    cities: CityCaptureCity[];
    save: CityCaptureSave;
    holderNationId: string;
    season: number;
    tuning: CityCaptureTuning;
}

/**
 * 玩家戰敗的結算。
 * - 首年：只回傳騷擾（harass），城池與武將不動。
 * - 無可失城（只剩主城）：回傳 no_target，不失城。
 * - 否則：挑城易主給諸侯，駐城武將撤回最近的剩餘玩家城（不死），並寫入失城紀錄。
 */
export function resolvePlayerDefeat(input: ResolvePlayerDefeatInput): ResolveDefeatResult {
    const { cities, save, holderNationId, season, tuning } = input;
    if (isProtectedSeason(season, tuning)) {
        return { outcome: { kind: 'harass', textKey: tuning.textKeys.harass }, cities, save };
    }

    const target = selectCityToLose(cities, tuning);
    if (target === null) {
        return { outcome: { kind: 'no_target', textKey: tuning.textKeys.noTarget }, cities, save };
    }

    const remainingPlayer = cities.filter((c) => c.ownerId === tuning.playerId && c.cityId !== target.cityId);
    const relocations: GarrisonRelocation[] = [];
    const nextCities = cities.map((c) => ({ ...c, garrisonGeneralIds: c.garrisonGeneralIds.slice() }));
    const lostIdx = nextCities.findIndex((c) => c.cityId === target.cityId);
    const lost = nextCities[lostIdx];
    lost.ownerId = holderNationId;
    const movedIds = lost.garrisonGeneralIds;
    lost.garrisonGeneralIds = [];

    // 撤回：每位駐將各自回到離失城最近的剩餘玩家城；無剩餘城時留在原地不動（主城不會被失，此分支理論上不發生）。
    const destination = findNearestCity(target, remainingPlayer);
    if (destination !== null) {
        const dest = nextCities.find((c) => c.cityId === destination.cityId);
        for (const generalId of movedIds) {
            if (dest) dest.garrisonGeneralIds.push(generalId);
            relocations.push({ generalId, toCityId: destination.cityId });
        }
    } else {
        // 無剩餘玩家城（主城不會被失，理論上不發生）：駐將保留在失城內，不刪、不死。
        lost.garrisonGeneralIds = movedIds;
    }

    const nextSave: CityCaptureSave = {
        version: 1,
        lost: [...save.lost, { cityId: target.cityId, lostSeason: season, holderNationId }],
    };
    return {
        outcome: {
            kind: 'lost',
            cityId: target.cityId,
            holderNationId,
            relocations,
            textKey: tuning.textKeys.lost,
        },
        cities: nextCities,
        save: nextSave,
    };
}

/** 某筆失城紀錄是否已可嘗試奪回（失城後至少過 minSeasonsAfterLoss 季）。 */
export function canAttemptRecapture(record: LostCityRecord, season: number, tuning: CityCaptureTuning): boolean {
    return season - record.lostSeason >= tuning.recapture.minSeasonsAfterLoss;
}

export interface RollRecaptureInput {
    /** 我方出征兵力強度（呼叫端以出征編制換算）。 */
    ourStrength: number;
    /** 守城方強度（城防＋駐軍）。 */
    holderStrength: number;
    /** 被佔據的季數。 */
    seasonsHeld: number;
    tuning: CityCaptureTuning;
    /** 注入亂數（0 ~ 1），便於測試與重播。 */
    rng: () => number;
}

/**
 * 奪回判定。
 * chance = baseChance + swing × (我方－守方)/(我方＋守方) + perSeasonHeldBonus × 被佔季數，夾在 pMin～pMax。
 * 守方占季數越久越容易被打回來（以 perSeasonHeldBonus 加成）。
 */
export function rollRecapture(input: RollRecaptureInput): RecaptureRoll {
    const { ourStrength, holderStrength, seasonsHeld, tuning, rng } = input;
    const r = tuning.recapture;
    const total = Math.max(1, ourStrength + holderStrength);
    const edge = (ourStrength - holderStrength) / total;
    const raw = r.baseChance + r.strengthSwingWeight * edge + r.perSeasonHeldBonus * seasonsHeld;
    const chance = Math.min(r.pMax, Math.max(r.pMin, raw));
    return { won: rng() < chance, chance };
}

export interface ApplyRecaptureInput {
    cities: CityCaptureCity[];
    save: CityCaptureSave;
    cityId: string;
}

/**
 * 奪回成功後套用：城池回到玩家手上、駐軍清空（武將已撤回他城，不自動回駐）、移除失城紀錄。
 * 找不到對應紀錄時原樣回傳。
 */
export interface ApplyRecaptureResult {
    recaptured: boolean;
    textKey: string;
    cities: CityCaptureCity[];
    save: CityCaptureSave;
}

export function applyRecaptureWin(input: ApplyRecaptureInput, tuning: CityCaptureTuning): ApplyRecaptureResult {
    const { cities, save, cityId } = input;
    const hasRecord = save.lost.some((r) => r.cityId === cityId);
    if (!hasRecord) {
        return { recaptured: false, textKey: tuning.textKeys.recaptureFailed, cities, save };
    }
    const nextCities = cities.map((c) =>
        c.cityId === cityId
            ? { ...c, ownerId: tuning.playerId, garrisonGeneralIds: [] }
            : { ...c, garrisonGeneralIds: c.garrisonGeneralIds.slice() },
    );
    return {
        recaptured: true,
        textKey: tuning.textKeys.recaptured,
        cities: nextCities,
        save: { version: 1, lost: save.lost.filter((r) => r.cityId !== cityId) },
    };
}
