/**
 * AcademyOnboardingGuide — 學府新手引導（引導官阿米，純邏輯，不 import cc，不接畫面）。
 *
 * 給定回合、已做過的動作與快照，回傳「現在引導哪一步、要高亮哪顆按鈕、提示文字的 i18n 鍵」。
 * 順序：訓練 → 休息（體力低才教）→ 外出 → 期中目標 → 學識帳本 → 心情條 → 期中條 → 知識商店 → 夏訓（第 19 回合起）。
 * 超過 lastTurn 回合、全部步驟完成、或玩家跳過，就回傳 null（不再出現）。
 *
 * 存檔欄位 onboardingDone 是「已完成步驟 id 陣列」；跳過 = 全部步驟標為完成。
 * 缺值或舊存檔一律算「全部已完成」（不打擾舊玩家），新遊戲才用 createNewOnboardingDone()。
 * 存檔掛接（GameAcademySaveStore）與畫面接線不在本檔，等畫面接線時一併處理。
 * 數值與按鈕 id 在 assets/resources/data/academy-onboarding-guide.json（建議值待 PM 校準）。
 */
import guideJson from '../../../../resources/data/academy-onboarding-guide.json';

export interface AcademyOnboardingStep {
    readonly id: string;
    readonly minTurn: number;
    readonly buttonId: string;
    readonly hintKey: string;
    readonly requireLowEnergy: boolean;
    /** 只在心情低落時才教（心情低落的判斷由呼叫端以 snapshot.moodLow 傳入） */
    readonly requireLowMood: boolean;
    /** 學識點餘額要達到這個數才教（例如商店：點數夠買東西才提示）；0＝不限 */
    readonly minKnowledgePoints: number;
}

export interface AcademyOnboardingConfig {
    readonly lastTurn: number;
    /** 同一個高亮步驟顯示滿幾回合就視為看過、換下一步（玩家不照做也不會一直被催）；0＝不限 */
    readonly hintMaxTurns: number;
    readonly lowEnergyRatio: number;
    readonly steps: readonly AcademyOnboardingStep[];
}

/** 玩家已做過的動作（可由旗標推得步驟完成；也可靠 onboardingDone 存檔）。 */
export interface AcademyOnboardingActions {
    readonly trained?: boolean;
    readonly rested?: boolean;
    readonly outed?: boolean;
    readonly midtermSeen?: boolean;
    readonly ledgerSeen?: boolean;
}

export interface AcademyOnboardingSnapshot {
    readonly energy: number;
    readonly maxEnergy: number;
    /** 心情是否低落；未傳或 false 時，requireLowMood 的步驟不出現 */
    readonly moodLow?: boolean;
    /** 學識點餘額；未傳視為 0，有 minKnowledgePoints 的步驟不出現 */
    readonly knowledgePoints?: number;
}

export interface AcademyOnboardingInput {
    readonly turn: number;
    readonly actions?: AcademyOnboardingActions;
    readonly snapshot: AcademyOnboardingSnapshot;
    /** 存檔的已完成步驟 id；已套用 normalizeOnboardingDone。 */
    readonly onboardingDone: readonly string[];
    /** 各步驟第一次被提示的回合（宿主記在記憶體）；超過 hintMaxTurns 回合的步驟視為看過。 */
    readonly firstShownTurns?: Readonly<Record<string, number>>;
}

export interface AcademyOnboardingHint {
    readonly stepId: string;
    readonly highlightButtonId: string;
    readonly hintKey: string;
}

/** 玩家看得到的文字不得出現的字樣。 */
const FORBIDDEN_PLAYER_WORDS = ['AI', '系統'];

const ACTION_BY_STEP: Readonly<Record<string, keyof AcademyOnboardingActions>> = {
    train: 'trained',
    rest: 'rested',
    outing: 'outed',
    midterm: 'midtermSeen',
    ledger: 'ledgerSeen',
};

