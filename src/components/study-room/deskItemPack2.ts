import * as THREE from 'three';
import { registerVoxelItemBuilders } from './deskItemRegistry';

/**
 * 拡張アイテムパック2（全28種）
 * - 壁掛けアイテム 10種：原点 (0,0,0) 中心、背面 z = 0、+Z 方向へ突出
 * - 卓上小物 18種：接地面 y = 0、コンパクトスケール（~0.14–0.26m）
 */
registerVoxelItemBuilders({
  // ════════════════════════════════════════════════════════════════
  // 壁掛けアイテム（10種）
  // ════════════════════════════════════════════════════════════════

  // ── 1. ミニ書道掛け軸（国語・壁掛け） ──
  jp_wall_kakejiku: (g, { vx, makeMat, palette }) => {
    const brocade = makeMat('#3B4B59', { roughness: 0.9 });
    const brocadeGold = makeMat('#9E8354', { roughness: 0.72, metalness: 0.25 });
    const paper = makeMat('#F6F0E1', { roughness: 0.92 });
    const ink = makeMat('#1D1F24', { roughness: 0.85 });
    const vermilion = makeMat('#C8443A', { roughness: 0.75 });
    const cord = makeMat('#7B5B3A', { roughness: 0.88 });

    // 掛け紐と釘
    vx(g, palette.brass, 0.018, 0.018, 0.022, 0, 0.195, 0.011, { cast: false });
    vx(g, cord, 0.125, 0.008, 0.008, -0.052, 0.172, 0.014, { rz: 0.42, cast: false });
    vx(g, cord, 0.125, 0.008, 0.008, 0.052, 0.172, 0.014, { rz: -0.42, cast: false });

    // 上軸・下軸（木製ロール＋金軸先）
    vx(g, palette.woodDark, 0.24, 0.020, 0.024, 0, 0.145, 0.012);
    vx(g, palette.brass, 0.016, 0.022, 0.026, -0.128, 0.145, 0.013);
    vx(g, palette.brass, 0.016, 0.022, 0.026, 0.128, 0.145, 0.013);

    vx(g, palette.woodDark, 0.27, 0.024, 0.028, 0, -0.182, 0.014);
    vx(g, palette.brass, 0.020, 0.026, 0.030, -0.145, -0.182, 0.015);
    vx(g, palette.brass, 0.020, 0.026, 0.030, 0.145, -0.182, 0.015);

    // 表装（裂地）＋金縁ライン
    vx(g, brocade, 0.22, 0.315, 0.012, 0, -0.018, 0.006);
    vx(g, brocadeGold, 0.194, 0.236, 0.006, 0, -0.014, 0.015, { cast: false });

    // 和紙本紙
    vx(g, paper, 0.176, 0.218, 0.006, 0, -0.014, 0.019, { cast: false });

    // 縦書きの墨筆文字（ボクセル表現：「心」／「静」）
    vx(g, ink, 0.016, 0.056, 0.004, 0, 0.048, 0.024, { rz: -0.06, cast: false });
    vx(g, ink, 0.056, 0.014, 0.004, 0.004, 0.066, 0.024, { cast: false });
    vx(g, ink, 0.042, 0.012, 0.004, -0.002, 0.042, 0.024, { rz: 0.12, cast: false });

    vx(g, ink, 0.052, 0.012, 0.004, 0, -0.004, 0.024, { cast: false });
    vx(g, ink, 0.016, 0.062, 0.004, -0.018, -0.030, 0.024, { rz: 0.15, cast: false });
    vx(g, ink, 0.014, 0.048, 0.004, 0.022, -0.028, 0.024, { rz: -0.22, cast: false });
    vx(g, ink, 0.048, 0.014, 0.004, 0.004, -0.056, 0.024, { cast: false });

    // 朱印（落款）
    vx(g, vermilion, 0.022, 0.022, 0.005, -0.052, -0.088, 0.024, { cast: false });
    // 風鎮（下部の飾り）
    vx(g, palette.gold, 0.014, 0.024, 0.014, -0.082, -0.158, 0.022, { cast: false });
    vx(g, palette.gold, 0.014, 0.024, 0.014, 0.082, -0.158, 0.022, { cast: false });
  },

  // ── 2. 北欧ミニ掛け時計（算数・数学・壁掛け） ──
  ma_wall_clock: (g, { vx, makeMat, addVoxelRing, palette }) => {
    const oak = makeMat('#C8A276', { roughness: 0.78 });
    const face = makeMat('#F8F5EE', { roughness: 0.85 });
    const charcoal = makeMat('#2D3642', { roughness: 0.55 });
    const accent = makeMat('#D26A53', { roughness: 0.5 });

    // 背板＆厚みのあるオーク木枠
    vx(g, oak, 0.25, 0.25, 0.026, 0, 0, 0.013);
    vx(g, oak, 0.30, 0.19, 0.026, 0, 0, 0.013);
    vx(g, oak, 0.19, 0.30, 0.026, 0, 0, 0.013);

    const frameGroup = new THREE.Group();
    frameGroup.position.set(0, 0, 0.032);
    addVoxelRing(frameGroup, oak, 0.145, 0.028, 16, 'xy');
    g.add(frameGroup);

    // 文字盤
    vx(g, face, 0.22, 0.22, 0.012, 0, 0, 0.028, { cast: false });
    vx(g, face, 0.26, 0.15, 0.012, 0, 0, 0.028, { cast: false });
    vx(g, face, 0.15, 0.26, 0.012, 0, 0, 0.028, { cast: false });

    // 12個のインデックス
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2;
      const isMajor = i % 3 === 0;
      const r = 0.106;
      vx(
        g,
        isMajor ? charcoal : palette.slate,
        isMajor ? 0.012 : 0.008,
        isMajor ? 0.026 : 0.014,
        0.005,
        Math.sin(ang) * r,
        Math.cos(ang) * r,
        0.037,
        { rz: -ang, cast: false }
      );
    }

    // 時針・分針（10時10分）・秒針
    vx(g, charcoal, 0.014, 0.068, 0.006, -0.024, 0.018, 0.042, { rz: 0.92, cast: false });
    vx(g, charcoal, 0.010, 0.094, 0.006, 0.034, 0.028, 0.046, { rz: -0.82, cast: false });
    vx(g, accent, 0.006, 0.104, 0.005, 0.006, -0.030, 0.050, { rz: 2.95, cast: false });
    vx(g, palette.brass, 0.020, 0.020, 0.014, 0, 0, 0.048, { cast: false });
  },

  // ── 3. カレッジペナント旗（英語・壁掛け） ──
  en_wall_pennant: (g, { vx, makeMat, palette }) => {
    const navy = makeMat('#243B64', { roughness: 0.86 });
    const stripe = makeMat('#E6DEC8', { roughness: 0.84 });
    const gold = makeMat('#D9AF5B', { roughness: 0.55 });
    const crimson = makeMat('#A9383E', { roughness: 0.82 });

    // 左端の木製ポール
    vx(g, palette.woodDark, 0.018, 0.245, 0.020, -0.175, 0, 0.010);
    vx(g, palette.brass, 0.024, 0.018, 0.024, -0.175, 0.128, 0.012);
    vx(g, palette.brass, 0.024, 0.018, 0.024, -0.175, -0.128, 0.012);

    // 三角ペナント（段階幅のボクセルでシャープに形成）
    const slices = 11;
    for (let i = 0; i < slices; i += 1) {
      const t = i / (slices - 1);
      const h = 0.20 * (1 - t) + 0.020;
      const w = 0.034;
      const x = -0.150 + i * 0.032;
      vx(g, i === 0 ? crimson : navy, w, h, 0.014, x, 0, 0.008);
      // 上下縁のクリームトリム
      if (i > 0 && i < slices - 1) {
        vx(g, stripe, w, 0.012, 0.005, x, h / 2 - 0.006, 0.017, { cast: false });
        vx(g, stripe, w, 0.012, 0.005, x, -h / 2 + 0.006, 0.017, { cast: false });
      }
    }

    // 盾エンブレム & ライン文字
    vx(g, gold, 0.056, 0.068, 0.006, -0.095, 0.002, 0.018, { cast: false });
    vx(g, crimson, 0.040, 0.048, 0.006, -0.095, 0.004, 0.022, { cast: false });
    vx(g, stripe, 0.016, 0.024, 0.005, -0.095, 0.004, 0.026, { cast: false });

    // 英字ブロック風の飾りバー
    vx(g, stripe, 0.012, 0.048, 0.005, -0.035, 0, 0.018, { cast: false });
    vx(g, stripe, 0.022, 0.010, 0.005, -0.030, 0.018, 0.018, { cast: false });
    vx(g, stripe, 0.022, 0.010, 0.005, -0.030, 0, 0.018, { cast: false });
    vx(g, stripe, 0.022, 0.010, 0.005, -0.030, -0.018, 0.018, { cast: false });

    vx(g, gold, 0.012, 0.040, 0.005, 0.008, 0, 0.018, { cast: false });
    vx(g, gold, 0.012, 0.032, 0.005, 0.042, 0, 0.018, { cast: false });
    vx(g, stripe, 0.014, 0.014, 0.005, 0.082, 0, 0.018, { rz: 0.78, cast: false });

    // タッセル紐（左上下）
    vx(g, stripe, 0.032, 0.010, 0.010, -0.172, 0.082, 0.018, { cast: false });
    vx(g, stripe, 0.032, 0.010, 0.010, -0.172, -0.082, 0.018, { cast: false });
  },

  // ── 4. ボタニカル標本額（理科・壁掛け） ──
  sc_wall_botanical: (g, { vx, makeMat, palette }) => {
    const bgPaper = makeMat('#F2EBD9', { roughness: 0.92 });
    const leafDark = makeMat('#3B6D4E', { roughness: 0.76 });
    const leafMid = makeMat('#5A9364', { roughness: 0.74 });
    const leafTip = makeMat('#81B67D', { roughness: 0.74 });
    const stem = makeMat('#5F5137', { roughness: 0.85 });
    const tape = makeMat('#E3D7BC', { roughness: 0.88 });

    // 木枠フレーム（4辺）
    vx(g, palette.woodDark, 0.28, 0.022, 0.032, 0, 0.169, 0.016);
    vx(g, palette.woodDark, 0.28, 0.022, 0.032, 0, -0.169, 0.016);
    vx(g, palette.woodDark, 0.022, 0.36, 0.032, -0.129, 0, 0.016);
    vx(g, palette.woodDark, 0.022, 0.36, 0.032, 0.129, 0, 0.016);

    // 台紙
    vx(g, bgPaper, 0.24, 0.32, 0.012, 0, 0, 0.006, { cast: false });
    // 内側の細い飾り線
    vx(g, palette.brass, 0.20, 0.006, 0.004, 0, 0.132, 0.014, { cast: false });
    vx(g, palette.brass, 0.20, 0.006, 0.004, 0, -0.132, 0.014, { cast: false });

    // 押し葉のシダ標本
    vx(g, stem, 0.010, 0.21, 0.006, 0, -0.004, 0.016, { rz: -0.08, cast: false });
    const pairs = [
      { y: -0.068, w: 0.072, ang: 0.45 },
      { y: -0.032, w: 0.064, ang: 0.42 },
      { y: 0.006, w: 0.056, ang: 0.38 },
      { y: 0.044, w: 0.044, ang: 0.34 },
      { y: 0.078, w: 0.030, ang: 0.28 },
    ];
    for (let i = 0; i < pairs.length; i += 1) {
      const p = pairs[i];
      const m = i < 2 ? leafDark : i < 4 ? leafMid : leafTip;
      vx(g, m, p.w, 0.018, 0.006, -p.w * 0.48 - 0.004, p.y, 0.018, { rz: -p.ang, cast: false });
      vx(g, m, p.w, 0.018, 0.006, p.w * 0.48 + 0.004, p.y + 0.006, 0.018, { rz: p.ang, cast: false });
    }
    vx(g, leafTip, 0.024, 0.028, 0.006, 0.008, 0.106, 0.018, { rz: -0.12, cast: false });

    // マスキングテープ風留め具
    vx(g, tape, 0.042, 0.014, 0.004, -0.004, -0.048, 0.023, { rz: -0.22, cast: false });
    // ラベルプレート
    vx(g, palette.cream, 0.11, 0.026, 0.004, 0.042, -0.108, 0.016, { cast: false });
    vx(g, stem, 0.074, 0.005, 0.003, 0.042, -0.108, 0.020, { cast: false });

    // ガラスカバー
    vx(g, palette.glass, 0.238, 0.318, 0.006, 0, 0, 0.028, { cast: false });
  },

  // ── 5. 世界地図タペストリー（社会・壁掛け） ──
  so_wall_tapestry: (g, { vx, makeMat, palette }) => {
    const linen = makeMat('#E9DCC0', { roughness: 0.92 });
    const sea = makeMat('#5D8296', { roughness: 0.88 });
    const land = makeMat('#99845B', { roughness: 0.85 });
    const landDark = makeMat('#7B6A49', { roughness: 0.85 });
    const fringe = makeMat('#D5C6A3', { roughness: 0.94 });

    // 掛け紐
    vx(g, palette.brass, 0.016, 0.016, 0.018, 0, 0.175, 0.009, { cast: false });
    vx(g, palette.woodMid, 0.18, 0.007, 0.007, -0.078, 0.155, 0.012, { rz: 0.26, cast: false });
    vx(g, palette.woodMid, 0.18, 0.007, 0.007, 0.078, 0.155, 0.012, { rz: -0.26, cast: false });

    // 上下木バー
    vx(g, palette.woodDark, 0.41, 0.020, 0.024, 0, 0.132, 0.012);
    vx(g, palette.woodDark, 0.41, 0.018, 0.022, 0, -0.128, 0.011);

    // 麻布キャンバス＋海面マップ
    vx(g, linen, 0.38, 0.246, 0.012, 0, 0.002, 0.006);
    vx(g, sea, 0.348, 0.206, 0.005, 0, 0.004, 0.014, { cast: false });

    // 大陸シルエット（北米・南米・ユーラシア・アフリカ・豪州）
    vx(g, land, 0.082, 0.056, 0.005, -0.106, 0.044, 0.018, { cast: false });
    vx(g, landDark, 0.046, 0.068, 0.005, -0.074, -0.032, 0.018, { cast: false });
    vx(g, land, 0.134, 0.062, 0.005, 0.048, 0.048, 0.018, { cast: false });
    vx(g, landDark, 0.058, 0.072, 0.005, 0.006, -0.024, 0.018, { cast: false });
    vx(g, land, 0.048, 0.034, 0.005, 0.122, -0.050, 0.018, { cast: false });

    // 羅針盤マーカー（右下）
    vx(g, palette.gold, 0.028, 0.028, 0.004, -0.138, -0.066, 0.019, { rz: 0.78, cast: false });
    vx(g, palette.cream, 0.012, 0.012, 0.004, -0.138, -0.066, 0.021, { cast: false });

    // 下部の房フリンジ
    for (let i = -5; i <= 5; i += 1) {
      vx(g, fringe, 0.012, 0.028, 0.008, i * 0.032, -0.148, 0.010, { cast: false });
    }
  },

  // ── 6. ネオンサイン「FOCUS」（情報・壁掛け・アニメーション） ──
  in_wall_neon: (g, { vx, makeMat }) => {
    const acrylic = makeMat('#18212C', { roughness: 0.32, metalness: 0.25 });
    const border = makeMat('#2B394A', { roughness: 0.45, metalness: 0.3 });
    const neonCyan = makeMat('#5FF0FF', {
      roughness: 0.18,
      emissive: '#38E0F8',
      emissiveIntensity: 0.85,
    });
    const neonPink = makeMat('#FF7AD1', {
      roughness: 0.18,
      emissive: '#F554BA',
      emissiveIntensity: 0.8,
    });

    // ダークアクリルバックパネル
    vx(g, border, 0.41, 0.16, 0.018, 0, 0, 0.009);
    vx(g, acrylic, 0.39, 0.14, 0.010, 0, 0, 0.020, { cast: false });

    // ネオン発光チューブグループ（pulse アニメーション）
    const glowGroup = new THREE.Group();
    glowGroup.position.set(0, 0, 0.032);

    const addTube = (
      mat: THREE.Material,
      w: number,
      h: number,
      x: number,
      y: number,
      phase = 0
    ) => {
      const m = vx(glowGroup, mat, w, h, 0.014, x, y, 0, { cast: false });
      m.userData.animateKind = 'pulse';
      m.userData.animSpeed = 1.6;
      m.userData.animPhase = phase;
    };

    // F
    addTube(neonCyan, 0.012, 0.072, -0.148, 0, 0);
    addTube(neonCyan, 0.038, 0.012, -0.132, 0.030, 0);
    addTube(neonCyan, 0.030, 0.012, -0.136, 0.002, 0);
    // O
    addTube(neonCyan, 0.012, 0.072, -0.088, 0, 0.3);
    addTube(neonCyan, 0.012, 0.072, -0.048, 0, 0.3);
    addTube(neonCyan, 0.048, 0.012, -0.068, 0.030, 0.3);
    addTube(neonCyan, 0.048, 0.012, -0.068, -0.030, 0.3);
    // C
    addTube(neonCyan, 0.012, 0.072, -0.016, 0, 0.6);
    addTube(neonCyan, 0.042, 0.012, 0.002, 0.030, 0.6);
    addTube(neonCyan, 0.042, 0.012, 0.002, -0.030, 0.6);
    // U
    addTube(neonCyan, 0.012, 0.072, 0.046, 0, 0.9);
    addTube(neonCyan, 0.012, 0.072, 0.086, 0, 0.9);
    addTube(neonCyan, 0.048, 0.012, 0.066, -0.030, 0.9);
    // S
    addTube(neonCyan, 0.044, 0.012, 0.134, 0.030, 1.2);
    addTube(neonCyan, 0.012, 0.034, 0.116, 0.016, 1.2);
    addTube(neonCyan, 0.044, 0.012, 0.134, 0, 1.2);
    addTube(neonCyan, 0.012, 0.034, 0.152, -0.016, 1.2);
    addTube(neonCyan, 0.044, 0.012, 0.134, -0.030, 1.2);

    // アンダーライン（ピンクネオン）
    addTube(neonPink, 0.33, 0.010, 0, -0.056, 2.0);
    g.add(glowGroup);
  },

  // ── 7. 壁掛け多肉プランター（家庭科・壁掛け） ──
  hw_wall_succulent: (g, { vx, makeMat, palette }) => {
    const soil = makeMat('#5A4433', { roughness: 0.95 });
    const sag1 = makeMat('#6AA580', { roughness: 0.72 });
    const sag2 = makeMat('#88C299', { roughness: 0.72 });
    const sag3 = makeMat('#B5DEC0', { roughness: 0.70 });
    const rose = makeMat('#D99A9E', { roughness: 0.76 });

    // 六角形風木製壁掛けプランターフレーム
    vx(g, palette.woodMid, 0.29, 0.22, 0.034, 0, 0, 0.017);
    vx(g, palette.woodDark, 0.25, 0.18, 0.016, 0, 0, 0.028, { cast: false });
    // 土台面
    vx(g, soil, 0.23, 0.16, 0.014, 0, 0, 0.036, { cast: false });

    // 木枠フロントエッジ（厚み・立体感）
    vx(g, palette.woodLight, 0.29, 0.022, 0.056, 0, 0.105, 0.028);
    vx(g, palette.woodLight, 0.29, 0.022, 0.056, 0, -0.105, 0.028);
    vx(g, palette.woodLight, 0.022, 0.22, 0.056, -0.138, 0, 0.028);
    vx(g, palette.woodLight, 0.022, 0.22, 0.056, 0.138, 0, 0.028);

    // 多肉ロゼット群（複数色＆レイヤー）
    const addRosette = (cx: number, cy: number, r: number, matMain: THREE.Material, matCore: THREE.Material) => {
      vx(g, matMain, r * 1.9, r * 0.85, 0.028, cx, cy, 0.052, { rz: 0.2 });
      vx(g, matMain, r * 0.85, r * 1.9, 0.028, cx, cy, 0.052, { rz: 0.2 });
      vx(g, matCore, r * 1.05, r * 1.05, 0.030, cx, cy, 0.064, { rz: 0.78 });
    };

    addRosette(-0.068, 0.028, 0.036, sag1, sag3);
    addRosette(0.052, 0.034, 0.030, sag2, rose);
    addRosette(-0.012, -0.028, 0.038, sag1, sag2);
    addRosette(0.082, -0.032, 0.024, sag2, sag3);
    // 垂れるグリーンネックレス
    vx(g, sag1, 0.016, 0.054, 0.016, -0.095, -0.055, 0.058, { cast: false });
    vx(g, sag2, 0.014, 0.042, 0.014, -0.095, -0.105, 0.056, { cast: false });
    vx(g, sag3, 0.014, 0.014, 0.014, -0.095, -0.135, 0.055, { cast: false });
  },

  // ── 8. ドライフラワーリース（その他・壁掛け） ──
  ot_wall_wreath: (g, { vx, makeMat, addVoxelRing }) => {
    const twig = makeMat('#6D5239', { roughness: 0.92 });
    const eucalyptus = makeMat('#7B9A84', { roughness: 0.82 });
    const lavender = makeMat('#B59BC7', { roughness: 0.80 });
    const creamFlower = makeMat('#F2E9D5', { roughness: 0.84 });
    const coralFlower = makeMat('#D98E7C', { roughness: 0.78 });
    const ribbon = makeMat('#C9B79C', { roughness: 0.88 });

    // 土台の枝リング
    const ringGroup = new THREE.Group();
    ringGroup.position.set(0, 0.01, 0.022);
    addVoxelRing(ringGroup, twig, 0.125, 0.024, 16, 'xy');
    addVoxelRing(ringGroup, eucalyptus, 0.130, 0.020, 14, 'xy');
    g.add(ringGroup);

    // 放射状のユーカリ葉とドライフラワー
    const petals = [lavender, creamFlower, coralFlower, eucalyptus];
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2;
      const r = 0.126 + (i % 2 === 0 ? 0.012 : -0.008);
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r + 0.01;
      const m = petals[i % petals.length];
      vx(g, m, 0.032, 0.026, 0.024, x, y, 0.042 + (i % 2) * 0.008, {
        rz: ang + 0.35,
      });
    }

    // 下部のリネンリボン
    vx(g, ribbon, 0.048, 0.024, 0.016, 0, -0.118, 0.048);
    vx(g, ribbon, 0.020, 0.078, 0.010, -0.018, -0.162, 0.044, { rz: 0.16, cast: false });
    vx(g, ribbon, 0.020, 0.070, 0.010, 0.018, -0.158, 0.044, { rz: -0.18, cast: false });
  },

  // ── 9. 星屑フェアリーガーランド（特別・壁掛け・アニメーション） ──
  sp_wall_garland: (g, { vx, makeMat, palette }) => {
    const wire = makeMat('#4D443B', { roughness: 0.65, metalness: 0.3 });
    const bulbWarm = makeMat('#FFE69A', {
      roughness: 0.22,
      emissive: '#FFC959',
      emissiveIntensity: 0.85,
    });
    const bulbCool = makeMat('#D9F2FF', {
      roughness: 0.22,
      emissive: '#8CE0FF',
      emissiveIntensity: 0.8,
    });

    // 両端の真鍮ピン
    vx(g, palette.brass, 0.018, 0.018, 0.022, -0.195, 0.095, 0.011, { cast: false });
    vx(g, palette.brass, 0.018, 0.018, 0.022, 0.195, 0.095, 0.011, { cast: false });

    // たわんだカテナリー風ワイヤー & 星ライト
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const x = -0.185 + t * 0.37;
      const sag = Math.sin(t * Math.PI) * 0.115;
      const y = 0.092 - sag;
      // ワイヤーノード
      vx(g, wire, 0.046, 0.006, 0.006, x, y, 0.020, {
        rz: (0.5 - t) * -0.55,
        cast: false,
      });

      // ぶら下がる星・電球チャーム
      if (i % 2 === 0) {
        const dropLen = 0.04 + (i === 4 ? 0.032 : 0.012);
        const charm = new THREE.Group();
        charm.position.set(x, y, 0.028);
        charm.userData.animateKind = 'wiggle';
        charm.userData.animSpeed = 1.0 + i * 0.08;
        charm.userData.animAmp = 0.09;
        charm.userData.animPhase = i * 0.7;

        vx(charm, wire, 0.005, dropLen, 0.005, 0, -dropLen / 2, 0, { cast: false });
        const starMat = i === 4 || i === 0 || i === 8 ? bulbWarm : bulbCool;
        const s1 = vx(charm, starMat, 0.028, 0.028, 0.014, 0, -dropLen, 0, { cast: false });
        const s2 = vx(charm, starMat, 0.028, 0.028, 0.014, 0, -dropLen, 0, {
          rz: Math.PI / 4,
          cast: false,
        });
        s1.userData.animateKind = 'pulse';
        s1.userData.animSpeed = 1.4;
        s1.userData.animPhase = i * 0.9;
        s2.userData.animateKind = 'pulse';
        s2.userData.animSpeed = 1.4;
        s2.userData.animPhase = i * 0.9;
        g.add(charm);
      } else {
        const bulb = vx(g, bulbWarm, 0.018, 0.022, 0.018, x, y - 0.018, 0.028, { cast: false });
        bulb.userData.animateKind = 'pulse';
        bulb.userData.animSpeed = 1.8;
        bulb.userData.animPhase = i * 1.1;
      }
    }
  },

  // ── 10. 黄金のムーンフェイズ飾り（特別・壁掛け・アニメーション） ──
  sp_wall_moonphase: (g, { vx, makeMat, palette }) => {
    const chainMat = makeMat('#C9A65C', { roughness: 0.38, metalness: 0.55 });
    const moonGold = makeMat('#F0CB6B', {
      roughness: 0.28,
      metalness: 0.62,
      emissive: '#B88628',
      emissiveIntensity: 0.25,
    });
    const night = makeMat('#243248', { roughness: 0.55, metalness: 0.15 });

    // 上部バー＆吊り紐
    vx(g, palette.brass, 0.38, 0.010, 0.010, 0, 0.095, 0.016);
    vx(g, chainMat, 0.016, 0.016, 0.018, 0, 0.140, 0.010, { cast: false });
    vx(g, chainMat, 0.16, 0.005, 0.005, -0.078, 0.118, 0.015, { rz: 0.28, cast: false });
    vx(g, chainMat, 0.16, 0.005, 0.005, 0.078, 0.118, 0.015, { rz: -0.28, cast: false });

    // 5つの月の満ち欠け（中央が大きく、ゆるやかに bob）
    const phases = [
      { x: -0.145, len: 0.095, kind: 'crescent-l' },
      { x: -0.074, len: 0.125, kind: 'half-l' },
      { x: 0, len: 0.145, kind: 'full' },
      { x: 0.074, len: 0.125, kind: 'half-r' },
      { x: 0.145, len: 0.095, kind: 'crescent-r' },
    ] as const;

    for (let i = 0; i < phases.length; i += 1) {
      const p = phases[i];
      const drop = new THREE.Group();
      drop.position.set(p.x, 0.092 - p.len, 0.032);
      drop.userData.animateKind = 'bob';
      drop.userData.animSpeed = 1.1;
      drop.userData.animAmp = 0.007;
      drop.userData.animPhase = i * 0.65;

      // チェーン
      vx(drop, chainMat, 0.005, p.len, 0.005, 0, p.len / 2, -0.012, { cast: false });
      const sz = p.kind === 'full' ? 0.056 : 0.044;
      vx(drop, moonGold, sz, sz, 0.014, 0, 0, 0, { rz: p.kind === 'full' ? 0 : 0.05 });

      if (p.kind === 'crescent-l') {
        vx(drop, night, sz * 0.66, sz * 0.88, 0.016, 0.009, 0, 0.003, { cast: false });
      } else if (p.kind === 'crescent-r') {
        vx(drop, night, sz * 0.66, sz * 0.88, 0.016, -0.009, 0, 0.003, { cast: false });
      } else if (p.kind === 'half-l') {
        vx(drop, night, sz * 0.48, sz * 0.94, 0.016, 0.011, 0, 0.003, { cast: false });
      } else if (p.kind === 'half-r') {
        vx(drop, night, sz * 0.48, sz * 0.94, 0.016, -0.011, 0, 0.003, { cast: false });
      }
      // 下端の小さな星チャーム
      vx(drop, moonGold, 0.012, 0.026, 0.008, 0, -sz * 0.82, -0.006, { cast: false });
      g.add(drop);
    }
  },

  // ════════════════════════════════════════════════════════════════
  // 卓上小物（18種）— すべて接地面 y = 0
  // ════════════════════════════════════════════════════════════════

  // ── 11. 抹茶茶碗セット（国語・レア） ──
  jp_rare_matcha: (g, { vx, makeMat, palette }) => {
    const chawan = makeMat('#38463E', { roughness: 0.72 });
    const glaze = makeMat('#5A705E', { roughness: 0.62 });
    const matcha = makeMat('#6DA04E', { roughness: 0.42 });
    const bamboo = makeMat('#DFC78F', { roughness: 0.78 });

    // お盆（木製トレイ）
    vx(g, palette.woodDark, 0.21, 0.014, 0.145, 0, 0.007, 0);
    vx(g, palette.woodMid, 0.194, 0.008, 0.129, 0, 0.016, 0);

    // 抹茶茶碗
    vx(g, chawan, 0.068, 0.012, 0.068, -0.036, 0.026, 0);
    vx(g, chawan, 0.088, 0.050, 0.088, -0.036, 0.056, 0);
    vx(g, glaze, 0.094, 0.016, 0.094, -0.036, 0.072, 0);
    vx(g, matcha, 0.074, 0.008, 0.074, -0.036, 0.078, 0, { cast: false });

    // 茶筅（竹製ホイスカー）
    vx(g, bamboo, 0.034, 0.044, 0.034, 0.048, 0.042, -0.018);
    vx(g, bamboo, 0.046, 0.036, 0.046, 0.048, 0.068, -0.018);
    vx(g, palette.woodDark, 0.036, 0.008, 0.036, 0.048, 0.048, -0.018, { cast: false });

    // 茶杓（トレイ手前に斜め置き）
    vx(g, bamboo, 0.092, 0.006, 0.012, 0.042, 0.023, 0.036, { ry: -0.22 });
  },

  // ── 12. 招き猫の置物（国語・レア） ──
  jp_rare_manekineko: (g, { vx, makeMat, palette }) => {
    const white = makeMat('#F7F3EA', { roughness: 0.65 });
    const red = makeMat('#C8443A', { roughness: 0.60 });
    const ink = makeMat('#21262D', { roughness: 0.60 });

    // 赤い座布団
    vx(g, red, 0.142, 0.018, 0.132, 0, 0.009, 0);
    // 胴体と前垂れ
    vx(g, white, 0.096, 0.088, 0.084, 0, 0.062, 0);
    vx(g, red, 0.086, 0.022, 0.086, 0, 0.094, 0);
    // 小判（ゴールド）
    vx(g, palette.gold, 0.042, 0.056, 0.014, 0.016, 0.064, 0.044);
    // 鈴
    vx(g, palette.gold, 0.022, 0.022, 0.022, 0, 0.092, 0.046);
    // 頭部と耳
    vx(g, white, 0.086, 0.066, 0.074, 0, 0.136, 0);
    vx(g, white, 0.024, 0.030, 0.022, -0.028, 0.178, 0);
    vx(g, white, 0.024, 0.030, 0.022, 0.028, 0.178, 0);
    vx(g, red, 0.012, 0.018, 0.008, -0.028, 0.176, 0.010, { cast: false });
    vx(g, red, 0.012, 0.018, 0.008, 0.028, 0.176, 0.010, { cast: false });
    // 目・鼻・ひげ
    vx(g, ink, 0.014, 0.008, 0.006, -0.018, 0.142, 0.038, { cast: false });
    vx(g, ink, 0.014, 0.008, 0.006, 0.018, 0.142, 0.038, { cast: false });
    vx(g, red, 0.010, 0.008, 0.006, 0, 0.130, 0.038, { cast: false });
    // 招き手（右手上げ）
    vx(g, white, 0.026, 0.062, 0.026, -0.056, 0.128, 0.012, { rz: 0.14 });
    // 左手（小判添え）
    vx(g, white, 0.024, 0.044, 0.024, 0.048, 0.072, 0.022, { rx: -0.35 });
  },

  // ── 13. ニュートンのゆりかご（算数・数学・レア・アニメーション） ──
  ma_rare_cradle: (g, { vx, makeMat, addVoxelSphere, palette }) => {
    const base = makeMat('#3A312C', { roughness: 0.72 });
    const chrome = makeMat('#D9DFE6', { roughness: 0.22, metalness: 0.78 });
    const wire = makeMat('#9AA5B1', { roughness: 0.4, metalness: 0.65 });

    // 台座
    vx(g, base, 0.20, 0.022, 0.118, 0, 0.011, 0);
    // 4本の支柱と上部レール
    const postPositions = [
      [-0.084, -0.044],
      [0.084, -0.044],
      [-0.084, 0.044],
      [0.084, 0.044],
    ];
    for (const [px, pz] of postPositions) {
      vx(g, chrome, 0.010, 0.146, 0.010, px, 0.092, pz);
    }
    vx(g, chrome, 0.180, 0.010, 0.010, 0, 0.165, -0.044);
    vx(g, chrome, 0.180, 0.010, 0.010, 0, 0.165, 0.044);

    // 5つの振り子球（両端が運動量保存の法則に従い交互に外側へスイング）
    for (let i = -2; i <= 2; i += 1) {
      const pend = new THREE.Group();
      pend.position.set(i * 0.028, 0.165, 0);
      if (i === -2 || i === 2) {
        pend.userData.animateKind = i === -2 ? 'cradle-left' : 'cradle-right';
        pend.userData.animSpeed = 1.75;
        pend.userData.animAmp = 0.46;
        pend.userData.animPhase = 0;
      }
      vx(pend, wire, 0.003, 0.105, 0.003, 0, -0.0475, -0.022, { rx: -0.434, cast: false });
      vx(pend, wire, 0.003, 0.105, 0.003, 0, -0.0475, 0.022, { rx: 0.434, cast: false });
      addVoxelSphere(pend, chrome, 0.027, 0, -0.105, 0);
      g.add(pend);
    }
    // 飾りの真鍮プレート
    vx(g, palette.brass, 0.054, 0.010, 0.004, 0, 0.012, 0.060, { cast: false });
  },

  // ── 14. 光学ガラスプリズム（算数・数学・レア） ──
  ma_rare_prism: (g, { vx, makeMat, palette }) => {
    const prismGlass = makeMat('#E6F6FF', {
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.56,
    });
    const whiteRay = makeMat('#FFFFFF', {
      roughness: 0.2,
      emissive: '#FFF5DB',
      emissiveIntensity: 0.65,
    });
    const rainbow = ['#FF5A6E', '#FFA14A', '#FFE359', '#5AD68B', '#4CA9FF', '#A770FF'];

    // 台座
    vx(g, palette.slate, 0.18, 0.016, 0.12, 0, 0.008, 0);

    // 三角柱プリズム（層積みボクセルでシャープな三角断面）
    for (let i = 0; i < 6; i += 1) {
      const w = 0.088 * (1 - i * 0.14);
      vx(g, prismGlass, w, 0.018, 0.088, 0, 0.026 + i * 0.016, 0);
    }

    // 入射ホワイトビーム（左）
    vx(g, whiteRay, 0.072, 0.008, 0.008, -0.072, 0.062, 0, { rz: 0.12, cast: false });

    // 分光した虹色ビーム（右へ扇状に広がる）
    rainbow.forEach((hex, idx) => {
      const mat = makeMat(hex, {
        roughness: 0.22,
        emissive: hex,
        emissiveIntensity: 0.52,
      });
      const dy = (2.5 - idx) * 0.009;
      vx(g, mat, 0.078, 0.006, 0.008, 0.072, 0.062 + dy, 0, {
        rz: (2.5 - idx) * 0.075,
        cast: false,
      });
    });
  },

  // ── 15. 英国ティーポット（英語・レア） ──
  en_rare_teapot: (g, { vx, makeMat, palette }) => {
    const porcelain = makeMat('#F7F4EC', { roughness: 0.35 });
    const blue = makeMat('#355B8C', { roughness: 0.45 });
    const tray = makeMat('#8B6B4D', { roughness: 0.80 });

    // ソーサー＆プレート
    vx(g, tray, 0.19, 0.012, 0.135, 0, 0.006, 0);

    // ティーポット本体
    vx(g, porcelain, 0.088, 0.078, 0.088, -0.020, 0.056, 0);
    vx(g, blue, 0.092, 0.016, 0.092, -0.020, 0.062, 0);
    vx(g, porcelain, 0.066, 0.016, 0.066, -0.020, 0.102, 0);
    vx(g, palette.gold, 0.020, 0.018, 0.020, -0.020, 0.118, 0);

    // 注ぎ口＆持ち手
    vx(g, porcelain, 0.044, 0.016, 0.018, 0.036, 0.064, 0, { rz: 0.55 });
    vx(g, blue, 0.014, 0.046, 0.014, -0.078, 0.060, 0);
    vx(g, blue, 0.024, 0.012, 0.014, -0.068, 0.080, 0);
    vx(g, blue, 0.024, 0.012, 0.014, -0.068, 0.038, 0);

    // 隣のティーカップ
    vx(g, porcelain, 0.048, 0.032, 0.048, 0.058, 0.028, 0.018);
    vx(g, makeMat('#B36434', { roughness: 0.35 }), 0.036, 0.005, 0.036, 0.058, 0.044, 0.018, { cast: false });
  },

  // ── 16. ミニレコードプレーヤー（英語・レア・アニメーション） ──
  en_rare_vinyl: (g, { vx, makeMat, addVoxelRing, palette }) => {
    const walnut = makeMat('#7B553A', { roughness: 0.78 });
    const vinyl = makeMat('#1D2126', { roughness: 0.35, metalness: 0.25 });
    const label = makeMat('#D95F43', { roughness: 0.62 });
    const silver = makeMat('#CBD2D9', { roughness: 0.30, metalness: 0.72 });

    // 本体キャビネット
    vx(g, walnut, 0.21, 0.048, 0.165, 0, 0.024, 0);
    vx(g, palette.cream, 0.194, 0.010, 0.149, 0, 0.052, 0);

    // 回転するレコード盤
    const disc = new THREE.Group();
    disc.position.set(-0.024, 0.062, 0);
    disc.userData.animateKind = 'spin-y';
    disc.userData.animSpeed = 1.6;
    addVoxelRing(disc, vinyl, 0.056, 0.012, 16, 'xz');
    vx(disc, vinyl, 0.094, 0.008, 0.094, 0, 0, 0);
    vx(disc, label, 0.036, 0.010, 0.036, 0, 0.001, 0);
    vx(disc, silver, 0.008, 0.014, 0.008, 0, 0.003, 0);
    // 回転が見える溝アクセント
    vx(disc, silver, 0.008, 0.009, 0.004, 0.036, 0.003, 0, { cast: false });
    g.add(disc);

    // トーンアーム
    vx(g, silver, 0.024, 0.024, 0.024, 0.066, 0.064, -0.044);
    vx(g, silver, 0.008, 0.008, 0.088, 0.054, 0.072, -0.002, { ry: 0.26 });
    vx(g, label, 0.014, 0.010, 0.018, 0.042, 0.069, 0.038, { ry: 0.26 });

    // 前面コントロールノブ
    vx(g, palette.brass, 0.018, 0.014, 0.018, 0.072, 0.060, 0.052);
    vx(g, palette.gold, 0.016, 0.010, 0.010, -0.074, 0.032, 0.084, { cast: false });
  },

  // ── 17. ミニ天体望遠鏡（理科・レア） ──
  sc_rare_telescope: (g, { vx, makeMat, palette }) => {
    const body = makeMat('#F2EFE9', { roughness: 0.42, metalness: 0.1 });
    const navy = makeMat('#243850', { roughness: 0.50, metalness: 0.2 });

    // 木製三脚（3本を接地）
    const legs = [
      { x: -0.046, z: 0.034, rx: -0.28, rz: -0.34 },
      { x: 0.046, z: 0.034, rx: -0.28, rz: 0.34 },
      { x: 0, z: -0.052, rx: 0.34, rz: 0 },
    ];
    for (const l of legs) {
      vx(g, palette.woodDark, 0.014, 0.128, 0.014, l.x * 0.52, 0.058, l.z * 0.52, {
        rx: l.rx,
        rz: l.rz,
      });
    }
    // 三脚マウント
    vx(g, palette.brass, 0.034, 0.028, 0.034, 0, 0.122, 0);

    // 鏡筒（斜め仰角）
    const tube = new THREE.Group();
    tube.position.set(0, 0.146, 0);
    tube.rotation.x = -0.48;
    vx(tube, body, 0.042, 0.042, 0.175, 0, 0, 0.010);
    vx(tube, palette.brass, 0.046, 0.046, 0.018, 0, 0, 0.020);
    vx(tube, navy, 0.048, 0.048, 0.034, 0, 0, 0.098);
    vx(tube, palette.glass, 0.038, 0.038, 0.008, 0, 0, 0.114, { cast: false });
    // 接眼レンズ
    vx(tube, palette.brass, 0.024, 0.024, 0.038, 0, 0, -0.090);
    vx(tube, navy, 0.028, 0.028, 0.014, 0, 0, -0.112);
    // ファインダースコープ
    vx(tube, navy, 0.016, 0.016, 0.072, 0, 0.036, 0.012);
    g.add(tube);
  },

  // ── 18. DNA二重らせん模型（理科・レア・アニメーション） ──
  sc_rare_dna: (g, { vx, makeMat, addVoxelSphere, palette }) => {
    const baseColors = ['#E05A5A', '#4DA6FF', '#F2C14E', '#58C48B'];

    // 台座
    vx(g, palette.woodDark, 0.132, 0.018, 0.132, 0, 0.009, 0);
    vx(g, palette.brass, 0.010, 0.215, 0.010, 0, 0.120, 0);

    // 回転する二重らせん
    const helix = new THREE.Group();
    helix.position.set(0, 0.034, 0);
    helix.userData.animateKind = 'spin-y';
    helix.userData.animSpeed = 0.85;

    const steps = 10;
    const matA = makeMat('#427AA1', { roughness: 0.35, metalness: 0.15 });
    const matB = makeMat('#D97E4A', { roughness: 0.35, metalness: 0.15 });
    for (let i = 0; i < steps; i += 1) {
      const y = i * 0.019;
      const ang = i * 0.62;
      const r = 0.038;
      const x1 = Math.cos(ang) * r;
      const z1 = Math.sin(ang) * r;
      const x2 = -x1;
      const z2 = -z1;

      addVoxelSphere(helix, matA, 0.018, x1, y, z1);
      addVoxelSphere(helix, matB, 0.018, x2, y, z2);
      // 塩基対バー
      const pairMat = makeMat(baseColors[i % baseColors.length], { roughness: 0.42 });
      vx(helix, pairMat, r * 1.9, 0.008, 0.008, 0, y, 0, { ry: -ang, cast: false });
    }
    g.add(helix);
    // トップキャップ
    vx(g, palette.brass, 0.022, 0.014, 0.022, 0, 0.228, 0);
  },

  // ── 19. ボトルシップ（社会・レア） ──
  so_rare_shipbottle: (g, { vx, makeMat, palette }) => {
    const sea = makeMat('#4C86A8', { roughness: 0.35, transparent: true, opacity: 0.72 });
    const cork = makeMat('#B99262', { roughness: 0.88 });
    const sail = makeMat('#F5EFE2', { roughness: 0.85 });

    // 木製クレードル（2脚）
    vx(g, palette.woodDark, 0.024, 0.032, 0.098, -0.056, 0.016, 0);
    vx(g, palette.woodDark, 0.024, 0.032, 0.098, 0.056, 0.016, 0);

    // ガラスボトル横置き（内側コンテンツを先に入れて透明ガラスで包む）
    vx(g, sea, 0.148, 0.026, 0.068, -0.006, 0.048, 0, { cast: false });
    // ミニ帆船
    vx(g, palette.woodMid, 0.088, 0.018, 0.028, -0.008, 0.066, 0);
    vx(g, palette.woodDark, 0.006, 0.046, 0.006, -0.022, 0.092, 0, { cast: false });
    vx(g, palette.woodDark, 0.006, 0.038, 0.006, 0.012, 0.088, 0, { cast: false });
    vx(g, sail, 0.006, 0.032, 0.030, -0.022, 0.096, 0, { cast: false });
    vx(g, sail, 0.006, 0.026, 0.024, 0.012, 0.092, 0, { cast: false });

    // ボトル外殻（透明ガラス）
    vx(g, palette.glass, 0.162, 0.082, 0.082, -0.006, 0.072, 0, { cast: false });
    vx(g, palette.glass, 0.038, 0.044, 0.044, 0.094, 0.072, 0, { cast: false });
    // コルク栓
    vx(g, cork, 0.024, 0.034, 0.034, 0.118, 0.072, 0);
  },

  // ── 20. アンティーク懐中時計（社会・レア） ──
  so_rare_pocketwatch: (g, { vx, makeMat, addVoxelRing, palette }) => {
    const face = makeMat('#F7F1E2', { roughness: 0.72 });
    const ink = makeMat('#24292F', { roughness: 0.55 });
    const velvet = makeMat('#5A3844', { roughness: 0.90 });

    // ベルベット敷きの展示スタンド
    vx(g, palette.woodDark, 0.132, 0.016, 0.106, 0, 0.008, 0);
    vx(g, velvet, 0.112, 0.008, 0.086, 0, 0.018, 0);
    vx(g, palette.brass, 0.014, 0.074, 0.014, 0, 0.052, -0.028, { rx: 0.25 });

    // 時計本体（わずかに傾けて文字盤を前へ）
    const watch = new THREE.Group();
    watch.position.set(0, 0.088, 0.004);
    watch.rotation.x = -0.22;
    addVoxelRing(watch, palette.gold, 0.056, 0.018, 16, 'xy');
    vx(watch, palette.gold, 0.096, 0.096, 0.018, 0, 0, -0.006);
    vx(watch, face, 0.084, 0.084, 0.012, 0, 0, 0.008, { cast: false });
    // 針
    vx(watch, ink, 0.006, 0.030, 0.005, -0.008, 0.010, 0.016, { rz: 0.6, cast: false });
    vx(watch, ink, 0.005, 0.038, 0.005, 0.012, 0.012, 0.018, { rz: -0.7, cast: false });
    // 龍頭＆リング
    vx(watch, palette.gold, 0.018, 0.020, 0.016, 0, 0.070, 0);
    const bailRing = new THREE.Group();
    bailRing.position.set(0, 0.088, 0);
    addVoxelRing(bailRing, palette.brass, 0.016, 0.005, 10, 'xy');
    watch.add(bailRing);
    g.add(watch);
  },

  // ── 21. ヘッドホンスタンド（情報・レア） ──
  in_rare_headphone: (g, { vx, makeMat, palette }) => {
    const matte = makeMat('#2B333E', { roughness: 0.58, metalness: 0.22 });
    const pad = makeMat('#3B4554', { roughness: 0.85 });
    const accent = makeMat('#50C2E6', {
      roughness: 0.35,
      emissive: '#38A8CC',
      emissiveIntensity: 0.38,
    });

    // スタンドベース＆アルミ支柱
    vx(g, palette.woodDark, 0.132, 0.016, 0.118, 0, 0.008, 0);
    vx(g, palette.slate, 0.016, 0.195, 0.018, 0, 0.112, -0.012);
    vx(g, palette.woodMid, 0.056, 0.016, 0.034, 0, 0.208, -0.006);

    // ヘッドバンド（上部アーチ）
    for (let i = 0; i <= 6; i += 1) {
      const ang = (i / 6) * Math.PI;
      const x = Math.cos(ang) * 0.058;
      const y = 0.152 + Math.sin(ang) * 0.062;
      vx(g, matte, 0.022, 0.016, 0.028, x, y, 0.004, { rz: ang - Math.PI / 2 });
    }
    // 左右イヤーカップ
    vx(g, matte, 0.030, 0.066, 0.058, -0.058, 0.126, 0.004);
    vx(g, matte, 0.030, 0.066, 0.058, 0.058, 0.126, 0.004);
    vx(g, pad, 0.016, 0.054, 0.046, -0.040, 0.126, 0.004);
    vx(g, pad, 0.016, 0.054, 0.046, 0.040, 0.126, 0.004);
    // 光るサイドリング
    vx(g, accent, 0.006, 0.034, 0.034, -0.075, 0.126, 0.004, { cast: false });
    vx(g, accent, 0.006, 0.034, 0.034, 0.075, 0.126, 0.004, { cast: false });
  },

  // ── 22. 携帯レトロゲーム機（情報・レア） ──
  in_rare_handheld: (g, { vx, makeMat, palette }) => {
    const shell = makeMat('#E6E2D6', { roughness: 0.62 });
    const bezel = makeMat('#4A4F57', { roughness: 0.68 });
    const screen = makeMat('#92B05E', {
      roughness: 0.35,
      emissive: '#6E8F3E',
      emissiveIntensity: 0.35,
    });
    const btn = makeMat('#B53A5E', { roughness: 0.55 });
    const dpad = makeMat('#2E3238', { roughness: 0.6 });

    // アクリル展示スタンド
    vx(g, palette.slate, 0.118, 0.014, 0.088, 0, 0.007, 0);

    // レトロ携帯ゲーム機本体（少し後ろに傾斜）
    const dev = new THREE.Group();
    dev.position.set(0, 0.098, 0);
    dev.rotation.x = -0.22;
    vx(dev, shell, 0.104, 0.168, 0.028, 0, 0, 0);
    vx(dev, bezel, 0.086, 0.068, 0.008, 0, 0.034, 0.015, { cast: false });
    vx(dev, screen, 0.068, 0.052, 0.006, 0, 0.034, 0.019, { cast: false });
    // 十字キー
    vx(dev, dpad, 0.030, 0.010, 0.010, -0.026, -0.026, 0.016, { cast: false });
    vx(dev, dpad, 0.010, 0.030, 0.010, -0.026, -0.026, 0.016, { cast: false });
    // A/Bボタン
    vx(dev, btn, 0.014, 0.014, 0.010, 0.030, -0.018, 0.016, { cast: false });
    vx(dev, btn, 0.014, 0.014, 0.010, 0.014, -0.030, 0.016, { cast: false });
    // Start/Select
    vx(dev, dpad, 0.014, 0.005, 0.006, -0.010, -0.056, 0.016, { rz: 0.4, cast: false });
    vx(dev, dpad, 0.014, 0.005, 0.006, 0.012, -0.056, 0.016, { rz: 0.4, cast: false });
    g.add(dev);
  },

  // ── 23. カラフル色鉛筆立て（家庭科・レア） ──
  hw_rare_pencils: (g, { vx, makeMat, palette }) => {
    const pot = makeMat('#E9D9C2', { roughness: 0.78 });
    const rim = makeMat('#D1B999', { roughness: 0.74 });
    const tipWood = makeMat('#E2C59B', { roughness: 0.8 });

    // セラミック製ペン立て
    vx(g, pot, 0.098, 0.088, 0.098, 0, 0.044, 0);
    vx(g, rim, 0.106, 0.012, 0.106, 0, 0.090, 0);
    vx(g, palette.woodDark, 0.082, 0.008, 0.082, 0, 0.088, 0, { cast: false });

    // 6色の色鉛筆を扇状に差し込み
    const colors = ['#E65F5C', '#F2A541', '#F5DA55', '#5EB56D', '#4A9AD4', '#A26ED6'];
    colors.forEach((hex, idx) => {
      const ang = (idx / colors.length) * Math.PI * 2;
      const p = new THREE.Group();
      p.position.set(Math.cos(ang) * 0.024, 0.092, Math.sin(ang) * 0.024);
      p.rotation.z = -Math.cos(ang) * 0.20;
      p.rotation.x = Math.sin(ang) * 0.20;

      const mat = makeMat(hex, { roughness: 0.55 });
      const h = 0.072 + (idx % 2) * 0.016;
      vx(p, mat, 0.016, h, 0.016, 0, h / 2, 0);
      vx(p, tipWood, 0.012, 0.016, 0.012, 0, h + 0.008, 0);
      vx(p, mat, 0.006, 0.010, 0.006, 0, h + 0.018, 0, { cast: false });
      g.add(p);
    });
  },

  // ── 24. ツインベル目覚まし時計（家庭科・レア） ──
  hw_rare_alarm: (g, { vx, makeMat, addVoxelRing, palette }) => {
    const body = makeMat('#D26A53', { roughness: 0.45, metalness: 0.2 });
    const face = makeMat('#F8F4EC', { roughness: 0.78 });
    const ink = makeMat('#22272E', { roughness: 0.6 });

    // 足（2本）
    vx(g, palette.brass, 0.014, 0.022, 0.014, -0.044, 0.011, 0);
    vx(g, palette.brass, 0.014, 0.022, 0.014, 0.044, 0.011, 0);

    // 本体ドラム
    vx(g, body, 0.118, 0.118, 0.056, 0, 0.078, 0);
    const ring = new THREE.Group();
    ring.position.set(0, 0.078, 0.028);
    addVoxelRing(ring, palette.brass, 0.054, 0.010, 14, 'xy');
    g.add(ring);

    // 文字盤 & 針
    vx(g, face, 0.096, 0.096, 0.008, 0, 0.078, 0.029, { cast: false });
    vx(g, ink, 0.006, 0.030, 0.005, -0.008, 0.088, 0.035, { rz: 0.55, cast: false });
    vx(g, ink, 0.006, 0.038, 0.005, 0.012, 0.090, 0.036, { rz: -0.7, cast: false });
    vx(g, body, 0.004, 0.036, 0.004, 0.006, 0.064, 0.037, { rz: 0.4, cast: false });

    // 上部のツインベルとハンマー
    vx(g, palette.gold, 0.052, 0.032, 0.046, -0.044, 0.150, 0, { rz: 0.36 });
    vx(g, palette.gold, 0.052, 0.032, 0.046, 0.044, 0.150, 0, { rz: -0.36 });
    vx(g, palette.brass, 0.010, 0.028, 0.010, 0, 0.150, 0);
    vx(g, palette.brass, 0.028, 0.012, 0.012, 0, 0.168, 0);
  },

  // ── 25. アロマキャンドル（その他・レア・アニメーション炎） ──
  ot_rare_candle: (g, { vx, makeMat, palette }) => {
    const amberGlass = makeMat('#C88D55', {
      roughness: 0.28,
      transparent: true,
      opacity: 0.62,
    });
    const wax = makeMat('#F7EFE0', { roughness: 0.72 });
    const flameOuter = makeMat('#FF9E3D', {
      roughness: 0.18,
      emissive: '#FF8A22',
      emissiveIntensity: 0.9,
    });
    const flameCore = makeMat('#FFF2A6', {
      roughness: 0.12,
      emissive: '#FFE066',
      emissiveIntensity: 1.0,
    });

    // 木製コースター
    vx(g, palette.woodDark, 0.132, 0.014, 0.132, 0, 0.007, 0);
    // ワックス＆アンバーガラスジャー
    vx(g, wax, 0.076, 0.068, 0.076, 0, 0.048, 0);
    vx(g, amberGlass, 0.092, 0.092, 0.092, 0, 0.060, 0, { cast: false });
    // ミニラベル
    vx(g, palette.cream, 0.056, 0.036, 0.004, 0, 0.056, 0.048, { cast: false });
    // 芯
    vx(g, makeMat('#2E261E'), 0.005, 0.016, 0.005, 0, 0.090, 0, { cast: false });

    // ゆらめく炎
    const flame = new THREE.Group();
    flame.position.set(0, 0.100, 0);
    flame.userData.animateKind = 'wiggle';
    flame.userData.animSpeed = 2.1;
    flame.userData.animAmp = 0.09;

    const f1 = vx(flame, flameOuter, 0.022, 0.034, 0.022, 0, 0.016, 0, { cast: false });
    const f2 = vx(flame, flameCore, 0.012, 0.022, 0.012, 0, 0.012, 0, { cast: false });
    f1.userData.animateKind = 'pulse';
    f1.userData.animSpeed = 2.4;
    f2.userData.animateKind = 'pulse';
    f2.userData.animSpeed = 2.8;
    f2.userData.animPhase = 0.5;
    g.add(flame);
  },

  // ── 26. ミニ鉢植えモンステラ（その他・レア） ──
  ot_rare_monstera: (g, { vx, makeMat }) => {
    const pot = makeMat('#C77E5C', { roughness: 0.85 });
    const potRim = makeMat('#D9916E', { roughness: 0.82 });
    const soil = makeMat('#4E3B2E', { roughness: 0.95 });
    const leafDark = makeMat('#2F6E4A', { roughness: 0.72 });
    const leafMid = makeMat('#428B5E', { roughness: 0.70 });
    const stem = makeMat('#38744E', { roughness: 0.78 });

    // テラコッタ鉢
    vx(g, pot, 0.096, 0.080, 0.096, 0, 0.040, 0);
    vx(g, potRim, 0.112, 0.018, 0.112, 0, 0.082, 0);
    vx(g, soil, 0.088, 0.010, 0.088, 0, 0.086, 0, { cast: false });

    // 3枚の切れ込み入りモンステラ葉
    const fronds = [
      { ang: 0.25, tilt: 0.42, h: 0.105, m: leafMid },
      { ang: 2.35, tilt: 0.48, h: 0.118, m: leafDark },
      { ang: 4.45, tilt: 0.36, h: 0.094, m: leafMid },
    ];
    for (const f of fronds) {
      const grp = new THREE.Group();
      grp.position.set(0, 0.088, 0);
      grp.rotation.y = f.ang;
      vx(grp, stem, 0.010, f.h, 0.010, 0.014, f.h * 0.45, 0, { rz: -f.tilt * 0.55 });
      const lx = 0.048;
      const ly = f.h * 0.92;
      vx(grp, f.m, 0.072, 0.012, 0.068, lx, ly, 0, { rz: -f.tilt });
      // 葉先・切れ込みの段差ボクセル
      vx(grp, f.m, 0.026, 0.012, 0.026, lx + 0.028, ly - 0.010, 0.022, { rz: -f.tilt });
      vx(grp, f.m, 0.026, 0.012, 0.026, lx + 0.028, ly - 0.010, -0.022, { rz: -f.tilt });
      g.add(grp);
    }
  },

  // ── 27. 冬の街スノードーム（特別・アニメーション） ──
  sp_snowglobe: (g, { vx, makeMat, addVoxelSphere, palette }) => {
    const snow = makeMat('#F8FBFF', { roughness: 0.88 });
    const house = makeMat('#A95248', { roughness: 0.78 });
    const pine = makeMat('#2F684C', { roughness: 0.82 });
    const windowGlow = makeMat('#FFE28A', {
      roughness: 0.25,
      emissive: '#FFC84A',
      emissiveIntensity: 0.8,
    });

    // 木製2段台座
    vx(g, palette.woodDark, 0.146, 0.026, 0.146, 0, 0.013, 0);
    vx(g, palette.brass, 0.128, 0.008, 0.128, 0, 0.030, 0);
    vx(g, palette.woodMid, 0.122, 0.014, 0.122, 0, 0.041, 0);
    // 雪地面
    vx(g, snow, 0.106, 0.014, 0.106, 0, 0.054, 0, { cast: false });

    // ミニチュアハウスとモミの木
    vx(g, house, 0.038, 0.034, 0.034, -0.016, 0.076, 0);
    vx(g, snow, 0.044, 0.012, 0.040, -0.016, 0.098, 0);
    vx(g, windowGlow, 0.012, 0.012, 0.004, -0.016, 0.076, 0.018, { cast: false });

    vx(g, pine, 0.028, 0.024, 0.028, 0.024, 0.076, -0.006);
    vx(g, pine, 0.020, 0.022, 0.020, 0.024, 0.096, -0.006);
    vx(g, snow, 0.012, 0.010, 0.012, 0.024, 0.110, -0.006);

    // 舞う雪粒（回転＆上下 bob）
    const flakes = new THREE.Group();
    flakes.position.set(0, 0.106, 0);
    flakes.userData.animateKind = 'orbit';
    flakes.userData.animSpeed = 0.55;
    const flakeCoords = [
      [-0.034, 0.028, 0.018],
      [0.030, 0.016, 0.026],
      [-0.012, 0.040, -0.030],
      [0.022, 0.036, -0.018],
      [0, 0.006, 0.038],
      [-0.028, -0.008, -0.024],
    ];
    for (let i = 0; i < flakeCoords.length; i += 1) {
      const [fx, fy, fz] = flakeCoords[i];
      const f = vx(flakes, snow, 0.008, 0.008, 0.008, fx, fy, fz, { cast: false });
      f.userData.animateKind = 'bob';
      f.userData.animSpeed = 1.4;
      f.userData.animAmp = 0.010;
      f.userData.animPhase = i * 1.1;
    }
    g.add(flakes);

    // 透明ガラスドーム
    addVoxelSphere(g, palette.glass, 0.148, 0, 0.114, 0);
  },

  // ── 28. 星空オルゴール宝石箱（特別・アニメーション） ──
  sp_musicbox: (g, { vx, makeMat, palette }) => {
    const velvet = makeMat('#263252', { roughness: 0.88 });
    const innerGlow = makeMat('#F0CB6B', {
      roughness: 0.25,
      metalness: 0.55,
      emissive: '#D4A53B',
      emissiveIntensity: 0.35,
    });
    const cyanStar = makeMat('#88EBFF', {
      roughness: 0.20,
      emissive: '#5BD4F5',
      emissiveIntensity: 0.72,
    });

    // 4つの金脚
    const feet = [
      [-0.068, -0.048],
      [0.068, -0.048],
      [-0.068, 0.048],
      [0.068, 0.048],
    ];
    for (const [fx, fz] of feet) {
      vx(g, palette.gold, 0.018, 0.012, 0.018, fx, 0.006, fz);
    }

    // 本体ボックス & 金枠
    vx(g, velvet, 0.156, 0.062, 0.118, 0, 0.042, 0);
    vx(g, palette.gold, 0.162, 0.010, 0.124, 0, 0.072, 0);
    vx(g, palette.brass, 0.026, 0.020, 0.010, 0, 0.056, 0.062, { cast: false });

    // 開いた蓋（後ろ側）
    vx(g, velvet, 0.156, 0.098, 0.016, 0, 0.118, -0.056, { rx: -0.24 });
    vx(g, innerGlow, 0.132, 0.074, 0.006, 0, 0.118, -0.046, { rx: -0.24, cast: false });
    // 蓋内側の星模様
    vx(g, cyanStar, 0.018, 0.018, 0.006, -0.030, 0.132, -0.044, { rx: -0.24, rz: 0.78, cast: false });
    vx(g, cyanStar, 0.014, 0.014, 0.006, 0.034, 0.106, -0.036, { rx: -0.24, rz: 0.78, cast: false });

    // 右横の巻き鍵
    vx(g, palette.gold, 0.024, 0.008, 0.008, 0.088, 0.042, 0);
    vx(g, palette.gold, 0.008, 0.028, 0.022, 0.102, 0.042, 0);

    // 回転する中央の星チャーム
    const spinner = new THREE.Group();
    spinner.position.set(0, 0.078, 0);
    spinner.userData.animateKind = 'spin-y';
    spinner.userData.animSpeed = 1.15;
    vx(spinner, palette.gold, 0.010, 0.036, 0.010, 0, 0.018, 0);
    const s1 = vx(spinner, cyanStar, 0.032, 0.032, 0.010, 0, 0.046, 0, { cast: false });
    const s2 = vx(spinner, cyanStar, 0.032, 0.032, 0.010, 0, 0.046, 0, {
      rz: Math.PI / 4,
      cast: false,
    });
    s1.userData.animateKind = 'pulse';
    s1.userData.animSpeed = 1.8;
    s2.userData.animateKind = 'pulse';
    s2.userData.animSpeed = 1.8;
    g.add(spinner);
  },
});
