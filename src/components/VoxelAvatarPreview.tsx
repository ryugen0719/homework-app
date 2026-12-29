'use client';

import {
  getOutfitAccentColor,
  getSkinToneHex,
  getSkinToneShade,
  type VoxelAvatarConfig,
} from '../lib/avatar-config';

interface VoxelAvatarPreviewProps {
  config: VoxelAvatarConfig;
  size?: number;
  className?: string;
}

export default function VoxelAvatarPreview({
  config,
  size = 112,
  className = '',
}: VoxelAvatarPreviewProps) {
  const skin = getSkinToneHex(config.skinTone);
  const skinShade = getSkinToneShade(config.skinTone);
  const outfit = config.outfitColor;
  const accent = getOutfitAccentColor(config.outfitColor);
  const hair = config.hairColor;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 128"
      fill="none"
      role="img"
      aria-label="自習室キャラクタープレビュー"
      className={className}
    >
      {/* ソフトな接地シャドウ */}
      <ellipse cx="60" cy="119" rx="26" ry="5.5" fill="rgba(15,23,42,0.14)" />

      {/* ポニーテール（背面） */}
      {config.hairStyle === 3 && (
        <g>
          <rect x="78" y="29" width="10" height="8" rx="2" fill={accent} />
          <rect x="82" y="34" width="14" height="24" rx="3" fill={hair} />
          <rect x="84" y="54" width="11" height="12" rx="2" fill={hair} />
        </g>
      )}

      {/* ボブ背面 */}
      {config.hairStyle === 1 && (
        <rect x="33" y="32" width="54" height="27" rx="3" fill={hair} />
      )}

      {/* 脚・靴 */}
      <rect x="44" y="84" width="14" height="24" rx="1.5" fill="#334155" />
      <rect x="62" y="84" width="14" height="24" rx="1.5" fill="#334155" />
      <rect x="43" y="106" width="16" height="4" fill="#E2E8F0" />
      <rect x="61" y="106" width="16" height="4" fill="#E2E8F0" />
      <rect x="42" y="110" width="17" height="7" rx="2" fill="#1E293B" />
      <rect x="61" y="110" width="17" height="7" rx="2" fill="#1E293B" />
      <rect x="42" y="116" width="17" height="2.5" rx="1" fill="#F1F5F9" />
      <rect x="61" y="116" width="17" height="2.5" rx="1" fill="#F1F5F9" />

      {/* ベルト */}
      <rect x="42" y="81" width="36" height="4" fill="#1E293B" />

      {/* 腕（左・右） */}
      <rect x="29" y="55" width="11" height="27" rx="2" fill={outfit} />
      <rect x="80" y="55" width="11" height="27" rx="2" fill={outfit} />
      <rect x="29" y="79" width="11" height="3" fill="#F8FAFC" />
      <rect x="80" y="79" width="11" height="3" fill="#F8FAFC" />
      <rect x="30" y="82" width="9" height="8" rx="2" fill={skin} />
      <rect x="81" y="82" width="9" height="8" rx="2" fill={skin} />

      {/* 胴体ベース */}
      <rect x="39" y="52" width="42" height="30" rx="2.5" fill={outfit} />
      <rect x="39" y="79" width="42" height="3" fill="#F8FAFC" />
      <rect x="49" y="51" width="22" height="5" rx="1" fill="#F8FAFC" />

      {/* 服装ディテール */}
      {config.outfitStyle === 0 && (
        /* パーカー */
        <g>
          <rect x="47" y="68" width="26" height="9" rx="1.5" fill={accent} />
          <rect x="53" y="54" width="2.2" height="10" rx="1" fill="#F8FAFC" />
          <rect x="64.8" y="54" width="2.2" height="10" rx="1" fill="#F8FAFC" />
        </g>
      )}
      {config.outfitStyle === 1 && (
        /* カーディガン */
        <g>
          <rect x="54.5" y="52" width="11" height="28" fill="#F8FAFC" />
          <rect x="43" y="68" width="8" height="6" rx="1" fill={accent} />
          <rect x="69" y="68" width="8" height="6" rx="1" fill={accent} />
        </g>
      )}
      {config.outfitStyle === 2 && (
        /* ニット */
        <g>
          <rect x="39" y="61" width="42" height="6.5" fill={accent} />
          <rect x="39" y="76" width="42" height="3.5" fill={accent} />
        </g>
      )}
      {config.outfitStyle === 3 && (
        /* ブレザー */
        <g>
          <rect x="55" y="52" width="10" height="18" fill="#F8FAFC" />
          <rect x="49" y="52" width="7" height="16" fill={accent} />
          <rect x="64" y="52" width="7" height="16" fill={accent} />
          <rect x="58" y="54" width="4" height="11" rx="0.5" fill={accent} />
          <rect x="69" y="59" width="7" height="2.2" fill="#F8FAFC" />
        </g>
      )}

      {/* 首 */}
      <rect x="54" y="45" width="12" height="8" fill={skinShade} />

      {/* 頭部・耳（MagicaVoxel 8×7 ボクセル比率） */}
      <rect x="31" y="31" width="5" height="10" fill={skinShade} />
      <rect x="84" y="31" width="5" height="10" fill={skinShade} />
      <rect x="36" y="15" width="48" height="33" fill={skin} />

      {/* 2ボクセル縦長・2トーン目元と角丸なしの頬チーク */}
      <g>
        <rect x="46" y="29" width="6" height="6" fill="#1D222B" />
        <rect x="46" y="35" width="6" height="5" fill="#9C5424" />
        <rect x="68" y="29" width="6" height="6" fill="#1D222B" />
        <rect x="68" y="35" width="6" height="5" fill="#9C5424" />
        <rect x="40" y="39" width="7" height="5" fill="#F2A794" opacity="0.72" />
        <rect x="73" y="39" width="7" height="5" fill="#F2A794" opacity="0.72" />
      </g>

      {/* ボクセル眼鏡 */}
      {config.glasses && (
        <g stroke="#334155" strokeWidth="2.4" fill="rgba(255,255,255,0.18)">
          <rect x="43" y="27" width="13" height="14" />
          <rect x="64" y="27" width="13" height="14" />
          <line x1="56" y1="33" x2="64" y2="33" />
        </g>
      )}

      {/* 髪型（前面：段差ボクセル＆2トーンハイライト） */}
      {config.hairStyle === 0 && (
        /* パート分けショート */
        <g>
          <rect x="33" y="10" width="54" height="12" fill={hair} />
          <rect x="42" y="5" width="32" height="6" fill={hair} />
          <rect x="44" y="5" width="22" height="5" fill="rgba(255,255,255,0.14)" />
          <rect x="33" y="20" width="26" height="8" fill={hair} />
          <rect x="38" y="20" width="12" height="5" fill="rgba(255,255,255,0.12)" />
          <rect x="64" y="20" width="23" height="8" fill={hair} />
          <rect x="59" y="20" width="6" height="4" fill={hair} />
          <rect x="33" y="22" width="5" height="13" fill={hair} />
          <rect x="82" y="22" width="5" height="13" fill={hair} />
        </g>
      )}
      {config.hairStyle === 1 && (
        /* ボブ */
        <g>
          <rect x="33" y="10" width="54" height="12" fill={hair} />
          <rect x="39" y="6" width="24" height="5" fill={hair} />
          <rect x="39" y="6" width="24" height="5" fill="rgba(255,255,255,0.14)" />
          <rect x="33" y="20" width="21" height="10" fill={hair} />
          <rect x="54" y="20" width="10" height="6" fill={hair} />
          <rect x="54" y="20" width="10" height="6" fill="rgba(255,255,255,0.12)" />
          <rect x="66" y="20" width="21" height="9" fill={hair} />
          <rect x="31" y="22" width="7" height="27" fill={hair} />
          <rect x="82" y="22" width="7" height="27" fill={hair} />
        </g>
      )}
      {config.hairStyle === 2 && (
        /* レイヤードショート */
        <g>
          <rect x="33" y="10" width="54" height="12" fill={hair} />
          <rect x="44" y="5" width="30" height="6" fill={hair} />
          <rect x="60" y="3" width="16" height="5" fill={hair} />
          <rect x="60" y="3" width="16" height="5" fill="rgba(255,255,255,0.15)" />
          <rect x="33" y="20" width="20" height="7" fill={hair} />
          <rect x="67" y="20" width="20" height="7" fill={hair} />
          <rect x="53" y="20" width="14" height="4" fill={hair} />
          <rect x="53" y="20" width="14" height="4" fill="rgba(255,255,255,0.12)" />
          <rect x="33" y="22" width="5" height="15" fill={hair} />
          <rect x="82" y="22" width="5" height="15" fill={hair} />
        </g>
      )}
      {config.hairStyle === 3 && (
        /* ポニーテール（センター分け前髪） */
        <g>
          <rect x="33" y="10" width="54" height="12" fill={hair} />
          <rect x="39" y="7" width="19" height="4" fill="rgba(255,255,255,0.14)" />
          <rect x="62" y="7" width="19" height="4" fill="rgba(255,255,255,0.14)" />
          <rect x="33" y="20" width="21" height="9" fill={hair} />
          <rect x="66" y="20" width="21" height="9" fill={hair} />
          <rect x="33" y="22" width="5" height="22" fill={hair} />
          <rect x="82" y="22" width="5" height="22" fill={hair} />
        </g>
      )}
    </svg>
  );
}
