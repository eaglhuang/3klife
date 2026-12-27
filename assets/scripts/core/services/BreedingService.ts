// @spec-source → 結緣系統（配種）.md (doc_spec_0028) §E #2 #3 #9 #10
/**
 * BreedingService — 結緣與名冊 / 血統圖的接線（純邏輯，不依賴 cc）
 *
 * 職責：
 *   - 從 RosterStore 取父母、呼叫 BreedingSystem.breed()
 *   - 寫回父母的精力 / 待產狀態，子嗣以 0 歲加入名冊
 *   - 把子嗣登記進 BloodlineGraph，讓下一代能查到 14 人祖譜
 *   - 讀檔後用 syncGraphFromRoster() 把名冊裡已出生的子嗣補回血統圖
 *
 * Unity 對照：像一個掛在 GameManager 底下的 BreedingService，
 * 依賴注入 IRosterRepository 與 BloodlineGraph，UI 只呼叫 Breed(fatherId, motherId)。
 */
import type { GeneralConfig } from '../models/GeneralUnit';
import type { RosterStore } from '../managers/GameSession';
import { BloodlineGraph, PEDIGREE_SLOTS } from './BloodlineGraph';
import { diversityOfPair } from '../systems/DiversityFactor';
import { buildLineageAcademyPoolInput } from '../systems/LineageAcademyBridge';
import { hiddenGoldsOf, type HiddenLineageReport, type PedigreeProbeReport } from '../systems/PedigreeProbe';
import { normalizeRosterRoles } from '../systems/RosterRoleLoad';
import {
    AffinityResolver,
    advanceBreedingSeason,
    breed,
    BreedingEligibility,
    BreedingGeneral,
    BreedingMode,
    BreedingResult,
    checkBreedingEligibility,
    EpBreakdown,
    FactorPoolEntry,
    previewAtavismSeeds,
    previewBreedingEp,
    expectedFactorPool,
    FATHER_VIGOR_COST,
    MOTHER_VIGOR_COST,
    toPersonRecord,
    kinPurificationTargets,
} from '../systems/BreedingSystem';
import type { KinPurificationTarget } from '../systems/KinPurification';
import type { FactorColor, FactorDictionary } from '../systems/FactorInheritance';
import { compactFamilyOf } from '../systems/FamilyCompact';
import { familyPairKey, PLAYER_FAMILY_UID, type FamilyPairRecord, type FamilySynergyLedger } from '../systems/FamilySynergy';
import { computeEarlyEnthusiasmMultiplier } from '../mind/MindMarriage';
import type { MindMood } from '../mind/MindTypes';
import { failedConceptionVitalityRefund } from '../systems/BreedingAuxItems';
import { femaleSourceConceptionMod, type FemaleSource } from '../systems/FemaleSource';
import { affinityResolverOf, conceptionModBetween, type HistoricalPairTable } from '../systems/HistoricalPairs';
import { generateVirtualAncestry, toRegistryEntries } from '../systems/VirtualAncestorGenerator';
import type { RandomSource } from '../systems/GeneralAging';
import { FIRST_YEAR_ENTRUSTED_CHILD } from '../systems/FirstYearFlow';
import { relationEventsForBreeding, RelationEventLedger } from '../systems/RelationEvents';
import { applyChildBirthBenefit, clanPrestigeBenefitOf, ensurePurpleFactor } from '../systems/MvpLoopController';
import type { ClanTradition } from '../systems/ClanTradition';

/** 雙親各上溯 3 代，合計 28 祖位 */
const PROBE_ANCESTOR_GENERATIONS = 3;
const COUSIN_MIN_DISTANCE = 2;

