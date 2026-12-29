/**
 * What the Character and Format pages offer. A character is one entry here, so prices or unlocks can be
 * added to it later and shown on the Character page.
 */
import { castFor, type AthleteId, type Venue } from '../render/style';
import { BASE_STATS, defaultProfile, type PlayerStats, type Profile } from '../sim/profile';

export interface Character {
  id: AthleteId;
  name: string;
  /** Who they are. */
  about: string;
  /** What the match plays them with. Power, speed and stamina add up to 3, so nobody is simply better. */
  stats: PlayerStats;
  /** The Character page's backdrop. */
  tint: string;
}

export const CHARACTERS: Character[] = [
  { id: 'tourpro', name: 'Tour pro', about: 'A season on the road and not a hair out of place. Reads the rally early, stays patient and waits for the short lift.',
    stats: { ...BASE_STATS, power: 0.98, speed: 1.02, stamina: 1 }, tint: '#ffd8cd' },
  { id: 'smasher', name: 'Smasher', about: 'Tall, broad and happiest at the back of the court. Give up a lift and the whole hall knows what is coming next.',
    stats: { ...BASE_STATS, power: 1.2, speed: 0.88, stamina: 0.92 }, tint: '#e0d6fb' },
  { id: 'operator', name: 'Operator', about: 'Gloves, knee pads and a plan. Heavy hands, never in a hurry, and happy to wait for the other side to make the mistake.',
    stats: { ...BASE_STATS, power: 1.08, speed: 0.9, stamina: 1.02 }, tint: '#d3ede1' },
  { id: 'sprinter', name: 'Sprinter', about: 'Ponytail flying, first off the mark. Turns lost causes into one more shot and never stops moving between them.',
    stats: { ...BASE_STATS, power: 0.86, speed: 1.18, stamina: 0.96 }, tint: '#ffebb8' },
  { id: 'wall', name: 'Wall', about: 'Thirty years of club nights and still the last one off court. Nothing flashy: everything you hit simply comes back.',
    stats: { ...BASE_STATS, power: 0.88, speed: 0.92, stamina: 1.2 }, tint: '#d2e6f8' },
  { id: 'ace', name: 'Ace', about: 'All attack from the first shuttle. Quick, loud and brilliant, as long as the rally ends soon.',
    stats: { ...BASE_STATS, power: 1.12, speed: 1.1, stamina: 0.78 }, tint: '#e3f0cf' },
];

export const character = (id: AthleteId) => CHARACTERS.find((c) => c.id === id)!;

/** Stats as the bars show them: 0 to 100, with an even player halfway. */
export const STAT_BARS: [keyof PlayerStats, string][] = [['power', 'Power'], ['speed', 'Speed'], ['stamina', 'Stamina']];
export const statBar = (v: number) => Math.round(Math.max(0, Math.min(100, 50 + (v - 1) * 210)));

/** Everyone in the match, in the order the game seats them, playing with their own stats. You also bring your gear. */
export function lineup(you: AthleteId, doubles: boolean, gear: Profile['gear'] = {}): Profile[] {
  const crew = castFor(you);
  return (doubles ? crew : [crew[0], crew[2]]).map((id, i) => {
    const c = character(id);
    return { ...defaultProfile(c.name), stats: { ...c.stats }, ...(i === 0 && { gear }) };
  });
}

export const VENUE_NAMES: Record<Venue, string> = {
  hall: 'Hall', glasshouse: 'Glasshouse', lantern: 'Lanterns', rooftop: 'Rooftop', seaside: 'Seaside',
};

export const playerPicture = (id: AthleteId) => `./img/player-${id}.webp`;
export const venuePicture = (id: Venue) => `./img/venue-${id}.webp`;
