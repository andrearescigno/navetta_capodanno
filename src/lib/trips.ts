import { CAPACITY } from '../config';

export type TripState = 'full' | 'open' | 'partial' | 'locked';
export type TripView = { n: number; taken: number; free: number; state: TripState };

/** counts[i] = people in trip i+1. */
export function tripStates(counts: number[]): TripView[] {
  const firstOpen = counts.findIndex((c) => c < CAPACITY);
  return counts.map((taken, i) => {
    let state: TripState;
    if (taken >= CAPACITY) state = 'full';
    else if (i === firstOpen) state = 'open';
    else if (taken > 0) state = 'partial';
    else state = 'locked';
    return { n: i + 1, taken, free: Math.max(0, CAPACITY - taken), state };
  });
}
