// 掃全部女將：真資料（generals.json、磁碟上的圖）＋真的選圖函式，任何退路都不得解到男性替身資產
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { isFemaleGender, resolveGeneralPortraitResources } from '../assets/scripts/core/systems/GeneralArtPaths';
import { loadFemaleStandIn, loadGeneralAvatar, loadSharedAncestorIcon } from '../assets/scripts/ui/core/GeneralAvatarLoader';
import { GeneralArt } from '../assets/scripts/ui/core/GeneralArt';
import { pickHeadWithParents } from '../assets/scripts/ui/life/LifeActorHead';
import { UnitChibiPlaceholder } from '../assets/scripts/battle/views/UnitChibiPlaceholder';
import { UltCutinDirector } from '../assets/scripts/battle/views/UltCutinDirector';
import { BattleArtController } from '../assets/scripts/ui/core/BattleArtController';
// 用 require：UnitRenderer 不進型別檢查（它牽出整批 cc 型別，tsconfig.test 不涵蓋）
// eslint-disable-next-line @typescript-eslint/no-require-imports
const UnitRenderer = (): Any => require('../assets/scripts/battle/views/UnitRenderer').UnitRenderer;
import { Faction } from '../assets/scripts/shared/CommonEnums';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc: Any = require('cc');

const RES = path.join(__dirname, '..', 'assets', 'resources');
const json = (p: string): Any => JSON.parse(fs.readFileSync(path.join(RES, `${p}.json`), 'utf8'));
const rows: Any[] = (() => { const raw = json('data/generals'); return Array.isArray(raw) ? raw : raw.data; })();
const females = rows.filter((r) => isFemaleGender(r.gender)).map((r) => r.id ?? r.uid) as string[];
const maleStems = new Set(rows.filter((r) => !isFemaleGender(r.gender)).map((r) => String(r.id ?? r.uid).replace(/-/g, '_')));

const strip = (p: string): string => p.replace(/\/(texture|spriteFrame)$/, '');
const onDisk = (p: string): boolean => fs.existsSync(path.join(RES, `${strip(p)}.png`));
/** bare 世界：女將自己的圖全部拿掉，只剩共用替身與男將的圖 */
const sharedOnly = (p: string): boolean => onDisk(p) && (/unknown_avatar|generic_chibi|_placeholder/.test(p)
    || maleStems.has(strip(p).split('/').pop()!.replace(/_(portrait|battle|bust|avatar|chibi|qhead)$/, '')));

/** 男性替身：蓄鬚通用人偶、男版未知頭像、任何男將的圖、戰場的無性別人形佔位（女將要用女版） */
function isMaleStandIn(p: string): boolean {
    const name = strip(p).split('/').pop()!;
    return /generic_chibi|unknown_avatar_m|portrait_(player|enemy)_placeholder/.test(name)
        || maleStems.has(name.replace(/_(portrait|battle|bust|avatar|chibi|qhead)$/, ''));
}

