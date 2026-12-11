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
