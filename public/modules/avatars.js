/**
 * 12 Distinct Editorial Poster SVG Avatars (+1 Push-Ups v2.1)
 * Each avatar has its own silhouette, composition, color world, and graphic subject.
 * Zero emojis, zero external requests, razor-sharp at every size.
 */

export const AVATAR_LIST = [
  {
    id: 'alpine',
    name: 'Ridge',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#D93829"/>
      <circle cx="46" cy="18" r="9" fill="#F4EFE6"/>
      <path d="M-2 52L22 22L40 44L52 31L66 52V66H-2Z" fill="#18181B"/>
      <path d="M22 22L31 33L21 37L14 33Z" fill="#F4EFE6"/>
      <path d="M52 31L59 42L49 41L46 37Z" fill="#E8DFD1"/>
      <rect x="0" y="54" width="64" height="10" fill="#0E0E11"/>
    </svg>`,
  },
  {
    id: 'eclipse',
    name: 'Eclipse',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#09090B"/>
      <circle cx="32" cy="32" r="22" fill="#F5F3EE"/>
      <circle cx="36" cy="30" r="19" fill="#09090B"/>
      <path d="M12 39C16 49 28 55 41 52" fill="none" stroke="#EF233C" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="13" cy="22" r="2" fill="#EF233C"/>
      <circle cx="51" cy="48" r="1.5" fill="#F5F3EE" opacity="0.6"/>
    </svg>`,
  },
  {
    id: 'wave',
    name: 'Breaker',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#E8E1D3"/>
      <circle cx="48" cy="16" r="8" fill="#C83E37"/>
      <path d="M0 36C12 20 30 18 39 28C32 25 24 27 23 35C22 43 32 45 46 38C55 34 60 35 64 38V64H0Z" fill="#1E3A5F"/>
      <path d="M0 49C18 42 36 53 64 45V64H0Z" fill="#102036"/>
      <path d="M39 28C35 20 23 19 16 26C19 25 23 26 26 29" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'sunbar',
    name: 'Horizon',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#F2E9DA"/>
      <circle cx="32" cy="34" r="17" fill="#E04F26"/>
      <rect y="36" width="64" height="28" fill="#1E1B18"/>
      <rect x="14" y="42" width="36" height="3" rx="1.5" fill="#E04F26"/>
      <rect x="20" y="49" width="24" height="2.5" rx="1.25" fill="#F2E9DA" opacity="0.65"/>
      <rect x="26" y="55" width="12" height="2" rx="1" fill="#F2E9DA" opacity="0.35"/>
    </svg>`,
  },
  {
    id: 'owl',
    name: 'Nocturne',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#1B3B2E"/>
      <path d="M12 12L24 22H40L52 12L50 56C43 60 21 60 14 56Z" fill="#12281F"/>
      <circle cx="23" cy="34" r="9" fill="#F2EAD9"/>
      <circle cx="41" cy="34" r="9" fill="#F2EAD9"/>
      <circle cx="23" cy="34" r="4.5" fill="#D98A1C"/>
      <circle cx="41" cy="34" r="4.5" fill="#D98A1C"/>
      <circle cx="24" cy="33" r="2" fill="#0E1A15"/>
      <circle cx="42" cy="33" r="2" fill="#0E1A15"/>
      <polygon points="32,37 28,45 36,45" fill="#D98A1C"/>
    </svg>`,
  },
  {
    id: 'skull',
    name: 'Ironjaw',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#232328"/>
      <path d="M15 29C15 16 22 10 32 10C42 10 49 16 49 29C49 36 45 41 42 44V54H22V44C19 41 15 36 15 29Z" fill="#F3EFE8"/>
      <rect x="20" y="26" width="9" height="9" rx="3" fill="#18181B"/>
      <rect x="35" y="26" width="9" height="9" rx="3" fill="#18181B"/>
      <polygon points="32,36 29,42 35,42" fill="#18181B"/>
      <rect x="22" y="47" width="20" height="3" fill="#EF233C"/>
      <path d="M27 45V54M32 45V54M37 45V54" stroke="#18181B" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'katana',
    name: 'Slash',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#8C1D24"/>
      <polygon points="0,0 54,0 0,54" fill="#141417"/>
      <line x1="-4" y1="60" x2="60" y2="-4" stroke="#F6F4EF" stroke-width="5"/>
      <line x1="2" y1="66" x2="66" y2="2" stroke="#141417" stroke-width="2.5"/>
      <circle cx="45" cy="45" r="8" fill="#F4EFE6"/>
      <circle cx="45" cy="45" r="3" fill="#8C1D24"/>
    </svg>`,
  },
  {
    id: 'strata',
    name: 'Strata',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#C98A2B"/>
      <rect x="0" y="0" width="64" height="14" fill="#1C1917"/>
      <path d="M0 24L20 18L36 28L64 16V26L36 38L20 28L0 34Z" fill="#1C1917"/>
      <path d="M0 44L22 36L42 48L64 38V50L42 60L22 48L0 56Z" fill="#1C1917"/>
      <circle cx="50" cy="28" r="5" fill="#F6F1E7"/>
    </svg>`,
  },
  {
    id: 'bauhaus',
    name: 'Arch',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#5B7065"/>
      <rect x="0" y="34" width="32" height="30" fill="#1E201F"/>
      <path d="M12 64V36C12 23 21 14 32 14C43 14 52 23 52 36V64H40V36C40 30 36 26 32 26C28 26 24 30 24 36V64Z" fill="#F4EDE1"/>
      <circle cx="32" cy="40" r="6" fill="#D93829"/>
    </svg>`,
  },
  {
    id: 'comet',
    name: 'Meteor',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#2A1F33"/>
      <path d="M-4 48L36 16L48 28L14 68Z" fill="#D96B43"/>
      <path d="M10 64L42 22" stroke="#F6E9D7" stroke-width="3" stroke-linecap="round"/>
      <circle cx="43" cy="21" r="11" fill="#F6E9D7"/>
      <circle cx="46" cy="18" r="3" fill="#D96B43"/>
      <circle cx="14" cy="16" r="2" fill="#F6E9D7" opacity="0.7"/>
      <circle cx="52" cy="48" r="2.2" fill="#F6E9D7" opacity="0.5"/>
    </svg>`,
  },
  {
    id: 'grip',
    name: 'Chalk',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#2E4057"/>
      <rect x="16" y="34" width="32" height="22" rx="7" fill="#F5F3EF"/>
      <rect x="16" y="18" width="7" height="20" rx="3.5" fill="#F5F3EF"/>
      <rect x="25" y="12" width="7" height="24" rx="3.5" fill="#F5F3EF"/>
      <rect x="34" y="14" width="7" height="22" rx="3.5" fill="#F5F3EF"/>
      <rect x="43" y="21" width="6" height="16" rx="3" fill="#F5F3EF"/>
      <rect x="16" y="38" width="32" height="4" fill="#EF233C"/>
      <rect x="22" y="47" width="20" height="3" rx="1.5" fill="#2E4057" opacity="0.35"/>
    </svg>`,
  },
  {
    id: 'serpent',
    name: 'Viper',
    svg: `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#17171B"/>
      <path d="M52 52C22 52 14 42 22 31C29 22 46 28 48 16C49 11 40 9 32 14" fill="none" stroke="#9EA7B3" stroke-width="9" stroke-linecap="round"/>
      <path d="M52 52C22 52 14 42 22 31C29 22 46 28 48 16" fill="none" stroke="#F4F4F5" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round"/>
      <circle cx="33" cy="14" r="6" fill="#9EA7B3"/>
      <circle cx="31" cy="13" r="1.8" fill="#EF233C"/>
      <path d="M27 15L20 17M20 17L18 14M20 17L18 20" stroke="#EF233C" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
  },
];

export const AVATAR_MAP = Object.fromEntries(AVATAR_LIST.map((a) => [a.id, a]));

export function renderAvatarSvg(id) {
  return (AVATAR_MAP[id] || AVATAR_LIST[0]).svg;
}
