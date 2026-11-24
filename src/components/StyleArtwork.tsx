import type { CharacterBible, VisualStyleId } from '../types/studio';

export function StyleArtwork({
  styleId,
  preserveAspectRatio = 'xMidYMid meet',
}: {
  styleId: VisualStyleId;
  preserveAspectRatio?: string;
}) {
  switch (styleId) {
    case 'automaticky':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="gAuto" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
          </defs>
          <rect width="160" height="100" fill="url(#gAuto)" />
          <circle cx="52" cy="48" r="24" fill="#60A5FA" fillOpacity="0.24" stroke="#93C5FD" strokeWidth="1.5" />
          <rect x="68" y="30" width="56" height="40" rx="6" fill="#0B0E14" stroke="#3B82F6" strokeWidth="1.5" />
          <path d="M84 44 L106 50 L84 56 Z" fill="#60A5FA" />
        </svg>
      );
    case 'vlastni':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#171526" />
          <path d="M24 72 C52 24, 96 24, 136 68" stroke="#A78BFA" strokeWidth="2.5" fill="none" strokeDasharray="4 4" />
          <circle cx="54" cy="46" r="10" fill="#8B5CF6" />
          <rect x="92" y="34" width="24" height="24" rx="4" fill="#C4B5FD" fillOpacity="0.25" stroke="#A78BFA" strokeWidth="1.5" />
        </svg>
      );
    case 'klasicky':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#161D29" />
          <rect x="22" y="18" width="116" height="64" rx="4" fill="#0F172A" stroke="#64748B" strokeWidth="1.5" />
          <line x1="34" y1="34" x2="90" y2="34" stroke="#CBD5E1" strokeWidth="3" />
          <line x1="34" y1="46" x2="120" y2="46" stroke="#475569" strokeWidth="2" />
          <line x1="34" y1="56" x2="108" y2="56" stroke="#475569" strokeWidth="2" />
          <circle cx="118" cy="34" r="7" fill="#3B82F6" />
        </svg>
      );
    case 'tabule':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#0D1917" />
          <rect x="10" y="10" width="140" height="80" rx="4" fill="none" stroke="#1E3A34" strokeWidth="2" />
          <rect x="24" y="28" width="36" height="22" rx="3" fill="none" stroke="#34D399" strokeWidth="1.5" />
          <path d="M60 39 L84 39" stroke="#E2E8F0" strokeWidth="1.5" strokeDasharray="3 2" />
          <circle cx="104" cy="39" r="14" fill="none" stroke="#FBBF24" strokeWidth="1.5" />
          <path d="M26 68 L130 68" stroke="#475569" strokeWidth="1.5" />
        </svg>
      );
    case 'starodavny':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#231B12" />
          <rect x="14" y="14" width="132" height="72" fill="none" stroke="#B45309" strokeWidth="1.5" />
          <circle cx="80" cy="48" r="22" fill="none" stroke="#F59E0B" strokeWidth="1.2" />
          <path d="M40 72 L68 38 L92 58 L116 32 L134 72 Z" fill="#92400E" fillOpacity="0.45" stroke="#FBBF24" strokeWidth="1" />
        </svg>
      );
    case 'vystrihovankovy':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#182132" />
          <path d="M0 68 Q45 48 92 64 T160 58 L160 100 L0 100 Z" fill="#1E3A8A" />
          <path d="M0 78 Q55 62 110 76 T160 72 L160 100 L0 100 Z" fill="#F59E0B" />
          <circle cx="118" cy="28" r="14" fill="#FDE68A" />
          <rect x="28" y="34" width="42" height="32" rx="4" fill="#F8FAFC" transform="rotate(-6 49 50)" />
        </svg>
      );
    case 'akvarel':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#131B26" />
          <circle cx="58" cy="46" r="28" fill="#0EA5E9" fillOpacity="0.28" />
          <circle cx="96" cy="54" r="26" fill="#38BDF8" fillOpacity="0.22" />
          <circle cx="78" cy="36" r="20" fill="#818CF8" fillOpacity="0.22" />
          <path d="M36 70 Q80 42 126 64" stroke="#E0F2FE" strokeWidth="1.5" fill="none" />
        </svg>
      );
    case 'anime':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#1B1325" />
          <polygon points="10,90 70,14 150,26 120,90" fill="#EC4899" fillOpacity="0.25" />
          <line x1="16" y1="22" x2="144" y2="38" stroke="#F472B6" strokeWidth="2" />
          <line x1="20" y1="74" x2="138" y2="56" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="80" cy="48" r="16" fill="#F9A8D4" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'retro_tisk':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#192324" />
          <circle cx="56" cy="50" r="24" fill="#14B8A6" fillOpacity="0.7" />
          <circle cx="92" cy="50" r="24" fill="#F59E0B" fillOpacity="0.7" />
          <rect x="24" y="20" width="112" height="60" fill="none" stroke="#E2E8F0" strokeWidth="1.5" strokeDasharray="2 3" />
        </svg>
      );
    case 'kawaii':
      return (
        <svg viewBox="0 0 160 100" preserveAspectRatio={preserveAspectRatio} className="h-full w-full" aria-hidden="true">
          <rect width="160" height="100" fill="#241621" />
          <rect x="44" y="20" width="72" height="60" rx="22" fill="#FB7185" />
          <circle cx="66" cy="46" r="4.5" fill="#0F172A" />
          <circle cx="94" cy="46" r="4.5" fill="#0F172A" />
          <path d="M72 56 Q80 63 88 56" stroke="#0F172A" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </svg>
      );
  }
}

