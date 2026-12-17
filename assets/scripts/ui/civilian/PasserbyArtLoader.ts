// @spec-source → 市井大街路人說話（PROG-2-12457）
/**
 * PasserbyArtLoader — 路人 Q 頭圖（life/passerby/passerby_<職業>/texture，去背方圖）
 * 只載目前站在街上的職業，換班或離開大街就釋放。沒有圖的職業回 null，該路人不出現。
 */
import { resources, SpriteFrame, Texture2D } from 'cc';
import type { PasserbyArtSource } from './CivilianStreetLayer';

export function passerbyArtPath(occupation: string): string {
    return `life/passerby/passerby_${occupation}/texture`;
}

export class PasserbyArtLoader implements PasserbyArtSource {
    private readonly held = new Map<string, { frame: SpriteFrame; tex: Texture2D }>();
    private readonly wanted = new Map<string, (frame: SpriteFrame) => void>();

    public load(occupation: string, ready: (frame: SpriteFrame) => void): void {
        const have = this.held.get(occupation);
        if (have) { ready(have.frame); return; }
        const path = passerbyArtPath(occupation);
        if (!resources.getInfoWithPath(path, Texture2D)) return; // 圖還沒進來：不出現，也不洗錯誤訊息
        const loading = this.wanted.has(occupation);
        this.wanted.set(occupation, ready);
        if (loading) return;
        resources.load(path, Texture2D, (err, tex) => {
            const done = this.wanted.get(occupation);
            this.wanted.delete(occupation);
            if (err || !tex) return;
            tex.addRef();
            if (!done) { tex.decRef(); return; } // 讀檔途中已離開
            const frame = new SpriteFrame();
            frame.texture = tex;
            this.held.set(occupation, { frame, tex });
            done(frame);
        });
    }

    public release(occupation: string): void {
        this.wanted.delete(occupation);
        const have = this.held.get(occupation);
        if (!have) return;
        this.held.delete(occupation);
        have.frame.destroy();
        have.tex.decRef();
    }
}
