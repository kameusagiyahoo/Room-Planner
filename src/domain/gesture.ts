import type {Point} from './model';
/** Screen-space threshold: independent of map zoom and physical room dimensions. */
export const TAP_SLOP_PX=12;
export function isTapGesture(start:Point,end:Point,slop=TAP_SLOP_PX):boolean{
  if(![start.x,start.y,end.x,end.y].every(Number.isFinite))return false;
  return Math.hypot(end.x-start.x,end.y-start.y)<=slop;
}
