// Warm Dreamhouse Pink + Sunlit Cream 2.5D vector artwork for all 9 v1 Base Scope rooms,
// cast characters (including Aria's visible belly stage & Stork/Baby), props, decor & stickers.

function face(cx, cy, s = 1, happy = true) {
  return `
    <circle cx="${cx - 8 * s}" cy="${cy - 2 * s}" r="${3 * s}" fill="#3B2840"/>
    <circle cx="${cx + 8 * s}" cy="${cy - 2 * s}" r="${3 * s}" fill="#3B2840"/>
    <circle cx="${cx - 9 * s}" cy="${cy - 3.2 * s}" r="${1.1 * s}" fill="#FFF"/>
    <circle cx="${cx + 7 * s}" cy="${cy - 3.2 * s}" r="${1.1 * s}" fill="#FFF"/>
    <ellipse cx="${cx - 13 * s}" cy="${cy + 4 * s}" rx="${4 * s}" ry="${2.3 * s}" fill="#FF8AC4" opacity="0.55"/>
    <ellipse cx="${cx + 13 * s}" cy="${cy + 4 * s}" rx="${4 * s}" ry="${2.3 * s}" fill="#FF8AC4" opacity="0.55"/>
    ${happy
      ? `<path d="M${cx - 6 * s} ${cy + 6 * s} Q${cx} ${cy + 13 * s} ${cx + 6 * s} ${cy + 6 * s}" fill="none" stroke="#3B2840" stroke-width="${2.4 * s}" stroke-linecap="round"/>`
      : `<circle cx="${cx}" cy="${cy + 8 * s}" r="${2.5 * s}" fill="#FF5CA8"/>`}
  `;
}

function dollSvg(opts) {
  const { skin, hair, hairStyle, dress, accent, tiara, belly } = opts;
  const hairBack = hairStyle === "long"
    ? `<path d="M-32 -184 Q-44 -130 -38 -96 Q0 -88 38 -96 Q44 -130 32 -184 Q0 -212 -32 -184 Z" fill="${hair}"/>`
    : hairStyle === "braids"
      ? `<circle cx="-30" cy="-148" r="14" fill="${hair}"/><circle cx="30" cy="-148" r="14" fill="${hair}"/><circle cx="-32" cy="-126" r="10" fill="${hair}"/><circle cx="32" cy="-126" r="10" fill="${hair}"/>`
      : `<path d="M-28 -182 Q0 -208 28 -182 Q34 -160 26 -146 L-26 -146 Q-34 -160 -28 -182 Z" fill="${hair}"/>`;
  const bellyMarkup = belly
    ? `<ellipse cx="0" cy="-76" rx="29" ry="26" fill="${dress}" stroke="#FFF8F0" stroke-width="2.5"/>
       <path d="M-8 -80 Q0 -90 8 -80 Q0 -70 -8 -80 Z" fill="#FFD55E" opacity="0.9"/>
       <text x="0" y="-73" text-anchor="middle" font-size="14">💖</text>`
    : "";
  const tiaraMarkup = tiara
    ? `<path d="M-16 -190 L-8 -204 L0 -194 L8 -204 L16 -190 Z" fill="#FFD55E" stroke="#D63882" stroke-width="2"/>`
    : "";
  return `
    <ellipse cx="0" cy="0" rx="34" ry="10" fill="#3B2840" opacity="0.18"/>
    <g class="limb leg-l"><rect x="-15" y="-44" width="11" height="40" rx="5.5" fill="${skin}"/></g>
    <g class="limb leg-r"><rect x="4" y="-44" width="11" height="40" rx="5.5" fill="${skin}"/></g>
    <ellipse cx="-10" cy="-3" rx="10" ry="6" fill="${accent}"/>
    <ellipse cx="10" cy="-3" rx="10" ry="6" fill="${accent}"/>
    ${hairBack}
    <path d="M-22 -120 L-34 -42 Q0 -30 34 -42 L22 -120 Z" fill="${dress}" stroke="#3B2840" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M-18 -118 Q0 -106 18 -118" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
    ${bellyMarkup}
    <g class="limb arm-l"><rect x="-34" y="-116" width="13" height="42" rx="6.5" fill="${skin}" transform="rotate(14 -28 -114)"/></g>
    <g class="limb arm-r"><rect x="21" y="-116" width="13" height="42" rx="6.5" fill="${skin}" transform="rotate(-14 28 -114)"/></g>
    <circle cx="0" cy="-154" r="30" fill="${skin}" stroke="#3B2840" stroke-width="2.5"/>
    <path d="M-30 -160 Q-16 -192 0 -184 Q18 -192 30 -160 Q14 -172 0 -168 Q-14 -172 -30 -160 Z" fill="${hair}"/>
    ${tiaraMarkup}
    ${face(0, -152, 1.05)}
  `;
}