export function AvatarPortrait({ avatarKey }: { avatarKey: CharacterBible['avatarKey'] }) {
  if (avatarKey === 'makak') {
    return (
      <svg viewBox="0 0 80 80" className="h-14 w-14 rounded-xl shrink-0" aria-hidden="true">
        <rect width="80" height="80" rx="14" fill="#1E293B" />
        <circle cx="18" cy="38" r="9" fill="#92400E" />
        <circle cx="62" cy="38" r="9" fill="#92400E" />
        <circle cx="40" cy="40" r="22" fill="#B45309" />
        <ellipse cx="40" cy="46" rx="15" ry="12" fill="#FDE68A" />
        <circle cx="32" cy="36" r="6.5" fill="none" stroke="#F8FAFC" strokeWidth="2" />
        <circle cx="48" cy="36" r="6.5" fill="none" stroke="#F8FAFC" strokeWidth="2" />
        <line x1="38.5" y1="36" x2="41.5" y2="36" stroke="#F8FAFC" strokeWidth="2" />
        <circle cx="32" cy="36" r="2.2" fill="#0F172A" />
        <circle cx="48" cy="36" r="2.2" fill="#0F172A" />
        <path d="M34 49 Q40 53 46 48" stroke="#0F172A" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  if (avatarKey === 'vidlak') {
    return (
      <svg viewBox="0 0 80 80" className="h-14 w-14 rounded-xl shrink-0" aria-hidden="true">
        <rect width="80" height="80" rx="14" fill="#132A27" />
        <circle cx="40" cy="44" r="20" fill="#FDBA74" />
        <path d="M18 32 Q40 16 62 32 L58 38 L22 38 Z" fill="#14B8A6" />
        <rect x="44" y="30" width="20" height="5" rx="2" fill="#0F766E" />
        <circle cx="33" cy="43" r="2.3" fill="#0F172A" />
        <circle cx="47" cy="43" r="2.3" fill="#0F172A" />
        <path d="M32 53 Q40 56 48 51" stroke="#7C2D12" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  }

  if (avatarKey === 'ltx_2_5') {
    return (
      <svg viewBox="0 0 80 80" className="h-14 w-14 rounded-xl shrink-0" aria-hidden="true">
        <rect width="80" height="80" rx="14" fill="#172554" />
        <rect x="20" y="20" width="40" height="40" rx="10" fill="#1D4ED8" stroke="#60A5FA" strokeWidth="2" />
        <circle cx="33" cy="38" r="3" fill="#FFFFFF" />
        <circle cx="47" cy="38" r="3" fill="#FFFFFF" />
        <path d="M31 48 L49 48" stroke="#93C5FD" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 80 80" className="h-14 w-14 rounded-xl shrink-0" aria-hidden="true">
      <rect width="80" height="80" rx="14" fill="#1F2937" />
      <polygon points="40,16 64,58 16,58" fill="#D97706" fillOpacity="0.35" stroke="#FBBF24" strokeWidth="2" />
      <circle cx="40" cy="42" r="6" fill="#FBBF24" />
    </svg>
  );
}