class FakeNode {
    isValid = true; active = true; layer = 0; parent: FakeNode | null = null; children: FakeNode[] = [];
    private comps: unknown[] = [];
    addChild(n: FakeNode): void { n.parent = this; this.children.push(n); }
    addComponent(T: new () => unknown): unknown { const c = new T(); this.comps.push(c); return c; }
    getComponent(T: new () => unknown): unknown { return this.comps.find((c) => c instanceof T) ?? null; }
    setSiblingIndex(): void { /* fake */ }
    setPosition(): void { /* fake */ }
    setScale(): void { /* fake */ }
}
class FakeSprite { static SizeMode = { CUSTOM: 0 }; sizeMode = 0; spriteFrame: Any = null; color: unknown = null; }
class FakeTransform { setContentSize(): void { /* fake */ } setAnchorPoint(): void { /* fake */ } }
class FakeFrame { packable = true; texture: Any = null; rect: Any = null; originalSize: Any = null; }
class FakeRect { constructor(public x = 0, public y = 0, public width = 0, public height = 0) {} }
class FakeSize { constructor(public width = 0, public height = 0) {} }

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** 暫時換掉 cc 類別與資源服務（照磁碟上真的有哪些圖回應），跑完還原 */
async function inWorld(exists: (p: string) => boolean, fn: () => Promise<void>): Promise<void> {
    const fakes: Record<string, unknown> = { Node: FakeNode, Sprite: FakeSprite, UITransform: FakeTransform, SpriteFrame: FakeFrame, Rect: FakeRect, Size: FakeSize, Color: class {} };
    const saved: Record<string, unknown> = {};
    for (const k of Object.keys(fakes)) { saved[k] = cc[k]; cc[k] = fakes[k]; }
    const res = services().resource as Any;
    const keep = { loadSpriteFrame: res.loadSpriteFrame, loadJson: res.loadJson };
    const frames = new Map<string, Any>();
    res.loadSpriteFrame = async (p: string) => {
        if (!exists(p)) throw new Error(`missing ${p}`);
        let f = frames.get(p);
        if (!f) {
            f = { path: strip(p), texture: { path: strip(p) }, rect: new FakeRect(0, 0, 256, 512), originalSize: new FakeSize(256, 512) };
            frames.set(p, f);
        }
        return f;
    };
    res.loadJson = async (p: string) => json(p);
    GeneralArt.resetForTest();
    try { await fn(); } finally {
        Object.assign(res, keep);
        for (const k of Object.keys(saved)) cc[k] = saved[k];
        GeneralArt.resetForTest();
    }
}

const pathOfFrame = (f: Any): string | null => (f ? f.path ?? f.texture?.path ?? null : null);

async function placeholderPath(id: string, enemy: boolean): Promise<string | null> {
    const root = new FakeNode();
    const ph = new UnitChibiPlaceholder(() => root as Any, () => 1);
    await ph.preload();
    for (let i = 0; i < 20; i++) {
        if (ph.sync('u', 'general', enemy, 0, 0, true, enemy ? id : undefined, id)) break;
        await tick();
    }
    const sprite = root.children[0]?.getComponent(FakeSprite) as FakeSprite | undefined;
    return pathOfFrame(sprite?.spriteFrame);
}

async function hudPath(id: string): Promise<string | null> {
    const ctrl = new BattleArtController() as Any;
    const node = new FakeNode();
    ctrl._nodes.enemy = node;
    ctrl._generalIds.enemy = id;
    await ctrl._applyPortrait('enemy');
    return pathOfFrame((node.getComponent(FakeSprite) as FakeSprite | null)?.spriteFrame);
}

async function cutinPath(id: string): Promise<string | null> {
    const director = new UltCutinDirector() as Any;
    const bust = await director.ensureBust(id);
    return pathOfFrame(bust?.frame ?? await director.ensureSilhouette(await director.isFemale(id)));
}

async function picksFor(id: string): Promise<Record<string, string | null>> {
    const portraits = resolveGeneralPortraitResources({ id, gender: '女', fatherId: 'zhang-fei' });
    return {
        頭像: pathOfFrame(await loadGeneralAvatar(id)),
        頭像不補佔位: pathOfFrame(await loadGeneralAvatar(id, false)),
        先祖圖示: pathOfFrame(await loadSharedAncestorIcon(id)),
        共用讀取器頭像: (await GeneralArt.load(id, 'avatar')).path ?? null,
        共用讀取器半身: (await GeneralArt.load(id, 'bust', { fallbackToFull: true })).path ?? null,
        詳情立繪: [portraits.primary, ...portraits.fallbacks].find((p) => onDisk(p)) ?? null,
        場邊與格上敵: await placeholderPath(id, true),
        場邊與格上我: await placeholderPath(id, false),
        HUD頭像: await hudPath(id),
        奧義: await cutinPath(id),
    };
}

