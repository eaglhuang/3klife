/** 子嗣傳承奧義（家學進戰場、學府覺醒、學府畢業贈送家傳奧義）預覽開關。預設關；預覽模式用網址參數 ?heirArts=1 開。 */
import { previewSearch } from '../systems/PreviewUrl';

let override: boolean | null = null;

/** 測試用；null＝照網址參數 */
export function setHeirArtsOverride(value: boolean | null): void {
    override = value;
}

export function heirArtsEnabled(): boolean {
    if (override !== null) return override;
    try {
        return new URLSearchParams(previewSearch()).get('heirArts') === '1';
    } catch {
        return false;
    }
}