export interface BreedingServiceOptions {
    /** 當家是否成年（GameSession.isAdultHousehold）；回 false 時不能結緣生子 */
    isAdultHousehold?: () => boolean;
    random?: RandomSource;
    dictionary?: FactorDictionary;
    /** 執行期才載入的因子字典（優先於 dictionary） */
    getDictionary?: () => FactorDictionary | undefined;
    enabledColors?: readonly FactorColor[];
    maxFactors?: number;
    isHistoricalPair?: AffinityResolver;
    /** 史實相性配對表（KIN-04）：未指定 isHistoricalPair 時由表推得契合，並提供宿敵受孕率倍率 */
    historicalPairs?: HistoricalPairTable;
    /** 關係事件帳本（PROG-2-1412）：session 持有並存檔；未指定時用獨立的記憶體帳本 */
    relationLedger?: RelationEventLedger;
    /** 惰性版本：建立服務時表尚未載入（ServiceLoader），每次配種 / 預覽時再取；優先於 historicalPairs */
    getHistoricalPairs?: () => HistoricalPairTable | undefined;
    /** 目前的 totalSeasonsElapsed，寫進子嗣的 birthSeason */
    currentSeason?: () => number;
    /** 季節受孕率倍率（TIME-08，冬季 +10%）；不傳視為 1 */
    seasonConceptionMod?: () => number;
    /** 道具受孕率倍率（安胎藥 ×1.5，ITM-04b）；不傳或回傳非正數視為 1 */
    itemConceptionMod?: () => number;
    /** 祠堂聲望等級 1~5（doc_spec_0310 §3，PROG-2-1913）；子嗣出生時套用該階福祉。不傳視為 Lv.1 無加成 */
    clanPrestigeTier?: () => number;
    /** 結緣實際執行（非 blocked）後呼叫，用於清除一次性的道具效果（安胎藥 armed，PROG-2-1038） */
    onBreedPerformed?: () => void;
    /** 子嗣 id 產生器；預設 child-{父}-{母}-{序號} */
    childIdFactory?: (father: GeneralConfig, mother: GeneralConfig, existingIds: Set<string>) => string;
    /** 依武將 uid 取母體來源（FEM-02 受孕率倍率）；沒有來源回傳 null */
    getFemaleSource?: (uid: string) => FemaleSource | null;
    /** 世交滑動窗帳本（PROG-2-9168）：供預覽與結緣計算世交契合加成 */
    getFamilySynergy?: () => FamilySynergyLedger | undefined;
    /** 雙親心智心情（PROG-2-9165）：帶動子嗣開蒙初期幹勁 */
    getParentMood?: (generalId: string) => MindMood;
    /** 結緣成親後通知心智系統寫入雙親記憶（PROG-2-9165） */
    onMarriageConceived?: (ctx: { fatherId: string; motherId: string; childId: string; compatibilityK: number; isHistoricalPair: boolean }) => void;
    /** Tier 2 以上郡望家風（PROG-2-9193 宗脈常駐保底 1★ 因子） */
    getClanTradition?: () => ClanTradition | null;
}

export class BreedingError extends Error {}

function defaultChildId(father: GeneralConfig, mother: GeneralConfig, existingIds: Set<string>): string {
    let n = 1;
    let id = `child-${father.id}-${mother.id}-${n}`;
    while (existingIds.has(id)) {
        n++;
        id = `child-${father.id}-${mother.id}-${n}`;
    }
    return id;
}

export class BreedingService {
    constructor(
        private readonly _roster: RosterStore,
        private readonly _graph: BloodlineGraph,
        private readonly _options: BreedingServiceOptions = {},
    ) {
        this._relationEvents = _options.relationLedger ?? new RelationEventLedger();
    }

    /** 關係事件一次性紀錄（KIN-08）：由 session 持有並存檔，未注入時退回獨立的記憶體帳本 */
    private readonly _relationEvents: RelationEventLedger;

    /**
     * 初代名將（名冊沒有父母、血統圖也沒有祖先）補齊 14 位虛擬祖先（BLT-02）。
     * 生成結果以武將 id 為種子，讀檔後重建也一致；回傳這次補了幾位武將。
     */
    ensureFounderAncestry(ids?: readonly string[]): number {
        const wanted = ids ? new Set(ids) : null;
        let added = 0;
        for (const general of this._roster.getAll() as BreedingGeneral[]) {
            if (wanted && !wanted.has(general.id)) continue;
            if (general.fatherId || general.motherId) continue;
            if (general.id === FIRST_YEAR_ENTRUSTED_CHILD.id) continue; // 身世只寫祖茂，不補虛擬父祖
            const parents = this._graph.getParents(general.id);
            if (parents.father || parents.mother) continue;
            const ancestry = generateVirtualAncestry(general, {
                dictionary: this._options.getDictionary?.() ?? this._options.dictionary,
                coreFactorIds: this._graph.getPerson(general.id)?.gene_refs,
            });
            const { persons, links } = toRegistryEntries(ancestry, general.faction);
            if (!this._graph.hasPerson(general.id)) this._graph.upsertPerson(toPersonRecord(general));
            if (this._graph.registerFounderAncestry(general.id, persons, links)) added++;
        }
        return added;
    }

