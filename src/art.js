// Stylized vector placeholder art. Every drawing is anchored bottom-center at (0, 0)
// so a dropped-in WebP with anchor [0.5, 1.0] lands in the same spot.

function face(cx, cy, s = 1) {
  return `
    <circle cx="${cx - 9 * s}" cy="${cy}" r="${3.2 * s}" fill="#3A2A24"/>
    <circle cx="${cx + 9 * s}" cy="${cy}" r="${3.2 * s}" fill="#3A2A24"/>
    <circle cx="${cx - 8 * s}" cy="${cy - 1 * s}" r="${1.1 * s}" fill="#fff"/>
    <circle cx="${cx + 10 * s}" cy="${cy - 1 * s}" r="${1.1 * s}" fill="#fff"/>
    <path d="M${cx - 6 * s} ${cy + 8 * s} Q${cx} ${cy + 14 * s} ${cx + 6 * s} ${cy + 8 * s}" stroke="#C45C6A" stroke-width="${2 * s}" fill="none" stroke-linecap="round"/>
    <circle cx="${cx - 14 * s}" cy="${cy + 6 * s}" r="${3.4 * s}" fill="#F4A0B0" opacity="0.7"/>
    <circle cx="${cx + 14 * s}" cy="${cy + 6 * s}" r="${3.4 * s}" fill="#F4A0B0" opacity="0.7"/>
  `;
}

