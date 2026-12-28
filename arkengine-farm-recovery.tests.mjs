import assert from 'node:assert/strict';

export async function farmRecoveryTests({t,setupFarm,evaluate,drive,pulse}) {
  await t.test('收获核对：部分地块更替时保留原单，不确认、不重发',async()=>{
    const journal="JSON.parse(sessionStorage.getItem('arkengine:auto-farm:pending:v1'))";
    await setupFarm(`addRuns(6);fm.crops=[{plot:2,key:'crop-0',name:'小麦',at:clock-60000}];
      sessionStorage.setItem('arkengine:auto-farm:pending:v1',JSON.stringify({action:'harvest',plots:[1,2],at:clock-3000}));`,'/farm');
    await pulse(2500);await pulse(1000);
    assert.deepEqual(await evaluate(`${journal}.plots`),[1,2]);
    assert.equal(await evaluate(`fm.calls.filter(entry=>entry.type==='harvest'||entry.type==='plant').length`),0);
    await evaluate('fm.crops[0].at=clock+600000;renderFarm()');
    await drive(`!${journal}`,'all original plots are empty or replaced');
    const events=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`);
    assert.equal(events.filter(event=>event.type==='farm-harvest-reconciled').length,1);
    assert.equal(events.filter(event=>event.type==='farm-harvest-confirmed').length,0);
  });
  const state="JSON.parse(localStorage.getItem('arkengine:auto-farm:schedule:v1'))";
  await t.test('夜间阻塞修复：刷新后田地迟到，原收获预约只读复核，不关农场、不重复提交',async()=>{
    const pending="JSON.parse(sessionStorage.getItem('arkengine:auto-farm:pending:v1'))";
    await setupFarm(`addRuns(6);fm.crops=[{plot:1,key:'crop-0',name:'小麦',at:clock-60000}];
      sessionStorage.setItem('arkengine:auto-farm:pending:v1',JSON.stringify({action:'harvest',plots:[1],at:clock-50000,reloaded:true}));
      const drawFarm=window.renderFarm;window.noFields=true;
      window.renderFarm=()=>{drawFarm();if(noFields)document.querySelector('details')?.remove();};`,'/farm');
    await pulse(17000);
    await drive(`location.pathname==='/activities/expedition'&&${pending}?.reviewAt>clock`,'farm yields to other activities');
    assert.notEqual(await evaluate("localStorage.getItem('arkengine:auto-farm:enabled:v1')"),'false');
    await evaluate(`noFields=false;clock=${pending}.reviewAt+1;fm.crops[0].at=clock+600000;renderExp()`);
    await pulse();
    await drive(`!${pending}`,'new crop independently confirms old harvest');
    assert.equal(await evaluate("fm.calls.filter(x=>x.type==='plant'||x.type==='harvest').length"),0);
  });
  const noDialog="!document.querySelector('[role=dialog],[role=alertdialog]')";
  const twoClosers=`const open=openSeeds;window.openSeeds=()=>{open();const dialog=document.querySelector('[role=dialog]');
    const header=document.createElement('header');const close=document.createElement('button');
    close.setAttribute('aria-label','关闭');close.onclick=closeSeeds;header.append(close);dialog.prepend(header);};`;
  for(const crop of ['红薯','燕麦'])await t.test('新作物补种：首次'+crop+'无存货买满空地，收获后留种不重复购买',async()=>{
    await setupFarm(`addRuns(6);fm.buySeeds=true;fm.tokens=10000;
      fc.push({name:'${crop}',key:'new-crop',id:100,minutes:12,yieldQuantity:6,price:2,buyPriceTokens:8});
      fm.inventory['new-crop']=0;fm.prices[100]=2;
      localStorage.setItem('arkengine:auto-farm:crop:v1','${crop}');
      const data=farmData;window.farmData=()=>{const view=data();view.inventory=view.inventory.map(item=>({...item,quality:'normal'}));return view;};`,'/farm');
    await drive('fm.crops.length===12','new crop fills all plots');
    assert.equal(await evaluate('fm.seedPurchases'),12);
    assert.equal(await evaluate('fm.tokens'),9904);
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),1);
    await drive("!JSON.parse(sessionStorage.getItem('arkengine:auto-farm:pending:v1'))",'plant acknowledged');
    await evaluate('clock+=13*60000;renderFarm();');
    await pulse(0);
    await drive("fm.calls.filter(call=>call.type==='plant').length===2&&fm.crops.length===12",'next crop uses harvest');
    assert.equal(await evaluate('fm.seedPurchases'),12);
    assert.equal(await evaluate('fm.tokens'),9904);
    assert.notEqual(await evaluate("localStorage.getItem('arkengine:auto-farm:enabled:v1')"),'false');
  });
  await t.test('农场阻塞修复：双关闭按钮缺种时预约退出，补足库存后自动恢复',async()=>{
    await setupFarm(`addRuns(6);for(const key in fm.inventory)fm.inventory[key]=0;${twoClosers}`,'/farm');
    await drive(`${noDialog}&&${state}?.nextAt>clock`,'missing seed defers');
    assert.equal(await evaluate(noDialog),true);
    assert.match(await evaluate(`${state}.note`),/没有足够免费存货/);
    assert.doesNotMatch(await evaluate(`${state}.note`),/无法自动关闭/);
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),0);
    assert.notEqual(await evaluate("localStorage.getItem('arkengine:auto-farm:enabled:v1')"),'false');
    await evaluate('for(const key in fm.inventory)fm.inventory[key]=100;');
    await pulse(30*60000);
    await drive('fm.crops.length===12','plant after replenishing seeds');
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),1);
  });
  await t.test('农场阻塞修复：隐藏或禁用关闭按钮不挡住另一个可用关闭按钮',async()=>{
    for(const mode of ['hidden','disabled']) {
      await setupFarm(`addRuns(6);${twoClosers}const original=openSeeds;window.openSeeds=()=>{original();
        const dialog=document.querySelector('[role=dialog]');dialog.querySelector('h2').textContent='新版目录';
        dialog.querySelector('header button').${mode}=true;};`,'/farm');
      await drive(`${noDialog}&&location.pathname==='/activities/expedition'`,'changed sheet dismissed');
      assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),0);
      assert.notEqual(await evaluate("localStorage.getItem('arkengine:auto-farm:enabled:v1')"),'false');
    }
  });
  await t.test('农场阻塞修复：关闭也失败时日志仍保留选种失败原因，且只记录一次',async()=>{
    await setupFarm(`addRuns(6);for(const key in fm.inventory)fm.inventory[key]=0;
      const open=openSeeds;window.openSeeds=()=>{open();document.querySelector('[role=dialog] [aria-label="关闭"]').remove();};`,'/farm');
    await drive("localStorage.getItem('arkengine:auto-farm:enabled:v1')==='false'",'unclosable seed sheet pauses');
    assert.match(await evaluate(`${state}.note`),/没有足够免费存货.*无法自动关闭/);
    await pulse(60000);
    const events=await evaluate("(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='farm-seed-blocked')");
    assert.equal(events.length,1);
    assert.match(events[0].data.reason,/没有足够免费存货/);
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),0);
  });
  await t.test('农场阻塞修复：按当前种源核对库存，不把其他品质或种子袋当作可用库存',async()=>{
    for(const source of ['safe','normal','fine','rare','shop','changed']) {
      await setupFarm(`addRuns(6);const open=openSeeds;window.openSeeds=()=>{open();const label=document.createElement('label');
        label.innerHTML='种源与品质<select><option value="${source}">${source}</option></select>';document.querySelector('[role=dialog]').append(label);};
        const read=farmData;window.farmData=()=>{const data=read();data.seedPouch=Object.fromEntries(fc.map(crop=>[crop.key,100]));
          data.inventory=data.inventory.map(item=>({...item,quality:${JSON.stringify(source==='fine'?'rare':'fine')}}));
          if('${source}'==='safe')data.seedPouch={};return data;};`,'/farm');
      await drive(source==='changed'?"localStorage.getItem('arkengine:auto-farm:enabled:v1')==='false'":
        `${noDialog}&&${state}?.nextAt>clock`,'selected source cannot supply seeds');
      assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),0,source);
      assert.equal(await evaluate(noDialog),true,source);
    }
  });
  await t.test('农场阻塞修复：安全种源合并种子袋和普通库存，满足一轮后只种一次',async()=>{
    await setupFarm(`addRuns(6);const open=openSeeds;window.openSeeds=()=>{open();const label=document.createElement('label');
      label.innerHTML='种源与品质<select><option value="safe">安全种源</option></select>';document.querySelector('[role=dialog]').append(label);};
      const read=farmData;window.farmData=()=>{const data=read();data.seedPouch=Object.fromEntries(fc.map(crop=>[crop.key,7]));
        data.inventory=data.inventory.map(item=>({...item,quality:'normal',quantity:5}));return data;};`,'/farm');
    await drive('fm.crops.length===12','combined safe inventory plants');
    assert.equal(await evaluate("fm.calls.filter(call=>call.type==='plant').length"),1);
    assert.notEqual(await evaluate("localStorage.getItem('arkengine:auto-farm:enabled:v1')"),'false');
  });
}
