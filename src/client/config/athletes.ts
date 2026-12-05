import type {
  AthleteAttributes,
  AthleteId,
  AthleteIdentity,
  AthletePhysicsModifiers,
  TeamInfo,
} from '../../shared/olympulse';

export type CpuArchetype =
  | 'fast-starter'
  | 'steady-pacemaker'
  | 'late-closer';

export type CpuAthleteConfig = {
  identity: AthleteIdentity;
  archetype: CpuArchetype;
  archetypeLabel: string;
  preferredLane: number;
};

export type AthleteProfile = {
  id: AthleteId;
  displayName: string;
  lane: number;
  team: TeamInfo;
  jersey: AthleteIdentity['jersey'];
  archetype: CpuArchetype;
  archetypeLabel: string;
  bio: string;
  strengths: readonly [string, string];
  weaknesses: readonly [string, string];
  attributes: AthleteAttributes;
  modifiers: AthletePhysicsModifiers;
};

export const ATHLETE_IDS: readonly AthleteId[] = [
  'volt',
  'nova',
  'terra',
  'aether',
];

export const DEFAULT_SELECTED_ATHLETE_ID: AthleteId = 'nova';

export const CLUB_TEAMS: Record<AthleteId, TeamInfo> = {
  nova: {
    id: 'nova',
    name: 'NOVA Athletics',
    code: 'NOVA',
  },
  volt: {
    id: 'volt',
    name: 'VOLT Velocity',
    code: 'VOLT',
  },
  terra: {
    id: 'terra',
    name: 'TERRA Track Club',
    code: 'TERRA',
  },
  aether: {
    id: 'aether',
    name: 'AETHER Striders',
    code: 'AETHER',
  },
};

export const ATHLETE_PROFILES: Record<AthleteId, AthleteProfile> = {
  volt: {
    id: 'volt',
    displayName: 'Kira Vance',
    lane: 1,
    team: CLUB_TEAMS.volt,
    jersey: {
      primary: '#06b6d4',
      secondary: '#0f172a',
      accent: '#67e8f9',
      number: '01',
    },
    archetype: 'fast-starter',
    archetypeLabel: 'Fast Starter',
    bio: 'Explosive lane-1 bullet who clears the blocks ahead of the pack before leaning on rhythm to hold the lead.',
    strengths: ['Lightning block launch', 'Rapid 0–40m acceleration'],
    weaknesses: ['Faster stamina burn', 'Modest final burst ceiling'],
    attributes: {
      reaction: 93,
      acceleration: 91,
      topSpeed: 83,
      stamina: 73,
      burst: 80,
    },
    modifiers: {
      startLaunchScale: 1.05,
      accelScale: 1.06,
      topSpeedScale: 0.985,
      staminaDrainScale: 1.08,
      burstPowerScale: 0.94,
    },
  },
  nova: {
    id: 'nova',
    displayName: 'Devon Mercer',
    lane: 2,
    team: CLUB_TEAMS.nova,
    jersey: {
      primary: '#f97316',
      secondary: '#ffffff',
      accent: '#fbbf24',
      number: '02',
    },
    archetype: 'steady-pacemaker',
    archetypeLabel: 'All-Rounder',
    bio: 'Disciplined championship technician with clean form from gun to tape and dependable speed across all three phases.',
    strengths: ['Balanced start-to-finish poise', 'Consistent burst delivery'],
    weaknesses: ['No extreme specialist spike', 'Pressed by specialists at peaks'],
    attributes: {
      reaction: 86,
      acceleration: 85,
      topSpeed: 85,
      stamina: 82,
      burst: 82,
    },
    modifiers: {
      startLaunchScale: 1,
      accelScale: 1,
      topSpeedScale: 1,
      staminaDrainScale: 1,
      burstPowerScale: 1,
    },
  },
  terra: {
    id: 'terra',
    displayName: 'Mateo Solis',
    lane: 3,
    team: CLUB_TEAMS.terra,
    jersey: {
      primary: '#10b981',
      secondary: '#ecfdf5',
      accent: '#6ee7b7',
      number: '03',
    },
    archetype: 'steady-pacemaker',
    archetypeLabel: 'Power Endurance',
    bio: 'Iron-lunged powerhouse built to sustain long drive strides with minimal fade when rivals hit fatigue.',
    strengths: ['Highest stamina efficiency', 'Holds stride cleanly under load'],
    weaknesses: ['Heavier block reaction', 'Slower initial pickup'],
    attributes: {
      reaction: 74,
      acceleration: 80,
      topSpeed: 86,
      stamina: 94,
      burst: 86,
    },
    modifiers: {
      startLaunchScale: 0.96,
      accelScale: 0.97,
      topSpeedScale: 1.01,
      staminaDrainScale: 0.9,
      burstPowerScale: 1.02,
    },
  },
  aether: {
    id: 'aether',
    displayName: 'Sora Takahashi',
    lane: 4,
    team: CLUB_TEAMS.aether,
    jersey: {
      primary: '#a855f7',
      secondary: '#faf5ff',
      accent: '#e879f9',
      number: '04',
    },
    archetype: 'late-closer',
    archetypeLabel: 'Late Closer',
    bio: 'Patient closer who settles smoothly into upright flight before erupting with top-gear velocity inside the final 25m.',
    strengths: ['Highest top-end speed', 'Explosive final-25m burst'],
    weaknesses: ['Gradual block exit', 'Needs patience in Phase 1'],
    attributes: {
      reaction: 75,
      acceleration: 77,
      topSpeed: 91,
      stamina: 83,
      burst: 94,
    },
    modifiers: {
      startLaunchScale: 0.965,
      accelScale: 0.94,
      topSpeedScale: 1.03,
      staminaDrainScale: 1.0,
      burstPowerScale: 1.08,
    },
  },
};

