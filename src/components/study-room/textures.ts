import * as THREE from 'three';
import type { DeskMatPattern } from '../../lib/study-desk';

/**
 * 繊細な建築アッシュ・プランク床テクスチャ
 */
export function createFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(0, 0, 256, 256);

    const plankH = 32;
    for (let y = 0; y < 256; y += plankH) {
      const idx = y / plankH;
      const r = 240 + ((idx * 7) % 15);
      const g = r - 3 - ((idx * 5) % 4);
      const b = g - 6 - ((idx * 3) % 4);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(0, y, 256, plankH);

      // ごく淡い木肌のニュアンス
      ctx.strokeStyle = 'rgba(148, 118, 84, 0.07)';
      ctx.lineWidth = 1;
      for (let s = 0; s < 2; s += 1) {
        const sy = y + 9 + s * 13;
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(256, sy + ((idx + s) % 2 === 0 ? 1 : -1));
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(122, 102, 78, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(256, y + 0.5);
      ctx.stroke();

      const joint = (((idx) * 97) % 180) + 32;
      ctx.beginPath();
      ctx.moveTo(joint + 0.5, y);
      ctx.lineTo(joint + 0.5, y + plankH);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * ごく淡い北欧バーチ（白木調）の木目テクスチャ — 共有テーブルの質感の核
 */
export function createBirchWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FAF1E0';
    ctx.fillRect(0, 0, 512, 256);

    // 温かなハニーバーチの板剥ぎ（tableTop #E9C58E / #ECC790 との乗算で豊かな木目を発色）
    const strips = 6;
    const stripH = 256 / strips;
    for (let i = 0; i < strips; i += 1) {
      const y = i * stripH;
      const warm = 238 + ((i * 7) % 14);
      const green = warm - 8 - ((i * 3) % 5);
      const blue = green - 14 - ((i * 5) % 5);
      ctx.fillStyle = `rgb(${warm}, ${green}, ${blue})`;
      ctx.fillRect(0, y, 512, stripH);

      // 温かみとコントラストを備えた繊細な木目ライン
      for (let g = 0; g < 12; g += 1) {
        const gy = y + ((g + 0.5) / 12) * stripH;
        const alpha = 0.055 + ((g * 3 + i) % 5) * 0.018;
        ctx.strokeStyle = `rgba(132, 92, 52, ${alpha.toFixed(3)})`;
        ctx.lineWidth = g % 3 === 0 ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 32; x <= 512; x += 32) {
          const wave = Math.sin(x * 0.018 + i * 1.9 + g * 0.8) * 1.8;
          ctx.lineTo(x, gy + wave);
        }
        ctx.stroke();
      }

      // 板境界のヘアライン
      ctx.strokeStyle = 'rgba(116, 82, 48, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(512, y + 0.5);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * ピロティ中庭用の明るい北欧バーチ・ウッドデッキ（すのこ板張り）テクスチャ
 */
export function createWoodDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EED4AC';
    ctx.fillRect(0, 0, 512, 512);

    const slats = 16;
    const slatH = 512 / slats;
    for (let i = 0; i < slats; i += 1) {
      const y = i * slatH;
      const baseR = 224 + ((i * 9) % 20);
      const baseG = 198 + ((i * 7) % 16);
      const baseB = 158 + ((i * 11) % 14);
      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fillRect(0, y, 512, slatH - 3);

      // 温かみと奥行きのある木目ライン
      for (let g = 0; g < 5; g += 1) {
        const gy = y + 3.5 + g * ((slatH - 9) / 5);
        ctx.strokeStyle = `rgba(112, 78, 44, ${(0.085 + ((g + i) % 3) * 0.035).toFixed(3)})`;
        ctx.lineWidth = g === 2 ? 1.3 : 0.8;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 32; x <= 512; x += 32) {
          ctx.lineTo(x, gy + Math.sin(x * 0.015 + i * 1.4 + g) * 1.2);
        }
        ctx.stroke();
      }

      // 目地（ウォームダークトープのすのこ溝）
      ctx.fillStyle = 'rgba(78, 56, 36, 0.42)';
      ctx.fillRect(0, y + slatH - 3, 512, 3);

      // 板の端ジョイント
      const jointX = (((i * 137) + 84) % 412) + 48;
      ctx.fillStyle = 'rgba(78, 56, 36, 0.28)';
      ctx.fillRect(jointX, y, 2, slatH - 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * PBR木目バンプマップ（テーブル・デスク・階段・ベンチの自然な導管・板目凹凸）
 */
export function createWoodBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);

    const strips = 8;
    const stripH = 256 / strips;
    for (let i = 0; i < strips; i += 1) {
      const y = i * stripH;
      for (let g = 0; g < 6; g += 1) {
        const gy = y + ((g + 0.5) / 6) * stripH;
        const val = 112 + ((i * 11 + g * 19) % 38);
        ctx.strokeStyle = `rgb(${val},${val},${val})`;
        ctx.lineWidth = g % 2 === 0 ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 24; x <= 256; x += 24) {
          ctx.lineTo(x, gy + Math.sin(x * 0.03 + i * 1.7 + g * 0.9) * 1.4);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#4A4A4A';
      ctx.fillRect(0, y + stripH - 1.5, 256, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * PBR漆喰・コンクリート・石材バンプマップ（壁・台座・プランターのマット微細粒子感）
 */
export function createPlasterBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i += 1) {
      const x = rand() * 256;
      const y = rand() * 256;
      const sz = 1 + rand() * 2.4;
      const v = Math.floor(104 + rand() * 52);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, sz, sz);
    }
    // ごく淡いコテむらの大粒トーン
    for (let i = 0; i < 45; i += 1) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 10 + rand() * 24;
      const v = rand() > 0.5 ? 142 : 114;
      ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * PBRファブリック（リネン・ブークレ織柄）バンプマップ（L字ソファ・クッション・ラグ）
 */
export function createFabricBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, 128, 128);

    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = checker ? '#A6A6A6' : '#5E5E5E';
        ctx.fillRect(x, y, 3, 2);
        ctx.fillStyle = checker ? '#626262' : '#9C9C9C';
        ctx.fillRect(x + 1, y + 2, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * 柔らかな織柄のラグテクスチャ
 */
export function createRugTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(0, 0, 160, 160);

    // 温かな織柄の凹凸ニュアンス
    ctx.fillStyle = 'rgba(82, 104, 96, 0.11)';
    for (let y = 0; y < 160; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < 160; x += 8) {
        ctx.fillRect(x, y, 4, 2);
      }
    }
    ctx.fillStyle = 'rgba(255, 252, 242, 0.55)';
    for (let y = 4; y < 160; y += 8) {
      for (let x = (y % 16 === 4 ? 2 : 6); x < 160; x += 8) {
        ctx.fillRect(x, y, 3, 2);
      }
    }
    ctx.strokeStyle = 'rgba(71, 98, 122, 0.30)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 144, 144);
    ctx.strokeStyle = 'rgba(106, 155, 120, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 14, 132, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 開いたノートの罫線＋メモ風テクスチャ
 */
export function createNotebookPageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFEFC';
    ctx.fillRect(0, 0, 128, 160);

    // 淡い赤マージン線
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, 10);
    ctx.lineTo(18, 150);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 1.5;
    for (let y = 24; y < 148; y += 14) {
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(116, y);
      ctx.stroke();
    }

    // ノートに書いた風ライン
    ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
    ctx.fillRect(24, 18, 56, 4);
    ctx.fillRect(24, 32, 82, 4);
    ctx.fillRect(24, 46, 68, 4);
    ctx.fillRect(24, 74, 48, 4);
    ctx.fillStyle = 'rgba(0, 87, 255, 0.36)';
    ctx.fillRect(24, 88, 74, 4);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.32)';
    ctx.fillRect(24, 102, 58, 4);
    ctx.fillRect(24, 116, 40, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 境界が滑らかに溶ける放射グラデーション光溜まりテクスチャ（ステッカー感を完全解消）
 */
export function createRadialGlowTexture(
  innerColor = 'rgba(255, 236, 198, 0.85)',
  midColor = 'rgba(255, 198, 128, 0.28)',
  outerColor = 'rgba(255, 178, 96, 0.0)'
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.38, midColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 柔らかな円形グロー粒子テクスチャ（四角いピクセルゴミを解消）
 */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.65)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.14)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * 窓から斜めに差し込む柔らかい光の帯テクスチャ
 */
export function createSunbeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 縦方向：窓際（上端）が明るく、室内奥（下端）に向かって滑らかに減衰するボリューム光グラデーション
    const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    vGrad.addColorStop(0.04, 'rgba(255, 255, 255, 0.98)');
    vGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.78)');
    vGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.42)');
    vGrad.addColorStop(0.78, 'rgba(255, 255, 255, 0.14)');
    vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, 128, 256);

    // 中心にほのかな明るい光芯を重ねて立体感を強調
    const coreGrad = ctx.createRadialGradient(64, 34, 4, 64, 96, 120);
    coreGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
    coreGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.14)');
    coreGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(0, 0, 128, 256);

    // 横方向：くっきりしすぎず柔らかいフェザー状のエッジ
    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    hGrad.addColorStop(0.14, 'rgba(255, 255, 255, 0.45)');
    hGrad.addColorStop(0.32, 'rgba(255, 255, 255, 1.0)');
    hGrad.addColorStop(0.68, 'rgba(255, 255, 255, 1.0)');
    hGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.45)');
    hGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * ミニマルなスイスモダン壁掛け時計の文字盤テクスチャ
 */
