// @spec-source → 武將生活圈「市井大街每日小事件」；審查 1222 第 3、4 項
/**
 * LifeStreetEventApply — 街頭小事選項結算（純邏輯，不依賴 cc；畫面端與 GameSession 由 deps 注入）
 *
 * 規則：
 *  - 事件資料的武將 id 可能是生活層寫法（liu_bei），一律先用 realGeneralKeyOf 換成正式名冊 id（liu-bei）再用；
 *  - 名冊查無此人：不發好感與技能經驗（銀兩與人無關，照常結算）；
 *  - 銀兩與好感一起走 settle，失敗（銀兩不夠）整件未生效，applied=false；
 *  - 技能經驗看 practice 回傳：沒給成（額度用完、技能不存在）skillApplied=false，畫面就不要顯示「技能經驗 +N」。
 */
import { realGeneralKeyOf } from '../../core/life/LifeWorks';
import { resolveStreetEventSkillId } from '../../core/life/LifeStreetEventSkill';
import { resolveStreetChance } from './LifeStreetEventModel';
import type { LifeStreetEventModel, StreetEventOutcome } from './LifeStreetEventModel';

export interface StreetEventApplyDeps {
    /** 正式名冊 id 是否存在 */
    hasGeneral(generalId: string): boolean;
    /** 銀兩＋好感一起入帳；ok=false 代表整件未生效 */
    settle(args: { generalId: string; friendship: number; silver: number }): Promise<{ ok: boolean }>;
    /** 技能經驗入帳；回傳 undefined 或 ok=false 都視為沒給 */
    practice(generalId: string, skillId: string, exp: number): { ok: boolean } | undefined;
    save(): Promise<void>;
    /** 機率判定用亂數 [0,1)；省略用 Math.random */
    roll?(): number;
    /** 軍糧：府庫余額（付款前檢查用） */
    grainBalance?(): number;
    /** 軍糧入帳（府庫，夾在 0～糧倉上限）；回實際入帳量。與看守城／首戰獎勵同一入帳函式（GameSession.creditMilitaryFood） */
    grain?(amount: number): { applied: number };
    /** 親子好感入帳（對家中一位孩子）；回實際入帳量，沒有孩子回 0 */
    childBond?(amount: number): number;
    /** 體力入帳（對抽到的武將）；回實際入帳量 */
    stamina?(generalId: string, delta: number): number;
}

export interface StreetEventApplyResult {
    /** 整件有生效（false＝銀兩不夠等，當天不算處理） */
    applied: boolean;
    friendshipApplied: boolean;
    skillApplied: boolean;
}

export async function applyStreetEventOutcome(o0: StreetEventOutcome, deps: StreetEventApplyDeps): Promise<StreetEventApplyResult> {
    const o: StreetEventOutcome = { ...o0, effect: resolveStreetChance(o0.effect, (deps.roll ?? Math.random)()) };
    const generalId = realGeneralKeyOf(o.generalId);
    const known = deps.hasGeneral(generalId);
    const friendship = known ? (o.effect.friendship ?? 0) : 0;
    const silver = o.effect.silver ?? 0;
    const grain = o.effect.grain ?? 0;
    if (grain < 0 && (deps.grainBalance?.() ?? 0) < -grain) return { applied: false, friendshipApplied: false, skillApplied: false };
    if (friendship !== 0 || silver !== 0) {
        const r = await deps.settle({ generalId, friendship, silver });
        if (!r.ok) return { applied: false, friendshipApplied: false, skillApplied: false };
    }
    // 軍糧／親子／體力：只有確定會發生（機率判定在呼叫端，已通過才會到這裡）才入帳；沒接上的宿主視為 0
    if (grain !== 0) deps.grain?.(grain);
    if (o.effect.childBond) deps.childBond?.(o.effect.childBond);
    if (o.effect.stamina && known) deps.stamina?.(generalId, o.effect.stamina);
    let skillApplied = false;
    if (known && o.effect.skill) {
        // 資料裡寫的是分類／標籤，先換成真技能 id；換不到就略過，免得白扣季練習次數
        const skillId = resolveStreetEventSkillId(o.effect.skill.id);
        if (skillId) {
            try {
                skillApplied = deps.practice(generalId, skillId, o.effect.skill.exp)?.ok === true;
            } catch {
                skillApplied = false;
            }
        }
    }
    // 銀兩與好感到這裡已入帳：之後存檔失敗也算已生效，否則玩家重選會重複領
    try {
        await deps.save();
    } catch {
        // 記憶體狀態已更新，下次存檔會一起寫入
    }
    return { applied: true, friendshipApplied: friendship !== 0, skillApplied };
}

export type StreetEventPickStatus = 'busy' | 'none' | 'applied' | 'failed';

export interface StreetEventPickResult {
    status: StreetEventPickStatus;
    outcome?: StreetEventOutcome;
    result?: StreetEventApplyResult;
}

/**
 * 選項套用流程（擋連點、套用成功才存當天已處理）：
 *  - 套用中再點一律回 busy，不會重複套用；
 *  - 套用失敗（applied!==true，或丟例外）：model 還原成未處理、不存檔，玩家可重選；
 *  - 套用成功（applied===true）才呼叫 save（把當天標成已處理）。
 */
export class StreetEventPicker {
    private _busy = false;

    public get busy(): boolean { return this._busy; }

    public async pick(
        model: LifeStreetEventModel,
        choiceId: string,
        apply: (o: StreetEventOutcome) => Promise<StreetEventApplyResult>,
        save: () => void,
    ): Promise<StreetEventPickResult> {
        if (this._busy) return { status: 'busy' };
        const outcome = model.choose(choiceId);
        if (!outcome) return { status: 'none' };
        this._busy = true;
        try {
            let result: StreetEventApplyResult;
            try {
                result = await apply(outcome);
            } catch {
                result = { applied: false, friendshipApplied: false, skillApplied: false };
            }
            if (result.applied === true) {
                save();
                return { status: 'applied', outcome, result };
            }
            model.reopen();
            return { status: 'failed', outcome, result };
        } finally {
            this._busy = false;
        }
    }
}
