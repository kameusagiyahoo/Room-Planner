import {test,expect} from '@playwright/test';

const projectButton=(page:import('@playwright/test').Page)=>
  page.locator('.mobile-dock').getByRole('button',{name:'保存・管理'});

async function openJunctionDemo(page:import('@playwright/test').Page){
  await projectButton(page).click();
  await page.getByRole('button',{name:'T字接合3部屋'}).click();
  await expect(page.locator('.plan-svg')).toContainText('子ども部屋');
}

test('full-height mobile canvas and accessible settings sheet',async({page})=>{
  await page.goto('./');
  const canvas=page.locator('.plan-svg');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('navigation',{name:'スマホ用編集メニュー'})).toBeVisible();
  const box=await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThan(250);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await projectButton(page).click();
  await expect(page.locator('.mobile-sheet-open .controls')).toBeVisible();
  await expect(page.getByRole('button',{name:'T字接合3部屋'})).toBeVisible();
  await page.getByRole('button',{name:'パネルを閉じる',exact:true}).click();
  await expect(page.locator('.mobile-sheet-open')).toHaveCount(0);
  await expect(canvas).toBeVisible();
});

test('selected room opens contextual details without covering the plan',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  await page.locator('.plan-svg polygon').first().click();
  await expect(page.locator('[data-move-partition]')).toHaveCount(1);
  await page.locator('.mobile-dock').getByRole('button',{name:'詳細'}).click();
  await expect(page.getByText('部屋の幅 (m)')).toBeVisible();
  await expect(page.locator('.mobile-scrim')).toBeVisible();
  await page.locator('.mobile-scrim').click({position:{x:12,y:65}});
  await expect(page.locator('.mobile-sheet-open')).toHaveCount(0);
});

test('zoom controls update the drawing and do not affect room data',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  const canvas=page.locator('.plan-svg');
  const initial=await canvas.getAttribute('viewBox');
  const rooms=await page.locator('.plan-svg polygon').count();
  await page.getByRole('button',{name:'拡大'}).click();
  await expect.poll(()=>canvas.getAttribute('viewBox')).not.toBe(initial);
  await page.getByRole('button',{name:'全体表示'}).click();
  await expect(canvas).toHaveAttribute('viewBox',initial!);
  expect(await page.locator('.plan-svg polygon').count()).toBe(rooms);
});

test('shared wall drag updates room dimensions and undo / redo restores them',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  const canvas=page.locator('.plan-svg');
  const area=async()=>canvas.locator('text').allTextContents().then(items=>items.find(t=>t.includes('㎡')));
  const original=await area();
  await canvas.locator('polygon').first().click();
  const handle=page.locator('[data-move-partition]').first();
  await expect(handle).toBeVisible();
  const bounds=await handle.boundingBox();
  expect(bounds).not.toBeNull();
  const x=bounds!.x+bounds!.width/2,y=bounds!.y+bounds!.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+34,y,{steps:7});
  await page.mouse.up();
  await expect.poll(area).not.toBe(original);
  const changed=await area();
  await page.locator('.mobile-dock').getByRole('button',{name:'元に戻す'}).click();
  await expect.poll(area).toBe(original);
  await page.locator('.mobile-dock').getByRole('button',{name:'やり直し'}).click();
  await expect.poll(area).toBe(changed);
});

test('two-finger pinch zoom is not interpreted as placing an item',async({page,browserName})=>{
  test.skip(browserName!=='chromium','Raw touch injection is verified with Chromium mobile emulation');
  await page.goto('./');
  await openJunctionDemo(page);
  await page.locator('.mobile-dock').getByRole('button',{name:'家具'}).click();
  // Furniture tool displays a settings sheet; close it to expose the canvas.
  await page.getByRole('button',{name:'パネルを閉じる',exact:true}).click();
  const canvas=page.locator('.plan-svg');
  const original=await canvas.getAttribute('viewBox');
  const originalFurniture=await page.locator('[data-furniture-id]').count();
  const box=await canvas.boundingBox();
  expect(box).not.toBeNull();
  const centerX=box!.x+box!.width/2,centerY=box!.y+box!.height/2;
  const session=await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:centerX-25,y:centerY,id:1},{x:centerX+25,y:centerY,id:2}
  ]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:centerX-65,y:centerY,id:1},{x:centerX+65,y:centerY,id:2}
  ]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(()=>canvas.getAttribute('viewBox')).not.toBe(original);
  expect(await page.locator('[data-furniture-id]').count()).toBe(originalFurniture);
  await session.detach();
});

