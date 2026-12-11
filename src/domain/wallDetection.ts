import type {PlanReference,Point} from './model';
import {referenceCenter,rotatePlanPoint} from './referenceImage';

export type WallInkLine={axis:'horizontal'|'vertical';start:number;end:number;cross:number;thickness:number};
export type WallCandidate={start:Point;end:Point};
export type DetectionOptions={threshold:number;contrast:number;minLengthMeters:number};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const round=(n:number)=>Math.round(n*10000)/10000;

/** Pure, bounded straight-line extraction from a raster. No project modifications. */
export function detectWallInk(rgba:Uint8ClampedArray,width:number,height:number,
  opts:DetectionOptions,worldWidth:number,worldHeight:number):WallInkLine[]{
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<8||height<8||
    width*height>1_500_000||rgba.length!==width*height*4||
    ![opts.threshold,opts.contrast,opts.minLengthMeters,worldWidth,worldHeight].every(Number.isFinite)||
    worldWidth<=0||worldHeight<=0||opts.minLengthMeters<=0)
    throw Error('画像の解析条件が正しくありません');
  const ink=new Uint8Array(width*height);
  const contrast=clamp(opts.contrast,60,240)/100,threshold=clamp(opts.threshold,50,225);
  for(let i=0;i<ink.length;i++){
    const p=i*4,alpha=rgba[p+3]/255;
    const grey=(rgba[p]*.299+rgba[p+1]*.587+rgba[p+2]*.114)*alpha+255*(1-alpha);
    ink[i]=(grey-128)*contrast+128<threshold?1:0;
  }
  type Group={start:number;end:number;first:number;last:number;rows:number;sumStart:number;sumEnd:number};
  const results:WallInkLine[]=[];
  for(const axis of ['horizontal','vertical'] as const){
    const horizontal=axis==='horizontal',along=horizontal?width:height,across=horizontal?height:width;
    const minimum=Math.max(18,Math.ceil(opts.minLengthMeters*along/(horizontal?worldWidth:worldHeight)));
    if(minimum>along)continue;
    let active:Group[]=[];
    const finished:Group[]=[];
    for(let y=0;y<across;y++){
      const runs:{start:number;end:number}[]=[];
      let start=-1;
      for(let x=0;x<=along;x++){
        const dark=x<along&&ink[horizontal?y*width+x:x*width+y]===1;
        if(dark&&start<0)start=x;
        if(!dark&&start>=0){
          if(x-start>=minimum)runs.push({start,end:x-1});
          start=-1;
        }
      }
      const next:Group[]=[];
      for(const run of runs){
        let best=-1,score=Infinity;
        for(let i=0;i<active.length;i++){
          const g=active[i];
          const overlap=Math.max(0,Math.min(run.end,g.end)-Math.max(run.start,g.start)+1);
          const longest=Math.max(run.end-run.start+1,g.end-g.start+1);
          const difference=Math.abs(run.start-g.start)+Math.abs(run.end-g.end);
          if(g.last===y-1&&overlap/longest>=.82&&difference<score){best=i;score=difference;}
        }
        if(best>=0){
          const g=active.splice(best,1)[0];
          g.end=Math.max(run.end,g.end);g.start=Math.min(run.start,g.start);
          g.sumStart+=run.start;g.sumEnd+=run.end;g.rows++;g.last=y;
          next.push(g);
        }else next.push({start:run.start,end:run.end,first:y,last:y,rows:1,
          sumStart:run.start,sumEnd:run.end});
      }
      finished.push(...active);
      active=next;
    }
    finished.push(...active);
    for(const g of finished){
      if(g.rows>20)continue; // Reject filled rectangles/headlines
      const start=g.sumStart/g.rows,end=g.sumEnd/g.rows;
      if(end-start<minimum-1)continue;
      results.push({axis,start:round(start/(along-1)),end:round(end/(along-1)),
        cross:round(((g.first+g.last)/2)/(across-1)),thickness:g.rows});
    }
  }
  results.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
  return results.slice(0,160);
}
export function candidateWorldLine(line:WallInkLine,image:PlanReference):WallCandidate{
  const center=referenceCenter(image);
  const point=(along:number,cross:number):Point=>
    line.axis==='horizontal'?{x:image.x+image.width*along,y:image.y+image.height*cross}:
      {x:image.x+image.width*cross,y:image.y+image.height*along};
  return {start:rotatePlanPoint(point(line.start,line.cross),center,image.rotation??0),
    end:rotatePlanPoint(point(line.end,line.cross),center,image.rotation??0)};
}
export function candidateWorldLines(lines:readonly WallInkLine[],image:PlanReference):WallCandidate[]{
  return lines.map(line=>candidateWorldLine(line,image));
}
/** Everything runs locally in the browser. No remote OCR or image upload. */
export async function analyzeReferenceImage(image:PlanReference,threshold:number,minLengthMeters:number){
  const source=new Image();
  await new Promise<void>((resolve,reject)=>{
    source.onload=()=>resolve();source.onerror=()=>reject(Error('画像を読み込めません'));
    source.src=image.dataUrl;
  });
  const scale=Math.min(1,960/Math.max(source.naturalWidth,source.naturalHeight));
  const width=Math.max(1,Math.round(source.naturalWidth*scale));
  const height=Math.max(1,Math.round(source.naturalHeight*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('画像解析用Canvasを利用できません');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
  ctx.drawImage(source,0,0,width,height);
  return detectWallInk(ctx.getImageData(0,0,width,height).data,width,height,{
    threshold,contrast:image.contrast??100,minLengthMeters
  },image.width,image.height);
}
