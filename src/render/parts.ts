/** The parts of a player model the shop can change. 'own' is everything it leaves alone: skin, gloves, knee pads. */
export const PARTS = ['own', 'shirt', 'shorts', 'tight', 'sleeve', 'sock', 'band', 'shoe', 'lace', 'racket'] as const;
export type Part = typeof PARTS[number];
