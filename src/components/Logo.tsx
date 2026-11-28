// Logo officiel À Deux Pas : cœur-repère, poignée de main, anneau doré.
// Version vectorielle plate redessinée d'après brand/logo-officiel-source.png
// (source : brand/logo-mark.svg ; icônes PWA : node scripts/gen-icons.mjs).
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return <img src="/logo-mark.svg" alt="" aria-hidden="true" className={className} width={64} height={64} />;
}

export function Logo({ showSlogan = false }: { showSlogan?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" dir="ltr">
      <LogoMark className="size-9 sm:size-10" />
      <span className="leading-tight">
        <span className="block whitespace-nowrap font-display text-base font-extrabold sm:text-lg">
          <span className="text-forest">À Deux </span>
          <span className="text-[#D98510]">Pas</span>
        </span>
        {showSlogan && <span className="block text-xs font-semibold text-forest-dark">La solidarité près de chez toi.</span>}
      </span>
    </span>
  );
}
