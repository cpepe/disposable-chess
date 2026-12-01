// Simplified high-contrast geometric chess piece SVGs (self-contained)
const createPieceSvg = (inner, isWhite) => {
  const fill = isWhite ? "#ffffff" : "#1e1d1b";
  const stroke = isWhite ? "#181715" : "#f4f3ef";
  const strokeWidth = isWhite ? "2" : "1.5";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">
  <g fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">
    ${inner}
  </g>
</svg>`;
};

const PIECE_SHAPES = {
  P: `
    <circle cx="22.5" cy="13.5" r="5" />
    <path d="M 16,33 C 16.5,26 19,21 19,19.5 L 26,19.5 C 26,21 28.5,26 29,33 Z" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `,
  R: `
    <path d="M 13,10 H 17 V 13.5 H 20.5 V 10 H 24.5 V 13.5 H 28 V 10 H 32 V 18 L 29,20.5 V 33 H 16 V 20.5 L 13,18 Z" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `,
  N: `
    <path d="M 14,33 L 16,24 L 11,22 L 10,18 L 16.5,12.5 L 18,8.5 L 22,11 C 28.5,11.5 33,17 33,26 L 32,33 Z" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `,
  B: `
    <circle cx="22.5" cy="8.5" r="2.5" />
    <path d="M 15.5,33 C 14.5,25 16.5,16.5 22.5,12 C 28.5,16.5 30.5,25 29.5,33 Z" />
    <line x1="20" y1="19.5" x2="25" y2="24.5" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `,
  Q: `
    <circle cx="9" cy="14" r="2.2" />
    <circle cx="15.5" cy="10.5" r="2.2" />
    <circle cx="22.5" cy="9" r="2.2" />
    <circle cx="29.5" cy="10.5" r="2.2" />
    <circle cx="36" cy="14" r="2.2" />
    <path d="M 14,33 L 10,16.5 L 16.5,22 L 16,13 L 21,21 L 22.5,11.5 L 24,21 L 29,13 L 28.5,22 L 35,16.5 L 31,33 Z" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `,
  K: `
    <path d="M 21,6 H 24 V 9.5 H 27.5 V 12.5 H 24 V 16 H 21 V 12.5 H 17.5 V 9.5 H 21 Z" />
    <path d="M 14.5,33 C 11.5,26 10.5,19 15.5,16.5 C 18.5,15 21,16.5 22.5,18.5 C 24,16.5 26.5,15 29.5,16.5 C 34.5,19 33.5,26 30.5,33 Z" />
    <rect x="11" y="34" width="23" height="5" rx="2" />
  `
};

const PIECE_SVGS = {};
for (const [type, shape] of Object.entries(PIECE_SHAPES)) {
  PIECE_SVGS["w" + type] = createPieceSvg(shape, true);
  PIECE_SVGS["b" + type] = createPieceSvg(shape, false);
}
