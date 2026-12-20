// Iconițe vectoriale (viewBox 0 0 64 64). Folosite în interfață (SVG) și pe texturi (Path2D).
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ell = (x, y, rx, ry) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;

function grains(x0, y0, n, dir) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const y = y0 + i * 6;
    d += ell(x0 - 5 * dir, y, 3.2, 5.2);
  }
  return d;
}

export const ICONS = {
  wood: [
    { d: 'M30 46h6v14h-6z', fill: '#5b3a1e' },
    { d: 'M33 3 L49 24 H42 L53 38 H44 L56 50 H10 L22 38 H13 L24 24 H17 Z', fill: '#2f6b2a' },
    { d: 'M33 3 L49 24 H42 L53 38 H44 L56 50 H33 Z', fill: '#24561f' },
  ],
  brick: [
    { d: 'M5 12h25v11H5zM34 12h25v11H34zM5 27h12v11H5zM21 27h22v11H21zM47 27h12v11H47zM5 42h25v11H5zM34 42h25v11H34z', fill: '#b5482b' },
    { d: 'M5 20h25v3H5zM34 20h25v3H34zM5 35h12v3H5zM21 35h22v3H21zM47 35h12v3H47zM5 50h25v3H5zM34 50h25v3H34z', fill: '#7d2e19' },
  ],
  sheep: [
    { d: 'M19 42h4v13h-4zM27 43h4v12h-4zM37 43h4v12h-4zM44 42h4v13h-4z', fill: '#2b2420' },
    { d: circle(20, 33, 9) + circle(30, 27, 11) + circle(41, 30, 10) + circle(26, 39, 9) + circle(38, 40, 9) + circle(46, 36, 7), fill: '#f4f1e8' },
    { d: ell(52, 28, 6, 7.5), fill: '#2b2420' },
    { d: ell(56, 23, 3, 2), fill: '#2b2420' },
  ],
  wheat: [
    { d: 'M31 18h2.4v42H31z M31 40 L21 30 L22.5 28.5 L32 38z M33 44 L43 34 L44.5 35.5 L34 46z', fill: '#8a6a1c' },
    { d: grains(32, 12, 6, 1) + grains(32, 12, 6, -1) + ell(32, 7, 3, 5.5), fill: '#e0b23a' },
    { d: grains(32, 15, 5, 1), fill: '#c8952a' },
  ],
  ore: [
    { d: 'M6 52 L14 32 L27 26 L36 36 L31 54 Z', fill: '#6d7378' },
    { d: 'M31 54 L36 36 L49 28 L59 44 L52 56 Z', fill: '#59606a' },
    { d: 'M18 30 L26 12 L39 14 L45 28 L36 36 L27 26 Z', fill: '#8d949b' },
    { d: 'M26 12 L39 14 L36 20 L29 19 Z M49 28 L59 44 L54 42 Z', fill: '#b9c0c6' },
  ],
  knight: [
    { d: 'M32 4 L55 12 V30 C55 45 45 55 32 60 C19 55 9 45 9 30 V12 Z', fill: '#7a1f1f' },
    { d: 'M32 9 L50 15.5 V30 C50 42 42 50.5 32 55 Z', fill: '#962a26' },
    { d: 'M30 14h4v26h-4z M22 34h20v4H22z M29 40h6v8h-6z', fill: '#e8d9a8' },
  ],
  roadBuilding: [
    { d: 'M24 4h16l16 56H8z', fill: '#6b5a45' },
    { d: 'M30 10h4v8h-4zM29.5 24h5v9h-5zM29 39h6v11h-6z', fill: '#f2e7c9' },
  ],
  yearOfPlenty: [
    { d: 'M8 40 C10 20 30 10 52 12 L56 22 C40 22 26 30 22 48 Z', fill: '#a87b2c' },
    { d: circle(44, 44, 7), fill: '#c33b2a' },
    { d: circle(32, 50, 6.5), fill: '#e0b23a' },
    { d: circle(52, 34, 5.5), fill: '#5c9a3a' },
    { d: ell(20, 54, 7, 4), fill: '#d98a2b' },
  ],
  monopoly: [
    { d: 'M8 46 L11 16 L23 30 L32 10 L41 30 L53 16 L56 46 Z', fill: '#d9a92b' },
    { d: 'M8 49h48v8H8z', fill: '#b38420' },
    { d: circle(32, 34, 4) + circle(19, 38, 3) + circle(45, 38, 3), fill: '#b3261e' },
  ],
  vp: [
    { d: 'M10 58V24h8v6h6v-6h7v6h2v-6h7v6h6v-6h8v34z', fill: '#8a8f96' },
    { d: 'M27 58V44a5 5 0 0 1 10 0v14z', fill: '#3a3a3a' },
    { d: 'M31 6h2v18h-2z', fill: '#5a4630' },
    { d: 'M33 6 L46 10 L33 14 Z', fill: '#c0392b' },
  ],
  cards: [
    { d: 'M14 14h26a3 3 0 0 1 3 3v38a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z', fill: '#8a7350' },
    { d: 'M24 6h26a3 3 0 0 1 3 3v38a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z', fill: '#e9dcb8' },
    { d: 'M27 12h20v32H27z', fill: '#c9b483' },
  ],
  devcard: [
    { d: 'M18 6h28a3 3 0 0 1 3 3v46a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3z', fill: '#5b4a7a' },
    { d: 'M32 16 L36 27 H47 L38 34 L41 45 L32 38 L23 45 L26 34 L17 27 H28 Z', fill: '#e9c46a' },
  ],
  sword: [
    { d: 'M44 6 L58 6 L58 20 L28 50 L14 36 Z', fill: '#c9ced4' },
    { d: 'M12 32 L32 52 L28 56 L8 36 Z', fill: '#8a6a3a' },
    { d: 'M14 46 L18 50 L8 60 L4 56 Z', fill: '#5a4630' },
  ],
  any: [
    { d: circle(32, 32, 22), fill: '#f2e7c9' },
    { d: 'M30 18h4v28h-4zM18 30h28v4H18z', fill: '#6b5a45' },
  ],
};

export function iconSVG(name, size = 40) {
  const parts = ICONS[name] || [];
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">` +
    parts.map((p) => `<path d="${p.d}" fill="${p.fill}"/>`).join('') + '</svg>';
}

export function drawIcon(ctx, name, x, y, size) {
  const parts = ICONS[name] || [];
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 64, size / 64);
  for (const p of parts) {
    ctx.fillStyle = p.fill;
    ctx.fill(new Path2D(p.d));
  }
  ctx.restore();
}
