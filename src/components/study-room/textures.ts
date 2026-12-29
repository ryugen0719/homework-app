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
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 256, 256);

    const plankH = 32;
    for (let y = 0; y < 256; y += plankH) {
      const shade = 245 + ((y * 13) % 9);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${Math.min(255, shade + 1)})`;
      ctx.fillRect(0, y, 256, plankH);

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(256, y + 0.5);
      ctx.stroke();

      const joint = (((y / plankH) * 97) % 180) + 32;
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
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(0, 0, 512, 256);

    // マットで柔らかな板剥ぎ（tableTop #E1D3B9 との乗算で上品な明るい木目を発色）
    const strips = 6;
    const stripH = 256 / strips;
    for (let i = 0; i < strips; i += 1) {
      const y = i * stripH;
      const warm = 247 + ((i * 5) % 7);
      const green = warm - 4 - ((i * 3) % 3);
      const blue = green - 6 - ((i * 5) % 3);
      ctx.fillStyle = `rgb(${warm}, ${green}, ${blue})`;
      ctx.fillRect(0, y, 512, stripH);

      // 極めて繊細な木目ライン
      for (let g = 0; g < 11; g += 1) {
        const gy = y + ((g + 0.5) / 11) * stripH;
        const alpha = 0.035 + ((g * 3 + i) % 5) * 0.01;
        ctx.strokeStyle = `rgba(140, 108, 76, ${alpha.toFixed(3)})`;
        ctx.lineWidth = g % 3 === 0 ? 1.5 : 0.8;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 32; x <= 512; x += 32) {
          const wave = Math.sin(x * 0.018 + i * 1.9 + g * 0.8) * 1.6;
          ctx.lineTo(x, gy + wave);
        }
        ctx.stroke();
      }

      // 板境界のヘアライン
      ctx.strokeStyle = 'rgba(130, 102, 72, 0.14)';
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
    ctx.fillStyle = '#E8D8BC';
    ctx.fillRect(0, 0, 512, 512);

    const slats = 16;
    const slatH = 512 / slats;
    for (let i = 0; i < slats; i += 1) {
      const y = i * slatH;
      const baseR = 226 + ((i * 7) % 14);
      const baseG = 208 + ((i * 5) % 12);
      const baseB = 180 + ((i * 11) % 10);
      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fillRect(0, y, 512, slatH - 3);

      // 繊細な木目ライン
      for (let g = 0; g < 4; g += 1) {
        const gy = y + 4 + g * ((slatH - 9) / 4);
        ctx.strokeStyle = `rgba(120, 92, 62, ${(0.06 + ((g + i) % 3) * 0.025).toFixed(3)})`;
        ctx.lineWidth = g === 1 ? 1.2 : 0.7;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 32; x <= 512; x += 32) {
          ctx.lineTo(x, gy + Math.sin(x * 0.014 + i * 1.4 + g) * 1.1);
        }
        ctx.stroke();
      }

      // 目地（ダークトープのすのこ溝）
      ctx.fillStyle = 'rgba(90, 72, 54, 0.34)';
      ctx.fillRect(0, y + slatH - 3, 512, 3);

      // 板の端ジョイント
      const jointX = (((i * 137) + 84) % 412) + 48;
      ctx.fillStyle = 'rgba(90, 72, 54, 0.22)';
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
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 160, 160);

    ctx.fillStyle = 'rgba(100, 116, 139, 0.075)';
    for (let y = 0; y < 160; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < 160; x += 8) {
        ctx.fillRect(x, y, 4, 2);
      }
    }
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 144, 144);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.12)';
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
    const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    vGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.38)');
    vGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, 128, 256);

    // 左右のエッジをフェードさせて柔らかな光筋にする
    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.22, 'rgba(255,255,255,1)');
    hGrad.addColorStop(0.78, 'rgba(255,255,255,1)');
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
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
  // リネン・コルク下地
  ctx.fillStyle = '#E8DEC8';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(83, 108, 128, 0.06)';
  for (let y = 16; y < h; y += 16) {
    for (let x = (y % 32 === 0 ? 8 : 16); x < w; x += 16) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // 上部ヘッダー帯
  ctx.fillStyle = '#536C80';
  ctx.fillRect(0, 0, w, 56);
  ctx.fillStyle = '#F0EBDD';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('AFTER SCHOOL LIBRARY', 22, 25);
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  const groupLabel = (data.groupName || 'クラス自習室').slice(0, 18);
  ctx.fillText(groupLabel, 22, 46);

  // 左メインカード：今週のクラス目標
  ctx.save();
  ctx.shadowColor = 'rgba(30, 41, 59, 0.12)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#FAF8F2';
  drawRoundedRect(ctx, 20, 76, 304, 218, 14);
  ctx.fill();
  ctx.restore();

  // ピン（左カード）
  ctx.fillStyle = '#829E91';
  ctx.beginPath();
  ctx.arc(172, 92, 7, 0, Math.PI * 2);
  ctx.fill();

  const safeGoal = Math.max(60, Math.floor(data.goalMinutes || 120));
  const safeTotal = Math.max(0, Math.floor(data.totalMinutes || 0));
  const pct = Math.min(100, Math.round((safeTotal / safeGoal) * 100));

  ctx.fillStyle = '#536C80';
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('今週のクラス目標', 40, 128);

  ctx.fillStyle = '#2C3E4D';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(formatBoardHours(safeTotal), 40, 174);

  ctx.fillStyle = '#6B7E8E';
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`/ 目標 ${formatBoardHours(safeGoal)}`, 40, 202);

  // 進捗バー
  ctx.fillStyle = '#DCE8EF';
  drawRoundedRect(ctx, 40, 224, 260, 22, 11);
  ctx.fill();

  if (pct > 0) {
    ctx.fillStyle = '#829E91';
    drawRoundedRect(ctx, 40, 224, Math.max(22, (260 * pct) / 100), 22, 11);
    ctx.fill();
  }

  ctx.fillStyle = '#536C80';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`達成率 ${pct}%`, 40, 272);

  // 右メモカード：いま自習室（ペールブルー）
  ctx.save();
  ctx.shadowColor = 'rgba(30, 41, 59, 0.12)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#DCE8EF';
  drawRoundedRect(ctx, 342, 86, 150, 198, 12);
  ctx.fill();
  ctx.restore();

  // ピン（右カード）
  ctx.fillStyle = '#536C80';
  ctx.beginPath();
  ctx.arc(417, 102, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#536C80';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('いま自習室', 360, 138);

  ctx.fillStyle = '#2C3E4D';
  ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${data.activeCount}人`, 360, 188);

  ctx.fillStyle = '#536C80';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`全${Math.max(1, data.memberCount)}人中`, 360, 214);

  ctx.fillStyle = '#62798B';
  ctx.font = '500 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('放課後みんなで', 360, 250);
  ctx.fillText('コツコツ前進中', 360, 268);
}

