import * as THREE from 'three';

function disposeObjectTreeLocal(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Points
    ) {
      if (obj.geometry) geometries.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) materials.add(m);
      } else if (obj.material) {
        materials.add(obj.material);
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

/**
 * 北欧アーキテクチャル・デスクランプ（全関節が隙間なく接続）
 * - 段付き円形ベース → ベースジョイント → 下アーム → 肘ジョイント → 上アーム → 手首ジョイント → ベルシェード → 電球
 */
export function buildDeskLamp(
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const lamp = new THREE.Group();

  // 段付き円形ベース
  const baseBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.112, 0.022, 20),
    metalMat
  );
  baseBottom.position.y = 0.011;
  baseBottom.castShadow = true;
  baseBottom.receiveShadow = true;
  lamp.add(baseBottom);

  const baseTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.088, 0.016, 20),
    accentMat
  );
  baseTop.position.y = 0.028;
  baseTop.castShadow = true;
  lamp.add(baseTop);

  // 下部ピボット（ベース中央から少し奥へ傾ける）
  const basePivot = new THREE.Group();
  basePivot.position.set(0, 0.036, 0);
  basePivot.rotation.z = 0.22; // -X方向へ少し引く
  lamp.add(basePivot);

  const lowerLen = 0.25;
  const lowerArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.015, lowerLen, 10),
    metalMat
  );
  lowerArm.position.y = lowerLen / 2;
  lowerArm.castShadow = true;
  basePivot.add(lowerArm);

  // 肘ジョイント（精密な円盤＋軸）
  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(0, lowerLen, 0);
  elbowPivot.rotation.z = -1.04; // 手前・ノート方向へ自然に折り返す
  elbowPivot.rotation.x = 0.28;
  basePivot.add(elbowPivot);

  const elbowJoint = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.026, 14),
    accentMat
  );
  elbowJoint.rotation.x = Math.PI / 2;
  elbowJoint.castShadow = true;
  elbowPivot.add(elbowJoint);

  const upperLen = 0.27;
  const upperArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.013, upperLen, 10),
    metalMat
  );
  upperArm.position.y = upperLen / 2;
  upperArm.castShadow = true;
  elbowPivot.add(upperArm);

  // 手首ジョイント & ベル型シェード（ノート中央を向く）
  const headPivot = new THREE.Group();
  headPivot.position.set(0, upperLen, 0);
  headPivot.rotation.z = 0.82; // 水平〜やや下向きに補正
  headPivot.rotation.x = -0.14;
  elbowPivot.add(headPivot);

  const wristCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.032, 0.04, 14),
    accentMat
  );
  wristCap.position.y = 0.0;
  wristCap.castShadow = true;
  headPivot.add(wristCap);

  // ベルシェード本体
  const shadeOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.118, 0.115, 22, 1, false),
    metalMat
  );
  shadeOuter.position.y = -0.068;
  shadeOuter.castShadow = true;
  headPivot.add(shadeOuter);

  // シェード開口部の真鍮リム
  const shadeRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.117, 0.0065, 8, 24),
    accentMat
  );
  shadeRim.rotation.x = Math.PI / 2;
  shadeRim.position.y = -0.125;
  headPivot.add(shadeRim);

  // 内側のフロスト電球（シェードからほんのり覗く）
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 14, 10),
    bulbMat
  );
  bulb.position.y = -0.112;
  headPivot.add(bulb);

  return lamp;
}

/**
 * 北欧2層シェード・ペンダントライト（PH風・ビームにしっかり接続）
 */
export function buildPendantLamp(
  rodH: number,
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  shadeMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  // ビーム側の取り付けキャノピー
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.036, 0.032, 14),
    metalMat
  );
  canopy.position.y = rodH - 0.016;
  group.add(canopy);

  // スリムな吊りコード/ロッド
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, rodH, 8),
    metalMat
  );
  rod.position.y = rodH / 2;
  group.add(rod);

  // ソケットキャップ＆真鍮リング
  const socketCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.056, 0.075, 16),
    accentMat
  );
  socketCap.position.y = 0.095;
  group.add(socketCap);

  // 上層ワイドシェード
  const upperShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.28, 0.105, 24),
    shadeMat
  );
  upperShade.position.y = 0.025;
  group.add(upperShade);

  // 下層リフレクターシェード（柔らかな2段シルエット）
  const lowerShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.20, 0.055, 22),
    shadeMat
  );
  lowerShade.position.y = -0.025;
  group.add(lowerShade);

  // 上縁の控えめなトリムリング
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.278, 0.007, 8, 28),
    accentMat
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.027;
  group.add(rim);

  // 内側の温かいフロスト球
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.058, 14, 10),
    bulbMat
  );
  bulb.position.y = -0.045;
  group.add(bulb);

  return group;
}

/**
 * 休憩スペース用・北欧フロアスタンドランプ（段付きベース＋真鍮リング＋ドラムシェード）
 */
