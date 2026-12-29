import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const deskSrc = fs.readFileSync(path.join(root, 'src/lib/study-desk.ts'), 'utf8');
const buildersSrc = fs.readFileSync(path.join(root, 'src/components/study-room/deskItemBuilders.ts'), 'utf8');
const texturesSrc = fs.readFileSync(path.join(root, 'src/components/study-room/textures.ts'), 'utf8');

const VALID_SLOTS = new Set(['mat', 'lamp', 'leftProp', 'rightProp', 'symbol']);
const VALID_CATEGORIES = new Set([
  'japanese',
  'math',
  'english',
  'science',
  'social',
  'info',
  'homework',
  'other',
  'special',
]);

// DESK_ITEMS 配列内の定義を抽出
const arrayMatch = deskSrc.match(/export const DESK_ITEMS:\s*readonly DeskItemDef\[\]\s*=\s*\[([\s\S]*?)\]\s*as const;/);
if (!arrayMatch) {
  console.error('❌ DESK_ITEMS 定義が見つかりません');
  process.exit(1);
}

const block = arrayMatch[1];
const entryMatches = [...block.matchAll(/\{([^{}]+)\}/g)];

const seenIds = new Set();
const errors = [];
let count = 0;

for (const m of entryMatches) {
  const body = m[1];
  const id = body.match(/id:\s*'([^']+)'/)?.[1];
  const slot = body.match(/slot:\s*'([^']+)'/)?.[1];
  const category = body.match(/category:\s*'([^']+)'/)?.[1];
  const rarity = body.match(/rarity:\s*'([^']+)'/)?.[1];
  const unlockMinutes = body.match(/unlockMinutes:\s*(\d+)/)?.[1];
  const matPattern = body.match(/matPattern:\s*'([^']+)'/)?.[1];

  if (!id) continue;
  count += 1;

  if (seenIds.has(id)) {
    errors.push(`重複ID: ${id}`);
  }
  seenIds.add(id);

  if (!slot || !VALID_SLOTS.has(slot)) {
    errors.push(`不正なslot (${slot}): ${id}`);
  }
  if (!category || !VALID_CATEGORIES.has(category)) {
    errors.push(`不正なcategory (${category}): ${id}`);
  }
  if (rarity === 'milestone' && (!unlockMinutes || Number(unlockMinutes) <= 0)) {
    errors.push(`milestone なのに unlockMinutes が未設定: ${id}`);
  }

  if (slot === 'mat') {
    if (!matPattern) {
      errors.push(`mat なのに matPattern が未設定: ${id}`);
    } else if (!texturesSrc.includes(`case '${matPattern}'`)) {
      errors.push(`textures.ts に matPattern '${matPattern}' が未実装: ${id}`);
    }
  } else {
    const hasCase = buildersSrc.includes(`case '${id}'`);
    const hasRegistered =
      buildersSrc.includes(`${id}:`) || buildersSrc.includes(`'${id}':`);
    if (!hasCase && !hasRegistered) {
      errors.push(`deskItemBuilders.ts に3Dビルダーが未登録: ${id}`);
    }
  }
}

if (errors.length > 0) {
  console.error('❌ デスクアイテムカタログ検証エラー:');
  for (const err of errors) console.error('  -', err);
  process.exit(1);
}

console.log(`✅ デスクアイテムカタログ検証OK（全${count}種・重複0・造形/テクスチャ漏れ0）`);
