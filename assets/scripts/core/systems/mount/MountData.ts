/**
 * MountData — ?mount=1 的坐騎資料與開關（純邏輯，不依賴 cc）。數值在 data/mounts.v1.json，全部暫定。
 *
 * Unity 對照：一張 ScriptableObject 資料庫加一個預覽版開關。
 */
import raw from '../../../../resources/data/mounts.v1.json';
import { previewSearch } from '../PreviewUrl';

/** 預覽版加 ?mount=1 才開，預設關 */
export function mountOn(search: string = previewSearch()): boolean {
    return /[?&]mount=1(&|$)/.test(search);
}

export interface MountDef {
    k: string;
    nameKey: string;
    name: string;
    /** 統御加成（暫定；目前不進戰鬥） */
    lea: number;
    /** 戰場馬型 1=bay 2=sheet 3=war */
    ridingTier: number;
    openingHolder?: string;
    artKey?: string;
    caravanPrice?: number;
}

export type MountSource = 'city' | 'merit' | 'caravan' | 'encounter';

export const FAMOUS_MOUNTS: readonly MountDef[] = raw.famous;
export const COMMON_MOUNTS: readonly MountDef[] = raw.common;
export const MOUNT_RULES = raw.acquisition;
export const GEAR_TO_MOUNT: Readonly<Record<string, string>> = raw.gearConversion;

export function mountDefOf(k: string): MountDef | undefined {
    return FAMOUS_MOUNTS.find((d) => d.k === k) ?? COMMON_MOUNTS.find((d) => d.k === k);
}

export function isFamousMount(k: string): boolean {
    return FAMOUS_MOUNTS.some((d) => d.k === k);
}

/** 持有人 id 的統一寫法（lu_bu、LU-BU 視為同一人） */
export function mountPersonId(id: string): string {
    return id.toLowerCase().replace(/_/g, '-');
}
