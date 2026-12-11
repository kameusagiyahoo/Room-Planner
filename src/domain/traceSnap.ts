import type {Floor,Point} from './model';
import type {WallCandidate} from './wallDetection';
import {distance,wallPoints} from './geometry';
import {snapPoint} from './snap';
import type {SnapStep} from './snap';

export type TraceSnapKind='vertex'|'wall'|'alignment'|'grid';
export type TraceSnapResult={
  point:Point;kind:TraceSnapKind;target?:Point;guideX?:number;guideY?:number;
};
export const TRACE_SNAP_PX=16;
const rounded=(n:number)=>Math.round(n*1000)/1000;
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
export function traceSnap(floor:Floor,raw:Point,grid:SnapStep,pixelsPerMeter:number,
  options:{enabled?:boolean;excludeVertexId?:string;candidates?:readonly WallCandidate[]}={}):TraceSnapResult{
  const fallback={point:snapPoint(raw,grid),kind:'grid' as const};
  if(options.enabled===false||!Number.isFinite(pixelsPerMeter)||pixelsPerMeter<=0)return fallback;
  // Limit magnetism at distant zoom levels and avoid excessive jumps.
  const radius=clamp(TRACE_SNAP_PX/pixelsPerMeter,.01,.35);
  let target:Point|undefined;
  let best=radius;
  for(const v of floor.vertices){
    if(v.id===options.excludeVertexId)continue;
    const d=distance(raw,v);
    if(d<=best){best=d;target=v;}
  }
  if(target)return {point:{x:target.x,y:target.y},kind:'vertex',target:{x:target.x,y:target.y},
    guideX:target.x,guideY:target.y};
  // Image-derived endpoints are hints, never automatically inserted into the wall graph.
  for(const candidate of options.candidates??[]){
    for(const endpoint of [candidate.start,candidate.end]){
      const d=distance(raw,endpoint);
      if(d<best){best=d;target=endpoint;}
    }
  }
  if(target)return {point:{x:rounded(target.x),y:rounded(target.y)},kind:'vertex',
    target,guideX:target.x,guideY:target.y};
  // Snap to existing wall segments, not their infinite extension.
  let projected:Point|undefined;
  best=radius;
  for(const wall of floor.walls){
    if(options.excludeVertexId&&(wall.a===options.excludeVertexId||wall.b===options.excludeVertexId))continue;
    const pair=wallPoints(floor,wall);if(!pair)continue;
    const [a,b]=pair,dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
    if(len2<1e-10)continue;
    const t=clamp(((raw.x-a.x)*dx+(raw.y-a.y)*dy)/len2,0,1);
    const p={x:a.x+t*dx,y:a.y+t*dy},d=distance(raw,p);
    if(d<=best){projected=p;best=d;}
  }
  if(projected)return {point:{x:rounded(projected.x),y:rounded(projected.y)},
    kind:'wall',target:projected};
  // Extend regular magnetic snapping to the candidate centerlines.
  for(const {start:a,end:b} of options.candidates??[]){
    const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
    if(len2<1e-10)continue;
    const t=clamp(((raw.x-a.x)*dx+(raw.y-a.y)*dy)/len2,0,1);
    const p={x:a.x+t*dx,y:a.y+t*dy},d=distance(raw,p);
    if(d<best){best=d;projected=p;}
  }
  if(projected)return {point:{x:rounded(projected.x),y:rounded(projected.y)},
    kind:'wall',target:projected};
  let x=raw.x,y=raw.y,xDist=radius,yDist=radius;
  let alignX=false,alignY=false;
  for(const vertex of floor.vertices){
    if(vertex.id===options.excludeVertexId)continue;
    const dx=Math.abs(raw.x-vertex.x),dy=Math.abs(raw.y-vertex.y);
    if(dx<xDist){xDist=dx;x=vertex.x;alignX=true;}
    if(dy<yDist){yDist=dy;y=vertex.y;alignY=true;}
  }
  if(!alignX&&!alignY)return fallback;
  const gridPoint=fallback.point;
  return {point:{x:alignX?x:gridPoint.x,y:alignY?y:gridPoint.y},
    kind:'alignment',guideX:alignX?x:undefined,guideY:alignY?y:undefined};
}
