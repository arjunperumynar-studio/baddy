/**
 * What the Player and Match pages offer. A character is one entry here, so stats, prices or unlocks
 * can be added to it later and shown on the Player page.
 */
import type { PlayerLook, Venue } from '../render/style';

export interface Character { id: PlayerLook; name: string; line: string }

export const CHARACTERS: Character[] = [
  { id: 'cartoon', name: 'Cartoon', line: 'The original, with a cartoon crowd to match.' },
  { id: 'tourpro', name: 'Tour pro', line: 'Peach kit, sharp bob, always on the tour.' },
  { id: 'smasher', name: 'Smasher', line: 'Lavender kit and arm sleeves, built for power.' },
  { id: 'operator', name: 'Operator', line: 'Black and mint, gloves on, knee pads ready.' },
  { id: 'sprinter', name: 'Sprinter', line: 'Butter yellow and teal, first to every shuttle.' },
];

export const VENUE_NAMES: Record<Venue, string> = {
  hall: 'Hall', glasshouse: 'Glasshouse', lantern: 'Lanterns', rooftop: 'Rooftop', seaside: 'Seaside',
};

export const playerPicture = (id: PlayerLook) => `./img/player-${id}.webp`;
export const venuePicture = (id: Venue) => `./img/venue-${id}.webp`;
