// Every level in play order (prologue, then each world's levels with its mastery drill last;
// storms come from CHECKPOINTS), and lookups.
import { W0 } from './w0.ts';
import { W1_3 } from './w1-3.ts';
import { W4_5 } from './w4-5.ts';
import { W6_8 } from './w6-8.ts';
import { CHECKPOINTS, FINALS } from './checks.ts';
import type { Level } from './types.ts';

export const LEVELS: Level[] = [...W0, ...W1_3, ...W4_5, ...W6_8];
export const ALL: Level[] = [...LEVELS, ...FINALS];
export const byId = (id: string) => ALL.find((l) => l.id === id)!;
export const worldLevels = (w: number) => LEVELS.filter((l) => l.world === w);
export const checkpointOf = (w: number) => CHECKPOINTS.find((c) => c.world === w);
