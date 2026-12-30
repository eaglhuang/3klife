/**
 * Source-text tests assert on LobbyScene.ts content. While LobbyScene is being split into
 * modules under assets/scripts/ui/scenes/lobby/, those assertions must see the whole family.
 * This helper returns LobbyScene.ts followed by every .ts file under scenes/lobby/ (sorted).
 */
import * as fs from 'fs';
import * as path from 'path';

const SCENES_DIR = path.resolve(__dirname, '../../assets/scripts/ui/scenes');

function listTs(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    const out: string[] = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...listTs(p));
        else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts')) out.push(p);
    }
    return out.sort();
}

export function lobbySceneSourcePaths(): string[] {
    return [path.join(SCENES_DIR, 'LobbyScene.ts'), ...listTs(path.join(SCENES_DIR, 'lobby'))];
}

export function readLobbySceneSources(): string {
    return lobbySceneSourcePaths().map((p) => fs.readFileSync(p, 'utf8')).join('\n');
}