export function itemSvg(id) {
  switch (id) {
    case "aria":
      return `<g class="art">
        <ellipse cx="0" cy="-3" rx="36" ry="8" fill="#000" opacity="0.08"/>
        <path d="M-30 -86 Q-42 -18 -28 -8 L28 -8 Q42 -18 30 -86 Z" fill="#F7B7CB"/>
        <path d="M-31 -34 Q0 -22 31 -34 L28 -8 Q0 2 -28 -8 Z" fill="#FFF6EA"/>
        <rect x="-18" y="-112" width="36" height="34" rx="12" fill="#F6C7B0"/>
        <path d="M-40 -150 Q-52 -78 -34 -62 L-22 -78 Q-34 -120 -26 -150 Z" fill="#5A3A2C"/>
        <path d="M40 -150 Q52 -78 34 -62 L22 -78 Q34 -120 26 -150 Z" fill="#5A3A2C"/>
        <circle cx="0" cy="-146" r="30" fill="#F8D2BE"/>
        <path d="M-30 -154 Q-10 -184 30 -156 Q12 -140 -28 -148 Z" fill="#5A3A2C"/>
        <path d="M16 -168 l7 -13 5 11 13 -2 -9 9 7 11 -13 -4 -7 11 -2 -13 -13 -2z" fill="#FF8FB8"/>
        ${face(0, -144, 1.05)}
        <rect x="-16" y="-10" width="12" height="10" rx="3" fill="#fff"/>
        <rect x="4" y="-10" width="12" height="10" rx="3" fill="#fff"/>
        <path d="M-22 -108 Q0 -96 22 -108 L18 -86 Q0 -78 -18 -86 Z" fill="#FBE7EF"/>
      </g>`;
    case "friend-mint":
      return `<g class="art">
        <ellipse cx="0" cy="-3" rx="34" ry="8" fill="#000" opacity="0.08"/>
        <rect x="-24" y="-92" width="48" height="84" rx="14" fill="#B7DDD2"/>
        <rect x="-28" y="-118" width="56" height="36" rx="12" fill="#F7C3D2"/>
        <circle cx="-26" cy="-158" r="18" fill="#3B2A24"/>
        <circle cx="26" cy="-158" r="18" fill="#3B2A24"/>
        <circle cx="0" cy="-144" r="28" fill="#8D5A3C"/>
        <path d="M-18 -168 q9 -12 18 0" stroke="#9BE0D2" stroke-width="6" fill="none"/>
        ${face(0, -142, 1.05)}
        <rect x="-16" y="-10" width="12" height="10" rx="3" fill="#F4D7C4"/>
        <rect x="4" y="-10" width="12" height="10" rx="3" fill="#F4D7C4"/>
      </g>`;
    case "friend-braids":
      return `<g class="art">
        <ellipse cx="0" cy="-3" rx="34" ry="8" fill="#000" opacity="0.08"/>
        <path d="M-28 -86 Q-38 -16 -26 -8 L26 -8 Q38 -16 28 -86Z" fill="#F3D5E4"/>
        <path d="M-32 -120 Q0 -102 32 -120 L30 -82 Q0 -70 -30 -82Z" fill="#CDB6E6"/>
        <path d="M-28 -150 Q-42 -96 -26 -78" stroke="#4A342C" stroke-width="12" fill="none" stroke-linecap="round"/>
        <path d="M28 -150 Q42 -96 26 -78" stroke="#4A342C" stroke-width="12" fill="none" stroke-linecap="round"/>
        <circle cx="0" cy="-146" r="28" fill="#C9956E"/>
        <path d="M-28 -156 Q0 -182 28 -156 Q10 -144 -26 -150Z" fill="#4A342C"/>
        ${face(0, -144, 1.05)}
      </g>`;
    case "puppy":
      return `<g class="art">
        <ellipse cx="0" cy="-3" rx="36" ry="7" fill="#000" opacity="0.08"/>
        <ellipse cx="0" cy="-32" rx="34" ry="26" fill="#E7C39A"/>
        <circle cx="0" cy="-62" r="26" fill="#F0D2AE"/>
        <ellipse cx="-24" cy="-62" rx="10" ry="16" fill="#D7A878"/>
        <ellipse cx="24" cy="-62" rx="10" ry="16" fill="#D7A878"/>
        <circle cx="-8" cy="-64" r="3" fill="#3A2A24"/>
        <circle cx="8" cy="-64" r="3" fill="#3A2A24"/>
        <ellipse cx="0" cy="-54" rx="5" ry="3.5" fill="#5A3A32"/>
        <path d="M-16 -40 Q0 -32 16 -40" stroke="#F3A7BE" stroke-width="5" fill="none"/>
      </g>`;
    case "kitten":
      return `<g class="art">
        <ellipse cx="0" cy="-3" rx="28" ry="6" fill="#000" opacity="0.08"/>
        <ellipse cx="0" cy="-28" rx="26" ry="22" fill="#F6E2C8"/>
        <circle cx="0" cy="-54" r="22" fill="#FBEBD6"/>
        <path d="M-18 -68 L-12 -88 L-2 -70Z" fill="#FBEBD6"/>
        <path d="M18 -68 L12 -88 L2 -70Z" fill="#FBEBD6"/>
        <circle cx="-7" cy="-56" r="2.6" fill="#3A2A24"/>
        <circle cx="7" cy="-56" r="2.6" fill="#3A2A24"/>
        <path d="M-10 -40 Q0 -34 10 -40" stroke="#9ED7E4" stroke-width="4" fill="none"/>
      </g>`;
    case "cupcake":
      return `<g class="art">
        <path d="M-28 -46 L-22 -4 L22 -4 L28 -46Z" fill="#F3C27A"/>
        <path d="M-30 -48 Q-16 -78 0 -62 Q16 -86 32 -48 Q10 -36 -30 -48Z" fill="#F7B3CB"/>
        <circle cx="0" cy="-74" r="7" fill="#FF6F9E"/>
        <circle cx="-8" cy="-56" r="3" fill="#fff" opacity="0.8"/>
      </g>`;
    case "mixing-bowl":
      return `<g class="art">
        <path d="M-46 -52 Q-40 -4 0 -4 Q40 -4 46 -52Z" fill="#BFE3DC"/>
        <ellipse cx="0" cy="-52" rx="48" ry="12" fill="#D7F1EB"/>
        <path d="M8 -58 L28 -96" stroke="#E2B15A" stroke-width="5" stroke-linecap="round"/>
      </g>`;
    case "hairbrush":
      return `<g class="art">
        <rect x="-10" y="-70" width="20" height="66" rx="8" fill="#F4A9C4"/>
        <ellipse cx="0" cy="-96" rx="24" ry="32" fill="#F7BDD0"/>
        <circle cx="-8" cy="-104" r="3" fill="#E48AAB"/>
        <circle cx="6" cy="-96" r="3" fill="#E48AAB"/>
        <circle cx="-4" cy="-84" r="3" fill="#E48AAB"/>
      </g>`;
    case "hair-dryer":
      return `<g class="art">
        <rect x="-40" y="-78" width="62" height="36" rx="16" fill="#F6B7CB"/>
        <rect x="16" y="-72" width="22" height="24" rx="6" fill="#F29ABB"/>
        <rect x="-18" y="-46" width="18" height="42" rx="8" fill="#F4A9C4"/>
        <circle cx="-8" cy="-60" r="5" fill="#fff"/>
      </g>`;
    case "beach-ball":
      return `<g class="art">
        <circle cx="0" cy="-52" r="48" fill="#FFF7EE"/>
        <path d="M0 -100 A48 48 0 0 1 42 -28 L0 -52Z" fill="#FF8FB3"/>
        <path d="M0 -100 A48 48 0 0 0 -42 -28 L0 -52Z" fill="#8ED7E6"/>
        <path d="M-30 -16 A48 48 0 0 0 30 -16 L0 -52Z" fill="#F6D36B"/>
        <circle cx="0" cy="-52" r="48" fill="none" stroke="#fff" stroke-width="3"/>
      </g>`;
    case "watering-can":
      return `<g class="art">
        <path d="M-36 -62 L-30 -6 L28 -6 L34 -62Z" fill="#9ED4CC"/>
        <path d="M34 -50 L62 -78 L70 -68 L40 -36Z" fill="#9ED4CC"/>
        <path d="M-20 -62 Q-8 -92 16 -62" stroke="#7FBDB4" stroke-width="7" fill="none"/>
        <circle cx="68" cy="-74" r="8" fill="#B7E4DC"/>
      </g>`;
    case "guitar":
      return `<g class="art">
        <ellipse cx="0" cy="-46" rx="32" ry="40" fill="#F4A7C0"/>
        <circle cx="0" cy="-52" r="10" fill="#6B4A3A"/>
        <rect x="-7" y="-150" width="14" height="80" rx="4" fill="#C9956A"/>
        <rect x="-12" y="-168" width="24" height="22" rx="4" fill="#E2B15A"/>
      </g>`;
    case "teddy":
      return `<g class="art">
        <ellipse cx="0" cy="-28" rx="28" ry="24" fill="#E7C39A"/>
        <circle cx="0" cy="-62" r="22" fill="#F0D2AE"/>
        <circle cx="-18" cy="-78" r="9" fill="#E7C39A"/>
        <circle cx="18" cy="-78" r="9" fill="#E7C39A"/>
        <circle cx="-7" cy="-64" r="2.5" fill="#3A2A24"/>
        <circle cx="7" cy="-64" r="2.5" fill="#3A2A24"/>
      </g>`;
    case "plant":
      return `<g class="art">
        <path d="M-28 -40 L-22 -4 L22 -4 L28 -40Z" fill="#E7A48A"/>
        <ellipse cx="0" cy="-78" rx="34" ry="28" fill="#7FBF8A"/>
        <ellipse cx="-18" cy="-96" rx="16" ry="22" fill="#6AAD78"/>
        <ellipse cx="16" cy="-100" rx="16" ry="24" fill="#8FCB96"/>
      </g>`;
    case "lamp":
      return `<g class="art">
        <rect x="-6" y="-110" width="12" height="100" rx="4" fill="#E2B15A"/>
        <path d="M-32 -110 L-22 -156 L22 -156 L32 -110Z" fill="#F7C6D6"/>
        <ellipse cx="0" cy="-6" rx="22" ry="6" fill="#E2B15A"/>
      </g>`;
    case "pillow":
      return `<g class="art">
        <rect x="-46" y="-62" width="92" height="58" rx="18" fill="#F7BDD0"/>
        <path d="M-10 -34 h20" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
      </g>`;
    case "flamingo":
      return `<g class="art">
        <ellipse cx="0" cy="-36" rx="42" ry="26" fill="#FF8FB3"/>
        <path d="M24 -50 Q48 -78 36 -104" stroke="#FF8FB3" stroke-width="10" fill="none"/>
        <circle cx="34" cy="-108" r="12" fill="#FF9EBE"/>
        <path d="M44 -108 L58 -102 L44 -98Z" fill="#F2C14E"/>
        <circle cx="38" cy="-112" r="2" fill="#3A2A24"/>
      </g>`;
    default:
      return `<g class="art"><circle cx="0" cy="-30" r="26" fill="#F7B8CC"/></g>`;
  }
}

