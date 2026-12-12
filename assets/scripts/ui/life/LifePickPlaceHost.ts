// @spec-source → Q版生活系統規格書 QLIFE-01 第 6.8.2 節（放到建築：反應演出）；PROG-2-11145
/**
 * LifePickPlaceHost.ts — 抓起放下的「放下」入口（純邏輯，不依賴 cc）
 *
 * 把 PickPlaceReaction 的判定與連續討厭拒抓計數包成一次呼叫，給生活圈場景在「武將被放進建築」時用：
 *   const out = host.drop({ generalId, slotSeq, profile, scene, slot, occupants, energy, trait });
 *   → 畫面依 out.symbol 冒符號、依 out.lineKey 說台詞（t(lineKey)）、out.moodDelta 交給心情落地。
 * 拒抓期間（連續被放進同一個討厭建築）再放下時 out.kind 為 'refused'，符號與台詞改用拒抓設定。
 * 狀態只在記憶體（連續計數隨場景銷毀），不寫存檔。
 *
 * 接線點（LifeProtoScene 被 PROG-2-10727 鎖住，暫不能改）：
 *   場景持有一個 LifePickPlaceHost；拖放結束時呼叫 drop，並把 out 交給頭上符號／台詞泡泡。
 */
import { DEFAULT_PICKPLACE, PickPlaceLedger, resolvePickPlace } from '../../core/life/PickPlaceReaction';
import type { PickPlaceConfig, PickPlaceInput, PickPlaceKind, PickPlaceResult } from '../../core/life/PickPlaceReaction';

export type PickPlaceDropKind = PickPlaceKind | 'refused';

export interface PickPlaceDropInput extends PickPlaceInput {
    generalId: string;
    /** 全域時段序號（每過一個時段 +1），拒抓期間以它計 */
    slotSeq: number;
}

export interface PickPlaceDropOutcome {
    kind: PickPlaceDropKind;
    symbol: string;
    lineKey: string;
    moodDelta: number;
    stayslots: number;
    returns: boolean;
    /** 這一次放下讓武將開始拒抓（連續討厭達上限） */
    startedRefusing: boolean;
    /** 原始判定結果；拒抓時為 null（沒有進判定） */
    result: PickPlaceResult | null;
}

export class LifePickPlaceHost {
    private readonly _ledger: PickPlaceLedger;

    public constructor(private readonly _cfg: PickPlaceConfig = DEFAULT_PICKPLACE) {
        this._ledger = new PickPlaceLedger(_cfg);
    }

    /** 此時段是否可以把這位武將抓起（拒抓期間回 false，頭上要冒 refuseSymbol） */
    public canPick(generalId: string, slotSeq: number): boolean {
        return this._ledger.canPick(generalId, slotSeq);
    }

    /** 拒抓時顯示用（符號與台詞） */
    public refuseView(): { symbol: string; lineKey: string } {
        return { symbol: this._cfg.hateStreak.refuseSymbol, lineKey: this._cfg.hateStreak.refuseLineKey };
    }

    /** 把武將放進建築：回傳反應。拒抓期間不進判定，直接回 refused。 */
    public drop(input: PickPlaceDropInput): PickPlaceDropOutcome {
        if (!this._ledger.canPick(input.generalId, input.slotSeq)) {
            const v = this.refuseView();
            return { kind: 'refused', symbol: v.symbol, lineKey: v.lineKey, moodDelta: 0, stayslots: 0, returns: true, startedRefusing: false, result: null };
        }
        const r = resolvePickPlace(input, this._cfg);
        const started = this._ledger.record(input.generalId, input.scene.id, r.kind, input.slotSeq);
        return {
            kind: r.kind, symbol: r.symbol, lineKey: r.lineKey, moodDelta: r.moodDelta,
            stayslots: r.stayslots, returns: r.returns, startedRefusing: started, result: r,
        };
    }
}
