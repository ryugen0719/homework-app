'use client';

import Particles from './Particles';

interface AmbientParticlesProps {
  theme: 'light' | 'dark';
}

const LIGHT_COLORS = ['#0057FF', '#64748B', '#94A3B8'];
const DARK_COLORS = ['#589CFF', '#93C5FD', '#94A3B8'];

export default function AmbientParticles({ theme }: AmbientParticlesProps) {
  const isLight = theme === 'light';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <Particles
        particleCount={110}
        particleSpread={12}
        speed={0.05}
        particleColors={isLight ? LIGHT_COLORS : DARK_COLORS}
        moveParticlesOnHover
        particleHoverFactor={0.35}
        alphaParticles
        particleBaseSize={65}
        sizeRandomness={0.8}
        glow={0.35}
        twinkle={0.22}
        clickBurst={false}
        lightMode={isLight}
        opacity={isLight ? 0.38 : 0.52}
        pixelRatio={1.5}
      />
    </div>
  );
}
