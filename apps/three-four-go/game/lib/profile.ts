export { cleanName, NAME_MAX } from "../net/protocol";

/** You, as other drivers (and the results) see you. */
export type Profile = { name: string };

/** "Player" and a random four-digit number, e.g. "Player 4821". */
export function newProfile(): Profile {
  return { name: `Player ${1000 + Math.floor(Math.random() * 9000)}` };
}
