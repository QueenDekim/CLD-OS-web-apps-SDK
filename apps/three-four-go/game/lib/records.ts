/** Best times per track: fastest lap, and fastest race for each number of laps. */
export type TrackRecords = { bestLap: number | null; bestRace: Record<number, number> };

export type Records = Record<string, TrackRecords>;

const EMPTY: TrackRecords = { bestLap: null, bestRace: {} };

export function trackRecords(records: Records, track: string): TrackRecords {
  return { ...EMPTY, ...records[track] };
}

/**
 * Saves a finished race if it beat anything; returns which records are new
 * (compared with what was saved before).
 */
export function recordRace(records: Records, track: string, laps: number, time: number, bestLap: number | null) {
  const before = trackRecords(records, track);
  const newLap = bestLap !== null && (before.bestLap === null || bestLap < before.bestLap);
  const previousRace = before.bestRace[laps];
  const newRace = previousRace === undefined || time < previousRace;
  const updated = newLap || newRace ? {
    ...records,
    [track]: {
      bestLap: newLap ? bestLap : before.bestLap,
      bestRace: newRace ? { ...before.bestRace, [laps]: time } : before.bestRace,
    },
  } : records;
  return { newLap, newRace, records: updated };
}