test('import underlay, calibrate from two image landmarks, and restore original via undo',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=400;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,600,400);
    ctx.strokeStyle='#333333';ctx.lineWidth=6;
    ctx.strokeRect(35,35,530,330);
    ctx.beginPath();ctx.moveTo(300,35);ctx.lineTo(300,365);ctx.stroke();
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('reference-upload').setInputFiles({
    name:'room-plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')
  });
  const image=page.getByTestId('plan-reference-image');
  await expect(image).toBeVisible();
  const startingWidth=Number(await image.getAttribute('width'));
  const bounds=await image.evaluate(element=>{
    const img=element as SVGImageElement;
    const svg=img.ownerSVGElement!;
    const matrix=svg.getScreenCTM()!;
    const x=Number(img.getAttribute('x')),y=Number(img.getAttribute('y'));
    const width=Number(img.getAttribute('width')),height=Number(img.getAttribute('height'));
    const first=svg.createSVGPoint();first.x=x+width*.20;first.y=y+height*.5;
    const second=svg.createSVGPoint();second.x=x+width*.80;second.y=y+height*.5;
    const a=first.matrixTransform(matrix),b=second.matrixTransform(matrix);
    return {ax:a.x,ay:a.y,bx:b.x,by:b.y};
  });
  await page.mouse.click(bounds.ax,bounds.ay);
  await page.mouse.click(bounds.bx,bounds.by);
  await expect(page.getByTestId('calibration-progress')).toContainText('2/2点');
  await page.getByTestId('reference-distance').fill('2');
  await page.getByRole('button',{name:'この距離で縮尺を確定'}).click();
  await expect.poll(async()=>Number(await image.getAttribute('width'))).not.toBe(startingWidth);
  const changedWidth=Number(await image.getAttribute('width'));
  await page.getByRole('button',{name:'パネルを閉じる',exact:true}).click();
  await page.locator('.mobile-dock').getByRole('button',{name:'元に戻す'}).click();
  await expect.poll(async()=>Number(await image.getAttribute('width'))).toBe(startingWidth);
  await page.locator('.mobile-dock').getByRole('button',{name:'やり直し'}).click();
  await expect.poll(async()=>Number(await image.getAttribute('width'))).toBe(changedWidth);
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  await page.getByLabel('下絵を表示する').uncheck();
  await expect(image).toHaveCount(0);
  await page.getByLabel('下絵を表示する').check();
  await expect(image).toBeVisible();
});

test('underlay angle correction changes only the picture and supports undo',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  const roomBefore=await page.locator('.plan-svg polygon').first().getAttribute('points');
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=160;c.height=100;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,160,100);
    ctx.fillStyle='#333333';ctx.fillRect(18,20,124,4);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('reference-upload').setInputFiles({
    name:'angle-plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')
  });
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  const angle=page.getByTestId('reference-rotation');
  await expect(angle).toBeVisible();
  await angle.fill('17.5');
  const image=page.getByTestId('plan-reference-image');
  await expect(image).toHaveAttribute('transform',/rotate\(17\.5 /);
  await expect(page.locator('.plan-svg polygon').first()).toHaveAttribute('points',roomBefore!);
  await page.getByRole('button',{name:'パネルを閉じる',exact:true}).click();
  await page.locator('.mobile-dock').getByRole('button',{name:'元に戻す'}).click();
  await expect(image).toHaveAttribute('transform',/rotate\(0 /);
});