export function itemSvg(id, opts = {}) {
  switch (id) {
    case "aria":
      return dollSvg({
        skin: "#F8CBB0",
        hair: "#6B3D2E",
        hairStyle: "long",
        dress: opts.outfit === "shop_outfit_rainbow_dress" ? "#5CD4E8" : opts.outfit === "shop_outfit_star_pajamas" ? "#C5A3FF" : "#FF5CA8",
        accent: "#FFD55E",
        tiara: Boolean(opts.tiara),
        belly: Boolean(opts.belly)
      });
    case "partner_ken":
      return `
        <ellipse cx="0" cy="0" rx="34" ry="10" fill="#3B2840" opacity="0.18"/>
        <g class="limb leg-l"><rect x="-16" y="-58" width="13" height="54" rx="6" fill="#5B7DB1" stroke="#3B2840" stroke-width="2"/></g>
        <g class="limb leg-r"><rect x="3" y="-58" width="13" height="54" rx="6" fill="#5B7DB1" stroke="#3B2840" stroke-width="2"/></g>
        <ellipse cx="-10" cy="-3" rx="11" ry="6" fill="#FFF8F0" stroke="#3B2840" stroke-width="2"/>
        <ellipse cx="10" cy="-3" rx="11" ry="6" fill="#FFF8F0" stroke="#3B2840" stroke-width="2"/>
        <rect x="-24" y="-124" width="48" height="70" rx="14" fill="#5CD4E8" stroke="#3B2840" stroke-width="2.5"/>
        <path d="M-12 -124 L0 -106 L12 -124" fill="#FFF8F0"/>
        <g class="limb arm-l"><rect x="-35" y="-118" width="13" height="44" rx="6.5" fill="#F2BE9C" transform="rotate(10 -29 -116)"/></g>
        <g class="limb arm-r"><rect x="22" y="-118" width="13" height="44" rx="6.5" fill="#F2BE9C" transform="rotate(-10 29 -116)"/></g>
        <circle cx="0" cy="-156" r="30" fill="#F2BE9C" stroke="#3B2840" stroke-width="2.5"/>
        <path d="M-30 -162 Q-20 -198 4 -194 Q28 -192 31 -162 Q12 -176 -6 -170 Q-20 -174 -30 -162 Z" fill="#D99B43" stroke="#3B2840" stroke-width="2"/>
        ${face(0, -154, 1.05)}
      `;
    case "maya":
      return dollSvg({ skin: "#C98A63", hair: "#2D1E2F", hairStyle: "braids", dress: "#7CE0B8", accent: "#FF5CA8" });
    case "leo":
      return dollSvg({ skin: "#F2C4A0", hair: "#8C5230", hairStyle: "short", dress: "#FFD55E", accent: "#5CD4E8" });
    case "sofia":
      return dollSvg({ skin: "#E8B08A", hair: "#3B2840", hairStyle: "long", dress: "#C5A3FF", accent: "#FF8AC4" });
    case "baby":
      return `
        <ellipse cx="0" cy="0" rx="26" ry="8" fill="#3B2840" opacity="0.18"/>
        <ellipse cx="0" cy="-32" rx="26" ry="28" fill="#FFD6EA" stroke="#3B2840" stroke-width="2.5"/>
        <path d="M-16 -24 Q0 -12 16 -24" fill="none" stroke="#FF5CA8" stroke-width="3" stroke-linecap="round"/>
        <circle cx="0" cy="-68" r="22" fill="#F8CBB0" stroke="#3B2840" stroke-width="2.5"/>
        <path d="M-6 -89 Q0 -99 8 -88 Q2 -84 -6 -89 Z" fill="#6B3D2E"/>
        ${face(0, -66, 0.78)}
      `;
    case "sunny":
      return `
        <ellipse cx="0" cy="0" rx="30" ry="9" fill="#3B2840" opacity="0.16"/>
        <ellipse cx="0" cy="-32" rx="26" ry="22" fill="#F4BE6A" stroke="#3B2840" stroke-width="2.4"/>
        <ellipse cx="-24" cy="-58" rx="10" ry="18" fill="#D9943B" stroke="#3B2840" stroke-width="2.2" transform="rotate(16 -24 -58)"/>
        <ellipse cx="24" cy="-58" rx="10" ry="18" fill="#D9943B" stroke="#3B2840" stroke-width="2.2" transform="rotate(-16 24 -58)"/>
        <circle cx="0" cy="-58" r="22" fill="#F4BE6A" stroke="#3B2840" stroke-width="2.4"/>
        <ellipse cx="0" cy="-50" rx="7" ry="5" fill="#3B2840"/>
        ${face(0, -58, 0.72)}
        <rect x="-18" y="-14" width="10" height="14" rx="5" fill="#F4BE6A"/>
        <rect x="8" y="-14" width="10" height="14" rx="5" fill="#F4BE6A"/>
      `;
    case "peaches":
      return `
        <ellipse cx="0" cy="0" rx="28" ry="8" fill="#3B2840" opacity="0.16"/>
        <ellipse cx="0" cy="-28" rx="22" ry="20" fill="#FFB899" stroke="#3B2840" stroke-width="2.4"/>
        <polygon points="-22,-62 -14,-84 -4,-66" fill="#FFB899" stroke="#3B2840" stroke-width="2.2"/>
        <polygon points="22,-62 14,-84 4,-66" fill="#FFB899" stroke="#3B2840" stroke-width="2.2"/>
        <circle cx="0" cy="-54" r="20" fill="#FFB899" stroke="#3B2840" stroke-width="2.4"/>
        ${face(0, -54, 0.68)}
        <path d="M22 -24 Q40 -42 32 -58" fill="none" stroke="#FFB899" stroke-width="8" stroke-linecap="round"/>
      `;
    case "coffee-cup":
      return `<ellipse cx="0" cy="0" rx="22" ry="7" fill="#3B2840" opacity="0.15"/>
        <rect x="-18" y="-44" width="36" height="40" rx="8" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.4"/>
        <rect x="-20" y="-50" width="40" height="10" rx="5" fill="#FF5CA8" stroke="#3B2840" stroke-width="2.2"/>
        <path d="M18 -34 Q30 -34 30 -22 Q30 -12 18 -12" fill="none" stroke="#3B2840" stroke-width="3"/>
        <text x="0" y="-17" text-anchor="middle" font-size="16">☕</text>`;
    case "cream-jug":
      return `<ellipse cx="0" cy="0" rx="20" ry="6" fill="#3B2840" opacity="0.15"/>
        <path d="M-16 -42 L16 -42 L20 -4 Q0 2 -20 -4 Z" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.4"/>
        <rect x="-12" y="-50" width="24" height="10" rx="4" fill="#5CD4E8" stroke="#3B2840" stroke-width="2"/>
        <text x="0" y="-16" text-anchor="middle" font-size="16">🥛</text>`;
    case "sugar-bowl":
      return `<ellipse cx="0" cy="0" rx="22" ry="6" fill="#3B2840" opacity="0.15"/>
        <ellipse cx="0" cy="-22" rx="22" ry="18" fill="#FFD6EA" stroke="#3B2840" stroke-width="2.4"/>
        <circle cx="0" cy="-42" r="6" fill="#FFD55E" stroke="#3B2840" stroke-width="2"/>
        <text x="0" y="-16" text-anchor="middle" font-size="15">🍬</text>`;
    case "whipped-cream":
      return `<ellipse cx="0" cy="0" rx="18" ry="6" fill="#3B2840" opacity="0.15"/>
        <rect x="-14" y="-48" width="28" height="44" rx="8" fill="#5CD4E8" stroke="#3B2840" stroke-width="2.4"/>
        <polygon points="-8,-48 0,-68 8,-48" fill="#FFF8F0" stroke="#3B2840" stroke-width="2"/>
        <text x="0" y="-20" text-anchor="middle" font-size="16">🍦</text>`;
    case "bouquet-prop":
      return `<ellipse cx="0" cy="0" rx="24" ry="7" fill="#3B2840" opacity="0.15"/>
        <polygon points="-24,-48 24,-48 8,-4 -8,-4" fill="#FFD6EA" stroke="#3B2840" stroke-width="2.4"/>
        <circle cx="-12" cy="-58" r="12" fill="#FF5CA8"/>
        <circle cx="12" cy="-58" r="12" fill="#FFD55E"/>
        <circle cx="0" cy="-68" r="13" fill="#C5A3FF"/>
        <text x="0" y="-24" text-anchor="middle" font-size="16">🎀</text>`;
    case "watering-can":
      return `<ellipse cx="0" cy="0" rx="26" ry="7" fill="#3B2840" opacity="0.15"/>
        <rect x="-22" y="-44" width="40" height="38" rx="10" fill="#7CE0B8" stroke="#3B2840" stroke-width="2.4"/>
        <path d="M18 -32 L38 -48 L42 -42 L20 -20" fill="#7CE0B8" stroke="#3B2840" stroke-width="2.2"/>
        <text x="-2" y="-18" text-anchor="middle" font-size="18">💧</text>`;
    case "teddy-bear":
    case "plush-bear":
      return `<ellipse cx="0" cy="0" rx="26" ry="8" fill="#3B2840" opacity="0.15"/>
        <circle cx="-18" cy="-68" r="10" fill="#C68B59" stroke="#3B2840" stroke-width="2.2"/>
        <circle cx="18" cy="-68" r="10" fill="#C68B59" stroke="#3B2840" stroke-width="2.2"/>
        <ellipse cx="0" cy="-26" rx="24" ry="22" fill="#C68B59" stroke="#3B2840" stroke-width="2.4"/>
        <circle cx="0" cy="-54" r="20" fill="#C68B59" stroke="#3B2840" stroke-width="2.4"/>
        ${face(0, -54, 0.65)}`;
    case "plant-pot":
      return `<ellipse cx="0" cy="0" rx="28" ry="8" fill="#3B2840" opacity="0.15"/>
        <polygon points="-24,-40 24,-40 18,-4 -18,-4" fill="#FF8AC4" stroke="#3B2840" stroke-width="2.4"/>
        <ellipse cx="-16" cy="-60" rx="16" ry="22" fill="#7CE0B8" stroke="#3B2840" stroke-width="2.2" transform="rotate(-20 -16 -60)"/>
        <ellipse cx="16" cy="-60" rx="16" ry="22" fill="#7CE0B8" stroke="#3B2840" stroke-width="2.2" transform="rotate(20 16 -60)"/>
        <circle cx="0" cy="-76" r="12" fill="#FF5CA8"/>
        <circle cx="0" cy="-76" r="5" fill="#FFD55E"/>`;
    case "fairy-lights":
      return `<path d="M-64 -26 Q-32 -6 0 -24 Q32 -6 64 -26" fill="none" stroke="#3B2840" stroke-width="2.4"/>
        <circle cx="-46" cy="-16" r="8" fill="#FFD55E"/><circle cx="-16" cy="-18" r="8" fill="#FF8AC4"/>
        <circle cx="16" cy="-18" r="8" fill="#5CD4E8"/><circle cx="46" cy="-16" r="8" fill="#FFD55E"/>`;
    case "lamp-star":
      return `<ellipse cx="0" cy="0" rx="22" ry="7" fill="#3B2840" opacity="0.15"/>
        <rect x="-4" y="-88" width="8" height="84" fill="#FFD55E" stroke="#3B2840" stroke-width="2"/>
        <polygon points="-26,-78 26,-78 18,-112 -18,-112" fill="#FFD6EA" stroke="#3B2840" stroke-width="2.4"/>
        <text x="0" y="-90" text-anchor="middle" font-size="16">⭐</text>`;
    case "tea-table":
      return `<ellipse cx="0" cy="0" rx="44" ry="10" fill="#3B2840" opacity="0.15"/>
        <rect x="-34" y="-44" width="8" height="40" fill="#D9A46E" stroke="#3B2840" stroke-width="2"/>
        <rect x="26" y="-44" width="8" height="40" fill="#D9A46E" stroke="#3B2840" stroke-width="2"/>
        <ellipse cx="0" cy="-46" rx="48" ry="14" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.4"/>
        <text x="0" y="-42" text-anchor="middle" font-size="18">🫖</text>`;
    case "lounger-pink":
      return `<ellipse cx="0" cy="0" rx="58" ry="12" fill="#3B2840" opacity="0.16"/>
        <rect x="-56" y="-56" width="112" height="48" rx="20" fill="#FF8AC4" stroke="#3B2840" stroke-width="2.5"/>
        <rect x="-46" y="-34" width="92" height="26" rx="12" fill="#FFD6EA" stroke="#3B2840" stroke-width="2"/>`;
    case "baby-stroller":
      return `<ellipse cx="0" cy="0" rx="42" ry="9" fill="#3B2840" opacity="0.15"/>
        <path d="M-36 -54 Q0 -92 34 -54 L30 -24 L-30 -24 Z" fill="#FF8AC4" stroke="#3B2840" stroke-width="2.4"/>
        <circle cx="-22" cy="-10" r="10" fill="#3B2840"/><circle cx="22" cy="-10" r="10" fill="#3B2840"/>
        <circle cx="-22" cy="-10" r="4" fill="#FFF8F0"/><circle cx="22" cy="-10" r="4" fill="#FFF8F0"/>`;
    default: {
      const emojiMap = {
        "paint-palette": "🎨", "gift-box": "🎁", "stethoscope-prop": "🩺",
        "thermometer-prop": "🌡️", "bandage-prop": "🩹", "sand-bucket": "🪣",
        "beach-ball": "🏐", "basketball-prop": "🏀", "soccer-ball": "⚽",
        "baseball-bat": "⚾", "sticker-star": "⭐", "sticker-heart": "💖",
        "sticker-rainbow": "🌈", "sticker-butterfly": "🦋", "sticker-flower": "🌸",
        "sticker-snowflake": "❄️", "sticker-paw": "🐾", "sticker-crown": "👑"
      };
      const ico = emojiMap[id] || "✨";
      const isSticker = id.startsWith("sticker-");
      return isSticker
        ? `<circle cx="0" cy="-26" r="28" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="3" opacity="0.92"/>
           <text x="0" y="-14" text-anchor="middle" font-size="32">${ico}</text>`
        : `<ellipse cx="0" cy="0" rx="22" ry="7" fill="#3B2840" opacity="0.15"/>
           <circle cx="0" cy="-30" r="26" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.4"/>
           <text x="0" y="-19" text-anchor="middle" font-size="30">${ico}</text>`;
    }
  }
}

