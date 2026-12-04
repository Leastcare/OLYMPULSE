import type { AthletePose, JerseyColors } from '../types/sprint';

export type { AthletePose };

type AthleteSpriteProps = {
  pose: AthletePose;
  jersey?: JerseyColors;
  compact?: boolean;
};

const DEFAULT_JERSEY: JerseyColors = {
  primary: '#f97316',
  secondary: '#ffffff',
  accent: '#fbbf24',
  number: '01',
};

export const AthleteSprite = ({
  pose,
  jersey = DEFAULT_JERSEY,
  compact = false,
}: AthleteSpriteProps) => {
  const isBlocks = pose === 'blocks';
  const isBurst = pose === 'burst';
  const isExhausted = pose === 'exhausted';
  const isStumble = pose === 'stumble';
  const isFinished = pose === 'finished';

  const strideClass = isBurst
    ? 'animate-stride-fast'
    : pose === 'sprint'
      ? 'animate-stride'
      : pose === 'recover'
        ? 'animate-stride-slow'
        : isExhausted
          ? 'animate-stride-heavy'
          : '';

  const bodyTilt = isBlocks
    ? 'rotate-[28deg] translate-y-1.5'
    : isBurst
      ? 'rotate-[16deg]'
      : pose === 'sprint'
        ? 'rotate-[10deg]'
        : isExhausted
          ? 'rotate-[18deg] translate-y-0.5'
          : isStumble
            ? '-rotate-[12deg] animate-shake'
            : isFinished
              ? '-rotate-[4deg]'
              : 'rotate-[3deg]';

  const auraClass = isBurst
    ? 'drop-shadow-[0_0_8px_rgba(34,211,238,0.9)]'
    : isExhausted
      ? 'drop-shadow-[0_0_5px_rgba(244,63,94,0.6)]'
      : 'drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]';

  const sizeClass = compact ? 'h-9 w-9 sm:h-10 sm:w-10' : 'h-12 w-12';
  const torsoColor = isBurst ? '#06b6d4' : jersey.primary;
  const legColor = isBurst ? '#67e8f9' : jersey.primary;
  const headbandColor = isBurst ? '#22d3ee' : jersey.accent;

  return (
    <div className={`relative ${sizeClass} ${auraClass}`}>
      {(isBurst || pose === 'sprint') && (
        <div className="pointer-events-none absolute -left-4 top-2 flex flex-col gap-1">
          <span
            className="block h-0.5 w-4 rounded-full"
            style={{ backgroundColor: isBurst ? '#67e8f9' : jersey.accent }}
          />
          {isBurst && (
            <span className="block h-0.5 w-6 rounded-full bg-cyan-300" />
          )}
        </div>
      )}

      {isExhausted && (
        <span className="absolute right-0 top-0 animate-bounce text-[10px] font-bold text-sky-300">
          💧
        </span>
      )}

      <svg
        viewBox="0 0 64 64"
        className={`h-full w-full transition-transform duration-150 ${bodyTilt}`}
        aria-hidden="true"
      >
        <ellipse cx="32" cy="58" rx="14" ry="3" fill="rgba(0,0,0,0.45)" />

        <g className={`origin-[30px_36px] ${strideClass}`}>
          <path
            d={isBlocks ? 'M28 36 L14 48 L10 54' : 'M30 36 L20 48 L14 55'}
            stroke={legColor}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </g>

        <g
          className={`origin-[32px_36px] ${strideClass ? `${strideClass}-alt` : ''}`}
        >
          <path
            d={isBlocks ? 'M32 36 L24 46 L28 54' : 'M32 36 L42 46 L46 55'}
            stroke={jersey.accent}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </g>

        <path
          d="M27 20 L36 20 L34 37 L27 37 Z"
          fill={torsoColor}
          stroke={jersey.secondary}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        <circle
          cx="34"
          cy="13"
          r="5.5"
          fill="#fde68a"
          stroke={jersey.secondary}
          strokeWidth="1.4"
        />
        <path
          d="M29 11.5 L39 11.5"
          stroke={headbandColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {isFinished ? (
          <>
            <path
              d="M28 22 L18 10"
              stroke="#fde68a"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M35 22 L46 10"
              stroke="#fde68a"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </>
        ) : isBlocks ? (
          <path
            d="M35 23 L46 38 L48 53"
            stroke="#fde68a"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ) : (
          <>
            <g
              className={`origin-[31px_23px] ${strideClass ? `${strideClass}-alt` : ''}`}
            >
              <path
                d="M30 23 L20 29 L22 36"
                stroke="#fcd34d"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </g>
            <g className={`origin-[34px_23px] ${strideClass}`}>
              <path
                d="M34 23 L44 27 L48 20"
                stroke="#fde68a"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </g>
          </>
        )}
      </svg>
    </div>
  );
};
