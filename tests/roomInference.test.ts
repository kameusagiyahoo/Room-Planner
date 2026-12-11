import {describe,it,expect} from 'vitest';
import {emptyFloor} from '../src/domain/model';
import {insertRectangle} from '../src/domain/topology';
import {validateFloor} from '../src/domain/validation';
import {inferRoomSuggestions,checkRoomSuggestion,applyRoomSuggestions} from '../src/domain/roomInference';
import type {WallCandidate} from '../src/domain/wallDetection';
const h=(y:number,x0:number,x1:number):WallCandidate=>({start:{x:x0,y},end:{x:x1,y}});
const v=(x:number,y0:number,y1:number):WallCandidate=>({start:{x,y:y0},end:{x,y:y1}});
describe('review before geometry conversion',()=>{
 it('recognizes a closed rectangle and checks its editability',()=>{
  const rooms=inferRoomSuggestions([h(1,1,5),h(4,1,5),v(1,1,4),v(5,1,4)]);
  expect(rooms).toHaveLength(1);
  expect(rooms[0]).toMatchObject({left:1,right:5,top:1,bottom:4,area:12});
  expect(checkRoomSuggestion(emptyFloor(),rooms[0])).toBeNull();
 });
 it('never invents a room from incomplete walls',()=>{
  expect(inferRoomSuggestions([h(1,1,5),h(4,1,5),v(1,1,4)])).toEqual([]);
  expect(inferRoomSuggestions([h(1,1,5),h(4,1,5),v(1,1,4),v(5,1,2.3)])).toEqual([]);
 });
 it('recovers three-room T-junctions without overlapping outer bounds',()=>{
  const lines=[h(0,0,8),h(6,0,8),v(0,0,6),v(4,0,6),v(8,0,6),h(3,4,8)];
  const rooms=inferRoomSuggestions(lines);
  expect(rooms).toHaveLength(3);
  expect(rooms.map(x=>x.area).sort((a,b)=>a-b)).toEqual([12,12,24]);
 });
 it('finds exactly four grid cells',()=>{
  const lines=[h(0,0,8),h(3,0,8),h(6,0,8),v(0,0,6),v(4,0,6),v(8,0,6)];
  const rooms=inferRoomSuggestions(lines);
  expect(rooms).toHaveLength(4);
  expect(rooms.every(x=>x.area===12)).toBe(true);
 });
 it('does not alter original on failed batch, including overlap',()=>{
  const floor=emptyFloor();insertRectangle(floor,{x:1,y:1},{x:5,y:4},'existing');
  const proposed=inferRoomSuggestions([h(1,1,5),h(4,1,5),v(1,1,4),v(5,1,4)]);
  expect(checkRoomSuggestion(floor,proposed[0])).toContain('重複');
  const before=JSON.stringify(floor);
  expect(()=>applyRoomSuggestions(floor,proposed)).toThrow('重複');
  expect(JSON.stringify(floor)).toBe(before);
 });
 it('commits selected T-junction rooms using shared-wall topology',()=>{
  const floor=emptyFloor(),rooms=inferRoomSuggestions(
    [h(0,0,8),h(6,0,8),v(0,0,6),v(4,0,6),v(8,0,6),h(3,4,8)]);
  const result=applyRoomSuggestions(floor,rooms);
  expect(result.rooms).toHaveLength(3);
  expect(floor.rooms).toHaveLength(0);
  expect(validateFloor(result).filter(x=>x.severity==='error')).toEqual([]);
 });
 it('tolerates minor changes in measured line endpoints',()=>{
  const rooms=inferRoomSuggestions([h(1.02,1.02,5.03),h(3.98,.98,5.03),
   v(1.01,.99,4.02),v(4.98,1.01,4.02)]);
  expect(rooms).toHaveLength(1);
 });
});