    /** 把名冊中帶有父母資訊、但血統圖還沒有的武將登記回去（讀檔後呼叫）；初代名將順便補虛擬祖先 */
    syncGraphFromRoster(): number {
        this.ensureFounderAncestry();
        let added = 0;
        for (const general of this._roster.getAll() as BreedingGeneral[]) {
            if (!general.fatherId && !general.motherId) continue;
            const parents = this._graph.getParents(general.id);
            if (parents.father || parents.mother) continue;
            this._graph.registerChild(toPersonRecord(general), general.fatherId ?? '', general.motherId ?? '');
            added++;
        }
        return added;
    }

    /** 某人的 14 席祖位，順序同 PEDIGREE_SLOTS；沒有資料的席位是 null */
    ancestorSeats(generalId: string): Array<{ name: string; ep: number } | null> {
        const pedigree = this._graph.getPedigree(generalId);
        return PEDIGREE_SLOTS.map((slot) => {
            const uid = pedigree[slot];
            const person = uid ? this._graph.getPerson(uid) : null;
            if (!person) return null;
            // 登記血統時的 EP 只是出生值；還在名冊的人用目前的 EP
            const current = this._roster.getAll().find((general) => general.id === uid)?.ep;
            return { name: person.name, ep: current ?? person.ep_base };
        });
    }

    /** 表親才有名字：兄妹（距離 1）與直系沒有可標的共祖，回 null */
    cousinAncestorName(fatherId: string, motherId: string): string | null {
        const distance = this._graph.commonAncestorDistance(fatherId, motherId, PROBE_ANCESTOR_GENERATIONS);
        if (distance === null || distance < COUSIN_MIN_DISTANCE) return null;
        const isAncestorOf = (uid: string, descendant: string) => {
            const pedigree = this._graph.getPedigree(descendant);
            return PEDIGREE_SLOTS.some((slot) => pedigree[slot] === uid);
        };
        if (isAncestorOf(fatherId, motherId) || isAncestorOf(motherId, fatherId)) return null;
        const uid = this._graph.commonAncestors(fatherId, motherId, PROBE_ANCESTOR_GENERATIONS)[0];
        return uid ? this._graph.getPerson(uid)?.name ?? '佚名' : null;
    }

    /** 某人的 14 席中，哪幾席也出現在對方的 14 席裡；順序同 ancestorSeats */
    commonAncestorSeats(generalId: string, otherId: string): boolean[] {
        const mine = this._graph.getPedigree(generalId);
        const other = this._graph.getPedigree(otherId);
        const otherUids = new Set(PEDIGREE_SLOTS.map((slot) => other[slot]).filter((uid) => !!uid));
        return PEDIGREE_SLOTS.map((slot) => {
            const uid = mine[slot];
            return !!uid && otherUids.has(uid);
        });
    }

    diversityOf(fatherId: string, motherId: string): number {
        return diversityOfPair(fatherId, motherId, this._graph);
    }

    /** 譜牒密考的內容；可純化因子不受玩家發現等級過濾（PROG-2-1832） */
    pedigreeProbe(fatherId: string, motherId: string): PedigreeProbeReport {
        const { father, mother } = this._findPair(fatherId, motherId);
        const ancestorNames = this._graph.commonAncestors(fatherId, motherId, PROBE_ANCESTOR_GENERATIONS)
            .map((uid) => this._graph.getPerson(uid)?.name ?? '佚名');
        return {
            diversity: this.diversityOf(fatherId, motherId),
            ancestorNames,
            targets: this.kinPurificationTargets(fatherId, motherId),
            fatherFatigue: father.bloodFatigue ?? 0,
            motherFatigue: mother.bloodFatigue ?? 0,
        };
    }

    /** 隱藏血脈的內容（PROG-2-1833）；金因子依玩家發現等級判斷是否還藏著 */
    hiddenLineage(fatherId: string, motherId: string, playerLevel: number): HiddenLineageReport {
        const { father, mother } = this._findPair(fatherId, motherId);
        return {
            fatherGolds: hiddenGoldsOf(father.genes, playerLevel),
            motherGolds: hiddenGoldsOf(mother.genes, playerLevel),
            childSeeds: previewAtavismSeeds({ father, mother, pedigree: this._graph, rosterLookup: this._rosterLookup() }),
        };
    }