export function createClockFaceTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2;
      const isMajor = i % 3 === 0;
      const rIn = isMajor ? 42 : 46;
      const rOut = 54;
      ctx.strokeStyle = isMajor ? '#1E293B' : '#94A3B8';
      ctx.lineWidth = isMajor ? 3.5 : 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(ang) * rIn, cy - Math.cos(ang) * rIn);
      ctx.lineTo(cx + Math.sin(ang) * rOut, cy - Math.cos(ang) * rOut);
      ctx.stroke();
    }
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface LibraryBulletinData {
  groupName: string;
  totalMinutes: number;
  goalMinutes: number;
  activeCount: number;
  memberCount: number;
}

function formatBoardHours(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(totalMinutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h <= 0) return `${m}分`;
  if (m === 0) return `${h}時間`;
  return `${h}時間${m}分`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawLibraryBulletinCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: LibraryBulletinData
): void {
  // 温かい粒状コルクボード下地
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#D7B98E');
  bgGrad.addColorStop(0.5, '#CFAF82');
  bgGrad.addColorStop(1, '#C4A173');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // コルクの微細な粒テクスチャ（決定論的）
  let seed = 4207;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 950; i += 1) {
    const x = rand() * w;
    const y = 78 + rand() * (h - 78);
    const rw = 2 + rand() * 5;
    const rh = 1.5 + rand() * 3.5;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(130, 88, 44, 0.14)' : 'rgba(248, 232, 200, 0.18)';
    ctx.fillRect(x, y, rw, rh);
  }

  // 内側エッジの柔らかな陰影
  ctx.strokeStyle = 'rgba(92, 60, 28, 0.22)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  // 上部スレートヘッダー帯
  const hdrGrad = ctx.createLinearGradient(0, 0, 0, 74);
  hdrGrad.addColorStop(0, '#4C6478');
  hdrGrad.addColorStop(1, '#3B5062');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(0, 0, w, 74);
  ctx.fillStyle = '#D9B982';
  ctx.fillRect(0, 74, w, 4);

  ctx.fillStyle = '#DCE8EF';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('AFTER SCHOOL LIBRARY  ·  CLASS BOARD', 28, 28);
  ctx.fillStyle = '#FFFDF7';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  const groupLabel = (data.groupName || 'クラス自習室').slice(0, 18);
  ctx.fillText(groupLabel, 28, 60);

  // 右上ヘッダー装飾ピン（2つ）
  const drawPushPin = (px: number, py: number, color: string, shadow = true) => {
    if (shadow) {
      ctx.fillStyle = 'rgba(42, 28, 12, 0.28)';
      ctx.beginPath();
      ctx.arc(px + 2, py + 3, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    const pGrad = ctx.createRadialGradient(px - 3, py - 3, 1, px, py, 10);
    pGrad.addColorStop(0, '#FFFFFF');
    pGrad.addColorStop(0.28, color);
    pGrad.addColorStop(1, '#263238');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, 9.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawMaskingTape = (tx: number, ty: number, tw: number, th: number, angleRad: number, color: string) => {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(angleRad);
    ctx.fillStyle = color;
    ctx.fillRect(-tw / 2, -th / 2, tw, th);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-tw / 2, -th / 2, tw, th);
    ctx.restore();
  };

  // --- カード1（左メイン・わずかに左傾き）：今週のクラス目標 ---
  const safeGoal = Math.max(60, Math.floor(data.goalMinutes || 120));
  const safeTotal = Math.max(0, Math.floor(data.totalMinutes || 0));
  const pct = Math.min(100, Math.round((safeTotal / safeGoal) * 100));

  ctx.save();
  ctx.translate(234, 276);
  ctx.rotate(-0.024);

  ctx.shadowColor = 'rgba(52, 34, 14, 0.26)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#FFFDF7';
  drawRoundedRect(ctx, -198, -162, 396, 324, 16);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // 左カード上部アクセント帯
  ctx.fillStyle = '#EAF1EE';
  drawRoundedRect(ctx, -198, -162, 396, 52, 16);
  ctx.fill();
  ctx.fillRect(-198, -124, 396, 14);

  // マスキングテープ（左上・右上）
  drawMaskingTape(-164, -158, 66, 20, -0.45, 'rgba(130, 158, 145, 0.58)');
  drawMaskingTape(164, -158, 62, 19, 0.42, 'rgba(220, 232, 239, 0.72)');
  drawPushPin(0, -148, '#E05A5A');

  ctx.fillStyle = '#42596B';
  ctx.font = 'bold 21px system-ui, -apple-system, sans-serif';
  ctx.fillText('今週のクラス目標', -168, -126);

  // 達成率バッジ
  ctx.fillStyle = pct >= 100 ? '#D99B26' : '#5E8E76';
  drawRoundedRect(ctx, 72, -146, 98, 30, 15);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${pct}% 達成`, 121, -125);
  ctx.textAlign = 'left';

  // メイン時間表示
  ctx.fillStyle = '#243442';
  ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
  ctx.fillText(formatBoardHours(safeTotal), -168, -28);

  ctx.fillStyle = '#607485';
  ctx.font = '600 21px system-ui, -apple-system, sans-serif';
  ctx.fillText(`/ 目標 ${formatBoardHours(safeGoal)}`, -166, 14);

  // 進捗バー（立体シャドウ＋グラデーション）
  ctx.fillStyle = '#E1EAEF';
  drawRoundedRect(ctx, -168, 48, 336, 30, 15);
  ctx.fill();

  if (pct > 0) {
    const barW = Math.max(30, (336 * pct) / 100);
    const barGrad = ctx.createLinearGradient(-168, 0, -168 + barW, 0);
    if (pct >= 100) {
      barGrad.addColorStop(0, '#E8B243');
      barGrad.addColorStop(1, '#D49222');
    } else {
      barGrad.addColorStop(0, '#6BA387');
      barGrad.addColorStop(1, '#4C8268');
    }
    ctx.fillStyle = barGrad;
    drawRoundedRect(ctx, -168, 48, barW, 30, 15);
    ctx.fill();
  }

  // 目盛りガイド
  ctx.strokeStyle = 'rgba(65, 89, 109, 0.25)';
  ctx.lineWidth = 1.5;
  for (const frac of [0.25, 0.5, 0.75]) {
    const mx = -168 + 336 * frac;
    ctx.beginPath();
    ctx.moveTo(mx, 84);
    ctx.lineTo(mx, 92);
    ctx.stroke();
  }
  ctx.fillStyle = '#687C8C';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('0%', -168, 108);
  ctx.textAlign = 'center';
  ctx.fillText('50%', 0, 108);
  ctx.textAlign = 'right';
  ctx.fillText('100%', 168, 108);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#536C80';
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('みんなの積み上げが本になっていくよ', -168, 140);
  ctx.restore();

  // --- カード2（右上・わずかに右傾き）：いま自習室 ---
  ctx.save();
  ctx.translate(602, 198);
  ctx.rotate(0.032);

  ctx.shadowColor = 'rgba(52, 34, 14, 0.25)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#DDEAF4';
  drawRoundedRect(ctx, -130, -96, 260, 192, 14);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  drawMaskingTape(86, -94, 58, 18, 0.35, 'rgba(255, 255, 255, 0.62)');
  drawPushPin(0, -82, '#3B82C4');

  ctx.fillStyle = '#3C566E';
  ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
  ctx.fillText('いま自習室', -102, -40);

  // ライブドット
  ctx.fillStyle = data.activeCount > 0 ? '#2E9D76' : '#8A9AA8';
  ctx.beginPath();
  ctx.arc(88, -46, 8, 0, Math.PI * 2);
  ctx.fill();
  if (data.activeCount > 0) {
    ctx.strokeStyle = 'rgba(46, 157, 118, 0.32)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(88, -46, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#1E3346';
  ctx.font = 'bold 62px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${data.activeCount}`, -102, 36);
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('人', -102 + (data.activeCount >= 10 ? 78 : 44), 32);

  ctx.fillStyle = '#4B657C';
  ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(`全 ${Math.max(1, data.memberCount)} 人中`, -102, 68);
  ctx.restore();

  // --- カード3（右下・黄色い付箋メモ）：ワンポイント豆知識 ---
  ctx.save();
  ctx.translate(604, 384);
  ctx.rotate(-0.044);

  ctx.shadowColor = 'rgba(52, 34, 14, 0.28)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  const noteGrad = ctx.createLinearGradient(-122, -68, 122, 68);
  noteGrad.addColorStop(0, '#FFF6AE');
  noteGrad.addColorStop(1, '#FCE883');
  ctx.fillStyle = noteGrad;
  ctx.fillRect(-124, -68, 248, 136);
  ctx.shadowColor = 'transparent';

  // 付箋右下の折れ目シャドウ
  ctx.fillStyle = 'rgba(180, 145, 38, 0.24)';
  ctx.beginPath();
  ctx.moveTo(124, 42);
  ctx.lineTo(124, 68);
  ctx.lineTo(98, 68);
  ctx.closePath();
  ctx.fill();

  drawMaskingTape(0, -68, 74, 20, -0.05, 'rgba(255, 255, 255, 0.62)');
  drawPushPin(-88, -48, '#E6A11E', false);

  ctx.fillStyle = '#7A5912';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('LIBRARY MEMO', -64, -42);

  ctx.fillStyle = '#3E2F10';
  ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('15分ごとに本が1冊', -100, -4);
  ctx.fillText('机の前に増えるよ!', -100, 22);

  ctx.fillStyle = '#6E5520';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('ひと休みも大事にしてね', -100, 50);
  ctx.restore();
}

