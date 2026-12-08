export const OLYMPULSE_MASTER_LOGO_URL = '/branding/olympulse-logo-master.png';
export const OLYMPULSE_FULL_LOGO_URL = '/branding/olympulse-logo-full.png';
export const OLYMPULSE_EMBLEM_URL = '/branding/olympulse-emblem.png';

type OlympulseLogoProps = {
  variant?: 'full' | 'emblem';
  className?: string;
  alt?: string;
};

export const OlympulseLogo = ({
  variant = 'emblem',
  className = '',
  alt = 'OLYMPULSE',
}: OlympulseLogoProps) => {
  if (variant === 'full') {
    return (
      <img
        src={OLYMPULSE_FULL_LOGO_URL}
        alt={alt}
        decoding="async"
        draggable={false}
        className={`aspect-[768/564] object-contain drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)] select-none ${className}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#06090e] p-0.5 ring-1 ring-white/15 shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${className}`}
    >
      <img
        src={OLYMPULSE_EMBLEM_URL}
        alt={alt}
        decoding="async"
        draggable={false}
        className="h-full w-full aspect-square object-contain select-none"
      />
    </span>
  );
};