export function createLibraryBulletinTexture(data: LibraryBulletinData): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawLibraryBulletinCanvas(ctx, 512, 320, data);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, texture };
}

export function updateLibraryBulletinTexture(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  data: LibraryBulletinData
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawLibraryBulletinCanvas(ctx, canvas.width, canvas.height, data);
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
  // 下地（After School Library ホワイトボード調＋極薄ドット方眼）
  ctx.fillStyle = '#FAF9F5';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(83, 108, 128, 0.11)';
  for (let y = 68; y < h - 12; y += 22) {
    for (let x = 20; x < w - 12; x += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 上部ヘッダー帯
  ctx.fillStyle = '#536C80';
  ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = '#F0EBDD';
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('CLASS RACE', 20, 21);
  ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
  ctx.fillText((data.title || 'クラスレース').slice(0, 14), 20, 44);

  // 右上：期間 / 目標ラベル
  ctx.textAlign = 'right';
  if (data.periodLabel) {
    ctx.fillStyle = '#DCE8EF';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.periodLabel.slice(0, 16), w - 20, 22);
  }
  if (data.goalLabel) {
    ctx.fillStyle = '#F0EBDD';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(data.goalLabel.slice(0, 18), w - 20, 42);
  }
  ctx.textAlign = 'left';

  const entries = data.entries.slice(0, 5);
  if (entries.length === 0) {
    ctx.fillStyle = '#6B7E8E';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('まだレース記録がありません', w / 2, h / 2 + 8);
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#829E91';
    ctx.fillText('勉強を記録するとここに順位が表示されます', w / 2, h / 2 + 34);
    ctx.textAlign = 'left';
    return;
  }

  const startY = 68;
  const rowH = 44;
  const rowGap = 5;
  const padX = 16;
  const trackX = 148;
  const trackW = 266;

  // ゴール縦破線
  const goalRatio =
    typeof data.goalRatio === 'number' && Number.isFinite(data.goalRatio)
      ? Math.max(0.15, Math.min(1, data.goalRatio))
      : 1;
  const showGoalLine = goalRatio < 0.98;
  if (showGoalLine) {
    const gx = trackX + trackW * goalRatio;
    ctx.save();
    ctx.strokeStyle = '#C99A49';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(gx, startY - 2);
    ctx.lineTo(gx, startY + entries.length * (rowH + rowGap) - rowGap + 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#B88635';
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GOAL', gx, startY - 5);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  entries.forEach((entry, idx) => {
    const y = startY + idx * (rowH + rowGap);
    const cy = y + rowH / 2;

    // レーン背景
    ctx.fillStyle = entry.isMe ? 'rgba(220, 232, 239, 0.85)' : 'rgba(220, 232, 239, 0.36)';
    drawRoundedRect(ctx, padX, y, w - padX * 2, rowH, 10);
    ctx.fill();

    if (entry.isMe) {
      ctx.strokeStyle = '#536C80';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, padX, y, w - padX * 2, rowH, 10);
      ctx.stroke();
    }

    // 順位バッジ
    const badgeColor =
      entry.rank === 1
        ? '#D99B26'
        : entry.rank === 2
          ? '#6E8599'
          : entry.rank === 3
            ? '#B57B56'
            : '#94A6B5';
    ctx.fillStyle = badgeColor;
    drawRoundedRect(ctx, padX + 8, cy - 13, 26, 26, 7);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(entry.rank), padX + 21, cy + 5);
    ctx.textAlign = 'left';

    // 名前＋アクティブ状態ドット
    const nameMaxChars = 6;
    const shortName = Array.from(entry.displayName || 'メンバー').slice(0, nameMaxChars).join('');
    ctx.fillStyle = '#2C3E4D';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(shortName, padX + 42, cy + 5);

    if (entry.status === 'running' || entry.status === 'paused') {
      ctx.fillStyle = entry.status === 'running' ? '#3E9B78' : '#D99B26';
      ctx.beginPath();
      ctx.arc(padX + 124, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // トラック溝
    const barH = 12;
    ctx.fillStyle = '#E6ECEF';
    drawRoundedRect(ctx, trackX, cy - barH / 2, trackW, barH, barH / 2);
    ctx.fill();

    // 進捗バー
    const ratio = Math.max(0, Math.min(1, Number.isFinite(entry.progressRatio) ? entry.progressRatio : 0));
    const fillW = ratio > 0 ? Math.max(12, trackW * ratio) : 0;
    const barColor = entry.goalReached ? '#829E91' : entry.isMe ? '#536C80' : entry.color || '#6E8EA8';
    if (fillW > 0) {
      ctx.fillStyle = barColor;
      drawRoundedRect(ctx, trackX, cy - barH / 2, fillW, barH, barH / 2);
      ctx.fill();

      // ランナーマーカー
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(trackX + fillW, cy, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.arc(trackX + fillW, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 数値ラベル（右揃え）
    ctx.fillStyle = entry.goalReached ? '#58786A' : '#2C3E4D';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(entry.metricLabel.slice(0, 10), w - padX - 10, cy + 5);
    ctx.textAlign = 'left';
  });
}

export function createRaceBoardTexture(data: LibraryRaceBoardData): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawRaceBoardCanvas(ctx, 512, 320, data);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, texture };
}

export function updateRaceBoardTexture(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  data: LibraryRaceBoardData
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawRaceBoardCanvas(ctx, canvas.width, canvas.height, data);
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
