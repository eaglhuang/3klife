/** 命鏡結果頁：沒圖的佔位塊與空劇情格隱藏，補圖或填字就顯示（假節點，不等於真 Cocos）。 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { hideEmptyMirrorPlaceholders, MIRROR_ART_SLOTS, MIRROR_STORY_CELLS } from '../assets/scripts/ui/core/UIBloodlineMirrorPlaceholders';
import { SolidBackground } from '../assets/scripts/ui/components/SolidBackground';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cc = require('cc');

function node(parts: { art?: boolean; solid?: boolean; text?: string } = {}, children: any[] = []): any {
    return {
        active: true,
        children,
        getComponent(type: any) {
            if (type === SolidBackground) return parts.solid ? {} : null;
            if (type === cc.Sprite) return { spriteFrame: parts.art || parts.solid ? {} : null };
            if (type === cc.Label) return parts.text === undefined ? null : { string: parts.text };
            return null;
        },
    };
}

function page(overrides: Record<string, any> = {}): Record<string, any> {
    const nodes: Record<string, any> = {};
    for (const name of MIRROR_ART_SLOTS) nodes[name] = node({ solid: true });
    for (const name of MIRROR_STORY_CELLS) nodes[name] = node({ solid: true }, [node({ text: '' }), node({ text: '  ' })]);
    nodes.StoryRail = node({ solid: true });
    nodes.TipPanel = node({ solid: true });
    return Object.assign(nodes, overrides);
}

const run = (nodes: Record<string, any>): void => hideEmptyMirrorPlaceholders({ getNode: (n: string) => nodes[n] ?? null } as any);

export function createBloodlineMirrorPlaceholdersSuite(): TestSuite {
    const suite = new TestSuite('BloodlineMirrorPlaceholders');

    suite.test('沒圖：佔位塊、空劇情格、劇情列都隱藏；有字的面板不動', () => {
        const nodes = page();
        run(nodes);
        for (const name of [...MIRROR_ART_SLOTS, ...MIRROR_STORY_CELLS, 'StoryRail']) assert.isTrue(!nodes[name].active, name);
        assert.isTrue(nodes.TipPanel.active);
    });

    suite.test('補了正式圖（自身或子節點）就自動顯示，之前藏過也會回來', () => {
        const nodes = page();
        run(nodes);
        nodes.PublicHero = Object.assign(node({}, [node({ art: true })]), { active: false });
        nodes.MirrorGate = Object.assign(node({ art: true }), { active: false });
        run(nodes);
        assert.isTrue(nodes.PublicHero.active);
        assert.isTrue(nodes.MirrorGate.active);
        assert.isTrue(!nodes.SigilField.active);
    });

    suite.test('劇情格有字就顯示，劇情列跟著顯示，其他空格照藏', () => {
        const nodes = page({ StoryCellTrial: node({ solid: true }, [node({ text: '長坂坡' })]) });
        run(nodes);
        assert.isTrue(nodes.StoryCellTrial.active);
        assert.isTrue(nodes.StoryRail.active);
        assert.isTrue(!nodes.StoryCellOrigin.active);
    });

    suite.test('節點名稱都在版型裡；大廳結果頁填字與轉向重畫都會套用', () => {
        const layout = readFileSync(join(process.cwd(), 'assets/resources/ui-spec/layouts/bloodline-mirror-loading-main.json'), 'utf8');
        for (const name of [...MIRROR_ART_SLOTS, ...MIRROR_STORY_CELLS, 'StoryRail']) assert.isTrue(layout.includes(`"${name}"`), name);
        const lobby = readFileSync(join(process.cwd(), 'assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        assert.isTrue(/const draw = \(\): void => \{ host\.binder\?\.setTexts\(texts\); if \(host\.binder\) hideEmptyMirrorPlaceholders\(host\.binder\); \};\n\s*this\._mirrorRedraw\.set\(host, draw\);\n\s*draw\(\);/.test(lobby));
    });

    return suite;
}
