// The nine missions of "Sem 5", in order.
import { ACT1 } from './act1';
import { ACT2 } from './act2';
import { ACT3 } from './act3';
import type { MissionDef } from './engine';

export const MISSIONS: MissionDef[] = [...ACT1, ...ACT2, ...ACT3];

/** the grade card under the last "Mission passed" (trusted HTML) */
export const SEM_END = `<div class="ms-grades"><b>SEM 5 · GRADE CARD</b>
<span>Digital Design</span><i>C</i>
<span>Electives</span><i>B, A−, B</i>
<span>SGPA</span><i>7.20</i>
<span>CGPA</span><i>6.45 → 6.60</i>
<em>Cheating got you 31. Your own work got you the average. The second one is what you will remember.</em></div>`;
