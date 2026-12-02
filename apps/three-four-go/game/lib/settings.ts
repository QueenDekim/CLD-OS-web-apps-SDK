import { TRACKS } from "../data/tracks";
import { VEHICLES } from "../data/vehicles";
import { CPU_DRIVERS } from "../data/personalities";

/** What the New Race dialog picks. */
export type RaceSettings = {
  track: string;
  /** Your car (vehicle name). */
  car: string;
  laps: number;
  cpus: number;
};

export { LAP_CHOICES } from "../net/protocol";
export const MAX_CPUS = CPU_DRIVERS.length;

export const DEFAULT_SETTINGS: RaceSettings = {
  track: TRACKS[0].id,
  car: VEHICLES[0].name,
  laps: 3,
  cpus: MAX_CPUS,
};
