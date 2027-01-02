// The people of the story. All made up; the two staff names are the ones the owner asked for, with faces of our own.
import type { NpcSpawnOptions } from '../npc/types';

type Part = Pick<NpcSpawnOptions, 'name' | 'sex' | 'role' | 'look'>;

export const TARA: Part = { name: 'Tara', sex: 'f', role: 'friend', look: { shirt: 0xc9406a, sleeve: 0xc9406a, pants: 0x2b3a55, shin: 0x2b3a55, hair: 0x1a1210, hairStyle: 6, top: 'kurta', pack: -1 } };
/** prom night */
export const TARA_PROM: Part = { ...TARA, look: { ...TARA.look, shirt: 0x7a1f3d, sleeve: 0x7a1f3d, pants: 0x7a1f3d, shin: 0x7a1f3d, hairStyle: 2 } };
export const KUNAL: Part = { name: 'Kunal', sex: 'm', role: 'wingie', look: { shirt: 0x2f6fb7, sleeve: 0x2f6fb7, hairStyle: 1, pack: -1 } };
export const NEEL: Part = { name: 'Neel', sex: 'm', role: 'wingie', look: { shirt: 0xe9b928, sleeve: 0xe9b928, hairStyle: 5, pack: -1 } };
export const PARTH: Part = { name: 'Parth', sex: 'm', role: 'wingie', look: { shirt: 0x3f8c5a, sleeve: 0x3f8c5a, hairStyle: 0, glasses: 0x222222, pack: -1 } };
export const RUDRA: Part = { name: 'Rudra', sex: 'm', role: 'student', look: { shirt: 0x14161c, sleeve: 0x14161c, arm: 0x14161c, pants: 0x14161c, shin: 0x14161c, top: 'jacket', feet: 'shoes', foot: 0x111111, hairStyle: 4, pack: -1 } };
export const ZOYA: Part = { name: 'Zoya', sex: 'f', role: 'student', look: { shirt: 0x1f6a4f, sleeve: 0x1f6a4f, hairStyle: 3, pack: -1 } };
export const TA: Part = { name: 'TA bhaiya', sex: 'm', role: 'staff', look: { shirt: 0xd8d2c0, sleeve: 0xd8d2c0, top: 'shirt', tuck: true, pants: 0x3a3f4a, shin: 0x3a3f4a, feet: 'shoes', foot: 0x1c1c1c, pack: -1 } };
export const TRIPATHI: Part = { name: 'Tripathi sir', sex: 'm', role: 'staff', look: { shirt: 0x8fa3b8, sleeve: 0x8fa3b8, top: 'shirt', tuck: true, pants: 0x2a2d33, shin: 0x2a2d33, feet: 'slides', hair: 0x2a2a2a, hairStyle: 4, beard: 'tache', pack: -1, build: 1.12 } };
export const MAAM: Part = { name: "Anupama ma'am", sex: 'f', role: 'prof', look: { shirt: 0x6b3a5c, sleeve: 0x6b3a5c, arm: 0x6b3a5c, top: 'kurta', pants: 0xd9cdb4, shin: 0xd9cdb4, feet: 'shoes', foot: 0x5a3a2a, hair: 0x6e6a66, hairStyle: 3, glasses: 0x3a2a20, pack: -1, scale: 0.95 } };
export const SIR: Part = { name: 'Tut sir', sex: 'm', role: 'prof', look: { pack: -1 } };
