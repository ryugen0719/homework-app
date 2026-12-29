'use client';

interface StudyRoomLoaderProps {
  label?: string;
  sublabel?: string;
  variant?: 'full' | 'preview';
}

/**
 * Architectural Isometric Voxel Diorama Assembly Loader.
 * Pure SVG + CSS keyframes, light/dark native, zero emojis, respects prefers-reduced-motion.
 */
export default function StudyRoomLoader({
  label = '自習室を準備しています',
  sublabel,
  variant = 'full',
}: StudyRoomLoaderProps) {
  const isPreview = variant === 'preview';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#EEF3F8] dark:bg-[#111722] px-6 select-none"
    >
      {/* Subtle architectural drafting grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.22]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(100,116,139,0.28) 1px, transparent 0)',
          backgroundSize: '20px 20px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* Isometric 2-story L-shaped Study Room assembling diorama */}
        <svg
          viewBox="0 0 220 148"
          width={isPreview ? 156 : 196}
          height={isPreview ? 105 : 132}
          fill="none"
          aria-hidden="true"
          className="sr-loader-svg drop-shadow-[0_14px_24px_rgba(15,23,42,0.12)] dark:drop-shadow-[0_18px_28px_rgba(0,0,0,0.45)]"
        >
          {/* Soft ground contact shadow */}
          <ellipse
            cx="110"
            cy="128"
            rx="78"
            ry="14"
            className="fill-slate-400/25 dark:fill-black/45 sr-shadow-pulse"
          />

          {/* Layer 1: Foundation slab */}
          <g className="sr-layer sr-layer-1">
            {/* Left wing base */}
            <polygon points="108,82 32,110 108,136 188,108" fill="#D5DEE8" className="dark:fill-[#263244]" />
            <polygon points="32,110 108,136 108,142 32,116" fill="#AEBCCE" className="dark:fill-[#1A2433]" />
            <polygon points="108,136 188,108 188,114 108,142" fill="#8FA0B6" className="dark:fill-[#131B26]" />
          </g>

          {/* Layer 2: 1F Communal Floor & Back Wall */}
          <g className="sr-layer sr-layer-2">
            {/* 1F left window wall */}
            <polygon points="38,106 38,62 108,36 108,80" fill="#E6EDF4" className="dark:fill-[#2D3B50]" />
            {/* Panoramic window glass */}
            <polygon points="48,96 48,70 96,52 96,78" fill="#8CC4F6" className="dark:fill-[#2563EB]/65" />
            <line x1="64" y1="64" x2="64" y2="90" stroke="#F8FAFC" strokeWidth="1.6" strokeOpacity="0.8" />
            <line x1="80" y1="58" x2="80" y2="84" stroke="#F8FAFC" strokeWidth="1.6" strokeOpacity="0.8" />

            {/* Communal study table (warm oak) */}
            <polygon points="68,104 94,94 114,101 88,111" fill="#E3C39B" className="dark:fill-[#B89268]" />
            <polygon points="68,104 88,111 88,116 68,109" fill="#C49E72" className="dark:fill-[#8E6D49]" />
            <polygon points="88,111 114,101 114,106 88,116" fill="#A9825A" className="dark:fill-[#705537]" />
          </g>

          {/* Layer 3: Straight Open-Riser Staircase */}
          <g className="sr-layer sr-layer-3">
            <polygon points="104,96 118,91 122,93 108,98" fill="#D9B68B" className="dark:fill-[#A98258]" />
            <polygon points="110,87 124,82 128,84 114,89" fill="#DEC098" className="dark:fill-[#B48D63]" />
            <polygon points="116,78 130,73 134,75 120,80" fill="#E4C8A3" className="dark:fill-[#BF9970]" />
            <polygon points="122,69 136,64 140,66 126,71" fill="#E8CFAF" className="dark:fill-[#C7A27A]" />
            <line x1="106" y1="92" x2="128" y2="62" stroke="#5B6B82" strokeWidth="1.8" strokeLinecap="round" className="dark:stroke-[#94A3B8]" />
          </g>

          {/* Layer 4: 2F Personal Rooms Module */}
          <g className="sr-layer sr-layer-4">
            {/* Piloti columns supporting 2F */}
            <rect x="134" y="76" width="3.5" height="32" rx="1" fill="#70829A" className="dark:fill-[#475569]" />
            <rect x="176" y="64" width="3.5" height="36" rx="1" fill="#5D6E85" className="dark:fill-[#334155]" />
            {/* 2F slab */}
            <polygon points="108,58 158,40 188,51 138,69" fill="#F1F5F9" className="dark:fill-[#384861]" />
            <polygon points="108,58 138,69 138,74 108,63" fill="#B6C3D4" className="dark:fill-[#222D3D]" />
            <polygon points="138,69 188,51 188,56 138,74" fill="#92A3BA" className="dark:fill-[#1A2433]" />
            {/* 2F rear wall */}
            <polygon points="108,58 108,30 158,12 158,40" fill="#DDE6F0" className="dark:fill-[#2B3A4E]" />
            <polygon points="158,40 158,12 188,23 188,51" fill="#CBD7E5" className="dark:fill-[#222E40]" />
            {/* Partition dividers (personal rooms) */}
            <polygon points="124,52 124,30 144,37 144,59" fill="#F8FAFC" fillOpacity="0.92" className="dark:fill-[#475569]/85" />
            <polygon points="148,43 148,21 168,28 168,50" fill="#F1F5F9" fillOpacity="0.92" className="dark:fill-[#3B4A61]/85" />
            {/* Glass balcony rail */}
            <polygon points="109,53 137,63 137,68 109,58" fill="#60A5FA" fillOpacity="0.35" stroke="#64748B" strokeWidth="0.9" strokeOpacity="0.6" />
          </g>

          {/* Layer 5: Floating Desk-Lamp Glow Cube Accent */}
          <g className="sr-layer sr-layer-5">
            <g className="sr-lamp-float">
              <circle cx="144" cy="24" r="10" fill="#FBBF24" fillOpacity="0.24" />
              <polygon points="144,17 151,20 144,23 137,20" fill="#FDE68A" />
              <polygon points="137,20 144,23 144,30 137,27" fill="#F59E0B" />
              <polygon points="144,23 151,20 151,27 144,30" fill="#D97706" />
            </g>
            {/* Courtyard tree voxel */}
            <rect x="166" y="90" width="3" height="10" fill="#7C5C42" />
            <polygon points="167.5,74 176,82 167.5,87 159,82" fill="#4ADE80" className="dark:fill-[#22C55E]" />
            <polygon points="159,82 167.5,87 167.5,93 159,88" fill="#16A34A" className="dark:fill-[#15803D]" />
            <polygon points="167.5,87 176,82 176,88 167.5,93" fill="#15803D" className="dark:fill-[#166534]" />
          </g>
        </svg>

        {/* Clean caption */}
        <p className={`m-0 ${isPreview ? 'mt-2 text-xs' : 'mt-3 text-sm'} font-bold tracking-tight text-ink`}>
          {label}
        </p>
        {sublabel && (
          <p className="m-0 mt-1 text-[11px] font-medium text-muted">
            {sublabel}
          </p>
        )}

        {/* Sleek indeterminate progress bar */}
        <div
          aria-hidden="true"
          className="mt-3.5 h-1 w-36 overflow-hidden rounded-full bg-slate-300/60 dark:bg-slate-700/70"
        >
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#0057FF] via-[#38BDF8] to-[#0D9488] sr-progress-slide" />
        </div>
      </div>
    </div>
  );
}