export function buildFloorLamp(
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  shadeMat: THREE.Material,
  bulbMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const baseBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.195, 0.032, 22),
    metalMat
  );
  baseBottom.position.y = 0.016;
  baseBottom.castShadow = true;
  baseBottom.receiveShadow = true;
  group.add(baseBottom);

  const baseCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.08, 0.042, 16),
    accentMat
  );
  baseCollar.position.y = 0.045;
  group.add(baseCollar);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.021, 1.38, 12),
    metalMat
  );
  pole.position.y = 0.74;
  pole.castShadow = true;
  group.add(pole);

  // 中間のアクセントリング
  const midRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.035, 14),
    accentMat
  );
  midRing.position.y = 1.06;
  group.add(midRing);

  // シェード下部のソケットネック
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.08, 12),
    accentMat
  );
  neck.position.y = 1.38;
  group.add(neck);

  // ファブリック調ドラムシェード
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.23, 0.30, 24, 1, false),
    shadeMat
  );
  shade.position.y = 1.52;
  shade.castShadow = true;
  group.add(shade);

  // 上下の繊細なサテントリムリング
  const topRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.008, 8, 24),
    accentMat
  );
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = 1.67;
  group.add(topRing);

  const botRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.23, 0.008, 8, 24),
    accentMat
  );
  botRing.rotation.x = Math.PI / 2;
  botRing.position.y = 1.37;
  group.add(botRing);

  // 下から覗く温かい電球
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 10),
    bulbMat
  );
  bulb.position.y = 1.41;
  group.add(bulb);

  return group;
}

/**
 * 葉を数段重ねたボクセル観葉植物
 */
export function buildVoxelPlant(
  scale: number,
  potMat: THREE.Material,
  leafMatA: THREE.Material,
  leafMatB: THREE.Material,
  stemMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.36), potMat);
  pot.position.y = 0.15;
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.42), potMat);
  rim.position.y = 0.30;
  rim.castShadow = true;
  g.add(rim);

  const soil = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.03, 0.32),
    stemMat
  );
  soil.position.y = 0.315;
  g.add(soil);

  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.38, 0.068), stemMat);
  stem.position.y = 0.49;
  stem.castShadow = true;
  g.add(stem);

  const leafClusters: Array<[number, number, number, number, number, number, THREE.Material]> = [
    [0, 0.64, 0, 0.36, 0.24, 0.36, leafMatA],
    [-0.15, 0.58, 0.11, 0.21, 0.16, 0.21, leafMatB],
    [0.15, 0.74, -0.07, 0.23, 0.19, 0.23, leafMatB],
    [-0.06, 0.84, -0.10, 0.18, 0.17, 0.18, leafMatA],
    [0.06, 0.90, 0.06, 0.19, 0.18, 0.19, leafMatA],
  ];
  for (const [lx, ly, lz, lw, lh, ld, mat] of leafClusters) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, ld), mat);
    m.position.set(lx, ly, lz);
    m.castShadow = true;
    g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

const HAIR_COLORS = ['#2E3440', '#3E3630', '#4A433D', '#374151', '#544538'];
const TROUSER_COLORS = ['#334155', '#475569', '#2E3A4D', '#3F4A59'];
const SHOE_COLOR = '#1E293B';

/**
 * 接地感のあるミニチュア建築フィギュア（顔なし・すね・靴・首・髪キャップ付き）
 * 原点 y = 0 が「座面との接触高さ」となるため、椅子 (0.44) / ソファ (0.42) / ベンチ (0.33) にぴったり座る。
 */
export function buildMiniatureAvatar(
  isMe: boolean,
  seedIndex: number,
  skinMat: THREE.Material
): { group: THREE.Group; rightArmPivot: THREE.Group; leftArmPivot: THREE.Group } {
  const group = new THREE.Group();

  const torsoColor = isMe ? '#2563EB' : '#059669';
  const accentColor = isMe ? '#1D4ED8' : '#047857';
  const torsoMat = new THREE.MeshStandardMaterial({ color: torsoColor, roughness: 0.7 });
  const collarMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.85 });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: TROUSER_COLORS[seedIndex % TROUSER_COLORS.length],
    roughness: 0.82,
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: SHOE_COLOR, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: HAIR_COLORS[seedIndex % HAIR_COLORS.length],
    roughness: 0.78,
  });

  // 太もも（座面 y=0 のすぐ上）
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.13, 0.34), trouserMat);
    thigh.position.set(side * 0.105, 0.065, -0.10);
    thigh.castShadow = true;
    group.add(thigh);

    // すね（座面下へ伸びて床に着く）
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.32, 0.135), trouserMat);
    shin.position.set(side * 0.105, -0.12, -0.22);
    shin.castShadow = true;
    group.add(shin);

    // 靴（つま先を前へ）
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.085, 0.21), shoeMat);
    shoe.position.set(side * 0.105, -0.30, -0.26);
    shoe.castShadow = true;
    group.add(shoe);
  }

  // 胴体（上着＋丸みを帯びた肩の印象＋白い襟元）
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 0.27), torsoMat);
  torso.position.set(0, 0.35, 0.02);
  torso.castShadow = true;
  group.add(torso);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.20), collarMat);
  collar.position.set(0, 0.59, 0.01);
  group.add(collar);

  // 首
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), skinMat);
  neck.position.set(0, 0.63, 0.01);
  group.add(neck);

  // 頭（顔なし・清潔な建築フィギュア）
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.28, 0.28), skinMat);
  head.position.set(0, 0.80, 0.01);
  head.castShadow = true;
  group.add(head);

  // 髪キャップ（後ろ髪とトップでシルエットに愛着を出す）
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.308, 0.09, 0.30), hairMat);
  hairTop.position.set(0, 0.925, 0.015);
  hairTop.castShadow = true;
  group.add(hairTop);

  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.308, 0.22, 0.08), hairMat);
  hairBack.position.set(0, 0.80, 0.125);
  hairBack.castShadow = true;
  group.add(hairBack);

  // 左腕
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.275, 0.51, 0.01);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.105, 0.34), torsoMat);
  leftArm.position.set(0, -0.08, -0.15);
  leftArm.rotation.x = 0.26;
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);
  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), skinMat);
  leftHand.position.set(0, -0.125, -0.32);
  leftArmPivot.add(leftHand);
  group.add(leftArmPivot);

  // 右腕（筆記モーション用）
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.275, 0.51, 0.01);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.105, 0.34), torsoMat);
  rightArm.position.set(0, -0.08, -0.15);
  rightArm.rotation.x = 0.26;
  rightArm.castShadow = true;
  rightArmPivot.add(rightArm);
  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), skinMat);
  rightHand.position.set(0, -0.125, -0.32);
  rightArmPivot.add(rightHand);

  // 小さなペン（手元に控えめに）
  const heldPen = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.018, 0.16),
    new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.45 })
  );
  heldPen.position.set(-0.02, -0.11, -0.34);
  heldPen.rotation.x = -0.35;
  rightArmPivot.add(heldPen);

  group.add(rightArmPivot);

  return { group, rightArmPivot, leftArmPivot };
}

