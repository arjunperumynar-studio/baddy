/**
 * What the Player and Match pages offer. A character is one entry here, so stats, prices or unlocks
 * can be added to it later and shown on the Player page.
 */
import type { PlayerLook, Venue } from '../render/style';

export interface Character {
  id: PlayerLook;
  name: string;
  /** A few words, over the portrait. */
  line: string;
  /** Who they are, under the portrait. */
  about: string;
  /** Shown as bars under the summary once characters have any: a label and 0 to 100. */
  stats?: [label: string, value: number][];
}

export const CHARACTERS: Character[] = [
  { id: 'cartoon', name: 'Cartoon', line: 'The Shuttl original', about: 'Big head, big grin and a peach kit. Picks a cheerful game and brings a cartoon opponent and crowd along.' },
  { id: 'tourpro', name: 'Tour pro', line: 'Calm under pressure', about: 'A season on the road and not a hair out of place. Reads the rally early, stays patient and waits for the short lift.' },
  { id: 'smasher', name: 'Smasher', line: 'Loves a high lift', about: 'Tall, broad and happiest at the back of the court. Give up a lift and the whole hall knows what is coming next.' },
  { id: 'operator', name: 'Operator', line: 'Says little, misses less', about: 'Gloves, knee pads and a plan. Takes the pace off, works the corners and lets the other side make the mistake.' },
  { id: 'sprinter', name: 'Sprinter', line: 'Already at the net', about: 'Ponytail flying, first off the mark. Turns lost causes into one more shot and never stops moving between them.' },
];

export const VENUE_NAMES: Record<Venue, string> = {
  hall: 'Hall', glasshouse: 'Glasshouse', lantern: 'Lanterns', rooftop: 'Rooftop', seaside: 'Seaside',
};

export const playerPicture = (id: PlayerLook) => `./img/player-${id}.webp`;
export const venuePicture = (id: Venue) => `./img/venue-${id}.webp`;
