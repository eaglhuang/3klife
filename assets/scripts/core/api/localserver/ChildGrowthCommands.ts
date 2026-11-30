// @spec-source → 共用框架總綱規格書 (doc_spec_1182) §5.5 權威原則、§5.7 存檔即 API；PROG-2-10058 子嗣成長帳本；PROG-2-10059 成長事件結算
/**
 * ChildGrowthCommands — 子嗣成長（親子好感、天賦小名碎片、同窗好友、歲末成長事件）在本機 adapter 的處理器。
 *
 * 帳本與事件進度屬於重要存檔狀態：客戶端只能經命令讀取與「選擇」，不直接碰 GameSession 欄位，也不得自帶數值；
 * 效果由權威端（單機＝GameSession）依事件表入帳，扣銀兩走家族銀兩帳本。
 */
import type { FamilyChildLedgerResult, FamilyGrowthEventsResult, FamilyInfantCareResult, FamilyPatInfantResult, FamilyPrenatalBlessingResult, FamilyPrenatalStatusResult, FamilyResolveGrowthEventResult, FamilyTalkToChildResult } from '../../../shared/api/ApiCommands';
import { ApiError, type ApiErrorKey } from '../../../shared/api/ApiErrors';
import { isPrenatalFamilyEventId, type PrenatalFamilyResolveFailure } from '../../fun/FunPrenatalFamily';
import type { LocalApiAdapter } from './LocalApiAdapter';

export type GrowthEventResolveFailure = 'not-pending' | 'unknown-event' | 'unknown-option' | 'already-triggered' | 'silver-low';

export type GrowthEventResolveOutcome =
    | { ok: true; result: FamilyResolveGrowthEventResult }
    | { ok: false; reason: GrowthEventResolveFailure };

export type ChildTalkOutcome =
    | { ok: true; result: FamilyTalkToChildResult }
    | { ok: false; reason: 'unknown-child' | 'already-talked' };

/** 權威端的子嗣成長宿主：單機由 GameSession 提供，連線時由伺服器取代 */
export interface ChildGrowthHost {
    childLedger(): FamilyChildLedgerResult;
    growthEvents(): FamilyGrowthEventsResult;
    resolveGrowthEvent(childId: string, eventId: string, optionId: string): GrowthEventResolveOutcome;
    talkToChild(childId: string): ChildTalkOutcome;
    /** 幼兒近況與摸頭、待產倒數與胎教祈福（PROG-2-10235） */
    infantCare(): FamilyInfantCareResult;
    patInfant(childId: string): FamilyPatInfantResult;
    prenatalStatus(): FamilyPrenatalStatusResult;
    prenatalBlessing(motherId: string): FamilyPrenatalBlessingResult;
    /** 待產期家庭小事件（PROG-2-10327）：先驗證並算出要入帳的套件；入帳成功後再標記已處理 */
    prenatalFamilyPrepare(motherId: string, eventId: string, optionId: string):
        | { ok: true; bundleId: string; grantKey: string; sourceRef: string; resultKey: string }
        | { ok: false; reason: PrenatalFamilyResolveFailure };
    prenatalFamilyCommit(motherId: string): void;
}

const RESOLVE_ARGS = ['childId', 'eventId', 'optionId'] as const;

const REASON_ERROR: Record<GrowthEventResolveFailure, [ApiErrorKey, string]> = {
    'not-pending': ['FAMILY_GROWTH_NOT_PENDING', '這件成長事件不在待決清單（已選過或還沒到時候）'],
    'unknown-event': ['FAMILY_GROWTH_NOT_PENDING', '查無這件成長事件'],
    'already-triggered': ['FAMILY_GROWTH_NOT_PENDING', '這件成長事件已經處理過了'],
    'unknown-option': ['FAMILY_GROWTH_OPTION_UNKNOWN', '沒有這個選項'],
    'silver-low': ['INSUFFICIENT_BALANCE', '家族銀兩不足，孩子的小心願先欠著'],
};