const MUG_COLORS = ['#FFFFFF', '#DBEAFE', '#D1FAE5', '#FDE68A', '#E2E8F0'];
const STICKY_COLORS = ['#FEF08A', '#BAE6FD', '#BBF7D0', '#FED7AA'];

/**
 * 席ごとに少しずつ異なる小物（マグの色、ペン立て、電卓、付箋、ミニサボテン等）を配置
 * すべてテーブル奥行き内 (z ∈ [-0.58, -1.40]) に厳密に収める。
 */
export function buildSeatProps(
  seatGroup: THREE.Group,
  seedIndex: number,
  isMe: boolean,
  tabletopSurfaceY: number,
  lampMetalMat: THREE.Material,
  plantLeafMat: THREE.Material
): void {
  const mugColor = isMe ? '#EFF6FF' : MUG_COLORS[seedIndex % MUG_COLORS.length];
  const mugMat = new THREE.MeshStandardMaterial({
    color: mugColor,
    roughness: 0.36,
    metalness: 0.04,
  });

  // 陶器のマグカップ（少しだけ席ごとに位置と向きに揺らぎ）
  const mugJitterX = ((seedIndex % 3) - 1) * 0.03;
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.105, 12), mugMat);
  mug.position.set(-0.50 + mugJitterX, tabletopSurfaceY + 0.053, -0.72);
  mug.castShadow = true;
  seatGroup.add(mug);

  // コーヒー／お茶の水面
  const drink = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 0.01, 10),
    new THREE.MeshBasicMaterial({ color: seedIndex % 2 === 0 ? '#6F4E37' : '#85A374' })
  );
  drink.position.set(-0.50 + mugJitterX, tabletopSurfaceY + 0.098, -0.72);
  seatGroup.add(drink);

  // 席ごとの個性アクセサリー
  const variant = seedIndex % 4;
  if (variant === 0) {
    // ペン立て＋カラフルな2本のペン
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.115, 10), lampMetalMat);
    cup.position.set(-0.34, tabletopSurfaceY + 0.058, -1.24);
    cup.castShadow = true;
    seatGroup.add(cup);
    const p1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.16, 0.016),
      new THREE.MeshStandardMaterial({ color: isMe ? '#2563EB' : '#059669' })
    );
    p1.position.set(-0.35, tabletopSurfaceY + 0.11, -1.24);
    p1.rotation.z = 0.22;
    seatGroup.add(p1);
    const p2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.145, 0.016),
      new THREE.MeshStandardMaterial({ color: '#F59E0B' })
    );
    p2.position.set(-0.32, tabletopSurfaceY + 0.10, -1.23);
    p2.rotation.z = -0.25;
    seatGroup.add(p2);
  } else if (variant === 1) {
    // スリムな電卓
    const calc = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.02, 0.20),
      new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.6 })
    );
    calc.position.set(-0.34, tabletopSurfaceY + 0.01, -1.22);
    calc.rotation.y = 0.18;
    calc.castShadow = true;
    seatGroup.add(calc);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.024, 0.055),
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.4 })
    );
    screen.position.set(-0.345, tabletopSurfaceY + 0.012, -1.275);
    screen.rotation.y = 0.18;
    seatGroup.add(screen);
  } else if (variant === 2) {
    // ミニ付箋ブロック
    const sticky = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.028, 0.11),
      new THREE.MeshStandardMaterial({
        color: STICKY_COLORS[seedIndex % STICKY_COLORS.length],
        roughness: 0.88,
      })
    );
    sticky.position.set(-0.36, tabletopSurfaceY + 0.014, -1.22);
    sticky.rotation.y = -0.24;
    sticky.castShadow = true;
    seatGroup.add(sticky);
  } else {
    // 小さな卓上サボテン／グリーン
    const miniPot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.044, 0.085, 8),
      new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 })
    );
    miniPot.position.set(-0.34, tabletopSurfaceY + 0.043, -1.24);
    miniPot.castShadow = true;
    seatGroup.add(miniPot);
    const sprout = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.068), plantLeafMat);
    sprout.position.set(-0.34, tabletopSurfaceY + 0.11, -1.24);
    sprout.castShadow = true;
    seatGroup.add(sprout);
  }
}

/**
 * 勉強時間に応じた「本＋プリント束」の山を再構築する。
 * テーブル奥行き (z ∈ [-0.44, -1.58]) に対して十分な余裕を持って配置し、空中はみ出しを完全にゼロ化。
 */
