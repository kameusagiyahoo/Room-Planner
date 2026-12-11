import {describe,it,expect} from 'vitest';
import {detectWallInk,candidateWorldLine} from '../src/domain/wallDetection';
import {createPlanReference,rotateReference} from '../src/domain/referenceImage';
function drawing(width=180,height=140){
 const rgba=new Uint8ClampedArray(width*height*4);rgba.fill(255);
 const mark=(x0:number,y0:number,x1:number,y1:number,grey=15)=>{
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const i=(y*width+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=grey;rgba[i+3]=255;
  }
 };
 return {width,height,rgba,mark};
}
const opts={threshold:130,contrast:100,minLengthMeters:1};
describe('bounded browser-local wall candidate detector',()=>{
 it('finds straight horizontal and vertical lines and merges stroke thickness',()=>{
  const d=drawing();d.mark(15,20,160,23);d.mark(28,30,31,125);
  const lines=detectWallInk(d.rgba,d.width,d.height,opts,9,7);
  expect(lines).toHaveLength(2);
  expect(lines.some(l=>l.axis==='horizontal'&&l.thickness===4)).toBe(true);
  expect(lines.some(l=>l.axis==='vertical'&&l.thickness===4)).toBe(true);
 });
 it('ignores tiny marks and thick filled shapes',()=>{
  const d=drawing();d.mark(5,6,11,8);d.mark(100,50,158,84);
  expect(detectWallInk(d.rgba,d.width,d.height,opts,9,7)).toHaveLength(0);
 });
 it('threshold and transparency change which marks are detected',()=>{
  const d=drawing();d.mark(10,45,170,47,120);
  expect(detectWallInk(d.rgba,d.width,d.height,{...opts,threshold:95},9,7)).toHaveLength(0);
  expect(detectWallInk(d.rgba,d.width,d.height,{...opts,threshold:150},9,7)).toHaveLength(1);
  for(let y=45;y<=47;y++)for(let x=10;x<=170;x++)d.rgba[(y*d.width+x)*4+3]=0;
  expect(detectWallInk(d.rgba,d.width,d.height,{...opts,threshold:150},9,7)).toHaveLength(0);
 });
 it('candidates follow image rotation and calibration dimensions',()=>{
  const d=drawing();d.mark(20,19,158,22);
  const line=detectWallInk(d.rgba,d.width,d.height,opts,9,7)[0];
  const image=createPlanReference('data:image/webp;base64,AA==',180,140,{minX:0,minY:0,maxX:10,maxY:10});
  const a=candidateWorldLine(line,image),b=candidateWorldLine(line,rotateReference(image,90));
  expect(a.start.y).toBeCloseTo(a.end.y);
  expect(b.start.x).toBeCloseTo(b.end.x);
 });
 it('limits candidate count for mobile rendering',()=>{
  const d=drawing(180,520);
  for(let y=1;y<520;y+=3)d.mark(1,y,177,y);
  expect(detectWallInk(d.rgba,d.width,d.height,{...opts,minLengthMeters:.6},9,26).length)
    .toBeLessThanOrEqual(160);
 });
 it('rejects inconsistent image buffers',()=>{
  expect(()=>detectWallInk(new Uint8ClampedArray(),180,140,opts,9,7)).toThrow('解析条件');
 });
});
