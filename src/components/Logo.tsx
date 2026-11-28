// Logo PROVISOIRE (le logo officiel n'a pas été fourni avec le projet).
// Pour le remplacer : modifier ce composant, public/favicon.svg et public/icons/*.
// Concept : deux empreintes de pas décalées (« à deux pas »).
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#28634F" />
      <g fill="#F6F8F3" transform="rotate(-12 17 28)">
        <ellipse cx="17" cy="25" rx="4.6" ry="6.4" />
        <ellipse cx="17" cy="36.2" rx="3.4" ry="3.3" />
      </g>
      <g fill="#E8AD66" transform="rotate(12 31 18)">
        <ellipse cx="31" cy="15" rx="4.6" ry="6.4" />
        <ellipse cx="31" cy="26.2" rx="3.4" ry="3.3" />
      </g>
    </svg>
  );
}

export function Logo({ showSlogan = false }: { showSlogan?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark className="size-8 sm:size-9" />
      <span className="leading-tight">
        <span className="block whitespace-nowrap font-display text-base font-extrabold text-forest sm:text-lg">À Deux Pas</span>
        {showSlogan && <span className="block text-xs font-medium text-muted">La solidarité près de chez toi.</span>}
      </span>
    </span>
  );
}