export function rebuildBookStack(
  container: THREE.Group,
  count: number,
  isMe: boolean,
  goalReached: boolean,
  isDark: boolean,
  tableTopSurfaceY: number
): void {
  while (container.children.length > 0) {
    const child = container.children[0];
    disposeObjectTreeLocal(child);
    container.remove(child);
  }
  if (count <= 0) return;

  const paperPalette = isDark
    ? ['#E5ECF4', '#D7E0EC', '#EAEFF6']
    : ['#FFFFFF', '#F8FAFC', '#F1F5F9'];
  const bookPalette = isMe
    ? isDark
      ? ['#4A8BFF', '#64748B', '#6086B8', '#94A3B8', '#3B6FD4']
      : ['#2563EB', '#64748B', '#94A3B8', '#CBD5E1', '#3B82F6']
    : isDark
      ? ['#34D399', '#64748B', '#4F8A75', '#94A3B8', '#10B981']
      : ['#008253', '#64748B', '#94A3B8', '#CBD5E1', '#10B981'];

  // テーブル内側へしっかり収まる3つの山（中央寄りにゆったりレイアウト）
  const piles: Array<{ x: number; z: number; h: number }> = [
    { x: 0.44, z: -1.12, h: tableTopSurfaceY },
    { x: 0.06, z: -1.30, h: tableTopSurfaceY },
    { x: 0.64, z: -0.82, h: tableTopSurfaceY },
  ];

  const jitter = (idx: number, seed: number) => Math.sin(idx * 12.9898 + seed * 78.233) * 0.5;

  for (let i = 0; i < count; i += 1) {
    let pileIdx = 0;
    if (i < 5) pileIdx = 0;
    else if (i < 9) pileIdx = 1;
    else if (i < 13) pileIdx = 2;
    else pileIdx = i % 3;

    const pile = piles[pileIdx];
    const isPaperBundle = i % 3 === 1 || (pileIdx === 2 && i % 2 === 0);

    const w = isPaperBundle ? 0.28 : 0.25 + Math.abs(jitter(i, 1)) * 0.04;
    const d = isPaperBundle ? 0.21 : 0.18 + Math.abs(jitter(i, 2)) * 0.03;
    const h = isPaperBundle ? 0.022 : 0.048 + (i % 2) * 0.008;

    const color = isPaperBundle
      ? paperPalette[i % paperPalette.length]
      : bookPalette[i % bookPalette.length];

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: isPaperBundle ? 0.9 : 0.68,
      metalness: 0.03,
    });

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    const ox = jitter(i, 3) * 0.022;
    const oz = jitter(i, 4) * 0.018;
    mesh.position.set(pile.x + ox, pile.h + h / 2, pile.z + oz);
    mesh.rotation.y = jitter(i, 5) * 0.13;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    container.add(mesh);

    if (!isPaperBundle) {
      const pagesMat = new THREE.MeshStandardMaterial({
        color: '#FFFEFC',
        roughness: 0.92,
      });
      const pages = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.016, h * 0.72, d - 0.02),
        pagesMat
      );
      pages.position.set(0.01, 0, 0);
      mesh.add(pages);
    }

    pile.h += h;
  }

  // 週間目標達成のご褒美：ゴールドのミニブックエンド＆栞
  if (goalReached) {
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#E5B043',
      roughness: 0.3,
      metalness: 0.65,
    });
    const bookendBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.14), goldMat);
    bookendBase.position.set(piles[0].x + 0.19, tableTopSurfaceY + 0.007, piles[0].z);
    container.add(bookendBase);

    const bookendWall = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.21, 0.12), goldMat);
    bookendWall.position.set(piles[0].x + 0.18, tableTopSurfaceY + 0.105, piles[0].z);
    bookendWall.castShadow = true;
    container.add(bookendWall);

    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.11), goldMat);
    ribbon.position.set(piles[0].x - 0.03, piles[0].h + 0.006, piles[0].z + 0.07);
    ribbon.rotation.y = 0.28;
    container.add(ribbon);
  }
}

/**
 * 小上がり境界の両面オープン・グリッド本棚（抜け感のある空間仕切り）
 */