    checkEligibility(fatherId: string, motherId: string): BreedingEligibility {
        const { father, mother } = this._findPair(fatherId, motherId);
        const eligibility = checkBreedingEligibility(father, mother, this._graph);
        if (this._options.isAdultHousehold?.() !== false) return eligibility;
        return { ...eligibility, ok: false, reasons: ['household-underage', ...eligibility.reasons] };
    }

    /** 結緣介面的 EP 預估（不改資料、不擲骰） */
    /** 結緣預覽：這對夫妻可外戚純化的因子（PROG-2-1819） */
    kinPurificationTargets(fatherId: string, motherId: string): KinPurificationTarget[] {
        const { father, mother } = this._findPair(fatherId, motherId);
        return kinPurificationTargets(father, mother, this._graph, this._rosterLookup(), this._options.getDictionary?.() ?? this._options.dictionary);
    }

    previewEp(fatherId: string, motherId: string): EpBreakdown {
        const { father, mother } = this._findPair(fatherId, motherId);
        return previewBreedingEp({
            father,
            mother,
            pedigree: this._graph,
            isHistoricalPair: this._historicalResolver(),
            rosterLookup: this._rosterLookup(),
            pairRecord: this._pairRecordFor(father, mother),
        }).ep;
    }

    /** 名士預言用：子嗣可能繼承的因子池與機率（不改資料、不擲骰） */
    previewFactorPool(fatherId: string, motherId: string): FactorPoolEntry[] {
        const { father, mother } = this._findPair(fatherId, motherId);
        return expectedFactorPool({
            father,
            mother,
            pedigree: this._graph,
            dictionary: this._options.getDictionary?.() ?? this._options.dictionary,
            enabledColors: this._options.enabledColors,
            rosterLookup: this._rosterLookup(),
        });
    }

    /** 真實祖先姓名（出生提示用）：虛擬祖先與查不到的都回傳 null */
    ancestorName(uid: string): string | null {
        const person = this._graph.getPerson(uid);
        if (person?.is_virtual) return null;
        return person?.name ?? this._roster.getAll().find((g) => g.id === uid)?.name ?? null;
    }

