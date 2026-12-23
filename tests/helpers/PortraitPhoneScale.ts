/** 手機直拿時 UIScreenPreviewHost 畫面的實際縮放：同 OrientationManager（PORTRAIT_DESIGN＋pickResolutionPolicy） */
import { ResolutionPolicy } from 'cc';
import { pickResolutionPolicy } from '../../assets/scripts/ui/core/AdaptiveResolution';
import { PORTRAIT_DESIGN } from '../../assets/scripts/ui/core/OrientationCore';

export const PHONES: ReadonlyArray<readonly [number, number]> = [[390, 844], [412, 892], [360, 640]];

/** scale：1 設計單位＝幾個螢幕像素；width／height：畫布可見的設計尺寸 */
export function phoneCanvas(screenW: number, screenH: number): { scale: number; width: number; height: number } {
    const { width, height } = PORTRAIT_DESIGN;
    const fixedWidth = pickResolutionPolicy(screenW, screenH, width, height) === ResolutionPolicy.FIXED_WIDTH;
    const scale = fixedWidth ? screenW / width : screenH / height;
    return { scale, width: screenW / scale, height: screenH / scale };
}