export function parseAcademyOnboardingConfig(raw: unknown): AcademyOnboardingConfig {
    if (!raw || typeof raw !== 'object') throw new Error('AcademyOnboardingGuide: 資料必須是物件');
    const root = raw as Record<string, unknown>;
    const lastTurn = root.lastTurn;
    if (typeof lastTurn !== 'number' || !Number.isInteger(lastTurn) || lastTurn < 1) {
        throw new Error('AcademyOnboardingGuide: lastTurn 必須是正整數');
    }
    const ratio = root.lowEnergyRatio;
    if (typeof ratio !== 'number' || !(ratio > 0 && ratio < 1)) {
        throw new Error('AcademyOnboardingGuide: lowEnergyRatio 必須介於 0 與 1 之間');
    }
    const maxTurns = root.hintMaxTurns ?? 0;
    if (typeof maxTurns !== 'number' || !Number.isInteger(maxTurns) || maxTurns < 0) {
        throw new Error('AcademyOnboardingGuide: hintMaxTurns 必須是 0 或正整數');
    }
    if (!Array.isArray(root.steps) || root.steps.length === 0) throw new Error('AcademyOnboardingGuide: steps 必須是非空陣列');
    const seen = new Set<string>();
    const steps = root.steps.map((item, i): AcademyOnboardingStep => {
        if (!item || typeof item !== 'object') throw new Error(`AcademyOnboardingGuide: steps[${i}] 不是物件`);
        const s = item as Record<string, unknown>;
        const id = reqStr(s.id, `steps[${i}].id`);
        if (seen.has(id)) throw new Error(`AcademyOnboardingGuide: 步驟 id 重複 ${id}`);
        seen.add(id);
        const minTurn = s.minTurn;
        if (typeof minTurn !== 'number' || !Number.isInteger(minTurn) || minTurn < 1 || minTurn > lastTurn) {
            throw new Error(`AcademyOnboardingGuide: ${id} 的 minTurn 必須是 1～${lastTurn} 的整數`);
        }
        const hintKey = reqStr(s.hintKey, `${id}.hintKey`);
        for (const w of FORBIDDEN_PLAYER_WORDS) {
            if (hintKey.includes(w)) throw new Error(`AcademyOnboardingGuide: ${id} 含禁用字樣 ${w}`);
        }
        return {
            id,
            minTurn,
            buttonId: reqStr(s.buttonId, `${id}.buttonId`),
            hintKey,
            requireLowEnergy: s.requireLowEnergy === true,
            requireLowMood: s.requireLowMood === true,
            minKnowledgePoints: parseMinKnowledgePoints(s.minKnowledgePoints, id),
        };
    });
    return { lastTurn, hintMaxTurns: maxTurns, lowEnergyRatio: ratio, steps };
}

function parseMinKnowledgePoints(v: unknown, id: string): number {
    if (v === undefined) return 0;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new Error(`AcademyOnboardingGuide: ${id} 的 minKnowledgePoints 必須是非負整數`);
    return v;
}

function reqStr(v: unknown, label: string): string {
    if (typeof v !== 'string' || v.trim().length === 0) throw new Error(`AcademyOnboardingGuide: ${label} 必須是非空字串`);
    return v;
}

export const ACADEMY_ONBOARDING_CONFIG: AcademyOnboardingConfig = parseAcademyOnboardingConfig(guideJson);

function allStepIds(config: AcademyOnboardingConfig): string[] {
    return config.steps.map((s) => s.id);
}

/** 新遊戲：尚未完成任何步驟。 */
export function createNewOnboardingDone(): string[] {
    return [];
}

/** 舊存檔或缺值（非陣列）一律算全部已完成；陣列則只保留已知步驟 id 並去重。 */
export function normalizeOnboardingDone(raw: unknown, config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG): string[] {
    if (!Array.isArray(raw)) return allStepIds(config);
    const known = new Set(allStepIds(config));
    const out: string[] = [];
    for (const id of raw) {
        if (typeof id === 'string' && known.has(id) && !out.includes(id)) out.push(id);
    }
    return out;
}

export function markOnboardingStepDone(done: readonly string[], stepId: string, config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG): string[] {
    const base = normalizeOnboardingDone(done, config);
    if (!allStepIds(config).includes(stepId) || base.includes(stepId)) return base;
    return [...base, stepId];
}

/** 跳過：全部步驟標為完成，之後不再出現。 */
export function skipOnboarding(config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG): string[] {
    return allStepIds(config);
}

export function isOnboardingFinished(done: readonly string[], config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG): boolean {
    const base = normalizeOnboardingDone(done, config);
    return config.steps.every((s) => base.includes(s.id));
}

function isLowEnergy(snapshot: AcademyOnboardingSnapshot, ratio: number): boolean {
    if (!(snapshot.maxEnergy > 0)) return false;
    return snapshot.energy / snapshot.maxEnergy <= ratio;
}

/** 這一步從 firstShownTurn 起提示到現在是否已滿 hintMaxTurns 回合（第一次提示那回合算第 1 回合）。 */
export function isOnboardingHintExpired(firstShownTurn: number | undefined, turn: number, config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG): boolean {
    if (config.hintMaxTurns <= 0 || firstShownTurn === undefined) return false;
    return turn - firstShownTurn >= config.hintMaxTurns;
}

/** 目前要顯示的引導；沒有（超過回合、全完成、跳過）回傳 null。 */
export function pickOnboardingHint(
    input: AcademyOnboardingInput,
    config: AcademyOnboardingConfig = ACADEMY_ONBOARDING_CONFIG,
): AcademyOnboardingHint | null {
    if (input.turn < 1 || input.turn > config.lastTurn) return null;
    const done = normalizeOnboardingDone(input.onboardingDone, config);
    const low = isLowEnergy(input.snapshot, config.lowEnergyRatio);
    for (const step of config.steps) {
        if (done.includes(step.id)) continue;
        if (isOnboardingHintExpired(input.firstShownTurns?.[step.id], input.turn, config)) continue;
        const flag = ACTION_BY_STEP[step.id];
        if (flag && input.actions?.[flag] === true) continue;
        if (input.turn < step.minTurn) continue;
        if (step.requireLowEnergy && !low) continue;
        if (step.requireLowMood && input.snapshot.moodLow !== true) continue;
        if (step.minKnowledgePoints > 0 && (input.snapshot.knowledgePoints ?? 0) < step.minKnowledgePoints) continue;
        return { stepId: step.id, highlightButtonId: step.buttonId, hintKey: step.hintKey };
    }
    return null;
}