    /** 執行結緣；精力無論成敗都會扣，受孕成功時子嗣加入名冊 */
    breed(fatherId: string, motherId: string, mode?: BreedingMode, lockedFactorId?: string, heritageFactorId?: string): BreedingResult {
        const roster = this._roster.getAll() as BreedingGeneral[];
        const { father, mother } = this._findPair(fatherId, motherId, roster);
        const ids = new Set(roster.map((g) => g.id));
        const historicalPairs = this._pairs();
        const childId = (this._options.childIdFactory ?? defaultChildId)(father, mother, ids);
        // 要在 onBreedPerformed 清掉道具標記之前讀
        const itemConceptionMod = this._options.itemConceptionMod?.();

        // 當家未成年：不擲骰、不扣精力、不清道具
        if (this._options.isAdultHousehold?.() === false) {
            return { outcome: 'blocked', reasons: ['household-underage'], conceptionRate: 0, breedingMode: mode ?? 'Standard', father, mother };
        }

        const result = breed({
            father,
            mother,
            mode,
            lockedFactorId,
            heritageFactorId,
            pedigree: this._graph,
            random: this._options.random ?? Math.random,
            childId,
            birthSeason: this._options.currentSeason?.(),
            dictionary: this._options.getDictionary?.() ?? this._options.dictionary,
            enabledColors: this._options.enabledColors,
            maxFactors: this._options.maxFactors,
            // 學府結業因子（3 星以上藍／紅）進道場傳承池；舊存檔父母沒有該欄位時為空輸入，行為不變
            academyInput: buildLineageAcademyPoolInput([father, mother]),
            isHistoricalPair: this._historicalResolver(),
            rosterLookup: this._rosterLookup(roster),
            roster,
            clanTradition: this._options.getClanTradition?.() ?? null,
            pairRecord: this._pairRecordFor(father, mother),
            motherConceptionMod: femaleSourceConceptionMod(this._options.getFemaleSource?.(mother.id) ?? null),
            historicalConceptionMod: historicalPairs ? conceptionModBetween(historicalPairs, father.id, mother.id) : undefined,
            seasonConceptionMod: this._options.seasonConceptionMod?.(),
            itemConceptionMod,
        });
        if (result.outcome === 'blocked') return result;
        this._options.onBreedPerformed?.();
        if (result.outcome === 'failed' && (itemConceptionMod ?? 1) > 1) {
            const refund = {
                father: failedConceptionVitalityRefund(FATHER_VIGOR_COST),
                mother: failedConceptionVitalityRefund(MOTHER_VIGOR_COST),
            };
            result.vitalityRefund = refund;
            result.father = { ...result.father, vitality: (result.father.vitality ?? 0) + refund.father };
            result.mother = { ...result.mother, vitality: (result.mother.vitality ?? 0) + refund.mother };
        }
        result.relationEvents = relationEventsForBreeding(
            this._pairs(),
            this._relationEvents,
            `season-${this._options.currentSeason?.() ?? 0}`,
            father.id,
            mother.id,
        );

        const next = roster.map((g) => (g.id === father.id ? result.father : g.id === mother.id ? result.mother : g));
        if (result.child) {
            const tier = this._options.clanPrestigeTier?.() ?? 1;
            if (tier > 1) result.child = applyChildBirthBenefit(result.child, tier) as typeof result.child;
            if (clanPrestigeBenefitOf(tier).guaranteedPurpleFactor) {
                const dictionary = this._options.getDictionary?.() ?? this._options.dictionary;
                result.child = ensurePurpleFactor(result.child, dictionary, this._options.random ?? Math.random) as typeof result.child;
            }
            if (this._options.getParentMood) {
                const mult = computeEarlyEnthusiasmMultiplier(
                    this._options.getParentMood(father.id),
                    this._options.getParentMood(mother.id),
                );
                if (mult > 1) {
                    (result.child as BreedingGeneral & { earlyEnthusiasmMultiplier?: number }).earlyEnthusiasmMultiplier = mult;
                }
            }
            this._options.onMarriageConceived?.({
                fatherId: father.id,
                motherId: mother.id,
                childId: result.child.id,
                compatibilityK: result.ep?.affinity ?? 0,
                isHistoricalPair: !!(this._historicalResolver()?.(father, mother)),
            });
            next.push(normalizeRosterRoles([result.child])[0]);
            this._graph.registerChild(toPersonRecord(result.child), father.id, mother.id);
        }
        this._roster.replaceAll(next);
        return result;
    }

    /** 每季推進待產倒數；回傳本季待產結束的武將 id */
    advanceSeason(): string[] {
        const { generals, pregnancyEnded } = advanceBreedingSeason(this._roster.getAll() as BreedingGeneral[]);
        if (pregnancyEnded.length > 0 || generals.some((g) => (g.pregnancySeasonsLeft ?? 0) > 0)) {
            this._roster.replaceAll(generals);
        }
        return pregnancyEnded;
    }

    private _pairRecordFor(father: GeneralConfig, mother: GeneralConfig): FamilyPairRecord | undefined {
        const family = compactFamilyOf(
            father as { id?: string; familyUid?: string },
            mother as { id?: string; familyUid?: string },
        );
        if (!family) return undefined;
        return this._options.getFamilySynergy?.()?.pairs[familyPairKey(PLAYER_FAMILY_UID, family)];
    }

    private _historicalResolver(): AffinityResolver | undefined {
        if (this._options.isHistoricalPair) return this._options.isHistoricalPair;
        const table = this._pairs();
        return table ? affinityResolverOf(table) : undefined;
    }

    private _pairs(): HistoricalPairTable | undefined {
        return this._options.getHistoricalPairs?.() ?? this._options.historicalPairs;
    }

    private _rosterLookup(roster: GeneralConfig[] = this._roster.getAll()): (uid: string) => GeneralConfig | undefined {
        const byId = new Map(roster.map((g) => [g.id, g]));
        return (uid) => byId.get(uid);
    }

    private _findPair(fatherId: string, motherId: string, roster: BreedingGeneral[] = this._roster.getAll()): { father: BreedingGeneral; mother: BreedingGeneral } {
        const father = roster.find((g) => g.id === fatherId);
        const mother = roster.find((g) => g.id === motherId);
        if (!father) throw new BreedingError(`名冊中找不到父方 ${fatherId}`);
        if (!mother) throw new BreedingError(`名冊中找不到母方 ${motherId}`);
        this.ensureFounderAncestry([father.id, mother.id]);
        return { father, mother };
    }
}
