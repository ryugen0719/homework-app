import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const deskSrc = fs.readFileSync(path.join(root, 'src/lib/study-desk.ts'), 'utf8');
const pack2Path = path.join(root, 'src/components/study-room/deskItemPack2.ts');
const buildersSrc = [
  fs.readFileSync(path.join(root, 'src/components/study-room/deskItemBuilders.ts'), 'utf8'),
  fs.existsSync(pack2Path) ? fs.readFileSync(pack2Path, 'utf8') : '',
].join('\n');
const texturesSrc = fs.readFileSync(path.join(root, 'src/components/study-room/textures.ts'), 'utf8');

const VALID_SLOTS = new Set(['mat', 'lamp', 'leftProp', 'rightProp', 'symbol', 'wall']);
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

const ITEM_MODEL_MAX_BYTES = 1.5 * 1024 * 1024;
const ROOM_MODEL_MAX_BYTES = 6.0 * 1024 * 1024;

/**
 * トップレベル配列内の `{ ... }` オブジェクトブロックをネスト対応で抽出する
 */
function extractTopLevelObjects(src) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let stringChar = '';
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    const prev = i > 0 ? src[i - 1] : '';
    if (inString) {
      if (ch === stringChar && prev !== '\\') {
        inString = false;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inString = true;
      stringChar = ch;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(src.slice(start + 1, i));
        start = -1;
      }
    }
  }
  return objects;
}

function validateModelFile(filePath, maxBytes, label, errors) {
  if (!fs.existsSync(filePath)) {
    errors.push(`外部3Dモデルファイルが存在しません (${label}): ${path.relative(root, filePath)}`);
    return false;
  }
  const stat = fs.statSync(filePath);
  if (stat.size <= 0) {
    errors.push(`外部3Dモデルファイルが空です (${label}): ${path.relative(root, filePath)}`);
    return false;
  }
  if (stat.size > maxBytes) {
    const mb = (stat.size / (1024 * 1024)).toFixed(2);
    const limitMb = (maxBytes / (1024 * 1024)).toFixed(1);
    errors.push(`外部3Dモデルサイズが上限超過 (${mb}MB > ${limitMb}MB, ${label})`);
    return false;
  }

  const ext = path.extname(filePath).toLowerCase();
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    const readBytes = fs.readSync(fd, header, 0, 12, 0);
    if (ext === '.glb') {
      if (readBytes < 12) {
        errors.push(`不正な .glb ヘッダー（短すぎます）: ${label}`);
        return false;
      }
      const magic = header.readUInt32LE(0);
      const version = header.readUInt32LE(4);
      const length = header.readUInt32LE(8);
      if (magic !== 0x46546c67) {
        errors.push(`不正な .glb マジックナンバー: ${label}`);
        return false;
      }
      if (version !== 2) {
        errors.push(`未対応の glTF バージョン (v${version}): ${label}`);
        return false;
      }
      if (length !== stat.size) {
        errors.push(`不正な .glb ファイル長 (header=${length}, actual=${stat.size}): ${label}`);
        return false;
      }
    } else if (ext === '.vox') {
      if (readBytes < 4 || header.subarray(0, 4).toString('ascii') !== 'VOX ') {
        errors.push(`不正な .vox マジックナンバー: ${label}`);
        return false;
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return true;
}

// DESK_ITEMS 配列内の定義を抽出
const arrayMatch = deskSrc.match(/export const DESK_ITEMS:\s*readonly DeskItemDef\[\]\s*=\s*\[([\s\S]*?)\]\s*as const;/);
if (!arrayMatch) {
  console.error('❌ DESK_ITEMS 定義が見つかりません');
  process.exit(1);
}

const entries = extractTopLevelObjects(arrayMatch[1]);
const seenIds = new Set();
const errors = [];
let count = 0;
let linkedModelCount = 0;

for (const body of entries) {
  const id = body.match(/\bid:\s*'([^']+)'/)?.[1];
  const slot = body.match(/\bslot:\s*'([^']+)'/)?.[1];
  const category = body.match(/\bcategory:\s*'([^']+)'/)?.[1];
  const rarity = body.match(/\brarity:\s*'([^']+)'/)?.[1];
  const unlockMinutes = body.match(/\bunlockMinutes:\s*(\d+)/)?.[1];
  const matPattern = body.match(/\bmatPattern:\s*'([^']+)'/)?.[1];
  const modelUrl = body.match(/\bmodel:\s*\{[\s\S]*?\burl:\s*'([^']+)'/)?.[1];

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

  if (modelUrl) {
    linkedModelCount += 1;
    const rel = modelUrl.replace(/^\/+/, '');
    validateModelFile(path.join(root, 'public', rel), ITEM_MODEL_MAX_BYTES, `${id} -> ${modelUrl}`, errors);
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
    if (!hasCase && !hasRegistered && !modelUrl) {
      errors.push(`deskItemBuilders.ts に3Dビルダーが未登録: ${id}`);
    }
  }
}

// public/models/ 配下の全 .glb / .vox ファイルのヘッダー・容量を自動検証
let publicModelCount = 0;
function scanModelsDir(dirPath, maxBytes) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nextMax = entry.name === 'room' ? ROOM_MODEL_MAX_BYTES : maxBytes;
      scanModelsDir(full, nextMax);
    } else if (/\.(glb|vox)$/i.test(entry.name)) {
      publicModelCount += 1;
      validateModelFile(full, maxBytes, path.relative(root, full), errors);
    }
  }
}
scanModelsDir(path.join(root, 'public/models'), ITEM_MODEL_MAX_BYTES);

if (errors.length > 0) {
  console.error('❌ デスクアイテムカタログ検証エラー:');
  for (const err of errors) console.error('  -', err);
  process.exit(1);
}

console.log(
  `✅ デスクアイテムカタログ検証OK（全${count}種・重複0・造形/テクスチャ漏れ0・紐付モデル${linkedModelCount}件・public/models検証${publicModelCount}件）`
);