export function buildLowBookshelfDivider(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  leafMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const depthX = 0.28;
  const widthZ = 1.96;
  const height = 0.86;
  const t = 0.038;

  // 外枠（天板・底板・前後側板）
  const top = new THREE.Mesh(new THREE.BoxGeometry(depthX, t, widthZ), woodMat);
  top.position.y = height - t / 2;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  const bot = new THREE.Mesh(new THREE.BoxGeometry(depthX, t, widthZ), woodMat);
  bot.position.y = t / 2;
  bot.castShadow = true;
  bot.receiveShadow = true;
  group.add(bot);

  for (const sz of [-widthZ / 2 + t / 2, widthZ / 2 - t / 2]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(depthX, height, t), woodMat);
    side.position.set(0, height / 2, sz);
    side.castShadow = true;
    side.receiveShadow = true;
    group.add(side);
  }

  // 中棚1段＋縦仕切り2枚（3列×2段のグリッド棚）
  const midShelf = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.01, t * 0.85, widthZ - t * 2), woodMat);
  midShelf.position.y = height * 0.5;
  midShelf.castShadow = true;
  midShelf.receiveShadow = true;
  group.add(midShelf);

  for (const dz of [-widthZ / 6, widthZ / 6]) {
    const vDiv = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.01, height - t * 2, t * 0.82), woodMat);
    vDiv.position.set(0, height / 2, dz);
    vDiv.castShadow = true;
    group.add(vDiv);
  }

  // 下部スチールフレームの控えめな蹴込みライン
  const trimBar = new THREE.Mesh(new THREE.BoxGeometry(depthX + 0.012, 0.02, widthZ + 0.012), frameMat);
  trimBar.position.y = 0.01;
  group.add(trimBar);

  // 各グリッドにミニ洋書を配置
  const bookColors = ['#3B82F6', '#059669', '#64748B', '#D97706', '#94A3B8', '#CBD5E1'];
  const bookMats = bookColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 })
  );
  const shelfYs = [t, height * 0.5 + t * 0.42];
  const cellCenters = [-widthZ / 3, 0, widthZ / 3];

  shelfYs.forEach((sy, rowIdx) => {
    cellCenters.forEach((cz, colIdx) => {
      if (rowIdx === 1 && colIdx === 1) {
        // 中央上段は抜け感＋小さなオブジェ
        const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.13, 12), frameMat);
        vase.position.set(0, sy + 0.065, cz);
        group.add(vase);
        return;
      }
      const n = 3 + ((rowIdx + colIdx) % 2);
      let bz = cz - 0.14;
      for (let b = 0; b < n; b += 1) {
        const bw = 0.05 + (b % 2) * 0.014;
        const bh = 0.21 + ((rowIdx * 3 + colIdx + b) % 3) * 0.032;
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.20, bh, bw),
          bookMats[(rowIdx * 3 + colIdx * 2 + b) % bookMats.length]
        );
        book.position.set(0, sy + bh / 2, bz);
        book.castShadow = true;
        group.add(book);
        bz += bw + 0.014;
      }
    });
  });

  // 天板上の小さな鉢植え
  const potMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.72 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.10, 14), potMat);
  pot.position.set(0, height + 0.05, -widthZ * 0.30);
  pot.castShadow = true;
  group.add(pot);

  const leafCluster = new THREE.Mesh(new THREE.DodecahedronGeometry(0.088, 0), leafMat);
  leafCluster.position.set(0, height + 0.145, -widthZ * 0.30);
  leafCluster.scale.set(1.0, 0.85, 1.0);
  leafCluster.castShadow = true;
  group.add(leafCluster);

  return group;
}

/**
 * くり抜き大窓の外壁側に取り付けるミニ張り出しベランダ
 */
export function buildCantileverBalcony(
  width: number,
  deckMat: THREE.Material,
  railMat: THREE.Material,
  potMat: THREE.Material,
  leafMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const depth = 0.56;
  const slabH = 0.075;
  const railH = 0.62;

  // ウッドデッキスラブ
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, slabH, depth), deckMat);
  deck.position.set(0, -slabH / 2, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // 下側の控えめな構造サポートブラケット
  for (const bx of [-width * 0.38, width * 0.38]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, depth * 0.72), railMat);
    bracket.position.set(bx, -slabH - 0.06, depth * 0.12);
    group.add(bracket);
  }

  // 外側トップ手すり & 両サイド手すり
  const backZ = -depth / 2 + 0.025;
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.032, 0.036), railMat);
  topRail.position.set(0, railH, backZ);
  group.add(topRail);

  for (const sx of [-width / 2 + 0.02, width / 2 - 0.02]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, depth), railMat);
    sideRail.position.set(sx, railH, 0);
    group.add(sideRail);

    const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.032, railH, 0.032), railMat);
    endPost.position.set(sx, railH / 2, backZ);
    group.add(endPost);
  }

  // 繊細な縦格子バラスター
  const postCount = Math.max(6, Math.floor(width / 0.42));
  for (let i = 1; i < postCount; i += 1) {
    const px = -width / 2 + (i / postCount) * width;
    const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.016, railH, 0.016), railMat);
    baluster.position.set(px, railH / 2, backZ);
    group.add(baluster);
  }

  // ミニマルな屋外プランター（左右2鉢）
  for (const px of [-width * 0.34, width * 0.36]) {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), potMat);
    planter.position.set(px, 0.09, -depth * 0.18);
    planter.castShadow = true;
    group.add(planter);

    for (const ox of [-0.11, 0.0, 0.11]) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.095, 0), leafMat);
      bush.position.set(px + ox, 0.23 + (ox === 0 ? 0.04 : 0), -depth * 0.18);
      bush.castShadow = true;
      group.add(bush);
    }
  }

  return group;
}

/**
 * 窓外の建築模型風ミニマルツリー
 */
export function buildArchitecturalTree(
  scale: number,
  trunkMat: THREE.Material,
  foliageMatA: THREE.Material,
  foliageMatB: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06 * scale, 0.088 * scale, 1.05 * scale, 10),
    trunkMat
  );
  trunk.position.y = 0.52 * scale;
  group.add(trunk);

  // 建築模型風の柔らかな多層クラウン（尖った円錐より自然で豊かな佇まい）
  const puffs: Array<[number, number, number, number, number, number, THREE.Material]> = [
    [0, 1.48, 0, 0.62, 0.52, 0.54, foliageMatA],
    [-0.36, 1.32, 0.08, 0.44, 0.38, 0.40, foliageMatB],
    [0.34, 1.36, -0.06, 0.42, 0.36, 0.38, foliageMatA],
    [-0.12, 1.82, -0.04, 0.40, 0.35, 0.36, foliageMatB],
    [0.16, 1.78, 0.06, 0.34, 0.30, 0.32, foliageMatA],
  ];
  puffs.forEach(([px, py, pz, sx, sy, sz, mat]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), mat);
    puff.scale.set(sx * scale, sy * scale, sz * scale);
    puff.position.set(px * scale, py * scale, pz * scale);
    group.add(puff);
  });

  return group;
}

