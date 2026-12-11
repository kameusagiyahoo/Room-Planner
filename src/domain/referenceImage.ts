import type {PlanReference,Point} from './model';

export const REFERENCE_MAX_DATAURL=1_700_000; // ~1.25 MB encoded
export const REFERENCE_MAX_SOURCE_BYTES=20_000_000;
const round=(n:number)=>Math.round(n*10000)/10000;
export function validateReferenceImage(image:PlanReference):string|null{
  if(!image||typeof image!=='object')return '画像情報がありません';
  if(typeof image.dataUrl!=='string'||!/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image.dataUrl)
     ||image.dataUrl.length>REFERENCE_MAX_DATAURL)return '画像形式・データサイズが不正です';
  if(!Number.isInteger(image.pixelWidth)||!Number.isInteger(image.pixelHeight)||
    image.pixelWidth<=0||image.pixelHeight<=0||image.pixelWidth>2000||image.pixelHeight>2000)
    return '画像の画素数が不正です';
  if(![image.x,image.y,image.width,image.height,image.opacity,image.rotation??0,image.contrast??100].every(Number.isFinite)||
    Math.abs(image.rotation??0)>3600||
    (image.contrast??100)<60||(image.contrast??100)>240||
    image.width<=0||image.height<=0||image.width>300||image.height>300||
    image.opacity<.1||image.opacity>1||typeof image.visible!=='boolean')
    return '位置・寸法・透明度が不正です';
  if(Math.abs(image.width/image.height-image.pixelWidth/image.pixelHeight)>0.02)
    return '画像の縦横比が一致しません';
  return null;
}
export function createPlanReference(dataUrl:string,pixelWidth:number,pixelHeight:number,
  bounds:{minX:number;minY:number;maxX:number;maxY:number}):PlanReference{
  const availableW=Math.max(4,bounds.maxX-bounds.minX),availableH=Math.max(4,bounds.maxY-bounds.minY);
  const ratio=Math.min(availableW*.82/pixelWidth,availableH*.82/pixelHeight);
  const width=round(pixelWidth*ratio),height=round(pixelHeight*ratio);
  const image={dataUrl,pixelWidth,pixelHeight,x:round(bounds.minX+(availableW-width)/2),
    y:round(bounds.minY+(availableH-height)/2),width,height,opacity:.6,visible:true,rotation:0};
  const error=validateReferenceImage(image);
  if(error)throw Error(error);
  return image;
}
/** Rotation is in degrees clockwise on the SVG 2D drawing plane, around image center. */
export function imageRotation(image:PlanReference):number{return image.rotation??0;}
export function rotatePlanPoint(p:Point,center:Point,angleDegrees:number):Point{
  const angle=angleDegrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const dx=p.x-center.x,dy=p.y-center.y;
  return {x:center.x+dx*c-dy*s,y:center.y+dx*s+dy*c};
}
export function referenceCenter(image:PlanReference):Point{
  return {x:image.x+image.width/2,y:image.y+image.height/2};
}
export function referenceCorners(image:PlanReference):Point[]{
  const points=[
    {x:image.x,y:image.y},
    {x:image.x+image.width,y:image.y},
    {x:image.x+image.width,y:image.y+image.height},
    {x:image.x,y:image.y+image.height}
  ];
  const center=referenceCenter(image),angle=imageRotation(image);
  return points.map(point=>rotatePlanPoint(point,center,angle));
}
export function rotatedReferenceBounds(image:PlanReference):{minX:number;maxX:number;minY:number;maxY:number}{
  const corners=referenceCorners(image);
  return {minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),
    minY:Math.min(...corners.map(p=>p.y)),maxY:Math.max(...corners.map(p=>p.y))};
}
export function referenceContains(image:PlanReference,p:Point):boolean{
  const unrotated=rotatePlanPoint(p,referenceCenter(image),-imageRotation(image));
  const eps=1e-6;
  return unrotated.x>=image.x-eps&&unrotated.y>=image.y-eps
    &&unrotated.x<=image.x+image.width+eps&&unrotated.y<=image.y+image.height+eps;
}
export function rotateReference(image:PlanReference,rotation:number):PlanReference{
  if(!Number.isFinite(rotation))throw Error('画像の回転角度が不正です');
  const normalized=((rotation%360)+540)%360-180;
  return {...image,rotation:Math.round(normalized*10)/10};
}
export function calibrateReference(image:PlanReference,first:Point,second:Point,
  actualMeters:number):PlanReference{
  if(!Number.isFinite(actualMeters)||actualMeters<.1||actualMeters>100)
    throw Error('実際の距離は0.1〜100mで入力してください');
  if(!referenceContains(image,first)||!referenceContains(image,second))
    throw Error('画像の範囲内で2点を指定してください');
  const measured=Math.hypot(second.x-first.x,second.y-first.y);
  if(!Number.isFinite(measured)||measured<.05)
    throw Error('2点が近すぎます。離れた位置を指定してください');
  const factor=actualMeters/measured;
  const next:{[K in keyof PlanReference]:PlanReference[K]}={
    ...image,
    x:round(first.x+(image.x-first.x)*factor),
    y:round(first.y+(image.y-first.y)*factor),
    width:round(image.width*factor),height:round(image.height*factor)
  };
  const issue=validateReferenceImage(next);
  if(issue)throw Error('縮尺が大きすぎます: '+issue);
  return next;
}
export function resizeReferenceWidth(image:PlanReference,width:number):PlanReference{
  if(!Number.isFinite(width)||width<=0)throw Error('画像の幅を正しく指定してください');
  const next={...image,width:round(width),height:round(width*image.pixelHeight/image.pixelWidth)};
  const issue=validateReferenceImage(next);if(issue)throw Error(issue);
  return next;
}
/** Decode with the browser and persist a small WebP rendition (not an external URL).
 * Never load remote image URLs: image contents stay in the project until explicitly saved.
 */
export async function compressReferenceFile(file:File):Promise<{dataUrl:string;width:number;height:number}>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))
    throw Error('PNG・JPEG・WebP画像を選択してください');
  if(file.size>REFERENCE_MAX_SOURCE_BYTES)throw Error('20MB以下の画像を選んでください');
  const objectUrl=URL.createObjectURL(file);
  let image:HTMLImageElement;
  try{
    image=await new Promise((resolve,reject)=>{
      const element=new Image();
      element.onload=()=>resolve(element);
      element.onerror=()=>reject(Error('画像を読み込めませんでした'));
      element.src=objectUrl;
    });
  }finally{URL.revokeObjectURL(objectUrl);}
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>100_000_000)
    throw Error('画像のサイズが大きすぎます');
  const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
  const width=Math.max(1,Math.round(image.naturalWidth*scale)),
    height=Math.max(1,Math.round(image.naturalHeight*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');if(!context)throw Error('画像の変換に失敗しました');
  context.drawImage(image,0,0,width,height);
  const dataUrl=canvas.toDataURL('image/webp',.82);
  if(dataUrl.length>REFERENCE_MAX_DATAURL)
    throw Error('画像が大きすぎます。解像度を下げた画像を使ってください');
  return {dataUrl,width,height};
}
