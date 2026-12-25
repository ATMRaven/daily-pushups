/**
 * 12 Bespoke Geometric Athletic SVG Avatars
 * Unified obsidian / bone-white / crimson (#EF233C) editorial aesthetic.
 * Zero emojis, zero external assets, crisp at any size (28px–128px).
 */

export const AVATAR_LIST = [
  {
    id: 'apex',
    name: 'Apex',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M12 48L32 14L52 48H12Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M22 48L32 30L42 48H22Z" fill="#EF233C"/>
      <path d="M32 14V25" stroke="#EF233C" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="16" y1="53" x2="48" y2="53" stroke="rgba(255,255,255,0.28)" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'anvil',
    name: 'Iron',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <circle cx="32" cy="32" r="21" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="32" cy="32" r="14" stroke="rgba(255,255,255,0.22)" stroke-width="1.5" stroke-dasharray="4 4"/>
      <circle cx="32" cy="32" r="6" fill="#0B0B0C" stroke="#EF233C" stroke-width="3"/>
      <path d="M14 26H19M45 26H50M14 38H19M45 38H50" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'bolt',
    name: 'Kinetic',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <polygon points="37,10 17,36 30,36 27,54 47,28 34,28" fill="#FFFFFF"/>
      <polygon points="30,36 27,54 41,36" fill="#EF233C"/>
      <path d="M12 20H18M46 44H52" stroke="#EF233C" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'ronin',
    name: 'Ronin',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <circle cx="32" cy="32" r="18" fill="#1C1C22" stroke="rgba(255,255,255,0.25)" stroke-width="1.5"/>
      <path d="M10 30C22 21 42 21 54 30" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
      <path d="M16 32L28 35L24 41L16 32Z" fill="#EF233C"/>
      <path d="M48 32L36 35L40 41L48 32Z" fill="#EF233C"/>
      <path d="M22 47C28 51 36 51 42 47" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'wolf',
    name: 'Wolf',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M16 14L26 24H38L48 14L50 34L32 52L14 34L16 14Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M26 24L32 39L38 24" stroke="rgba(255,255,255,0.3)" stroke-width="1.5" stroke-linejoin="round"/>
      <polygon points="21,31 27,34 23,36" fill="#EF233C"/>
      <polygon points="43,31 37,34 41,36" fill="#EF233C"/>
      <polygon points="29,43 35,43 32,47" fill="#FFFFFF"/>
    </svg>`,
  },
  {
    id: 'phoenix',
    name: 'Crest',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M32 48C22 42 12 31 11 19L24 27L32 14L40 27L53 19C52 31 42 42 32 48Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="1.9" stroke-linejoin="round"/>
      <path d="M32 48L25 32L32 23L39 32L32 48Z" fill="#EF233C"/>
      <path d="M24 52H40" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'titan',
    name: 'Monolith',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M16 14H48L44 42L32 52L20 42L16 14Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <rect x="29" y="19" width="6" height="24" rx="1" fill="#EF233C"/>
      <line x1="22" y1="27" x2="42" y2="27" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'pulse',
    name: 'Pulse',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <circle cx="32" cy="32" r="20" stroke="rgba(255,255,255,0.28)" stroke-width="1.8"/>
      <circle cx="32" cy="32" r="12" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="32" cy="32" r="3.5" fill="#EF233C"/>
      <path d="M8 32H19L24 22L30 42L35 27L39 32H56" stroke="#EF233C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'falcon',
    name: 'Falcon',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M10 24L32 16L54 24L44 36L32 50L20 36L10 24Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M14 25L32 32L50 25" stroke="#EF233C" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M26 37L32 45L38 37H26Z" fill="#FFFFFF"/>
    </svg>`,
  },
  {
    id: 'helm',
    name: 'Spartan',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M24 12C28 9 36 9 40 12L44 20H20L24 12Z" fill="#EF233C"/>
      <path d="M18 22H46V35C46 44 39 51 32 53C25 51 18 44 18 35V22Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <path d="M23 31H41M32 31V46" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'fang',
    name: 'Vanguard',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M14 16L32 48L50 16" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22 16L32 35L42 16" stroke="#EF233C" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="32" cy="52" r="2.6" fill="#FFFFFF"/>
    </svg>`,
  },
  {
    id: 'crown',
    name: 'Prime',
    svg: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" rx="16" fill="#121215"/>
      <path d="M12 44L15 20L27 31L32 16L37 31L49 20L52 44H12Z" fill="#1C1C22" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
      <rect x="14" y="47" width="36" height="5" rx="2.5" fill="#FFFFFF"/>
      <polygon points="32,26 36,33 32,40 28,33" fill="#EF233C"/>
    </svg>`,
  },
];

export const AVATAR_MAP = Object.fromEntries(AVATAR_LIST.map((a) => [a.id, a]));

export function renderAvatarSvg(id) {
  return (AVATAR_MAP[id] || AVATAR_LIST[0]).svg;
}
