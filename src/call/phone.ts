// The phone: a navy candy bar with a stub antenna, as an SVG 240 wide and 650
// tall. Its LCD and its buttons are laid over it (style.css).

const KEYS: [digit: string, letters: string][] = [
  ['1', ''], ['2', 'abc'], ['3', 'def'],
  ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'],
  ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'],
  ['*', ''], ['0', ''], ['#', ''],
];

const key = ([digit, letters]: (typeof KEYS)[number], i: number): string => {
  const column = i % 3;
  const x = 66 + column * 54;
  const y = 350 + Math.floor(i / 3) * 42 + (column === 1 ? 7 : 0);
  return `<g transform="translate(${x} ${y}) rotate(${8 - column * 8})">
    <rect x="-22" y="-14" width="44" height="28" rx="13" fill="url(#call-silver)" stroke="#0b1428" stroke-width="2"/>
    <text x="${letters ? -7 : 0}" y="6" font-size="16">${digit}</text><text x="9" y="4" font-size="8" font-weight="400">${letters}</text></g>`;
};

const HANDSET = 'M-15 5c-2-5 5-10 15-10s17 5 15 10l-1 3-8-2v-4c-4-1-8-1-12 0v4l-8 2z';

export const PHONE_SVG = `<svg viewBox="0 -110 240 650" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="call-navy" x1="0" x2="1"><stop offset="0" stop-color="#15223f"/><stop offset=".13" stop-color="#3f5990"/><stop offset=".5" stop-color="#2c4270"/><stop offset=".88" stop-color="#23365f"/><stop offset="1" stop-color="#0e172c"/></linearGradient>
    <linearGradient id="call-silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f4"/><stop offset="1" stop-color="#97a1ad"/></linearGradient>
    <linearGradient id="call-antenna" x1="0" x2="1"><stop offset="0" stop-color="#111"/><stop offset=".35" stop-color="#555"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient>
  </defs>
  <rect x="166" y="-52" width="28" height="96" rx="12" fill="url(#call-antenna)"/><rect x="162" y="6" width="36" height="24" rx="6" fill="#14161c"/>
  <path d="M42 40Q50 8 120 8T198 40Q214 90 212 200Q222 330 214 450Q206 532 120 532T26 450Q18 330 28 200Q26 90 42 40Z" fill="url(#call-navy)" stroke="#0a1122" stroke-width="3"/>
  <path d="M52 48Q62 20 120 20T188 48" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3"/>
  <g fill="#070c18"><rect x="101" y="30" width="6" height="16" rx="3"/><rect x="117" y="30" width="6" height="16" rx="3"/><rect x="133" y="30" width="6" height="16" rx="3"/></g>
  <path d="M42 72Q120 52 198 72Q208 150 194 232Q120 268 46 232Q32 150 42 72Z" fill="url(#call-silver)" stroke="#0a1122" stroke-width="2"/>
  <path d="M50 82Q120 64 190 82Q198 150 186 220Q120 246 54 220Q42 150 50 82Z" fill="#101826"/>
  <g font-family="Arial, sans-serif" font-weight="700" text-anchor="middle" fill="#1b2742">
    <text x="120" y="90" font-size="13" font-weight="900" letter-spacing="3" fill="#dfe6f2">TALKIE</text>
    <g fill="url(#call-silver)" stroke="#0a1122" stroke-width="2"><path d="M84 268Q120 256 156 268Q164 288 146 302Q120 312 94 302Q76 288 84 268Z"/><rect x="36" y="276" width="38" height="24" rx="12"/><rect x="166" y="276" width="38" height="24" rx="12"/></g>
    <rect class="call-key-idle" x="104" y="281" width="32" height="6" rx="3" fill="#3566d6"/>
    <path class="call-key-end" transform="translate(120 284)" d="${HANDSET}" fill="#c62828"/>
    <text x="55" y="294" font-size="15">C</text><path d="M176 290l5-7 5 7zM186 286l5 7 5-7z"/>
    ${KEYS.map(key).join('')}
  </g>
</svg>`;
