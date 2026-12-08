import aetherGloveMaps from '../assets/models/pistol-kit/aether_shooting_glove_maps.png';
import aetherJacketMaps from '../assets/models/pistol-kit/aether_shooting_jacket_maps.png';
import aetherKit from '../assets/models/pistol-kit/aether_shooting_kit.glb';
import aetherTrousersMaps from '../assets/models/pistol-kit/aether_shooting_trousers_maps.png';
import apexGloveMaps from '../assets/models/pistol-kit/apex_shooting_glove_maps.png';
import apexJacketMaps from '../assets/models/pistol-kit/apex_shooting_jacket_maps.png';
import apexKit from '../assets/models/pistol-kit/apex_shooting_kit.glb';
import apexTrousersMaps from '../assets/models/pistol-kit/apex_shooting_trousers_maps.png';
import novaGloveMaps from '../assets/models/pistol-kit/nova_shooting_glove_maps.png';
import novaJacketMaps from '../assets/models/pistol-kit/nova_shooting_jacket_maps.png';
import novaKit from '../assets/models/pistol-kit/nova_shooting_kit.glb';
import novaTrousersMaps from '../assets/models/pistol-kit/nova_shooting_trousers_maps.png';
import solarGloveMaps from '../assets/models/pistol-kit/solar_shooting_glove_maps.png';
import solarJacketMaps from '../assets/models/pistol-kit/solar_shooting_jacket_maps.png';
import solarKit from '../assets/models/pistol-kit/solar_shooting_kit.glb';
import solarTrousersMaps from '../assets/models/pistol-kit/solar_shooting_trousers_maps.png';
import terraGloveMaps from '../assets/models/pistol-kit/terra_shooting_glove_maps.png';
import terraJacketMaps from '../assets/models/pistol-kit/terra_shooting_jacket_maps.png';
import terraKit from '../assets/models/pistol-kit/terra_shooting_kit.glb';
import terraTrousersMaps from '../assets/models/pistol-kit/terra_shooting_trousers_maps.png';
import voltGloveMaps from '../assets/models/pistol-kit/volt_shooting_glove_maps.png';
import voltJacketMaps from '../assets/models/pistol-kit/volt_shooting_jacket_maps.png';
import voltKit from '../assets/models/pistol-kit/volt_shooting_kit.glb';
import voltTrousersMaps from '../assets/models/pistol-kit/volt_shooting_trousers_maps.png';
import aetherAthlete from '../assets/models/aether_athlete.glb';
import apexAthlete from '../assets/models/apex_athlete.glb';
import novaAthlete from '../assets/models/nova_concept_a.glb';
import solarAthlete from '../assets/models/solar_athlete.glb';
import terraAthlete from '../assets/models/terra_athlete.glb';
import voltAthlete from '../assets/models/volt_athlete.glb';

/**
 * Shooting-kit uniforms for the six MPFB2 athletes.
 *
 * Garment maps are packed: R = detail/AO/seams/stitching (BASE-normalised),
 * G = accent mask, B = trim mask. Colour = mix(mix(main, accent, G), trim, B)
 * * R / KIT_MAP_BASE. Built by art-source/pistol-gfx/build_shooter_kit.py;
 * keep PALETTES there in sync with this file.
 */
export type ShooterId = 'nova' | 'volt' | 'terra' | 'aether' | 'apex' | 'solar';

export type GarmentPalette = { main: string; accent: string; trim: string };

export type ShooterUniform = {
  jacket: GarmentPalette;
  trousers: GarmentPalette;
  glove: GarmentPalette;
};

export type ShooterAssetUrls = {
  athlete: string;
  kit: string;
  jacketMaps: string;
  trousersMaps: string;
  gloveMaps: string;
};

export const KIT_MAP_BASE = 0.85;

export const SHOOTER_IDS: readonly ShooterId[] = [
  'nova',
  'volt',
  'terra',
  'aether',
  'apex',
  'solar',
];

/** The player shoots as NOVA (matches the 100m / Keirin default athlete). */
export const PLAYER_SHOOTER_ID: ShooterId = 'nova';

const u = (
  jacket: [string, string, string],
  trousers: [string, string, string],
  glove: [string, string, string]
): ShooterUniform => ({
  jacket: { main: jacket[0], accent: jacket[1], trim: jacket[2] },
  trousers: { main: trousers[0], accent: trousers[1], trim: trousers[2] },
  glove: { main: glove[0], accent: glove[1], trim: glove[2] },
});

export const SHOOTER_UNIFORMS: Readonly<Record<ShooterId, ShooterUniform>> = {
  nova: u(
    ['#f97316', '#1f2430', '#f8fafc'],
    ['#232833', '#f97316', '#151820'],
    ['#16181d', '#f97316', '#d4a72c']
  ),
  volt: u(
    ['#0891b2', '#0f172a', '#e2e8f0'],
    ['#1d2430', '#22d3ee', '#0f141c'],
    ['#111827', '#06b6d4', '#e2e8f0']
  ),
  terra: u(
    ['#059669', '#1c2421', '#f5f0dc'],
    ['#2a2f2b', '#d4a72c', '#171a18'],
    ['#1a1d1b', '#10b981', '#d4a72c']
  ),
  aether: u(
    ['#7e22ce', '#1e1b2e', '#f5f3ff'],
    ['#221f2e', '#c084fc', '#14121b'],
    ['#15131c', '#a855f7', '#f5f3ff']
  ),
  apex: u(
    ['#db2777', '#1f2937', '#fdf2f8'],
    ['#1f2430', '#f472b6', '#13161d'],
    ['#17181d', '#ec4899', '#fdf2f8']
  ),
  solar: u(
    ['#eab308', '#111827', '#1f2937'],
    ['#1c2029', '#eab308', '#11141b'],
    ['#14161b', '#eab308', '#1f2937']
  ),
};

export const SHOOTER_ASSETS: Readonly<Record<ShooterId, ShooterAssetUrls>> = {
  nova: {
    athlete: novaAthlete,
    kit: novaKit,
    jacketMaps: novaJacketMaps,
    trousersMaps: novaTrousersMaps,
    gloveMaps: novaGloveMaps,
  },
  volt: {
    athlete: voltAthlete,
    kit: voltKit,
    jacketMaps: voltJacketMaps,
    trousersMaps: voltTrousersMaps,
    gloveMaps: voltGloveMaps,
  },
  terra: {
    athlete: terraAthlete,
    kit: terraKit,
    jacketMaps: terraJacketMaps,
    trousersMaps: terraTrousersMaps,
    gloveMaps: terraGloveMaps,
  },
  aether: {
    athlete: aetherAthlete,
    kit: aetherKit,
    jacketMaps: aetherJacketMaps,
    trousersMaps: aetherTrousersMaps,
    gloveMaps: aetherGloveMaps,
  },
  apex: {
    athlete: apexAthlete,
    kit: apexKit,
    jacketMaps: apexJacketMaps,
    trousersMaps: apexTrousersMaps,
    gloveMaps: apexGloveMaps,
  },
  solar: {
    athlete: solarAthlete,
    kit: solarKit,
    jacketMaps: solarJacketMaps,
    trousersMaps: solarTrousersMaps,
    gloveMaps: solarGloveMaps,
  },
};