test('new room tracing aligns near an existing wall endpoint',async({page})=>{
  await page.goto('./');
  await projectButton(page).click();
  await page.getByRole('button',{name:'新規',exact:true}).click();
  await page.getByRole('navigation',{name:'スマホ用編集メニュー'})
    .getByRole('button',{name:'部屋'}).click();
  const svg=page.locator('.plan-svg');
  const toScreen=async(x:number,y:number)=>svg.evaluate((element,[wx,wy])=>{
    const s=element as SVGSVGElement,pt=s.createSVGPoint();
    pt.x=wx;pt.y=wy;
    const p=pt.matrixTransform(s.getScreenCTM()!);
    return {x:p.x,y:p.y};
  },[x,y] as [number,number]);
  async function draw(a:[number,number],b:[number,number]){
    const start=await toScreen(...a),end=await toScreen(...b);
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    await page.mouse.move(end.x,end.y,{steps:5});
    await page.mouse.up();
  }
  await draw([1.02,1.03],[4.02,4.01]);
  await expect(svg.locator('polygon')).toHaveCount(1);
  const magnet=page.getByTestId('magnetic-snap-toggle');
  await expect(magnet).toHaveAttribute('aria-pressed','true');
  await draw([4.05,1.04],[6.02,4.03]);
  await expect(svg.locator('polygon')).toHaveCount(2);
  const polygon=await svg.locator('polygon').last().getAttribute('points');
  expect(polygon).toContain('4,1');
  expect(polygon).toContain('6,4');
  await magnet.click();
  await expect(magnet).toHaveAttribute('aria-pressed','false');
});

test('floorplan photo produces preview-only wall candidates with adjustable contrast',async({page})=>{
  await page.goto('./');
  await openJunctionDemo(page);
  const roomCount=await page.locator('.plan-svg polygon').count();
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=600;c.height=400;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,600,400);
    ctx.lineWidth=5;ctx.strokeStyle='#202020';ctx.strokeRect(35,35,530,330);
    ctx.beginPath();ctx.moveTo(300,35);ctx.lineTo(300,365);ctx.stroke();
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('reference-upload').setInputFiles({
    name:'wall-lines.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')
  });
  await expect(page.getByTestId('plan-reference-image')).toBeVisible();
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  await page.getByTestId('image-contrast').selectOption('150');
  await expect(page.getByTestId('plan-reference-image')).toHaveAttribute('style',/contrast\(150%\)/);
  await page.getByRole('button',{name:'壁線候補を抽出'}).click();
  await expect(page.getByTestId('wall-detection-status')).toContainText('検出候補');
  await expect.poll(()=>page.getByTestId('wall-detection-guide').count()).toBeGreaterThan(2);
  expect(await page.locator('.plan-svg polygon').count()).toBe(roomCount);
  await page.getByTestId('detection-threshold').selectOption('90');
  await expect(page.getByTestId('wall-detection-status')).toContainText('再抽出');
  await expect(page.getByTestId('wall-detection-guide')).toHaveCount(0);
  await page.getByRole('button',{name:'壁線候補を抽出'}).click();
  await expect.poll(()=>page.getByTestId('wall-detection-guide').count()).toBeGreaterThan(2);
  await page.getByRole('button',{name:'候補を消す'}).click();
  await expect(page.getByTestId('wall-detection-guide')).toHaveCount(0);
  expect(await page.locator('.plan-svg polygon').count()).toBe(roomCount);
});

test('detected enclosed room is reviewed and committed only by explicit approval',async({page})=>{
  await page.goto('./');
  await projectButton(page).click();
  await page.getByRole('button',{name:'新規',exact:true}).click();
  await expect(page.locator('.plan-svg polygon')).toHaveCount(0);
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=600;c.height=400;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,600,400);
    ctx.strokeStyle='#202020';ctx.lineWidth=5;
    ctx.strokeRect(62,60,450,268);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('reference-upload').setInputFiles({
    name:'simple-room.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')
  });
  await page.locator('.mobile-dock').getByRole('button',{name:'下絵'}).click();
  await page.getByRole('button',{name:'壁線候補を抽出'}).click();
  await expect.poll(()=>page.getByTestId('room-suggestion-checkbox').count()).toBeGreaterThan(0);
  const checkbox=page.getByTestId('room-suggestion-checkbox').first();
  await expect(checkbox).toBeEnabled();
  await expect(page.locator('.plan-svg polygon')).toHaveCount(0);
  await checkbox.check();
  await expect(page.getByTestId('room-suggestion-overlay')).toBeVisible();
  await page.getByTestId('confirm-room-suggestions').click();
  await expect(page.locator('.plan-svg polygon')).toHaveCount(1);
  await page.locator('.mobile-dock').getByRole('button',{name:'元に戻す'}).click();
  await expect(page.locator('.plan-svg polygon')).toHaveCount(0);
  await page.locator('.mobile-dock').getByRole('button',{name:'やり直し'}).click();
  await expect(page.locator('.plan-svg polygon')).toHaveCount(1);
});