async function sweep(exists: (p: string) => boolean): Promise<string[]> {
    const bad: string[] = [];
    await inWorld(exists, async () => {
        for (const id of females) {
            for (const [where, p] of Object.entries(await picksFor(id))) {
                if (p && isMaleStandIn(p)) bad.push(`${id} ${where} → ${p}`);
                if (!p && /場邊|HUD|奧義|^頭像$|先祖/.test(where)) bad.push(`${id} ${where} → 沒有圖`);
            }
        }
    });
    return bad;
}

export function createFemaleArtFallbackSuite(): TestSuite {
    const suite = new TestSuite('女將缺圖退路不落到男性替身');

    suite.test('名冊裡真的有女將可掃', () => { assert.isTrue(females.length >= 70, `只找到 ${females.length}`); });

    suite.test('現有美術：每位女將每個退路', async () => {
        const bad = await sweep(onDisk);
        assert.equals(0, bad.length, bad.slice(0, 8).join('；'));
    });

    suite.test('女將自己的圖全缺：退到女版', async () => {
        const bad = await sweep(sharedOnly);
        assert.equals(0, bad.length, bad.slice(0, 8).join('；'));
    });

    suite.test('戰場上只有 Q 版的女將用本人 Q 版；沒有任何圖的用女版未知頭像', async () => {
        await inWorld(onDisk, async () => {
            assert.equals('sprites/generals/chibi/zhang_ning_chibi', await placeholderPath('zhang-ning', false));
            assert.equals('sprites/ui_avatars/unknown_avatar_f', await placeholderPath('he-fu-ren', true));
            assert.equals('sprites/generals/chibi/zhang_ning_chibi', pathOfFrame(await loadGeneralAvatar('zhang-ning')));
            assert.equals('sprites/ui_avatars/unknown_avatar_f', pathOfFrame(await loadGeneralAvatar('ceremony-guest', true, 'F')));
            assert.equals(null, await loadFemaleStandIn('zhang-fei'));
        });
    });

    suite.test('UnitRenderer 場邊退路：女將走女性路線（有性別欄、缺性別欄回查索引），男將照舊', async () => {
        await inWorld(onDisk, async () => {
            const run = async (general: { id: string; gender?: string }): Promise<Array<string | null>> => {
                const root = new FakeNode();
                const placeholders = new UnitChibiPlaceholder(() => root as Any, () => 1);
                await placeholders.preload();
                const renderer = {
                    placeholders, spineUnits: { hasFailed: () => false },
                    generalStandees: { sync: () => false, remove: () => undefined },
                    silhouettes: { sync: () => true, remove: () => undefined },
                };
                const seen: Array<string | null> = [];
                for (let i = 0; i < 20; i++) {
                    UnitRenderer().prototype.syncGeneralFallback.call(renderer, { labelNode: { active: true } }, Faction.Player, general, undefined, false, 0, 0);
                    const node = root.children[0];
                    if (node?.active) seen.push(pathOfFrame((node.getComponent(FakeSprite) as FakeSprite).spriteFrame));
                    await tick();
                }
                return seen;
            };
            for (const general of [{ id: 'zhang-ning', gender: '女' }, { id: 'zhang-ning' }]) {
                const seen = await run(general);
                assert.isTrue(seen.length > 0, '沒有放出替身');
                assert.isTrue(seen.every((p) => p === 'sprites/generals/chibi/zhang_ning_chibi'), seen.join());
            }
            const male = await run({ id: 'zhang-fei', gender: '男' });
            assert.equals('sprites/generals/chibi/generic_chibi', male[male.length - 1]);
        });
    });

    suite.test('女兒缺圖只借母親的臉，不借父親', () => {
        const has = (p: string): boolean => p.indexOf('zhang_fei') >= 0;
        const parents = { father: 'zhang-fei', mother: null };
        assert.equals(null, pickHeadWithParents('child_1', parents, has, true).path);
        assert.equals('zhang-fei', pickHeadWithParents('child_1', parents, has).sourceId);
        const own = resolveGeneralPortraitResources({ id: 'child_1', gender: '女', fatherId: 'zhang-fei' });
        assert.isFalse([own.primary, ...own.fallbacks].some((p) => p.indexOf('zhang_fei') >= 0));
    });

    return suite;
}
