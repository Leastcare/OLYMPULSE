import type { AthleteIdentity, TeamInfo } from '../../shared/olympulse';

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

export const CLUB_TEAMS: Record<'nova' | 'volt' | 'terra' | 'aether', TeamInfo> = {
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

export const HUMAN_PLAYER_IDENTITY: AthleteIdentity = {
  id: 'player-1',
  displayName: 'You',
  team: CLUB_TEAMS.nova,
  jersey: {
    primary: '#f97316',
    secondary: '#ffffff',
    accent: '#fbbf24',
    number: '02',
  },
  controller: 'human',
};

export const CPU_ROSTER: readonly CpuAthleteConfig[] = [
  {
    identity: {
      id: 'cpu-volt',
      displayName: 'Kira Vance',
      team: CLUB_TEAMS.volt,
      jersey: {
        primary: '#06b6d4',
        secondary: '#0f172a',
        accent: '#67e8f9',
        number: '01',
      },
      controller: 'cpu',
    },
    archetype: 'fast-starter',
    archetypeLabel: 'Fast Starter',
    preferredLane: 1,
  },
  {
    identity: {
      id: 'cpu-terra',
      displayName: 'Mateo Solis',
      team: CLUB_TEAMS.terra,
      jersey: {
        primary: '#10b981',
        secondary: '#ecfdf5',
        accent: '#6ee7b7',
        number: '03',
      },
      controller: 'cpu',
    },
    archetype: 'steady-pacemaker',
    archetypeLabel: 'Steady Pacemaker',
    preferredLane: 3,
  },
  {
    identity: {
      id: 'cpu-aether',
      displayName: 'Sora Takahashi',
      team: CLUB_TEAMS.aether,
      jersey: {
        primary: '#a855f7',
        secondary: '#faf5ff',
        accent: '#e879f9',
        number: '04',
      },
      controller: 'cpu',
    },
    archetype: 'late-closer',
    archetypeLabel: 'Late Closer',
    preferredLane: 4,
  },
];

export const HUMAN_DEFAULT_LANE = 2;