/**
 * 建築コンター風の立体山並み（THREE.Shape + ExtrudeGeometry）
 */
export function buildMountainRidge(
  width: number,
  baseHeight: number,
  peakAmp: number,
  seed: number,
  mat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const halfW = width / 2;
  const steps = 42;

  shape.moveTo(-halfW, -6.0);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = -halfW + t * width;
    const h =
      baseHeight +
      Math.sin(t * Math.PI * 2.1 + seed) * peakAmp * 0.55 +
      Math.sin(t * Math.PI * 4.7 + seed * 1.9) * peakAmp * 0.30 +
      Math.sin(t * Math.PI * 9.3 + seed * 0.7) * peakAmp * 0.15;
    shape.lineTo(x, h);
  }
  shape.lineTo(halfW, -6.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.12);

  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);
  return group;
}

/**
 * 本物の3D三日月（外円と内円の交差からくり抜いた立体メッシュ）
 */
export function buildCrescentMoon3D(radius: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  // 外側円弧と内側くり抜き円弧で滑らかな三日月を形成
  const innerR = radius * 0.84;
  const offsetX = radius * 0.42;
  const offsetY = radius * 0.16;
  const dist = Math.hypot(offsetX, offsetY);

  // 2円の交点を算出
  const a = (radius * radius - innerR * innerR + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, radius * radius - a * a));
  const midX = (a * offsetX) / dist;
  const midY = (a * offsetY) / dist;

  const p1x = midX + (h * -offsetY) / dist;
  const p1y = midY + (h * offsetX) / dist;
  const p2x = midX - (h * -offsetY) / dist;
  const p2y = midY - (h * offsetX) / dist;

  const outerStart = Math.atan2(p1y, p1x);
  const outerEnd = Math.atan2(p2y, p2x);
  const innerStart = Math.atan2(p2y - offsetY, p2x - offsetX);
  const innerEnd = Math.atan2(p1y - offsetY, p1x - offsetX);

  shape.absarc(0, 0, radius, outerStart, outerEnd, false);
  shape.absarc(offsetX, offsetY, innerR, innerStart, innerEnd, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: false,
    curveSegments: 28,
  });
  geo.translate(0, 0, -0.04);

  return new THREE.Mesh(geo, mat);
}

/**
 * 手前壁に沿う「集中ソロブース（仕切り付きキャレルデスク）」
 * - ローカル +Z が壁側（背面）、-Z が室内側（スツール・ノート側）
 */
export function buildSoloStudyBooths(
  count: number,
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  trimMat: THREE.Material,
  ledMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const unitW = 1.12;
  const totalW = count * unitW;
  const depth = 0.62;
  const divH = 1.34;
  const deskY = 0.74;
  const shelfY = 1.16;
  const panelT = 0.042;

  // 背面パネル（壁側にぴったり接地）
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(totalW, divH, panelT), trimMat);
  backPanel.position.set(0, divH / 2, depth / 2 - panelT / 2);
  backPanel.receiveShadow = true;
  group.add(backPanel);

  // 仕切り側板（count + 1枚）
  for (let i = 0; i <= count; i += 1) {
    const px = -totalW / 2 + i * unitW;
    const div = new THREE.Mesh(new THREE.BoxGeometry(panelT, divH, depth), trimMat);
    div.position.set(px, divH / 2, 0);
    div.castShadow = true;
    div.receiveShadow = true;
    group.add(div);
  }

  // 通し天板デスク＋上部ミニ棚＋手元間接LEDライン
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.048, depth - 0.03), woodMat);
  deskTop.position.set(0, deskY, -0.01);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  group.add(deskTop);

  const upperShelf = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.034, 0.26), woodMat);
  upperShelf.position.set(0, shelfY, depth / 2 - 0.14);
  upperShelf.castShadow = true;
  group.add(upperShelf);

  const notePageMat = registerMat(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.9 }));
  const stoolSeatMat = registerMat(new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.85 }));

  for (let i = 0; i < count; i += 1) {
    const cx = -totalW / 2 + (i + 0.5) * unitW;

    // 棚下タスクLEDライン
    const led = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.22, 0.014, 0.028), ledMat);
    led.position.set(cx, shelfY - 0.022, depth / 2 - 0.16);
    group.add(led);

    // 控えめなノート＋ペン
    const nb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.22), notePageMat);
    nb.position.set(cx - 0.04, deskY + 0.031, -0.02);
    group.add(nb);

    // 棚上の小さな本スタック
    const bookCol = i % 2 === 0 ? '#3B82F6' : '#059669';
    const bMat = registerMat(new THREE.MeshStandardMaterial({ color: bookCol, roughness: 0.78 }));
    const sBook = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.15), bMat);
    sBook.position.set(cx - 0.30, shelfY + 0.097, depth / 2 - 0.14);
    group.add(sBook);

    // シンプルなスツール（室内側 -Z）
    const stool = new THREE.Group();
    stool.position.set(cx + (i === 1 ? 0.08 : -0.04), 0, -0.46);
    const sSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.055, 16), stoolSeatMat);
    sSeat.position.y = 0.46;
    sSeat.castShadow = true;
    stool.add(sSeat);
    for (let li = 0; li < 4; li += 1) {
      const ang = (li / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.44, 6), frameMat);
      leg.position.set(Math.cos(ang) * 0.11, 0.22, Math.sin(ang) * 0.11);
      stool.add(leg);
    }
    group.add(stool);
  }

  return group;
}

