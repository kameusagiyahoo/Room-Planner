import {describe,it,expect} from 'vitest';
import {emptyFloor,exampleProject} from '../src/domain/model';
import {insertRectangle} from '../src/domain/topology';
import {traceSnap,TRACE_SNAP_PX} from '../src/domain/traceSnap';
describe('mobile floorplan tracing magnets',()=>{
 it('prioritizes exact existing wall endpoints over grid',()=>{
  const f=emptyFloor();
  insertRectangle(f,{x:0.05,y:0.05},{x:3.45,y:2.55},'A',.05);
  const near=traceSnap(f,{x:3.39,y:2.60},.1,110);
  expect(near.kind).toBe('vertex');
  expect(near.point).toEqual({x:3.45,y:2.55});
  expect(near.guideX).toBe(3.45);
 });
 it('attracts to interior wall segments',()=>{
  const f=exampleProject().floors[0];
  const result=traceSnap(f,{x:5.08,y:2.23},.25,100);
  expect(result.kind).toBe('wall');
  expect(result.point).toEqual({x:5,y:2.23});
 });
 it('aligns to a distant vertex coordinate on one axis',()=>{
  const f=emptyFloor();insertRectangle(f,{x:0,y:0},{x:4,y:4},'A');
  const result=traceSnap(f,{x:4.09,y:6.41},.1,100);
  expect(result.kind).toBe('alignment');
  expect(result.point).toEqual({x:4,y:6.4});
  expect(result.guideX).toBe(4);
  expect(result.guideY).toBeUndefined();
 });
 it('can disable magnets and skip a moving vertex itself',()=>{
  const f=exampleProject().floors[0];
  const nearest=traceSnap(f,{x:.06,y:.04},.1,120,{enabled:false});
  expect(nearest).toEqual({point:{x:.1,y:0},kind:'grid'});
  const skip=traceSnap(f,{x:.06,y:.04},.1,120,{excludeVertexId:'v1'});
  expect(skip.kind).not.toBe('vertex');
  expect(skip.point.x).toBe(0);
 });
 it('can magnetically align to extracted image wall centerlines and endpoints',()=>{
  const f=emptyFloor(),hints=[{start:{x:2,y:3},end:{x:5,y:3}}];
  const end=traceSnap(f,{x:2.08,y:3.06},.25,100,{candidates:hints});
  expect(end.kind).toBe('vertex');
  expect(end.point).toEqual({x:2,y:3});
  const middle=traceSnap(f,{x:3.45,y:3.05},.25,100,{candidates:hints});
  expect(middle.kind).toBe('wall');
  expect(middle.point).toEqual({x:3.45,y:3});
  expect(traceSnap(f,{x:3.45,y:3.05},.25,100,{enabled:false,candidates:hints}).kind).toBe('grid');
 });
 it('does not jump across the map when zoomed out',()=>{
  const f=emptyFloor();insertRectangle(f,{x:0,y:0},{x:4,y:4},'A');
  expect(traceSnap(f,{x:1,y:1},.1,3).kind).toBe('grid');
  expect(TRACE_SNAP_PX).toBe(16);
 });
});