export const getAthleteProfile = (id: AthleteId): AthleteProfile =>
  ATHLETE_PROFILES[id];

export const getAthleteProfilesList = (): readonly AthleteProfile[] =>
  ATHLETE_IDS.map((id) => ATHLETE_PROFILES[id]);

const toAthleteIdentity = (
  profile: AthleteProfile,
  controller: 'human' | 'cpu'
): AthleteIdentity => ({
  id: controller === 'human' ? `player-${profile.id}` : `cpu-${profile.id}`,
  displayName: profile.displayName,
  team: profile.team,
  jersey: profile.jersey,
  controller,
  modifiers: profile.modifiers,
});

/** Builds the canonical 4-lane heat roster with `selectedPlayerId` human-controlled in its official lane. */
export const buildHeatRoster = (
  selectedPlayerId: AthleteId = DEFAULT_SELECTED_ATHLETE_ID
): {
  playerIdentity: AthleteIdentity;
  playerLane: number;
  playerProfile: AthleteProfile;
  cpuConfigs: readonly CpuAthleteConfig[];
} => {
  const playerProfile = ATHLETE_PROFILES[selectedPlayerId];
  const playerIdentity = toAthleteIdentity(playerProfile, 'human');
  const cpuConfigs: CpuAthleteConfig[] = ATHLETE_IDS.filter(
    (id) => id !== selectedPlayerId
  ).map((id) => {
    const profile = ATHLETE_PROFILES[id];
    return {
      identity: toAthleteIdentity(profile, 'cpu'),
      archetype: profile.archetype,
      archetypeLabel: profile.archetypeLabel,
      preferredLane: profile.lane,
    };
  });

  return {
    playerIdentity,
    playerLane: playerProfile.lane,
    playerProfile,
    cpuConfigs,
  };
};

// Compatibility exports reflecting the default NOVA player heat
const defaultHeat = buildHeatRoster(DEFAULT_SELECTED_ATHLETE_ID);
export const HUMAN_PLAYER_IDENTITY: AthleteIdentity = defaultHeat.playerIdentity;
export const CPU_ROSTER: readonly CpuAthleteConfig[] = defaultHeat.cpuConfigs;
export const HUMAN_DEFAULT_LANE = defaultHeat.playerLane;