/**
 * 手前壁右寄りの「エントランスドア＋掲示板＋スリム木製ロッカー」
 * - ローカル +Z が壁側、-Z が室内側
 */
export function buildEntranceDoorCorner(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  trimMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const doorW = 0.92;
  const doorH = 2.16;

  // ドア枠（上・左右）
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.12, 0.075, 0.09), frameMat);
  topFrame.position.set(0, doorH + 0.02, 0);
  group.add(topFrame);
  for (const sx of [-doorW / 2 - 0.03, doorW / 2 + 0.03]) {
    const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH + 0.05, 0.09), frameMat);
    sideFrame.position.set(sx, doorH / 2, 0);
    group.add(sideFrame);
  }

  // 白木ドア本体＋縦長スリットすりガラス＋レバーハンドル
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.055), woodMat);
  doorLeaf.position.set(0, doorH / 2, 0);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  group.add(doorLeaf);

  const glassSlit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 0.062), glassMat);
  glassSlit.position.set(0.20, 1.24, 0);
  group.add(glassSlit);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.024, 0.055), frameMat);
  handle.position.set(-0.30, 0.98, -0.04);
  group.add(handle);

  // 左隣：ミニマル掲示板＋パステルメモカード3枚
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.032), trimMat);
  board.position.set(-0.92, 1.48, -0.015);
  group.add(board);
  const memoColors = ['#FEF3C7', '#DBEAFE', '#D1FAE5'];
  memoColors.forEach((c, idx) => {
    const memoMat = registerMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    const memo = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.19, 0.012), memoMat);
    memo.position.set(-1.10 + idx * 0.18, 1.50 + (idx === 1 ? -0.04 : 0.03), -0.034);
    memo.rotation.z = (idx - 1) * 0.06;
    group.add(memo);
  });

  // 右隣：スリムな2段木製ロッカー
  const lockerX = 0.84;
  const lockerBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.38, 0.36), woodMat);
  lockerBody.position.set(lockerX, 0.69, -0.18);
  lockerBody.castShadow = true;
  lockerBody.receiveShadow = true;
  group.add(lockerBody);
  const lockerGap = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.018, 0.37), frameMat);
  lockerGap.position.set(lockerX, 0.69, -0.18);
  group.add(lockerGap);
  for (const hy of [0.56, 1.20]) {
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.028), frameMat);
    knob.position.set(lockerX - 0.14, hy, -0.37);
    group.add(knob);
  }

  return group;
}

/**
 * 右壁手前の「セルフ・カフェカウンター（ドリンクバー）」
 * - ローカル +X が壁側、-X が室内側
 */
export function buildSelfCafeCounter(
  woodMat: THREE.Material,
  frameMat: THREE.Material,
  accentMat: THREE.Material,
  mugMat: THREE.Material,
  registerMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const widthZ = 1.24;
  const depthX = 0.48;
  const height = 0.88;

  // キャビネット本体＋白木天板
  const cabinetMat = registerMat(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.86 }));
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(depthX - 0.04, height - 0.045, widthZ - 0.04), cabinetMat);
  cabinet.position.set(0.01, (height - 0.045) / 2, 0);
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  group.add(cabinet);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(depthX + 0.03, 0.048, widthZ), woodMat);
  counterTop.position.set(0, height - 0.024, 0);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  group.add(counterTop);

  // ミニマルなコーヒーマシン
  const brewerBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.22), frameMat);
  brewerBase.position.set(0.04, height + 0.02, -0.26);
  brewerBase.castShadow = true;
  group.add(brewerBase);
  const brewerBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.20), frameMat);
  brewerBody.position.set(0.10, height + 0.17, -0.26);
  brewerBody.castShadow = true;
  group.add(brewerBody);
  const carafeMat = registerMat(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.28, metalness: 0.18 }));
  const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.12, 12), carafeMat);
  carafe.position.set(-0.02, height + 0.10, -0.26);
  group.add(carafe);

  // 重ねたマグカップ＆トレー
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.36), accentMat);
  tray.position.set(-0.02, height + 0.008, 0.22);
  group.add(tray);
  for (const [mz, my] of [
    [0.14, height + 0.058],
    [0.26, height + 0.058],
    [0.20, height + 0.138],
  ]) {
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.082, 12), mugMat);
    mug.position.set(-0.02, my, mz);
    mug.castShadow = true;
    group.add(mug);
  }

  // 壁掛けメニューボード＆ミニ棚レール
  const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.62), frameMat);
  menuFrame.position.set(depthX / 2 - 0.015, 1.50, -0.02);
  group.add(menuFrame);
  const menuMat = registerMat(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.9 }));
  const menuFace = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.36, 0.56), menuMat);
  menuFace.position.set(depthX / 2 - 0.018, 1.50, -0.02);
  group.add(menuFace);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, widthZ - 0.14), accentMat);
  rail.position.set(depthX / 2 - 0.025, 1.18, 0);
  group.add(rail);

  return group;
}

export interface DistantTownscapeParts {
  group: THREE.Group;
  trainGroup: THREE.Group;
  beaconMesh: THREE.Mesh;
}

