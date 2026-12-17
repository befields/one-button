import logoReverse from '../../assets/brand/redhat-logo-reverse.svg?logo';
import logoStandard from '../../assets/brand/redhat-logo.svg?logo';

/**
 * The official Red Hat logo as a flat 2D overlay: the file inlined unchanged (checked at build
 * time) in an <img>, never redrawn, recoloured, stretched, animated or put in the 3D scene. The
 * wrapper's padding is the clear space.
 */
export function createLogo(variant: 'reverse' | 'standard'): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'logo';
  const img = document.createElement('img');
  img.src = variant === 'reverse' ? logoReverse : logoStandard;
  img.alt = 'Red Hat';
  img.draggable = false;
  wrap.append(img);
  return wrap;
}
