import type { CSSProperties } from 'react';
import type { SkinInfo } from '../state/auth';

export function SkinHead({ skin, size, className = '' }: { skin: SkinInfo; size: number; className?: string }) {
  const width = skin.width || 64;
  const height = skin.height || 64;
  const modern = width >= 64 && height >= 64;

  const style: CSSProperties = {
    width: size,
    height: size,
    backgroundImage: modern
      ? `url("${skin.dataUrl}"), url("${skin.dataUrl}")`
      : `url("${skin.dataUrl}")`,
    backgroundSize: `${(size * width) / 8}px ${(size * height) / 8}px`,
    backgroundPosition: modern
      ? `${-5 * size}px ${-size}px, ${-size}px ${-size}px`
      : `${-size}px ${-size}px`,
  };

  return <span className={`skin-head ${className}`.trim()} style={style} aria-hidden="true" />;
}
