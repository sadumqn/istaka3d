import { loadRules, think } from './ai';
import type { ModeId, Options } from '../rules/rules';
import type { BallState } from '../physics/sim';
self.onmessage = (e: MessageEvent<{ id: number; mode: ModeId; opt: Options; rules: Record<string, unknown>; st: BallState; level: number; seed: number }>) => {
  const { id, mode, opt, rules, st, level, seed } = e.data;
  try { (self as unknown as Worker).postMessage({ id, d: think(loadRules(mode, opt, rules), st, level, seed) }); }
  catch (x) { (self as unknown as Worker).postMessage({ id, err: String(x) }); }
};
