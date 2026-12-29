# 3Dアセット導入パイプライン（MagicaVoxel → Blender → Three.js）

本アプリの3D自習室（`StudyRoom3D` / `personalRoomBuilders` / `deskItemBuilders` / `VoxelItemPreview`）は、**外部制作した `.glb`（Draco圧縮対応）および `.vox` モデル**をそのまま組み込めるハイブリッド構成です。

- **Draco デコーダ**：`public/draco/` から自前配信（外部CDN依存なし）
- **モデル配置先**：
  - デスク小物・家具パーツ：`public/models/items/*.glb`（または `.vox`）
  - 建物シェル（全体建築）：`public/models/room/*.glb`
- **検証用サンプル**：`public/models/items/sample-voxel-trophy.glb`（`node scripts/generate-sample-glb.mjs` で再生成可）

---

## 1. 推奨ワークフロー

```text
MagicaVoxel (.vox)
   └─▶ Blender (スケール調整・重複面削除・法線統一・PBR/AOベイク・Emptyアンカー配置)
         └─▶ glTF 2.0 Binary (.glb / Draco圧縮)
               └─▶ public/models/ に配置
```

> **Tip**: `.vox` をそのまま読み込むプロトタイプ確認も可能ですが、本番運用は **Blender経由の `.glb`（Draco圧縮）** を推奨します（内部の不要な面が削除でき、ファイルサイズも1/5〜1/10になります）。

---

## 2. スケール・座標規約

Three.js の右座標系（**Y-up / 正面 `+Z`**）に合わせます。Blender の glTF エクスポーターは `+Y Up` をONにすれば自動変換されます。

| 対象 | 推奨寸法（メートル換算） | 原点 |
|---|---|---|
| 1 voxel 目安 | `0.05 m`（小物精密時は `0.01〜0.02 m`） | 底面中央 `y = 0` |
| デスク小物（左・右・シンボル） | 高さ `0.14 m 〜 0.28 m` | 自動で `min.y = 0` 接地・X/Z中央揃え |
| デスクランプ | 高さ `0.28 m 〜 0.36 m` | 同上 |
| 1F床 → 2F床（建物シェル） | `FLOOR_2_Y = 2.25 m` | ワールド座標そのまま |

---

## 3. 黒い面・Z-fighting を防ぐ Blender 書き出し前チェックリスト

1. **Apply All Transforms**（`Ctrl + A` → Location / Rotation / Scale）
2. **Merge by Distance**（Edit Mode → `A` → `M` → By Distance）
3. **法線を外向きに再計算**（Edit Mode → `A` → `Shift + N`）
4. **完全に重なる共面（Z-fighting）や内部の不可視面を削除**
5. **glTF 2.0 書き出し設定**
   - Format: `glTF Binary (.glb)`
   - Include: `Selected Objects`（不要なカメラ・ライトを除外）
   - Transform: `+Y Up` ON
   - Mesh: `Apply Modifiers` ON / `Normals` ON
   - **Compression (Draco)**: ON（Position 14bit / Normal 10bit / Texcoord 12bit 目安）
6. **ファイルサイズ目安**
   - デスク小物・家具パーツ：**`1.0 MB` 以下**（バリデータ上限 `1.5 MB`）
   - 建物シェル全体：**`5.0 MB` 以下**

---

## 4. シェーディングモードの選び方（`pbr` vs `baked`）

本アプリには **6時間帯（早朝・朝・昼・夕方・夜・深夜）の光変化** があるため、モデルごとに2方式を選択できます。

| モード | マテリアル挙動 | おすすめ用途 |
|---|---|---|
| **`'pbr'`（デフォルト推奨）** | `MeshStandardMaterial` 維持（カラー + 必要に応じ Blender で焼いた `aoMap`）。環境IBL・時間帯・ランプ光に自然に連動。 | デスク小物・金属・ガラス・植物・通常建築 |
| **`'baked'`** | 参考記事（はるni株式会社 / Zenn）方式。Cycles等で陰影を焼き付けたテクスチャを `MeshBasicMaterial` で超軽量描画し、**夕方〜深夜のみ自動で夜間カラー乗算（tint）**。 | モバイル性能を最優先したい大型シェル・複雑ボクセル |

---

## 5. デスク小物を `.glb` / `.vox` に差し替える方法

[src/lib/study-desk.ts](file:///c:/Users/Admin/project/homework-app/src/lib/study-desk.ts) の `DESK_ITEMS` 内の対象アイテムに `model` を1ブロック追加するだけです（既存のプロシージャルビルダーは読み込み中＆失敗時のフォールバックとして残ります）。

```ts
{
  id: 'so_sym_globe',
  // ...既存フィールドはそのまま...
  model: {
    url: '/models/items/sample-voxel-trophy.glb', // public/ からの相対URL
    shadingMode: 'pbr',                           // 'pbr' | 'baked'
    targetHeight: 0.24,                           // 高さ基準で自動フィット（scale指定も可）
    rotationY: 0,
  },
}
```

差し替え後、以下を実行すると **ファイル実在・`.glb`/`.vox` ヘッダー整合性・容量上限** が自動検証されます。

```bash
npm run check:desk-items
```

サムネイル（[voxelThumbnailCache.ts](file:///c:/Users/Admin/project/homework-app/src/components/study-room/voxelThumbnailCache.ts)）・回転プレビュー（[VoxelItemPreview.tsx](file:///c:/Users/Admin/project/homework-app/src/components/study-room/VoxelItemPreview.tsx)）・2F個人ルームの3D表示すべてに自動反映されます。

---

## 6. 建物シェル `.glb` 差し替え用 Empty アンカー命名規約

`StudyRoom3D` に `externalShell={{ url: '/models/room/study-room-shell.glb', shadingMode: 'pbr' }}` を渡すと、Blender 側で配置した Empty ノードを自動検出して動的機能と接続します。

| Empty 名 | 用途 |
|---|---|
| `Anchor_Seat_1` 〜 `Anchor_Seat_6` | 1F共有席の着席・本スタック・ランプ基準位置 |
| `Anchor_Lounge_1` 〜 `Anchor_Lounge_6` | ラウンジの着席スロット |
| `Anchor_PersonalRoom_1` 〜 `Anchor_PersonalRoom_5` | 2F個人ルームの基準位置 |
| `Anchor_Stair_0` 〜 `Anchor_Stair_4` | 1F↔2F 階段歩行ウェイポイント |
| `Anchor_Door` | 入退室ドア基準位置 |
| `Anchor_WindowPortal` | 窓ステンシル屋外風景（天気・電車・星空）投影面 |
| `Anchor_RaceBoard` | クリック可能なクラスレース状況ボード |
| `Anchor_BulletinBoard` | 週間目標掲示板 |
| `Anchor_Clock` | 実時刻壁掛け時計 |

---

## 7. 参考文献

- [3DボクセルをWebGLで企業サイトに組み込んだ際の考察過程（Zenn）](https://zenn.dev/gonshi_com/articles/01c74e7061f93f)
- [アプリファクトリーはるni株式会社 コーポレートサイトリニューアル裏側](https://haru-ni.net/blog/72x-nembogn/)
