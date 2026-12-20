import * as THREE from 'three';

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
    ctx.fillStyle = '#F7F1E8';
    ctx.fillRect(0, 0, 512, 256);

    // 淡い板剥ぎ（幅広の無垢集成材風）
    const strips = 6;
    const stripH = 256 / strips;
    for (let i = 0; i < strips; i += 1) {
      const y = i * stripH;
      const warm = 240 + ((i * 7) % 10);
      const green = warm - 7 - ((i * 3) % 4);
      const blue = green - 11 - ((i * 5) % 4);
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