export function furnitureSvg(roomId) {
  switch (roomId) {
    case "kitchen-bakery":
      return `
        <g class="back">
          <rect x="70" y="150" width="250" height="150" rx="12" fill="#F6E2C4" stroke="#E2B15A" stroke-width="4"/>
          <rect x="86" y="166" width="100" height="54" rx="8" fill="#F8D5E0"/>
          <rect x="200" y="166" width="100" height="54" rx="8" fill="#D7EFE8"/>
          <rect x="86" y="230" width="214" height="54" rx="8" fill="#F4E7D4"/>
          <rect x="700" y="300" width="200" height="230" rx="18" fill="#F4B7C8"/>
          <rect x="722" y="330" width="156" height="110" rx="12" fill="#7A5344"/>
          <rect x="736" y="344" width="128" height="82" rx="8" fill="#F6C56A" opacity="0.85"/>
          <circle cx="800" cy="470" r="8" fill="#E2B15A"/>
          <rect x="40" y="250" width="120" height="210" rx="22" fill="#F6B3C6"/>
          <rect x="52" y="266" width="96" height="80" rx="12" fill="#F9D0DC"/>
          <line x1="52" y1="360" x2="148" y2="360" stroke="#E2B15A" stroke-width="4"/>
          <rect x="300" y="330" width="280" height="28" rx="8" fill="#F3D7C2"/>
          <rect x="318" y="358" width="244" height="150" rx="10" fill="#C9E4DB"/>
          <ellipse cx="470" cy="560" rx="250" ry="46" fill="#F8D7E1" opacity="0.9"/>
        </g>`;
    case "bedroom-dressup":
      return `
        <g class="back">
          <path d="M180 250 Q420 110 680 250 L680 470 L180 470Z" fill="#F4C3D4" opacity="0.95"/>
          <rect x="220" y="300" width="420" height="150" rx="16" fill="#FBE7EF"/>
          <rect x="250" y="276" width="150" height="54" rx="16" fill="#FFF8F2"/>
          <rect x="430" y="276" width="150" height="54" rx="16" fill="#E9DCFF"/>
          <circle cx="400" cy="230" r="10" fill="#FFD55E"/>
          <rect x="860" y="120" width="240" height="190" rx="100" fill="#F7E7C8" stroke="#E0A951" stroke-width="10"/>
          <ellipse cx="980" cy="215" rx="82" ry="68" fill="#D8F4FA"/>
          <rect x="880" y="330" width="200" height="100" rx="12" fill="#F6C9D6"/>
          <circle cx="980" cy="470" r="28" fill="#C5A3FF"/>
          <rect x="1360" y="140" width="460" height="280" rx="16" fill="#F7ECDF" stroke="#E0A951" stroke-width="6"/>
          <rect x="1390" y="170" width="120" height="90" rx="10" fill="#FFD6EA"/>
          <rect x="1540" y="170" width="120" height="90" rx="10" fill="#E9DCFF"/>
          <rect x="1690" y="170" width="100" height="90" rx="10" fill="#C6F5E1"/>
          <rect x="1390" y="290" width="400" height="90" rx="10" fill="#FFF8F0"/>
        </g>`;
    case "hair-nail-salon":
      return `
        <g class="back">
          <rect x="330" y="90" width="200" height="230" rx="90" fill="#F8E7C4" stroke="#E2B15A" stroke-width="10"/>
          <ellipse cx="430" cy="200" rx="70" ry="86" fill="#D9F1F6"/>
          <circle cx="350" cy="120" r="7" fill="#FFE7A3"/>
          <circle cx="510" cy="120" r="7" fill="#FFE7A3"/>
          <circle cx="350" cy="280" r="7" fill="#FFE7A3"/>
          <circle cx="510" cy="280" r="7" fill="#FFE7A3"/>
          <rect x="360" y="430" width="140" height="28" rx="10" fill="#E7C7F0"/>
          <rect x="400" y="456" width="60" height="70" rx="10" fill="#D9B6E6"/>
          <rect x="680" y="180" width="220" height="200" rx="14" fill="#F7E4F0"/>
          <rect x="700" y="200" width="80" height="70" rx="8" fill="#F4B7D0"/>
          <rect x="800" y="200" width="80" height="70" rx="8" fill="#CDB6E6"/>
        </g>`;
    case "living-lounge":
      return `
        <g class="back">
          <path d="M120 360 Q140 280 230 290 L470 290 Q560 280 560 360 L560 500 L120 500Z" fill="#F4B9C8"/>
          <rect x="160" y="330" width="150" height="70" rx="16" fill="#FBE4EC"/>
          <rect x="330" y="330" width="150" height="70" rx="16" fill="#F7D0A8"/>
          <ellipse cx="360" cy="575" rx="230" ry="42" fill="#E7C6F0"/>
          <circle cx="300" cy="575" r="28" fill="#F6D36B" opacity="0.8"/>
          <circle cx="400" cy="575" r="28" fill="#8ED7E6" opacity="0.8"/>
          <rect x="700" y="470" width="160" height="18" rx="6" fill="#E2B15A"/>
        </g>`;
    case "pool-garden":
      return `
        <g class="back">
          <ellipse cx="1180" cy="455" rx="300" ry="120" fill="#F4EFE6"/>
          <ellipse cx="1180" cy="455" rx="250" ry="92" fill="#7FCFE0"/>
          <ellipse cx="1120" cy="430" rx="90" ry="24" fill="#B7E7F0" opacity="0.7"/>
          <rect x="250" y="340" width="220" height="28" rx="10" fill="#F7C3D0"/>
          <path d="M270 368 L270 500 M450 368 L450 500" stroke="#E2B15A" stroke-width="8"/>
          <rect x="1560" y="360" width="250" height="90" rx="16" fill="#F3E2C8"/>
          <circle cx="1620" cy="350" r="28" fill="#F4A0B8"/>
          <circle cx="1690" cy="338" r="32" fill="#F7B7CB"/>
          <circle cx="1760" cy="350" r="26" fill="#E7C6F0"/>
          <rect x="80" y="250" width="70" height="90" rx="10" fill="#E7A48A"/>
          <ellipse cx="115" cy="220" rx="46" ry="40" fill="#7FBF8A"/>
        </g>`;
    default:
      return "";
  }
}

export function patternDefs() {
  return `
    <pattern id="pat-dots" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="8" r="3.2" fill="#ffffff" opacity="0.55"/>
    </pattern>
    <pattern id="pat-stars" width="46" height="46" patternUnits="userSpaceOnUse">
      <path d="M23 8 l3 8 8 1 -6 6 2 8 -7 -4 -7 4 2 -8 -6 -6 8 -1z" fill="#ffffff" opacity="0.55"/>
    </pattern>
    <pattern id="pat-planks" width="80" height="28" patternUnits="userSpaceOnUse">
      <path d="M0 27 H80" stroke="#000" stroke-opacity="0.08" stroke-width="2"/>
      <path d="M40 0 V28" stroke="#000" stroke-opacity="0.06" stroke-width="2"/>
    </pattern>
    <pattern id="pat-tiles" width="36" height="36" patternUnits="userSpaceOnUse">
      <path d="M0 0 H36 V36" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="2"/>
    </pattern>
  `;
}