export function furnitureSvg(roomId, state = {}) {
  switch (roomId) {
    case "living_room":
      return `
        <!-- Coastal window -->
        <rect x="110" y="62" width="290" height="210" rx="24" fill="#B8EEFA" stroke="#FFF8F0" stroke-width="10"/>
        <circle cx="330" cy="112" r="28" fill="#FFD55E"/>
        <path d="M110 218 Q185 196 260 218 T400 218 L400 272 L110 272 Z" fill="#5CD4E8"/>
        <!-- Rainbow pastel rug -->
        <ellipse cx="730" cy="548" rx="340" ry="62" fill="#FFD6EA" stroke="#FF8AC4" stroke-width="6"/>
        <ellipse cx="730" cy="548" rx="250" ry="42" fill="#FFF8F0" opacity="0.7"/>
        <!-- Curved Dreamhouse pink sofa -->
        <g class="station-hit" data-station="sofa" style="cursor:pointer">
          <rect class="sofa-hit-plate-under" x="78" y="300" width="490" height="190" rx="28" fill="transparent" pointer-events="none"/>
          <rect x="480" y="334" width="380" height="130" rx="44" fill="#FF5CA8" stroke="#3B2840" stroke-width="3" pointer-events="none"/>
          <rect x="514" y="388" width="312" height="68" rx="22" fill="#FF8AC4" stroke="#3B2840" stroke-width="2.5" pointer-events="none"/>
          <circle cx="548" cy="396" r="22" fill="#FFD55E" stroke="#3B2840" stroke-width="2" pointer-events="none"/>
          <circle cx="792" cy="396" r="22" fill="#7CE0B8" stroke="#3B2840" stroke-width="2" pointer-events="none"/>
        </g>
        <!-- Round coffee table / dance rug -->
        <g class="station-hit" data-station="dance_spot" style="cursor:pointer">
          <ellipse cx="670" cy="512" rx="110" ry="26" fill="#D9A46E" stroke="#3B2840" stroke-width="3" pointer-events="all"/>
        </g>
        <!-- Shop Shelf display on right -->
        <g class="station-hit" data-station="shop_shelf" style="cursor:pointer">
          <rect x="1140" y="138" width="240" height="290" rx="20" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="5"/>
          <rect x="1162" y="210" width="196" height="12" rx="6" fill="#FFD6EA"/>
          <rect x="1162" y="294" width="196" height="12" rx="6" fill="#FFD6EA"/>
          <rect x="1162" y="378" width="196" height="12" rx="6" fill="#FFD6EA"/>
          <text x="1260" y="196" text-anchor="middle" font-size="34">🛍️ 👑 👗</text>
          <text x="1260" y="280" text-anchor="middle" font-size="34">🧸 🪴 ✨</text>
          <text x="1260" y="364" text-anchor="middle" font-size="34">🎁 🛋️ 🍼</text>
        </g>
        <!-- Outdoor door hint -->
        <g class="station-hit" data-station="outdoor_door" style="cursor:pointer">
          <rect x="150" y="120" width="250" height="330" rx="18" fill="transparent" pointer-events="all"/>
          <text x="105" y="362" text-anchor="middle" font-size="40">🌳</text>
        </g>
        <!-- Painted pink sofa sits in front of the arched window; hit target must be above outdoor_door -->
        <g class="station-hit" data-station="sofa" style="cursor:pointer">
          <rect class="sofa-hit-plate" x="70" y="300" width="500" height="195" rx="28" fill="transparent" pointer-events="all"/>
        </g>
      `;
    case "bedroom":
      return `
        <!-- Fairy lights -->
        <path d="M90 54 Q380 112 730 54 Q1080 112 1380 54" fill="none" stroke="#3B2840" stroke-width="2.5"/>
        <circle cx="240" cy="80" r="9" fill="#FFD55E"/><circle cx="480" cy="76" r="9" fill="#FF8AC4"/>
        <circle cx="730" cy="56" r="9" fill="#5CD4E8"/><circle cx="980" cy="78" r="9" fill="#FFD55E"/>
        <circle cx="1220" cy="76" r="9" fill="#FF8AC4"/>
        <!-- Canopy bed -->
        <g class="station-hit" data-station="bed" style="cursor:pointer">
          <rect x="120" y="150" width="380" height="310" rx="28" fill="#FFD6EA" stroke="#FF5CA8" stroke-width="4" pointer-events="all"/>
          <path d="M120 180 Q310 110 500 180" fill="#FF5CA8" stroke="#3B2840" stroke-width="3"/>
          <rect x="148" y="330" width="324" height="122" rx="22" fill="#FFF8F0" stroke="#3B2840" stroke-width="3"/>
          <rect x="172" y="302" width="110" height="44" rx="16" fill="#C5A3FF" stroke="#3B2840" stroke-width="2.4"/>
        </g>
        <!-- Pink vanity mirror -->
        <g class="station-hit" data-station="vanity" style="cursor:pointer">
          <rect x="570" y="146" width="200" height="304" rx="20" fill="transparent" pointer-events="all"/>
          <ellipse cx="670" cy="240" rx="76" ry="92" fill="#E8FAFF" stroke="#FF5CA8" stroke-width="10"/>
          <rect x="576" y="352" width="188" height="96" rx="16" fill="#FFD6EA" stroke="#3B2840" stroke-width="3"/>
        </g>
        <!-- Nursery Corner: Crib + Changing Table -->
        <g class="station-hit" data-station="nursery_corner" style="cursor:pointer">
          <rect x="940" y="294" width="240" height="168" rx="22" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="5"/>
          <line x1="980" y1="310" x2="980" y2="446" stroke="#FF8AC4" stroke-width="6"/>
          <line x1="1020" y1="310" x2="1020" y2="446" stroke="#FF8AC4" stroke-width="6"/>
          <line x1="1060" y1="310" x2="1060" y2="446" stroke="#FF8AC4" stroke-width="6"/>
          <line x1="1100" y1="310" x2="1100" y2="446" stroke="#FF8AC4" stroke-width="6"/>
          <line x1="1140" y1="310" x2="1140" y2="446" stroke="#FF8AC4" stroke-width="6"/>
          <text x="1060" y="274" text-anchor="middle" font-size="34">🌙⭐</text>
        </g>
        <g class="station-hit" data-station="baby_changing_table" style="cursor:pointer">
          <rect x="1220" y="330" width="190" height="132" rx="18" fill="#C6F5E1" stroke="#3B2840" stroke-width="3"/>
          <rect x="1238" y="314" width="154" height="24" rx="10" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.5"/>
          <text x="1315" y="408" text-anchor="middle" font-size="34">🧷🍼</text>
        </g>
      `;
    case "coffee_shop":
      return `
        <!-- Cafe awning -->
        <rect x="60" y="36" width="1350" height="64" rx="20" fill="#FF5CA8"/>
        <rect x="120" y="36" width="120" height="64" fill="#FFF8F0" opacity="0.55"/>
        <rect x="360" y="36" width="120" height="64" fill="#FFF8F0" opacity="0.55"/>
        <rect x="600" y="36" width="120" height="64" fill="#FFF8F0" opacity="0.55"/>
        <rect x="840" y="36" width="120" height="64" fill="#FFF8F0" opacity="0.55"/>
        <rect x="1080" y="36" width="120" height="64" fill="#FFF8F0" opacity="0.55"/>
        <!-- Counter -->
        <rect x="120" y="328" width="840" height="146" rx="22" fill="#D9A46E" stroke="#3B2840" stroke-width="3"/>
        <rect x="110" y="312" width="860" height="28" rx="12" fill="#FFF8F0" stroke="#3B2840" stroke-width="2.5"/>
        <!-- Pink Keurig Brewer -->
        <g class="station-hit" data-station="keurig" style="cursor:pointer">
          <rect x="186" y="168" width="144" height="146" rx="24" fill="#FF5CA8" stroke="#3B2840" stroke-width="3"/>
          <rect x="210" y="214" width="96" height="86" rx="14" fill="#3B2840"/>
          <circle cx="258" cy="192" r="14" fill="#7CE0B8" stroke="#FFF8F0" stroke-width="3"/>
          <text x="258" y="274" text-anchor="middle" font-size="36">☕</text>
        </g>
        <!-- Counter Toppings -->
        <g class="station-hit" data-station="counter_toppings" style="cursor:pointer">
          <rect x="440" y="290" width="320" height="165" rx="18" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Date Table for Ken Romance -->
        <g class="station-hit" data-station="date_table" style="cursor:pointer">
          <ellipse cx="1180" cy="430" rx="120" ry="30" fill="#FFD6EA" stroke="#FF5CA8" stroke-width="4"/>
          <rect x="1168" y="458" width="24" height="80" fill="#D9A46E" stroke="#3B2840" stroke-width="2.5"/>
          <text x="1180" y="424" text-anchor="middle" font-size="32">💖☕</text>
        </g>
      `;
    case "flower_shop":
      return `
        <!-- Sunlit greenhouse window -->
        <rect x="120" y="52" width="520" height="210" rx="24" fill="#E8FAFF" stroke="#7CE0B8" stroke-width="10"/>
        <line x1="380" y1="52" x2="380" y2="262" stroke="#7CE0B8" stroke-width="8"/>
        <!-- Flower buckets -->
        <g class="station-hit" data-station="flower_buckets" style="cursor:pointer">
          <rect x="130" y="330" width="110" height="120" rx="18" fill="#FFD6EA" stroke="#3B2840" stroke-width="3"/>
          <text x="185" y="395" text-anchor="middle" font-size="44">🌷</text>
          <rect x="266" y="330" width="110" height="120" rx="18" fill="#FFEAA0" stroke="#3B2840" stroke-width="3"/>
          <text x="321" y="395" text-anchor="middle" font-size="44">🌻</text>
          <rect x="402" y="330" width="110" height="120" rx="18" fill="#E9DCFF" stroke="#3B2840" stroke-width="3"/>
          <text x="457" y="395" text-anchor="middle" font-size="44">🪻</text>
        </g>
        <!-- Wrapping Table -->
        <g class="station-hit" data-station="wrapping_table" style="cursor:pointer">
          <rect x="590" y="336" width="380" height="130" rx="20" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="4"/>
          <text x="780" y="410" text-anchor="middle" font-size="42">💐 🎀</text>
        </g>
      `;
    case "art_room": {
      const frames = (state.galleryFrames || []).map((f, idx) => {
        const dr = state.placedDrawings && state.placedDrawings[f.id];
        return `
          <g class="gallery-frame" data-frame-id="${f.id}" data-testid="gallery-${f.id}" style="cursor:pointer">
            <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="14" fill="#FFF8F0" stroke="${dr ? '#FF5CA8' : '#D9A46E'}" stroke-width="6"/>
            ${dr && dr.dataUrl
              ? `<image href="${dr.dataUrl}" x="${f.x + 8}" y="${f.y + 8}" width="${f.w - 16}" height="${f.h - 16}" preserveAspectRatio="xMidYMid slice"/>`
              : `<text x="${f.x + f.w / 2}" y="${f.y + f.h / 2 + 12}" text-anchor="middle" font-size="28" opacity="0.45">🖼️</text>`}
          </g>
        `;
      }).join("");
      return `
        <!-- Wooden Easel -->
        <g class="station-hit" data-station="easel" style="cursor:pointer">
          <line x1="210" y1="140" x2="130" y2="480" stroke="#D9A46E" stroke-width="14" stroke-linecap="round"/>
          <line x1="210" y1="140" x2="290" y2="480" stroke="#D9A46E" stroke-width="14" stroke-linecap="round"/>
          <rect x="112" y="160" width="196" height="210" rx="14" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="6"/>
          <text x="210" y="276" text-anchor="middle" font-size="56">🎨</text>
        </g>
        <!-- Gallery Wall Frames -->
        ${frames}
      `;
    }
    case "winter_room": {
      const dec = new Set(state.winterDecorations || ["christmas_tree"]);
      return `
        <!-- Frosty arched window -->
        <rect x="350" y="54" width="280" height="200" rx="40" fill="#B8EEFA" stroke="#FFF8F0" stroke-width="10"/>
        ${dec.has("snowflakes") ? `<text x="490" y="145" text-anchor="middle" font-size="38">❄️ ❄️ ❄️</text>` : ""}
        ${state.santaActive ? `<text x="490" y="218" text-anchor="middle" font-size="54">🎅🎁✨</text>` : ""}
        <!-- Cozy Hearth / Fireplace -->
        <g class="station-hit" data-station="fireplace" style="cursor:pointer">
          <rect x="385" y="275" width="215" height="185" rx="20" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Christmas Tree -->
        <g class="station-hit" data-station="tree_spot" style="cursor:pointer">
          ${dec.has("christmas_tree") ? `
            <rect x="182" y="420" width="36" height="56" rx="8" fill="#8C5230"/>
            <polygon points="200,118 96,290 304,290" fill="#3FA67A" stroke="#3B2840" stroke-width="3"/>
            <polygon points="200,206 76,426 324,426" fill="#2E8B63" stroke="#3B2840" stroke-width="3"/>
            <text x="200" y="128" text-anchor="middle" font-size="34">⭐</text>
            ${dec.has("lights") ? `<circle cx="160" cy="240" r="9" fill="#FFD55E"/><circle cx="240" cy="252" r="9" fill="#FF8AC4"/><circle cx="140" cy="350" r="9" fill="#5CD4E8"/><circle cx="260" cy="360" r="9" fill="#FFD55E"/>` : ""}
            ${dec.has("ornaments") ? `<circle cx="200" cy="276" r="12" fill="#FF5CA8"/><circle cx="170" cy="378" r="12" fill="#C5A3FF"/><circle cx="232" cy="382" r="12" fill="#FF5CA8"/>` : ""}
          ` : `<rect x="110" y="340" width="180" height="120" rx="20" fill="#FFF8F0" opacity="0.5" stroke="#FF5CA8" stroke-dasharray="10 8" stroke-width="4"/><text x="200" y="410" text-anchor="middle" font-size="38">🎄</text>`}
        </g>
        <!-- Snowman Spot -->
        <g class="station-hit" data-station="snowman_spot" style="cursor:pointer">
          ${dec.has("snowball_bottom") ? `<circle cx="770" cy="436" r="54" fill="#FFF8F0" stroke="#5CD4E8" stroke-width="3"/>` : ""}
          ${dec.has("snowball_middle") ? `<circle cx="770" cy="348" r="40" fill="#FFF8F0" stroke="#5CD4E8" stroke-width="3"/><circle cx="770" cy="282" r="30" fill="#FFF8F0" stroke="#5CD4E8" stroke-width="3"/>${face(770, 282, 0.8)}` : `<text x="770" y="446" text-anchor="middle" font-size="44" opacity="0.45">⛄</text>`}
          ${dec.has("scarf") ? `<rect x="738" y="308" width="64" height="14" rx="7" fill="#FF5CA8"/>` : ""}
          ${dec.has("carrot_nose") ? `<polygon points="770,282 798,288 770,294" fill="#FF8A45"/>` : ""}
          ${dec.has("hat") ? `<rect x="742" y="232" width="56" height="24" rx="6" fill="#3B2840"/><rect x="730" y="252" width="80" height="8" rx="4" fill="#3B2840"/>` : ""}
        </g>
      `;
    }
    case "doctors_office":
      return `
        <!-- Heart Checkup Chart -->
        <rect x="110" y="72" width="210" height="170" rx="20" fill="#FFF8F0" stroke="#7CE0B8" stroke-width="6"/>
        <text x="215" y="168" text-anchor="middle" font-size="52">❤️🩺</text>
        <!-- Checkup Table -->
        <g class="station-hit" data-station="checkup_table" style="cursor:pointer">
          <rect x="440" y="310" width="420" height="148" rx="24" fill="#FFF8F0" stroke="#5CD4E8" stroke-width="5"/>
          <rect x="464" y="286" width="372" height="36" rx="16" fill="#FFD6EA" stroke="#3B2840" stroke-width="2.5"/>
          <text x="650" y="396" text-anchor="middle" font-size="44">🩺 🌡️ 🩹</text>
        </g>
      `;
    case "playground":
      return `
        <!-- Fluffy clouds & sun -->
        <circle cx="1320" cy="96" r="52" fill="#FFD55E"/>
        <ellipse cx="320" cy="108" rx="90" ry="36" fill="#FFF8F0" opacity="0.9"/>
        <ellipse cx="860" cy="92" rx="108" ry="38" fill="#FFF8F0" opacity="0.9"/>
        <!-- Slide (left) -->
        <g class="station-hit" data-station="slide" style="cursor:pointer">
          <rect x="175" y="295" width="355" height="270" rx="24" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Seesaw (centre) -->
        <g class="station-hit" data-station="seesaw" style="cursor:pointer">
          <rect x="530" y="300" width="300" height="205" rx="24" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Swings (pink seat, left of the A-frame) -->
        <g class="station-hit" data-station="swings" style="cursor:pointer">
          <rect x="735" y="55" width="235" height="350" rx="24" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Baby swing (bucket seat, right of the A-frame) -->
        <g class="station-hit" data-station="baby_swing" style="cursor:pointer">
          <rect x="972" y="55" width="250" height="345" rx="24" fill="transparent" pointer-events="all"/>
        </g>
        <!-- Sandbox (bottom right) -->
        <g class="station-hit" data-station="sandbox" style="cursor:pointer">
          <rect x="995" y="400" width="420" height="160" rx="24" fill="transparent" pointer-events="all"/>
        </g>
      `;
    case "sports_zone":
      return `
        <circle cx="1320" cy="96" r="52" fill="#FFD55E"/>
        <!-- Basketball Hoop -->
        <g class="station-hit" data-station="basketball" style="cursor:pointer">
          <rect x="230" y="130" width="160" height="114" rx="14" fill="#FFF8F0" stroke="#FF5CA8" stroke-width="6"/>
          <rect x="278" y="176" width="64" height="44" fill="none" stroke="#FF5CA8" stroke-width="4"/>
          <line x1="310" y1="244" x2="310" y2="444" stroke="#3B2840" stroke-width="12"/>
          <ellipse cx="310" cy="228" rx="34" ry="9" fill="none" stroke="#FF8A45" stroke-width="6"/>
          <text x="310" y="294" text-anchor="middle" font-size="36">🏀</text>
        </g>
        <!-- Soccer Goal -->
        <g class="station-hit" data-station="soccer" style="cursor:pointer">
          <rect x="570" y="236" width="290" height="190" rx="12" fill="#FFF8F0" opacity="0.55" stroke="#3B2840" stroke-width="6"/>
          <text x="715" y="346" text-anchor="middle" font-size="48">⚽🥅</text>
        </g>
        <!-- Baseball Diamond -->
        <g class="station-hit" data-station="baseball" style="cursor:pointer">
          <polygon points="1115,290 1245,390 1115,480 985,390" fill="#7CE0B8" stroke="#FFF8F0" stroke-width="6" pointer-events="all"/>
          <text x="1115" y="402" text-anchor="middle" font-size="42">⚾</text>
        </g>
        <!-- Softball Zone -->
        <g class="station-hit" data-station="softball" style="cursor:pointer">
          <rect x="1250" y="270" width="180" height="210" rx="24" fill="transparent" pointer-events="all"/>
          <text x="1340" y="395" text-anchor="middle" font-size="40">🥎</text>
        </g>
      `;
    default:
      return "";
  }
}

