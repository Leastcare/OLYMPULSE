import { RIDE_PARSER_TUNING } from './config.ts';
import type { KeirinEffortMode, RideParserState } from './types.ts';

export const createInitialRideParserState = (): RideParserState => ({
  isPressed: false,
  holdElapsedSec: 0,
  clockSec: 0,
  tapTimestampsSec: [],
  recentCadenceHz: 0,
  effortMode: 'coast',
});

const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v;

/**
 * Unified PC (`Space`) and Mobile (`RIDE`) cadence parser.
 * - Deliberate repeated taps -> accelerate
 * - Continuous hold (>= 0.24s without new down-edge) -> cruise & recover stamina
 * - Rapid repeated tapping (>= 3.3 taps/s) -> high-effort sprint
 * - Idle -> coast
 */
export const stepRideParser = (
  prev: RideParserState,
  isPressedNow: boolean,
  freshTapCount: number,
  dtSec: number
): RideParserState => {
  const safeDt = clamp(dtSec, 0, 0.1);
  const clockSec = prev.clockSec + safeDt;
  const cutoff = clockSec - RIDE_PARSER_TUNING.cadenceWindowSec;

  const retainedTaps = prev.tapTimestampsSec.filter((t) => t >= cutoff);
  const nextTaps = [...retainedTaps];
  for (let i = 0; i < freshTapCount; i++) {
    nextTaps.push(clockSec);
  }

  let holdElapsedSec = 0;
  if (freshTapCount > 0) {
    holdElapsedSec = 0;
  } else if (isPressedNow) {
    holdElapsedSec = prev.holdElapsedSec + safeDt;
  }

  // Instantaneous gap between the two most recent taps speeds up sprint detection cleanly
  let instRateHz = 0;
  if (nextTaps.length >= 2) {
    const newest = nextTaps[nextTaps.length - 1];
    const previous = nextTaps[nextTaps.length - 2];
    if (newest !== undefined && previous !== undefined) {
      const gap = clamp(newest - previous, 0.08, 0.9);
      instRateHz = 1 / gap;
    }
  }
  const windowRateHz = nextTaps.length / RIDE_PARSER_TUNING.cadenceWindowSec;
  const rawCadenceHz =
    nextTaps.length === 0
      ? 0
      : nextTaps.length === 1
        ? 1.4
        : Math.max(windowRateHz, instRateHz * 0.85);

  const lastTapAt = nextTaps[nextTaps.length - 1];
  const sinceLastTapSec =
    lastTapAt !== undefined ? clockSec - lastTapAt : Number.MAX_SAFE_INTEGER;
  const hasRecentTap =
    sinceLastTapSec <= RIDE_PARSER_TUNING.recentTapExpirySec;

  const isHoldingCruise =
    isPressedNow && holdElapsedSec >= RIDE_PARSER_TUNING.holdToCruiseDelaySec;

  const smoothedRaw =
    freshTapCount > 0 || prev.recentCadenceHz === 0
      ? rawCadenceHz
      : prev.recentCadenceHz + (rawCadenceHz - prev.recentCadenceHz) * Math.min(1, safeDt * 12);

  let effortMode: KeirinEffortMode = 'coast';
  if (isHoldingCruise) {
    effortMode = 'cruise';
  } else if (
    hasRecentTap &&
    Math.max(rawCadenceHz, smoothedRaw) >= RIDE_PARSER_TUNING.sprintTapThresholdHz
  ) {
    effortMode = 'sprint';
  } else if (hasRecentTap || freshTapCount > 0 || isPressedNow) {
    effortMode = 'accelerate';
  }

  const cadenceHz = Number(smoothedRaw.toFixed(2));
  return {
    isPressed: isPressedNow,
    holdElapsedSec,
    clockSec,
    tapTimestampsSec: nextTaps,
    recentCadenceHz: cadenceHz,
    effortMode,
  };
};
