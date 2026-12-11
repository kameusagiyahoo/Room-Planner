import {describe,it,expect} from 'vitest';
import {emptyProject,emptyFloor} from '../src/domain/model';
import {createPlanReference,calibrateReference,referenceContains,resizeReferenceWidth,
  validateReferenceImage,rotateReference,referenceCorners,rotatedReferenceBounds,
  rotatePlanPoint,referenceCenter} from '../src/domain/referenceImage';
import {validateProject} from '../src/domain/validation';
import schema from '../schemas/project.schema.json';
const data='data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
function sample(){
 return createPlanReference(data,1000,500,{minX:0,minY:0,maxX:10,maxY:8});
}
describe('reference image and two-point calibration',()=>{
 it('fits an uploaded image to initial world area and maintains aspect ratio',()=>{
  const image=sample();
  expect(image.width/image.height).toBeCloseTo(2,2);
  expect(image.opacity).toBe(.6);
  expect(validateReferenceImage(image)).toBeNull();
 });
 it('calibrates real-world distance while preserving first landmark in image',()=>{
  const image=sample();
  const first={x:image.x+1,y:image.y+1},second={x:first.x+2,y:first.y};
  const result=calibrateReference(image,first,second,3);
  expect(result.width/image.width).toBeCloseTo(1.5,3);
  const firstRatio=(first.x-image.x)/image.width;
  expect((first.x-result.x)/result.width).toBeCloseTo(firstRatio,3);
  const secondLocation=result.x+(second.x-image.x)*result.width/image.width;
  expect(secondLocation-first.x).toBeCloseTo(3,2);
 });
 it('rejects invalid calibrations without changing the original object',()=>{
  const image=sample(),before=JSON.stringify(image);
  expect(()=>calibrateReference(image,{x:image.x,y:image.y},{x:image.x,y:image.y},2)).toThrow('2点');
  expect(()=>calibrateReference(image,{x:0,y:0},{x:1,y:1},-1)).toThrow('距離');
  expect(JSON.stringify(image)).toBe(before);
 });
 it('allows manual width changes but locks aspect ratio',()=>{
  const image=sample(),modified=resizeReferenceWidth(image,6);
  expect(modified.height).toBeCloseTo(3);
  expect(referenceContains(modified,{x:modified.x+1,y:modified.y+1})).toBe(true);
 });
 it('saves per-floor reference image in portable project JSON without breaking old projects',()=>{
  const p=emptyProject(),upper=emptyFloor('2階');
  p.floors.push(upper);
  p.floors[0].referenceImage=sample();
  const restored=JSON.parse(JSON.stringify(p));
  expect(restored.floors[0].referenceImage.dataUrl).toBe(data);
  expect(restored.floors[1].referenceImage).toBeUndefined();
  expect(validateProject(restored).filter(i=>i.severity==='error')).toEqual([]);
  expect((schema.$defs.floor.properties as Record<string,unknown>).referenceImage).toBeDefined();
  expect(schema.$defs.floor.required).not.toContain('referenceImage');
 });
 it('supports old JSON without rotation and rotates the picture around its center',()=>{
  const original=sample();
  const legacy={...original};
  delete legacy.rotation;
  expect(validateReferenceImage(legacy)).toBeNull();
  expect(referenceContains(legacy,{x:legacy.x+.1,y:legacy.y+.1})).toBe(true);
  const rotated=rotateReference(legacy,90);
  const center=referenceCenter(rotated);
  const unrotatedCorner={x:rotated.x,y:rotated.y};
  const expected=rotatePlanPoint(unrotatedCorner,center,90);
  const corner=referenceCorners(rotated)[0];
  expect(corner.x).toBeCloseTo(expected.x);
  expect(corner.y).toBeCloseTo(expected.y);
  const bounds=rotatedReferenceBounds(rotated);
  expect(bounds.maxX-bounds.minX).toBeCloseTo(rotated.height);
  expect(bounds.maxY-bounds.minY).toBeCloseTo(rotated.width);
  expect(referenceContains(rotated,center)).toBe(true);
  const skewed=rotateReference(legacy,35);
  const skewedBounds=rotatedReferenceBounds(skewed);
  expect(referenceContains(skewed,{x:skewedBounds.minX,y:skewedBounds.minY})).toBe(false);
 });
 it('keeps a rotated landmark fixed after scale calibration',()=>{
  const rotated=rotateReference(sample(),26);
  const from=rotatePlanPoint({x:rotated.x+.5,y:rotated.y+.5},referenceCenter(rotated),26);
  const to=rotatePlanPoint({x:rotated.x+2.5,y:rotated.y+.5},referenceCenter(rotated),26);
  const calibrated=calibrateReference(rotated,from,to,3);
  const scaledLandmark={x:calibrated.x+.5*1.5,y:calibrated.y+.5*1.5};
  const mapped=rotatePlanPoint(scaledLandmark,referenceCenter(calibrated),26);
  expect(mapped.x).toBeCloseTo(from.x,3);
  expect(mapped.y).toBeCloseTo(from.y,3);
  expect(calibrated.rotation).toBe(26);
 });
 it('rejects malformed and external image URLs',()=>{
  const image=sample();
  expect(validateReferenceImage({...image,dataUrl:'https://example.com/img.png'})).toContain('画像形式');
  expect(validateReferenceImage({...image,height:1})).toContain('縦横比');
 });
});