const TALK_ERROR: Record<'unknown-child' | 'already-talked', [ApiErrorKey, string]> = {
    'unknown-child': ['FAMILY_CHILD_UNKNOWN', '家裡沒有這個孩子'],
    'already-talked': ['FAMILY_CHILD_TALKED', '今年已經跟這個孩子談過了，明年再聊'],
};

export function registerChildGrowthCommands(adapter: LocalApiAdapter, getHost: () => ChildGrowthHost | null): void {
    const requireHost = (): ChildGrowthHost => {
        const host = getHost();
        if (!host) throw new ApiError('FAMILY_UNAVAILABLE', '家族服務尚未就緒');
        return host;
    };

    adapter.register('family.childLedger', () => ({ result: requireHost().childLedger() }));

    adapter.register('family.growthEvents', () => ({ result: requireHost().growthEvents() }));

    /** 待產期家庭小事件：獎勵走 reward.claim（grantKey 去重），入帳成功才標已處理；重送只入帳一次 */
    const resolvePrenatalFamily = async (motherId: string, eventId: string, optionId: string): Promise<{ result: FamilyResolveGrowthEventResult }> => {
        const host = requireHost();
        const prep = host.prenatalFamilyPrepare(motherId, eventId, optionId);
        if (!prep.ok) {
            const [key, message] = REASON_ERROR[prep.reason];
            throw new ApiError(key, message);
        }
        await adapter.invoke('reward.claim', { bundleId: prep.bundleId, grantKey: prep.grantKey, source: { kind: 'fun05', ref: prep.sourceRef } });
        host.prenatalFamilyCommit(motherId);
        return { result: { childId: motherId, eventId, optionId: optionId as 'A' | 'B', resultKey: prep.resultKey, effects: {} } };
    };

    adapter.register('family.resolveGrowthEvent', (args) => {
        const extra = Object.keys(args).find((key) => !(RESOLVE_ARGS as readonly string[]).includes(key));
        if (extra) throw new ApiError('FORBIDDEN_FIELD', `命令不得帶欄位 ${extra}`);
        for (const key of RESOLVE_ARGS) {
            if (typeof args[key] !== 'string' || !args[key]) throw new ApiError('INVALID_SCHEMA', `${key} 必須是非空字串`);
        }
        if (isPrenatalFamilyEventId(args.eventId as string)) return resolvePrenatalFamily(args.childId as string, args.eventId as string, args.optionId as string);
        const out = requireHost().resolveGrowthEvent(args.childId as string, args.eventId as string, args.optionId as string);
        if (!out.ok) {
            const [key, message] = REASON_ERROR[out.reason];
            throw new ApiError(key, message);
        }
        return { result: out.result };
    });

    adapter.register('family.talkToChild', (args) => {
        const extra = Object.keys(args).find((key) => key !== 'childId');
        if (extra) throw new ApiError('FORBIDDEN_FIELD', `命令不得帶欄位 ${extra}`);
        if (typeof args.childId !== 'string' || !args.childId) throw new ApiError('INVALID_SCHEMA', 'childId 必須是非空字串');
        const out = requireHost().talkToChild(args.childId);
        if (!out.ok) {
            const [key, message] = TALK_ERROR[out.reason];
            throw new ApiError(key, message);
        }
        return { result: out.result };
    });

    adapter.register('family.infantCare', () => ({ result: requireHost().infantCare() }));

    adapter.register('family.prenatalStatus', () => ({ result: requireHost().prenatalStatus() }));

    const registerIdCommand = (name: 'family.patInfant' | 'family.prenatalBlessing', field: 'childId' | 'motherId', run: (id: string) => unknown): void => {
        adapter.register(name, (args) => {
            const extra = Object.keys(args).find((key) => key !== field);
            if (extra) throw new ApiError('FORBIDDEN_FIELD', `命令不得帶欄位 ${extra}`);
            const id = args[field];
            if (typeof id !== 'string' || !id) throw new ApiError('INVALID_SCHEMA', `${field} 必須是非空字串`);
            return { result: run(id) };
        });
    };
    registerIdCommand('family.patInfant', 'childId', (id) => requireHost().patInfant(id));
    registerIdCommand('family.prenatalBlessing', 'motherId', (id) => requireHost().prenatalBlessing(id));
}
