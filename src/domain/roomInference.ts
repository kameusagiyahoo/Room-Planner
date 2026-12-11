import type {Floor} from './model';
import type {WallCandidate} from './wallDetection';
import {insertRectangle} from './topology';
import {validateFloor} from './validation';
export type RoomSuggestion={id:string;left:number;right:number;top:number;bottom:number;area:number};
type Segment={at:number;start:number;end:number};
const TOL=.12,MIN=.6;
const round=(x:number)=>Math.round(x*1000)/1000;
const clusters=(values:number[])=>{
 const sorted=[...values].sort((a,b)=>a-b),result:number[]=[];
 for(const v of sorted){
   const last=result.length-1;
   if(last<0||v-result[last]>TOL)result.push(v);
   else result[last]=(result[last]+v)/2;
 }
 return result.map(round);
};
const covers=(segments:Segment[],at:number,from:number,to:number)=>
 segments.some(s=>Math.abs(s.at-at)<=TOL&&s.start<=from+TOL&&s.end>=to-TOL);
const overlaps=(a:RoomSuggestion,b:RoomSuggestion)=>
 Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*
 Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))>.03;
/** Suggest only axis-aligned, fully bounded rectangles from image-derived guide lines.
 * Suggestions are not committed until explicitly selected and confirmed.
 */
export function inferRoomSuggestions(lines:readonly WallCandidate[]):RoomSuggestion[]{
 const horizontal:Segment[]=[],vertical:Segment[]=[];
 for(const {start:a,end:b} of lines){
  if(![a.x,a.y,b.x,b.y].every(Number.isFinite))continue;
  const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
  if(dy<=.065&&dx>=MIN)horizontal.push({at:(a.y+b.y)/2,start:Math.min(a.x,b.x),end:Math.max(a.x,b.x)});
  else if(dx<=.065&&dy>=MIN)vertical.push({at:(a.x+b.x)/2,start:Math.min(a.y,b.y),end:Math.max(a.y,b.y)});
 }
 const xs=clusters(vertical.map(v=>v.at)),ys=clusters(horizontal.map(v=>v.at));
 if(xs.length>18||ys.length>18)return [];
 const found:RoomSuggestion[]=[];
 for(let i=0;i<xs.length;i++)for(let j=i+1;j<xs.length;j++){
  const left=xs[i],right=xs[j];if(right-left<MIN)continue;
  for(let k=0;k<ys.length;k++)for(let l=k+1;l<ys.length;l++){
   const top=ys[k],bottom=ys[l];if(bottom-top<MIN)continue;
   if(!covers(horizontal,top,left,right)||!covers(horizontal,bottom,left,right)||
      !covers(vertical,left,top,bottom)||!covers(vertical,right,top,bottom))continue;
   found.push({id:[left,top,right,bottom].map(v=>v.toFixed(3)).join(':'),
     left,right,top,bottom,area:round((right-left)*(bottom-top))});
  }
 }
 found.sort((a,b)=>a.area-b.area||a.top-b.top||a.left-b.left);
 const selected:RoomSuggestion[]=[];
 for(const candidate of found){
  if(selected.every(other=>!overlaps(candidate,other)))selected.push(candidate);
  if(selected.length>=24)break;
 }
 return selected.sort((a,b)=>a.top-b.top||a.left-b.left);
}
/** Uses the exact existing topology and validator to mark unimportable candidates. */
export function checkRoomSuggestion(floor:Floor,suggestion:RoomSuggestion):string|null{
 try{
  const next:Floor=JSON.parse(JSON.stringify(floor));
  insertRectangle(next,{x:suggestion.left,y:suggestion.top},
    {x:suggestion.right,y:suggestion.bottom},'候補',.001);
  return validateFloor(next).find(issue=>issue.severity==='error')?.message??null;
 }catch(e){return e instanceof Error?e.message:String(e);}
}
/** Atomic: caller replaces the entire floor only after every room validates. */
export function applyRoomSuggestions(floor:Floor,selected:readonly RoomSuggestion[]):Floor{
 if(selected.length<1||selected.length>24)throw Error('採用する候補を1〜24件選択してください');
 const next:Floor=JSON.parse(JSON.stringify(floor));
 for(const item of selected){
  if(![item.left,item.top,item.right,item.bottom].every(Number.isFinite))
   throw Error('候補の座標が不正です');
  insertRectangle(next,{x:item.left,y:item.top},
   {x:item.right,y:item.bottom},'部屋'+(next.rooms.length+1),.001);
  const issue=validateFloor(next).find(i=>i.severity==='error');
  if(issue)throw Error('採用を取り消しました: '+issue.message);
 }
 return next;
}