export function createLibraryBulletinTexture(data: LibraryBulletinData): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.scale(1024 / 768, 640 / 480);
    drawLibraryBulletinCanvas(ctx, 768, 480, data);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, texture };
}

export function updateLibraryBulletinTexture(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  data: LibraryBulletinData
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / 768, canvas.height / 480);
  drawLibraryBulletinCanvas(ctx, 768, 480, data);
  ctx.restore();
  texture.needsUpdate = true;
}

/**
 * シンプルな図書室ホワイトボード用テクスチャ（ドット方眼＋控えめなメモライン）
 */
export function createWhiteboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FAF9F5';
    ctx.fillRect(0, 0, 512, 320);

    // 淡いドットグリッド
    ctx.fillStyle = 'rgba(83, 108, 128, 0.14)';
    for (let y = 24; y < 304; y += 22) {
      for (let x = 24; x < 496; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // タイトル見出し
    ctx.fillStyle = '#536C80';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('今日の自習メモ', 28, 46);
    ctx.strokeStyle = '#DCE8EF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(28, 58);
    ctx.lineTo(484, 58);
    ctx.stroke();

    // 左列：控えめなチェックリスト風ライン
    for (let i = 0; i < 4; i += 1) {
      const y = 92 + i * 48;
      ctx.strokeStyle = i < 2 ? '#829E91' : '#9BB2C2';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, 32, y - 14, 18, 18, 4);
      ctx.stroke();
      if (i < 2) {
        ctx.beginPath();
        ctx.moveTo(36, y - 5);
        ctx.lineTo(40, y - 1);
        ctx.lineTo(47, y - 10);
        ctx.stroke();
      }
      ctx.fillStyle = i < 2 ? 'rgba(83, 108, 128, 0.42)' : 'rgba(83, 108, 128, 0.25)';
      drawRoundedRect(ctx, 64, y - 10, i % 2 === 0 ? 180 : 148, 9, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(130, 158, 145, 0.22)';
      drawRoundedRect(ctx, 64, y + 5, 92, 6, 3);
      ctx.fill();
    }

    // 右列：淡いタイムスケジュールメモ
    ctx.fillStyle = 'rgba(220, 232, 239, 0.55)';
    drawRoundedRect(ctx, 294, 78, 190, 206, 12);
    ctx.fill();
    ctx.fillStyle = '#536C80';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('リズムの目安', 314, 106);

    const rows = ['50分 集中', '10分 休憩', '記録して終了'];
    rows.forEach((label, idx) => {
      const ry = 142 + idx * 44;
      ctx.fillStyle = idx === 1 ? '#829E91' : '#536C80';
      ctx.beginPath();
      ctx.arc(320, ry - 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#405668';
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, 336, ry);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface LibraryRaceBoardEntry {
  studentId: string;
  displayName: string;
  color: string;
  rank: number;
  isTied?: boolean;
  metricLabel: string;
  progressRatio: number; // 0..1
  isMe?: boolean;
  status: 'idle' | 'running' | 'paused';
  goalReached?: boolean;
}

export interface LibraryRaceBoardData {
  title?: string;
  periodLabel?: string;
  goalLabel?: string;
  goalRatio?: number; // 0..1
  entries: LibraryRaceBoardEntry[];
}

export function drawRaceBoardCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: LibraryRaceBoardData
): void {
  // 下地：光沢を抑えたタクタイルな教室用マグネットホワイトボード＋ドット方眼
  const boardGrad = ctx.createLinearGradient(0, 0, 0, h);
  boardGrad.addColorStop(0, '#FCFBF8');
  boardGrad.addColorStop(1, '#F2F0EA');
  ctx.fillStyle = boardGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(65, 89, 109, 0.12)';
  for (let y = 104; y < h - 22; y += 32) {
    for (let x = 32; x < w - 22; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 上部ウォームスレートヘッダー帯
  const hdrGrad = ctx.createLinearGradient(0, 0, 0, 78);
  hdrGrad.addColorStop(0, '#496378');
  hdrGrad.addColorStop(1, '#394F62');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(0, 0, w, 78);
  ctx.fillStyle = '#D9B982';
  ctx.fillRect(0, 78, w, 4);

  // ヘッダー文字
  ctx.fillStyle = '#DCE8EF';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('CLASS RACE  ·  LIVE RANKING', 44, 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText((data.title || 'クラスレース').slice(0, 14), 44, 62);

  // 右上：期間 / 目標ラベル
  ctx.textAlign = 'right';
  if (data.periodLabel) {
    ctx.fillStyle = '#DCE8EF';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.periodLabel.slice(0, 16), w - 44, 31);
  }
  if (data.goalLabel) {
    ctx.fillStyle = '#F7E7C6';
    ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.goalLabel.slice(0, 18), w - 44, 60);
  }
  ctx.textAlign = 'left';

  // 四隅のマグネットピン
  const drawMagnet = (mx: number, my: number, color: string) => {
    ctx.fillStyle = 'rgba(22, 34, 46, 0.24)';
    ctx.beginPath();
    ctx.arc(mx + 1.5, my + 2.5, 9, 0, Math.PI * 2);
    ctx.fill();
    const mGrad = ctx.createRadialGradient(mx - 2.5, my - 2.5, 1, mx, my, 9);
    mGrad.addColorStop(0, '#FFFFFF');
    mGrad.addColorStop(0.32, color);
    mGrad.addColorStop(1, '#263442');
    ctx.fillStyle = mGrad;
    ctx.beginPath();
    ctx.arc(mx, my, 8.5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawMagnet(20, 20, '#E05A5A');
  drawMagnet(w - 20, 20, '#3B82C4');
  drawMagnet(20, h - 20, '#3E9B78');
  drawMagnet(w - 20, h - 20, '#E5A832');

  const entries = data.entries.slice(0, 5);
  if (entries.length === 0) {
    ctx.fillStyle = '#5B7080';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('まだレース記録がありません', w / 2, h / 2 + 12);
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#6B9A82';
    ctx.fillText('勉強を記録するとここに順位が表示されます', w / 2, h / 2 + 48);
    ctx.textAlign = 'left';
    return;
  }

  const startY = 108;
  const rowH = 62;
  const rowGap = 10;
  const padX = 28;
  const trackX = 228;
  const trackW = 382;

  // ゴールチェッカーライン
  const goalRatio =
    typeof data.goalRatio === 'number' && Number.isFinite(data.goalRatio)
      ? Math.max(0.18, Math.min(1, data.goalRatio))
      : 1;
  const showGoalLine = goalRatio < 0.99;
  if (showGoalLine) {
    const gx = trackX + trackW * goalRatio;
    const lineTop = startY - 6;
    const lineBottom = startY + entries.length * (rowH + rowGap) - rowGap + 6;
    const sq = 6;
    for (let y = lineTop; y < lineBottom; y += sq) {
      const idx = Math.floor((y - lineTop) / sq);
      ctx.fillStyle = idx % 2 === 0 ? '#2C3E4D' : '#FFFFFF';
      ctx.fillRect(gx - sq / 2, y, sq / 2, Math.min(sq, lineBottom - y));
      ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#2C3E4D';
      ctx.fillRect(gx, y, sq / 2, Math.min(sq, lineBottom - y));
    }
    ctx.fillStyle = '#C9922A';
    drawRoundedRect(ctx, gx - 26, lineTop - 22, 52, 18, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GOAL', gx, lineTop - 9);
    ctx.textAlign = 'left';
  }

  entries.forEach((entry, idx) => {
    const y = startY + idx * (rowH + rowGap);
    const cy = y + rowH / 2;

    // レーン背景
    ctx.save();
    if (entry.isMe) {
      ctx.shadowColor = 'rgba(65, 89, 109, 0.14)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#E4EEF5';
    } else {
      ctx.fillStyle = 'rgba(226, 234, 240, 0.45)';
    }
    drawRoundedRect(ctx, padX, y, w - padX * 2, rowH, 14);
    ctx.fill();
    ctx.restore();

    if (entry.isMe) {
      ctx.strokeStyle = '#47627A';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, padX, y, w - padX * 2, rowH, 14);
      ctx.stroke();
    }

    // 順位バッジ（2Dレースモーダル統一の角丸スクエア＋金/銀/銅の控えめな縁取り）
    const mx = padX + 34;
    const isMedal = entry.rank >= 1 && entry.rank <= 3;
    const badgeFill =
      entry.rank === 1
        ? '#3E556B'
        : entry.rank === 2
          ? '#4D657A'
          : entry.rank === 3
            ? '#5F7487'
            : '#8DA0B0';
    const badgeBorder =
      entry.rank === 1
        ? '#E6B442'
        : entry.rank === 2
          ? '#C8D6E2'
          : entry.rank === 3
            ? '#D19161'
            : 'transparent';

    ctx.fillStyle = badgeFill;
    drawRoundedRect(ctx, mx - 17, cy - 17, 34, 34, 9);
    ctx.fill();
    if (isMedal) {
      ctx.strokeStyle = badgeBorder;
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, mx - 17, cy - 17, 34, 34, 9);
      ctx.stroke();
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(entry.rank), mx, cy + 6);
    ctx.textAlign = 'left';

    // 名前＋ライブステータスドット
    const shortName = Array.from(entry.displayName || 'メンバー').slice(0, 6).join('');
    ctx.fillStyle = '#1E2F3E';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(shortName, padX + 66, cy + 7);

    if (entry.status === 'running' || entry.status === 'paused') {
      const dotX = padX + 184;
      const dotColor = entry.status === 'running' ? '#2E9D76' : '#E09B24';
      ctx.fillStyle = entry.status === 'running' ? 'rgba(46, 157, 118, 0.25)' : 'rgba(224, 155, 36, 0.25)';
      ctx.beginPath();
      ctx.arc(dotX, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(dotX, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // トラック溝
    const barH = 18;
    ctx.fillStyle = '#E0E7EC';
    drawRoundedRect(ctx, trackX, cy - barH / 2, trackW, barH, barH / 2);
    ctx.fill();

    // 進捗バー
    const ratio = Math.max(0, Math.min(1, Number.isFinite(entry.progressRatio) ? entry.progressRatio : 0));
    const fillW = ratio > 0 ? Math.max(18, trackW * ratio) : 0;
    const barColor = entry.goalReached ? '#5E8E76' : entry.isMe ? '#47627A' : entry.color || '#6286A6';
    if (fillW > 0) {
      ctx.fillStyle = barColor;
      drawRoundedRect(ctx, trackX, cy - barH / 2, fillW, barH, barH / 2);
      ctx.fill();

      // ランナーマーカー
      ctx.fillStyle = 'rgba(25, 38, 52, 0.22)';
      ctx.beginPath();
      ctx.arc(trackX + fillW + 1, cy + 2, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(trackX + fillW, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.arc(trackX + fillW, cy, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    // 数値ラベル（右揃え・高コントラスト）
    ctx.fillStyle = entry.goalReached ? '#3E6E58' : '#1E2F3E';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(entry.metricLabel.slice(0, 10), w - padX - 18, cy + 7);
    ctx.textAlign = 'left';
  });
}

export function createRaceBoardTexture(data: LibraryRaceBoardData): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.scale(1024 / 768, 640 / 480);
    drawRaceBoardCanvas(ctx, 768, 480, data);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, texture };
}

export function updateRaceBoardTexture(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  data: LibraryRaceBoardData
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / 768, canvas.height / 480);
  drawRaceBoardCanvas(ctx, 768, 480, data);
  ctx.restore();
  texture.needsUpdate = true;
}

/**
 * ジオラマ台座下の柔らかな接地シャドウテクスチャ（NormalBlending 用）
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0, 'rgba(18, 28, 42, 0.46)');
    grad.addColorStop(0.55, 'rgba(18, 28, 42, 0.22)');
    grad.addColorStop(0.82, 'rgba(18, 28, 42, 0.06)');
    grad.addColorStop(1, 'rgba(18, 28, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const deskMatTexCache = new Map<string, THREE.CanvasTexture>();

/**
 * デスクマット用の高精細パターンテクスチャ（キャッシュ再利用・sharedマーク付き）
 */
export function getDeskMatTexture(
  pattern: DeskMatPattern,
  baseColor: string,
  accentColor: string
): THREE.CanvasTexture {
  const key = `${pattern}|${baseColor}|${accentColor}`;
  const cached = deskMatTexCache.get(key);
  if (cached) return cached;

  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.globalAlpha = 1;

    switch (pattern) {
      case 'manuscript': {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 1.5;
        const step = 28;
        for (let x = 28; x < w - 28; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 26);
          ctx.lineTo(x, h - 26);
          ctx.stroke();
        }
        for (let y = 26; y < h - 26; y += step) {
          ctx.beginPath();
          ctx.moveTo(28, y);
          ctx.lineTo(w - 28, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2;
        ctx.strokeRect(28, 26, w - 56, h - 52);
        ctx.globalAlpha = 1;
        break;
      }
      case 'grid': {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 1;
        for (let x = 0; x <= w; x += 20) {
          ctx.beginPath();
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, h);
          ctx.stroke();
        }
        for (let y = 0; y <= h; y += 20) {
          ctx.beginPath();
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(w, y + 0.5);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 1.5;
        for (let x = 0; x <= w; x += 80) {
          ctx.beginPath();
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, h);
          ctx.stroke();
        }
        for (let y = 0; y <= h; y += 80) {
          ctx.beginPath();
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(w, y + 0.5);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'parchment': {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.18;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(24, 24, w - 48, h - 48);
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.72, 42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.72, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.moveTo(w * 0.82 - 50, h * 0.72);
        ctx.lineTo(w * 0.82 + 50, h * 0.72);
        ctx.moveTo(w * 0.82, h * 0.72 - 50);
        ctx.lineTo(w * 0.82, h * 0.72 + 50);
        ctx.stroke();
        ctx.globalAlpha = 0.11;
        for (let y = 52; y < h - 40; y += 26) {
          ctx.beginPath();
          ctx.moveTo(36, y);
          ctx.lineTo(w * 0.68, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'lined': {
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1.5;
        for (let y = 36; y < h - 24; y += 22) {
          ctx.beginPath();
          ctx.moveTo(24, y);
          ctx.lineTo(w - 24, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.36;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(58, 20);
        ctx.lineTo(58, h - 20);
        ctx.stroke();
        ctx.globalAlpha = 0.16;
        for (let i = 0; i < 3; i += 1) {
          const cx = w - 70 - i * 38;
          const cy = 62 + (i % 2) * 20;
          ctx.beginPath();
          for (let k = 0; k < 6; k += 1) {
            const ang = (Math.PI / 3) * k;
            const px = cx + Math.cos(ang) * 14;
            const py = cy + Math.sin(ang) * 14;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'circuit': {
        ctx.strokeStyle = accentColor;
        ctx.fillStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.24;
        const paths = [
          [[36, 60], [110, 60], [140, 90], [210, 90]],
          [[36, 250], [130, 250], [160, 220], [260, 220]],
          [[w - 36, 80], [w - 120, 80], [w - 150, 120], [w - 220, 120]],
          [[w - 36, 230], [w - 140, 230], [w - 170, 190], [w - 230, 190]],
        ];
        for (const pts of paths) {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i += 1) {
            ctx.lineTo(pts[i][0], pts[i][1]);
          }
          ctx.stroke();
          const last = pts[pts.length - 1];
          ctx.beginPath();
          ctx.arc(last[0], last[1], 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'dots': {
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.26;
        for (let y = 30; y < h - 20; y += 28) {
          for (let x = 30; x < w - 20; x += 28) {
            ctx.beginPath();
            ctx.arc(x, y, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'check': {
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.08;
        const size = 32;
        for (let x = 0; x < w; x += size * 2) {
          ctx.fillRect(x, 0, size, h);
        }
        for (let y = 0; y < h; y += size * 2) {
          ctx.fillRect(0, y, w, size);
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'starry': {
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.45, w * 0.65);
        grad.addColorStop(0, '#2B4066');
        grad.addColorStop(1, '#18243A');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(12, 12, w - 24, h - 24);

        const stars: Array<[number, number, number]> = [
          [74, 72, 3], [130, 56, 2], [178, 92, 3.2], [220, 70, 2],
          [320, 82, 2.5], [368, 52, 3.4], [420, 96, 2.4], [448, 148, 2.6],
          [92, 212, 2.8], [148, 240, 2], [202, 208, 3], [350, 232, 3],
          [408, 204, 2.2], [268, 152, 1.8], [304, 182, 1.8], [116, 140, 1.6],
        ];
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(stars[0][0], stars[0][1]);
        ctx.lineTo(stars[1][0], stars[1][1]);
        ctx.lineTo(stars[2][0], stars[2][1]);
        ctx.lineTo(stars[3][0], stars[3][1]);
        ctx.moveTo(stars[4][0], stars[4][1]);
        ctx.lineTo(stars[5][0], stars[5][1]);
        ctx.lineTo(stars[6][0], stars[6][1]);
        ctx.lineTo(stars[7][0], stars[7][1]);
        ctx.moveTo(stars[8][0], stars[8][1]);
        ctx.lineTo(stars[9][0], stars[9][1]);
        ctx.lineTo(stars[10][0], stars[10][1]);
        ctx.stroke();

        ctx.fillStyle = accentColor;
        for (const [sx, sy, sr] of stars) {
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'solid':
      default:
        break;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.shared = true;
  deskMatTexCache.set(key, tex);
  return tex;
}

/**
 * PBR木目ラフネスマップ（ニス仕上げの北欧バーチ板面＝艶やか、板目・継ぎ目＝マット）
 */
export function createWoodRoughnessTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(118,118,118)';
    ctx.fillRect(0, 0, 256, 256);

    const strips = 8;
    const stripH = 256 / strips;
    for (let i = 0; i < strips; i += 1) {
      const y = i * stripH;
      const baseV = 104 + ((i * 13) % 28);
      ctx.fillStyle = `rgb(${baseV},${baseV},${baseV})`;
      ctx.fillRect(0, y, 256, stripH);

      for (let g = 0; g < 6; g += 1) {
        const gy = y + ((g + 0.5) / 6) * stripH;
        const val = 92 + ((i * 17 + g * 23) % 56);
        ctx.strokeStyle = `rgb(${val},${val},${val})`;
        ctx.lineWidth = g % 2 === 0 ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 24; x <= 256; x += 24) {
          ctx.lineTo(x, gy + Math.sin(x * 0.03 + i * 1.7 + g * 0.9) * 1.4);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgb(212,212,212)';
      ctx.fillRect(0, y + stripH - 2, 256, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * PBRフローリング・ラフネスマップ（ワックス掛けアッシュ床＝穏やかな艶、目地＝マット）
 */
export function createFloorRoughnessTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(138,138,138)';
    ctx.fillRect(0, 0, 256, 256);

    const plankH = 32;
    for (let y = 0; y < 256; y += plankH) {
      const idx = y / plankH;
      const v = 114 + ((idx * 19) % 42);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 256, plankH);

      ctx.fillStyle = 'rgb(222,222,222)';
      ctx.fillRect(0, y, 256, 1.5);

      const joint = ((idx * 97) % 180) + 32;
      ctx.fillRect(joint, y, 1.5, plankH);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * 建築模型台座フロントの真鍮製スケールプレート（SCALE 1:24 · STUDY ROOM）
 */
export function createDioramaPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 96);
    grad.addColorStop(0, '#D8B76D');
    grad.addColorStop(0.45, '#EED697');
    grad.addColorStop(0.55, '#CFA654');
    grad.addColorStop(1, '#E2C37B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 96);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 0; y < 96; y += 3) {
      if (y % 6 === 0) ctx.fillRect(0, y, 512, 1);
    }

    ctx.strokeStyle = 'rgba(66, 46, 18, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 492, 76);

    for (const [rx, ry] of [
      [26, 26],
      [486, 26],
      [26, 70],
      [486, 70],
    ]) {
      ctx.fillStyle = 'rgba(84, 58, 22, 0.65)';
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 245, 200, 0.7)';
      ctx.beginPath();
      ctx.arc(rx - 1.5, ry - 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#332411';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SCALE 1:24  ·  STUDY ROOM', 256, 49);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
