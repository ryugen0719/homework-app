import * as THREE from 'three';

export interface DeskAnimatedNode {
  object: THREE.Object3D;
  kind: 'spin-y' | 'spin-slow' | 'orbit' | 'bob' | 'swim' | 'pulse' | 'wiggle' | 'cradle-left' | 'cradle-right';
  baseY?: number;
  baseX?: number;
  baseZ?: number;
  speed?: number;
  amp?: number;
  phase?: number;
}

export interface VoxelMatOptions {
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
}

export interface VoxelBoxOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  cast?: boolean;
}

export interface VoxelSharedPalette {
  woodDark: THREE.MeshStandardMaterial;
  woodMid: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
}

export interface VoxelBuildContext {
  box: THREE.BufferGeometry;
  vx: (
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    options?: VoxelBoxOptions
  ) => THREE.Mesh;
  makeMat: (color: string, opts?: VoxelMatOptions) => THREE.MeshStandardMaterial;
  addVoxelRing: (
    parent: THREE.Object3D,
    mat: THREE.Material,
    radius: number,
    thickness: number,
    segments: number,
    plane: 'xy' | 'xz' | 'yz'
  ) => void;
  addVoxelSphere: (
    parent: THREE.Object3D,
    mat: THREE.Material,
    diameter: number,
    cx?: number,
    cy?: number,
    cz?: number
  ) => void;
  palette: VoxelSharedPalette;
}

export type VoxelItemBuilderFn = (g: THREE.Group, ctx: VoxelBuildContext) => void;

export type VoxelLampBuilderFn = (
  g: THREE.Group,
  ctx: VoxelBuildContext,
  bulbMat: THREE.MeshStandardMaterial
) => string; // returns lightColor hex

const itemBuilderRegistry = new Map<string, VoxelItemBuilderFn>();
const lampBuilderRegistry = new Map<string, VoxelLampBuilderFn>();

/**
 * 新規アイテムの3Dボクセルビルダーを登録する（将来パック追加時の拡張ポイント）
 */
export function registerVoxelItemBuilder(id: string, fn: VoxelItemBuilderFn): void {
  itemBuilderRegistry.set(id, fn);
}

export function registerVoxelItemBuilders(map: Record<string, VoxelItemBuilderFn>): void {
  for (const [id, fn] of Object.entries(map)) {
    itemBuilderRegistry.set(id, fn);
  }
}

export function registerVoxelLampBuilder(id: string, fn: VoxelLampBuilderFn): void {
  lampBuilderRegistry.set(id, fn);
}

export function registerVoxelLampBuilders(map: Record<string, VoxelLampBuilderFn>): void {
  for (const [id, fn] of Object.entries(map)) {
    lampBuilderRegistry.set(id, fn);
  }
}

export function getVoxelItemBuilder(id: string): VoxelItemBuilderFn | undefined {
  return itemBuilderRegistry.get(id);
}

export function getVoxelLampBuilder(id: string): VoxelLampBuilderFn | undefined {
  return lampBuilderRegistry.get(id);
}

export function listRegisteredVoxelBuilderIds(): string[] {
  return [...itemBuilderRegistry.keys(), ...lampBuilderRegistry.keys()];
}

export function makeVoxelMat(
  color: string,
  opts?: VoxelMatOptions
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.78,
    metalness: opts?.metalness ?? 0.04,
    ...(opts?.emissive
      ? {
          emissive: new THREE.Color(opts.emissive),
          emissiveIntensity: opts.emissiveIntensity ?? 0.45,
        }
      : {}),
    ...(opts?.transparent ? { transparent: true, opacity: opts.opacity ?? 0.72 } : {}),
  });
}

export function createVoxelBuildContext(unitBoxGeo: THREE.BufferGeometry): VoxelBuildContext {
  const vx: VoxelBuildContext['vx'] = (parent, mat, w, h, d, x, y, z, options) => {
    const mesh = new THREE.Mesh(unitBoxGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    if (options?.rx) mesh.rotation.x = options.rx;
    if (options?.ry) mesh.rotation.y = options.ry;
    if (options?.rz) mesh.rotation.z = options.rz;
    mesh.castShadow = options?.cast ?? true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  /**
   * 連続した多角形ボクセルリングを構築する（天球儀・太陽系儀・地球儀アーチ用）
   */
  const addVoxelRing: VoxelBuildContext['addVoxelRing'] = (
    parent,
    mat,
    radius,
    thickness,
    segments,
    plane
  ) => {
    const segLen = (2 * Math.PI * radius) / segments * 1.12;
    for (let i = 0; i < segments; i += 1) {
      const ang = (i / segments) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      if (plane === 'xy') {
        vx(parent, mat, segLen, thickness, thickness, c * radius, s * radius, 0, {
          rz: ang + Math.PI / 2,
          cast: false,
        });
      } else if (plane === 'xz') {
        vx(parent, mat, segLen, thickness, thickness, c * radius, 0, s * radius, {
          ry: -ang + Math.PI / 2,
          cast: false,
        });
      } else {
        vx(parent, mat, thickness, segLen, thickness, 0, c * radius, s * radius, {
          rx: ang + Math.PI / 2,
          cast: false,
        });
      }
    }
  };

  /**
   * 3軸交差の立体ボクセル球を構築する（地球儀・太陽・惑星用）
   */
  const addVoxelSphere: VoxelBuildContext['addVoxelSphere'] = (
    parent,
    mat,
    diameter,
    cx = 0,
    cy = 0,
    cz = 0
  ) => {
    const mid = diameter * 0.84;
    const cap = diameter * 0.62;
    vx(parent, mat, mid, mid, mid, cx, cy, cz);
    vx(parent, mat, diameter, cap, cap, cx, cy, cz);
    vx(parent, mat, cap, diameter, cap, cx, cy, cz);
    vx(parent, mat, cap, cap, diameter, cx, cy, cz);
  };

  const palette: VoxelSharedPalette = {
    woodDark: makeVoxelMat('#664C3A', { roughness: 0.86 }),
    woodMid: makeVoxelMat('#9B7553', { roughness: 0.82 }),
    woodLight: makeVoxelMat('#D9C3A3', { roughness: 0.80 }),
    brass: makeVoxelMat('#CFA85E', { roughness: 0.36, metalness: 0.52 }),
    gold: makeVoxelMat('#E5BD67', { roughness: 0.30, metalness: 0.58 }),
    cream: makeVoxelMat('#F5EFE4', { roughness: 0.82 }),
    slate: makeVoxelMat('#4A5B6E', { roughness: 0.68, metalness: 0.14 }),
    glass: makeVoxelMat('#DCEEF5', { roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.42 }),
  };

  return {
    box: unitBoxGeo,
    vx,
    makeMat: makeVoxelMat,
    addVoxelRing,
    addVoxelSphere,
    palette,
  };
}
