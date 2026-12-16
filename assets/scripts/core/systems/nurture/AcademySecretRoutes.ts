/**
 * AcademySecretRoutes — 奧義事件路線（純邏輯，不依賴 cc）。
 *
 * 資料：academy-secret-grant-events.json（功能旗標 enabled 預設 false；這一局另需入學時開 secretEvents）。
 * 條件沿用隱藏事件的 matchesConditions；真正給奧義走 grantSecretByEvent（來源固定 'EVENT'）。
 * 每則事件每局最多一次；奧義已學會、戰法格已滿都先不給，下回合再試。
 */
import rawConfig from '../../../../resources/data/academy-secret-grant-events.json';
import { matchesConditions, type HiddenEventConditions, type HiddenEventContext } from './AcademyHiddenEvent';
import { grantSecretByEvent } from './AcademySecretEventGrant';

export interface SecretRouteDef {
    readonly id: string;
    readonly priority: number;
    readonly secretTacticId: string;
    readonly nameKey: string;
    readonly textKey: string;
    readonly nameZh: string;
    readonly textZh: string;
    readonly conditions: HiddenEventConditions;
}

export interface SecretRouteConfig {
    readonly schemaVersion: number;
    readonly enabled: boolean;
    readonly events: readonly SecretRouteDef[];
}

export const SECRET_ROUTE_CONFIG = rawConfig as unknown as SecretRouteConfig;

export function isSecretRouteEnabled(config: SecretRouteConfig = SECRET_ROUTE_CONFIG): boolean {
    return config.enabled === true;
}

export interface SecretRouteInput {
    readonly ctx: HiddenEventContext;
    readonly learned: readonly string[];
    readonly seenIds: readonly string[];
    readonly secretIds: readonly string[];
    readonly slotCap: number;
}

export interface SecretRouteHit {
    readonly def: SecretRouteDef;
    readonly learnedAfter: string[];
}

/** 這回合第一則成立且給得出去的奧義事件；旗標關、戰法格滿、已學會、條件不成立回 null。 */
export function findSecretRoute(input: SecretRouteInput, config: SecretRouteConfig = SECRET_ROUTE_CONFIG): SecretRouteHit | null {
    if (!isSecretRouteEnabled(config)) return null;
    if (input.learned.length >= input.slotCap) return null;
    const sorted = [...config.events].sort((a, b) => a.priority - b.priority);
    for (const def of sorted) {
        if (input.seenIds.includes(def.id)) continue;
        if (!matchesConditions(def.conditions, input.ctx)) continue;
        const granted = grantSecretByEvent(new Set(input.learned), def.secretTacticId, input.secretIds, 'EVENT');
        if (!granted.ok) continue;
        return { def, learnedAfter: Array.from(granted.learned) };
    }
    return null;
}
