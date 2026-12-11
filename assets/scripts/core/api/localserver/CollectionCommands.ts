// @spec-source → 神秘圖鑑總規格書 (doc_spec_1350) §6.1 COL 收藏／圖鑑框架；共用框架總綱 (doc_spec_1182) §5.5 權威原則；PROG-2-11228
/**
 * CollectionCommands — 收藏／圖鑑命令（collection.list／get／stats 為查詢，unlock／claim 為命令）在本機 adapter 的處理器。
 *
 * 分工：收藏只記條目解鎖與階梯領取紀錄；
 *   - 達標獎勵走 reward.claim（bundleId = 階梯的 rewardId，grantKey 固定到圖鑑＋階梯，防重領）；
 *   - 解鎖來源（條件是否達成）由呼叫的玩法系統負責，本命令只防未知條目與重複解鎖。
 * 每位武將／每個家族的圖鑑需帶 subject；全域圖鑑不帶。
 */
import { ApiError } from '../../../shared/api/ApiErrors';
import type { ApiDeltaOp } from '../../../shared/api/ApiProtocol';
import {
    computeStats, findCollection, hasEntry, stateKey, unlockedEntries,
    type CollectionConfigV1, type CollectionDefV1, type CollectionStateV1,
} from '../../../shared/collection/CollectionRules';
import type { LocalApiAdapter } from './LocalApiAdapter';

/** 權威端的圖鑑狀態存放 port：單機由 GameSession 實作；連線時由伺服器取代 */
export interface CollectionAuthority {
    state(): CollectionStateV1;
    setState(state: CollectionStateV1): void;
}

export interface CollectionPorts {
    authority: CollectionAuthority | null;
    config: CollectionConfigV1;
}

function requireText(value: unknown, field: string): string {
    if (typeof value !== 'string' || value.length === 0) throw new ApiError('INVALID_SCHEMA', `${field} 不可為空`);
    return value;
}

function optionalSubject(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    return requireText(value, 'subject');
}

function requireTierIndex(value: unknown): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new ApiError('INVALID_SCHEMA', 'tierIndex 必須是非負整數');
    return value;
}

/** 取圖鑑定義；範圍非全域時 subject 必填 */
function resolveDef(config: CollectionConfigV1, collectionId: string, subject: string | null): { def: CollectionDefV1; subject: string | null } {
    const def = findCollection(config, collectionId);
    if (!def) throw new ApiError('COL_DEF_NOT_FOUND', `找不到收藏 ${collectionId}`);
    if (def.scope !== 'global' && subject === null) throw new ApiError('INVALID_SCHEMA', `收藏 ${collectionId} 需要 subject`);
    return { def, subject: def.scope === 'global' ? null : subject };
}

export function registerCollectionCommands(adapter: LocalApiAdapter, getPorts: () => CollectionPorts): void {
    const authorityOf = (): CollectionAuthority => {
        const authority = getPorts().authority;
        if (!authority) throw new ApiError('COL_DEF_NOT_FOUND', '收藏系統尚未就緒');
        return authority;
    };

    adapter.register('collection.list', (args) => {
        const subject = optionalSubject(args.subject);
        const { config } = getPorts();
        const state = authorityOf().state();
        const collections = config.collections
            .filter((def) => def.scope === 'global' || subject !== null)
            .map((def) => computeStats(state, def, def.scope === 'global' ? null : subject));
        return { result: { collections } };
    });

    adapter.register('collection.get', (args) => {
        const collectionId = requireText(args.collectionId, 'collectionId');
        const { def, subject } = resolveDef(getPorts().config, collectionId, optionalSubject(args.subject));
        const unlocked = unlockedEntries(authorityOf().state(), def, subject);
        const entries = def.entries.map((e) => ({ entryId: e.entryId, rarity: e.rarity, unlocked: unlocked.indexOf(e.entryId) >= 0 }));
        return { result: { collectionId, subject, entries } };
    });

    adapter.register('collection.stats', (args) => {
        const collectionId = requireText(args.collectionId, 'collectionId');
        const { def, subject } = resolveDef(getPorts().config, collectionId, optionalSubject(args.subject));
        return { result: computeStats(authorityOf().state(), def, subject) };
    });

    adapter.register('collection.unlock', (args) => {
        const collectionId = requireText(args.collectionId, 'collectionId');
        const entryId = requireText(args.entryId, 'entryId');
        const { def, subject } = resolveDef(getPorts().config, collectionId, optionalSubject(args.subject));
        if (!hasEntry(def, entryId)) throw new ApiError('COL_ENTRY_UNKNOWN', `收藏 ${collectionId} 沒有條目 ${entryId}`);
        const authority = authorityOf();
        const state = authority.state();
        const key = stateKey(def, subject);
        const current = unlockedEntries(state, def, subject);
        // 重複解鎖冪等：不重複加分、不重複寫入
        if (current.indexOf(entryId) >= 0) {
            return { result: { added: false, unlockedCount: current.length } };
        }
        const nextList = [...current, entryId];
        authority.setState({ ...state, unlocked: { ...state.unlocked, [key]: nextList } });
        const delta: ApiDeltaOp[] = [{ path: `/collectionState/unlocked/${key}`, op: 'replace', value: nextList }];
        const events = [{ evt: 'collection.unlocked', data: { collectionId, subject, entryId, unlockedCount: nextList.length } }];
        return { result: { added: true, unlockedCount: nextList.length }, delta, events };
    });

    adapter.register('collection.claim', async (args) => {
        const collectionId = requireText(args.collectionId, 'collectionId');
        const tierIndex = requireTierIndex(args.tierIndex);
        const { def, subject } = resolveDef(getPorts().config, collectionId, optionalSubject(args.subject));
        const tier = def.tiers[tierIndex];
        if (!tier) throw new ApiError('INVALID_SCHEMA', `收藏 ${collectionId} 沒有階梯 ${tierIndex}`);
        const stats = computeStats(authorityOf().state(), def, subject);
        const view = stats.tiers[tierIndex];
        if (!view.reached) throw new ApiError('COL_TIER_NOT_REACHED', `收藏 ${collectionId} 階梯 ${tierIndex} 尚未達標`);
        if (view.claimed) throw new ApiError('COL_TIER_CLAIMED', `收藏 ${collectionId} 階梯 ${tierIndex} 已領取`);
        const key = stateKey(def, subject);
        // 獎勵先交給獎勵框架（grantKey 固定到圖鑑＋階梯，重送不重發）；成功後才記為已領取
        const reward = await adapter.invoke('reward.claim', {
            bundleId: tier.rewardId,
            grantKey: `col:${key}:${tierIndex}`,
            source: { kind: 'collection', ref: key },
        });
        const authority = authorityOf();
        const state = authority.state();
        const nextClaimed = [...(state.claimed[key] ?? []), tierIndex];
        authority.setState({ ...state, claimed: { ...state.claimed, [key]: nextClaimed } });
        const delta: ApiDeltaOp[] = [...(reward.delta ?? []), { path: `/collectionState/claimed/${key}`, op: 'replace', value: nextClaimed }];
        return { result: { tierIndex, rewardId: tier.rewardId, reward: reward.result }, delta, events: reward.events };
    });
}
