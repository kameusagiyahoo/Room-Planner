import {describe,it,expect} from 'vitest';
import {isTapGesture,TAP_SLOP_PX} from '../src/domain/gesture';
describe('mobile touch tolerance',()=>{
 it('does not depend on the drawing magnification',()=>{
  expect(TAP_SLOP_PX).toBe(12);
  expect(isTapGesture({x:200,y:200},{x:208,y:206})).toBe(true);
  expect(isTapGesture({x:200,y:200},{x:220,y:200})).toBe(false);
 });
 it('rejects invalid coordinates instead of accidentally placing items',()=>{
  expect(isTapGesture({x:Infinity,y:3},{x:0,y:3})).toBe(false);
 });
});