/**
 * 窓の外に広がる3D街並み・高架鉄道（走るミニ電車）・遠方ランドマークタワー
 */
export function buildDistantTownscape(
  bodyMat: THREE.Material,
  roofMat: THREE.Material,
  windowGlowMat: THREE.Material,
  bridgeMat: THREE.Material,
  towerMat: THREE.Material,
  beaconMat: THREE.Material,
  trainBodyMat: THREE.Material,
  trainWindowMat: THREE.Material
): DistantTownscapeParts {
  const group = new THREE.Group();

  // 決定的な疑似乱数で自然な街並みを配置
  const rand = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // 1) 谷間に並ぶ多様な建築シルエット（切妻屋根の住宅・中層マンション・オフィス棟）
  let cursorX = -12.6;
  let idx = 0;
  while (cursorX < 12.6) {
    const r1 = rand(idx * 3 + 1);
    const r2 = rand(idx * 3 + 2);
    const r3 = rand(idx * 3 + 3);

    const bw = 0.34 + r1 * 0.44;
    const bd = 0.28 + r2 * 0.24;
    const isTower = r3 > 0.78;
    const isHouse = r3 < 0.36;
    const bh = isTower
      ? 0.92 + r1 * 0.62
      : isHouse
        ? 0.32 + r2 * 0.22
        : 0.52 + r2 * 0.44;
    const bz = (r2 - 0.5) * 0.55;
    const baseY = -1.18;

    const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bodyMat);
    bldg.position.set(cursorX + bw / 2, baseY + bh / 2, bz);
    group.add(bldg);

    if (isHouse) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(bw * 0.72, 0.22, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(cursorX + bw / 2, baseY + bh + 0.11, bz);
      group.add(roof);
    } else if (isTower) {
      const pent = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.55, 0.12, bd * 0.55), roofMat);
      pent.position.set(cursorX + bw / 2, baseY + bh + 0.06, bz);
      group.add(pent);
      if (r1 > 0.55) {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.26, 6), towerMat);
        ant.position.set(cursorX + bw / 2 + bw * 0.12, baseY + bh + 0.24, bz);
        group.add(ant);
      }
    } else {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.02, 0.03, bd + 0.02), roofMat);
      cap.position.set(cursorX + bw / 2, baseY + bh + 0.015, bz);
      group.add(cap);
    }

    // 建物正面（+Z）の小さな灯る窓グリッド
    const cols = Math.max(2, Math.floor(bw / 0.14));
    const rows = Math.max(2, Math.floor((bh - 0.12) / 0.15));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const litRoll = rand(idx * 37 + r * 11 + c * 5);
        if (litRoll < 0.56) continue;
        const wx = cursorX + ((c + 0.5) / cols) * (bw - 0.08) + 0.04;
        const wy = baseY + 0.14 + r * 0.145;
        if (wy > baseY + bh - 0.08) continue;
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.068), windowGlowMat);
        win.position.set(wx, wy, bz + bd / 2 + 0.006);
        group.add(win);
      }
    }

    cursorX += bw + 0.07 + r2 * 0.18;
    idx += 1;
  }

  // 2) 谷間を横切る高架鉄道＆橋脚
  const bridgeY = -0.58;
  const bridgeZ = 0.42;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 0.055, 0.14), bridgeMat);
  deck.position.set(0, bridgeY, bridgeZ);
  group.add(deck);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(28, 0.036, 0.02), bridgeMat);
  parapet.position.set(0, bridgeY + 0.042, bridgeZ + 0.065);
  group.add(parapet);

  for (let px = -12.0; px <= 12.0; px += 1.65) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.12), bridgeMat);
    pier.position.set(px, bridgeY - 0.38, bridgeZ);
    group.add(pier);
  }

  // 3) 高架の上を静かに走る3両編成のシルエット電車（温かい車内灯付き）
  const trainGroup = new THREE.Group();
  trainGroup.position.set(-10, bridgeY + 0.082, bridgeZ + 0.01);
  for (let car = 0; car < 3; car += 1) {
    const cx = (car - 1) * 0.56;
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.11, 0.09), trainBodyMat);
    carBody.position.set(cx, 0, 0);
    trainGroup.add(carBody);

    for (let w = 0; w < 4; w += 1) {
      const wx = cx - 0.165 + w * 0.11;
      const wMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.044), trainWindowMat);
      wMesh.position.set(wx, 0.008, 0.048);
      trainGroup.add(wMesh);
    }
  }
  group.add(trainGroup);

  // 4) 遠方のスリムなランドマークタワー（窓中央の抜けに見える位置・展望デッキ＋点滅航空灯）
  const towerGroup = new THREE.Group();
  towerGroup.position.set(-1.65, -0.95, -0.58);
  const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.18, 0.78, 8), towerMat);
  tBase.position.y = 0.39;
  towerGroup.add(tBase);
  const tObs = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.12, 12), towerMat);
  tObs.position.y = 0.80;
  towerGroup.add(tObs);
  const tObsGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.04, 12), windowGlowMat);
  tObsGlow.position.y = 0.80;
  towerGroup.add(tObsGlow);
  const tSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.048, 0.72, 8), towerMat);
  tSpire.position.y = 1.22;
  towerGroup.add(tSpire);
  const beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), beaconMat);
  beaconMesh.position.y = 1.60;
  towerGroup.add(beaconMesh);
  group.add(towerGroup);

  return { group, trainGroup, beaconMesh };
}
