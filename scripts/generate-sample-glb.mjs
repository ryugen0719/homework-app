/**
 * 外部3Dアセット受け入れパイプライン検証用の最小 glTF 2.0 Binary (.glb) 生成スクリプト。
 * 依存ライブラリなしで、外向き法線・底面 y=0 接地・X/Z中央揃え・PBR 2マテリアル
 * （ウォルナット台座 + ゴールドカップ）のボクセルトロフィーを出力します。
 *
 * 実行: node scripts/generate-sample-glb.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

function createBoxBuilder() {
  const positions = [];
  const normals = [];
  const indices = [];

  const faces = [
    // +Z front
    { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
    // -Z back
    { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
    // +X right
    { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
    // -X left
    { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
    // +Y top
    { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
    // -Y bottom
    { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  ];

  function addBox(w, h, d, cx, cy, cz) {
    const hx = w / 2;
    const hy = h / 2;
    const hz = d / 2;
    for (const f of faces) {
      const base = positions.length / 3;
      for (const [vx, vy, vz] of f.v) {
        positions.push(cx + vx * hx, cy + vy * hy, cz + vz * hz);
        normals.push(f.n[0], f.n[1], f.n[2]);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  function build() {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      minX = Math.min(minX, positions[i]);
      maxX = Math.max(maxX, positions[i]);
      minY = Math.min(minY, positions[i + 1]);
      maxY = Math.max(maxY, positions[i + 1]);
      minZ = Math.min(minZ, positions[i + 2]);
      maxZ = Math.max(maxZ, positions[i + 2]);
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      indices: new Uint16Array(indices),
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      vertexCount: positions.length / 3,
      indexCount: indices.length,
    };
  }

  return { addBox, build };
}

// 1) ウォルナット台座 + 真鍮プレート
const wood = createBoxBuilder();
wood.addBox(0.14, 0.026, 0.14, 0, 0.013, 0);
wood.addBox(0.11, 0.030, 0.11, 0, 0.041, 0);
const woodGeo = wood.build();

// 2) ゴールドのボクセルカップ（軸・カップ本体・縁・両取っ手）
const gold = createBoxBuilder();
gold.addBox(0.068, 0.008, 0.010, 0, 0.040, 0.056); // 正面銘板
gold.addBox(0.054, 0.016, 0.054, 0, 0.064, 0); // 根元リング
gold.addBox(0.026, 0.048, 0.026, 0, 0.096, 0); // 支柱
gold.addBox(0.064, 0.016, 0.064, 0, 0.128, 0); // カップ底
gold.addBox(0.096, 0.068, 0.096, 0, 0.170, 0); // カップ胴
gold.addBox(0.108, 0.014, 0.108, 0, 0.211, 0); // カップ縁
// 左取っ手
gold.addBox(0.022, 0.012, 0.016, -0.059, 0.194, 0);
gold.addBox(0.012, 0.044, 0.016, -0.066, 0.172, 0);
gold.addBox(0.022, 0.012, 0.016, -0.059, 0.152, 0);
// 右取っ手
gold.addBox(0.022, 0.012, 0.016, 0.059, 0.194, 0);
gold.addBox(0.012, 0.044, 0.016, 0.066, 0.172, 0);
gold.addBox(0.022, 0.012, 0.016, 0.059, 0.152, 0);
const goldGeo = gold.build();

// バイナリバッファを4バイト境界に揃えながら連結
const chunks = [];
const bufferViews = [];
let offset = 0;

function appendTypedArray(typedArray, target) {
  const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  const viewIndex = bufferViews.length;
  bufferViews.push({
    buffer: 0,
    byteOffset: offset,
    byteLength: buf.length,
    target,
  });
  chunks.push(buf);
  if (pad > 0) chunks.push(Buffer.alloc(pad));
  offset += buf.length + pad;
  return viewIndex;
}

const woodPosView = appendTypedArray(woodGeo.positions, 34962);
const woodNorView = appendTypedArray(woodGeo.normals, 34962);
const woodIdxView = appendTypedArray(woodGeo.indices, 34963);

const goldPosView = appendTypedArray(goldGeo.positions, 34962);
const goldNorView = appendTypedArray(goldGeo.normals, 34962);
const goldIdxView = appendTypedArray(goldGeo.indices, 34963);

const binBuffer = Buffer.concat(chunks);

const gltfJson = {
  asset: {
    version: '2.0',
    generator: 'homework-app/scripts/generate-sample-glb.mjs',
  },
  scene: 0,
  scenes: [{ name: 'SampleVoxelTrophyScene', nodes: [0] }],
  nodes: [
    { name: 'SampleVoxelTrophy', children: [1, 2] },
    { name: 'TrophyPedestal', mesh: 0 },
    { name: 'TrophyCup', mesh: 1 },
  ],
  materials: [
    {
      name: 'WalnutWood',
      pbrMetallicRoughness: {
        baseColorFactor: [0.36, 0.24, 0.16, 1.0],
        metallicFactor: 0.04,
        roughnessFactor: 0.82,
      },
    },
    {
      name: 'BrushedGold',
      pbrMetallicRoughness: {
        baseColorFactor: [0.89, 0.72, 0.34, 1.0],
        metallicFactor: 0.65,
        roughnessFactor: 0.28,
      },
    },
  ],
  meshes: [
    {
      name: 'PedestalMesh',
      primitives: [
        {
          attributes: { POSITION: 0, NORMAL: 1 },
          indices: 2,
          material: 0,
        },
      ],
    },
    {
      name: 'CupMesh',
      primitives: [
        {
          attributes: { POSITION: 3, NORMAL: 4 },
          indices: 5,
          material: 1,
        },
      ],
    },
  ],
  accessors: [
    {
      bufferView: woodPosView,
      componentType: 5126, // FLOAT
      count: woodGeo.vertexCount,
      type: 'VEC3',
      min: woodGeo.min,
      max: woodGeo.max,
    },
    {
      bufferView: woodNorView,
      componentType: 5126,
      count: woodGeo.vertexCount,
      type: 'VEC3',
    },
    {
      bufferView: woodIdxView,
      componentType: 5123, // UNSIGNED_SHORT
      count: woodGeo.indexCount,
      type: 'SCALAR',
    },
    {
      bufferView: goldPosView,
      componentType: 5126,
      count: goldGeo.vertexCount,
      type: 'VEC3',
      min: goldGeo.min,
      max: goldGeo.max,
    },
    {
      bufferView: goldNorView,
      componentType: 5126,
      count: goldGeo.vertexCount,
      type: 'VEC3',
    },
    {
      bufferView: goldIdxView,
      componentType: 5123,
      count: goldGeo.indexCount,
      type: 'SCALAR',
    },
  ],
  bufferViews,
  buffers: [{ byteLength: binBuffer.length }],
};

// JSONチャンクをスペース (0x20) で4バイト境界にパディング
const jsonRaw = Buffer.from(JSON.stringify(gltfJson), 'utf8');
const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
const jsonBuffer = jsonPad > 0 ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;

// GLBヘッダー (12B) + JSONチャンク (8B + N) + BINチャンク (8B + M)
const totalLength = 12 + 8 + jsonBuffer.length + 8 + binBuffer.length;
const out = Buffer.alloc(totalLength);

// Header
out.writeUInt32LE(0x46546c67, 0); // 'glTF'
out.writeUInt32LE(2, 4); // version 2
out.writeUInt32LE(totalLength, 8);

// JSON chunk
out.writeUInt32LE(jsonBuffer.length, 12);
out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
jsonBuffer.copy(out, 20);

// BIN chunk
const binChunkOffset = 20 + jsonBuffer.length;
out.writeUInt32LE(binBuffer.length, binChunkOffset);
out.writeUInt32LE(0x004e4942, binChunkOffset + 4); // 'BIN\0'
binBuffer.copy(out, binChunkOffset + 8);

const outPath = path.join(process.cwd(), 'public/models/items/sample-voxel-trophy.glb');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, out);
console.log(`✅ Generated ${path.relative(process.cwd(), outPath)} (${out.length} bytes)`);