export function patternDefs() {
  return `
    <pattern id="pat-dots" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="16" cy="16" r="4.5" fill="#FF5CA8" opacity="0.28"/>
    </pattern>
    <pattern id="pat-stars" width="48" height="48" patternUnits="userSpaceOnUse">
      <text x="12" y="28" font-size="16" opacity="0.45">⭐</text>
    </pattern>
    <pattern id="pat-stripes" width="36" height="36" patternUnits="userSpaceOnUse">
      <rect x="0" y="0" width="18" height="36" fill="#FF8AC4" opacity="0.16"/>
    </pattern>
    <pattern id="pat-hearts" width="48" height="48" patternUnits="userSpaceOnUse">
      <text x="12" y="30" font-size="16" opacity="0.35">💖</text>
    </pattern>
    <pattern id="pat-snow" width="52" height="52" patternUnits="userSpaceOnUse">
      <text x="14" y="32" font-size="16" opacity="0.45">❄️</text>
    </pattern>
    <pattern id="pat-planks" width="90" height="28" patternUnits="userSpaceOnUse">
      <line x1="0" y1="27" x2="90" y2="27" stroke="#3B2840" stroke-opacity="0.12" stroke-width="2"/>
      <line x1="45" y1="0" x2="45" y2="28" stroke="#3B2840" stroke-opacity="0.08" stroke-width="2"/>
    </pattern>
    <pattern id="pat-tiles" width="44" height="44" patternUnits="userSpaceOnUse">
      <rect x="0" y="0" width="22" height="22" fill="#FFF8F0" opacity="0.32"/>
      <rect x="22" y="22" width="22" height="22" fill="#FFF8F0" opacity="0.32"/>
    </pattern>
  `;
}
