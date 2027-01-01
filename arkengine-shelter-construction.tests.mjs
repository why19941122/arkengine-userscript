import assert from 'node:assert/strict';

export async function shelterConstructionTests({t,setupShelter,reloadShelter,evaluate,drive,pulse,until,trustedStaffKey,withShelterBackground,injectAutomation}) {
  const panel="document.getElementById('ark-auto-expedition').shadowRoot";
  const pending="JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))";
  const state="JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))";
  const calls="sm.calls.filter(c=>['build','upgrade','dig'].includes(c.type))";
  const done="location.pathname==='/activities/expedition'";
  const scene=`const s=sm.view.state;sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
    sm.view.progress.level=8;s.depth=3;s.digging=null;s.resources={scrap:300,parts:0,stimpak:0,power:100,food:100,water:100};
    const base=s.rooms[0],room=(id,type,floor,col,width=1,level=1)=>({...base,id,type,floor,col,width,level,stored:0});
    s.rooms=[room(10,'elevator',1,1),room(11,'elevator',2,1),room(12,'elevator',3,1),room(1,'power',1,2),
      room(2,'diner',1,3),room(3,'water',1,4),room(4,'scrap',1,5),room(5,'quarters',2,2,3),room(6,'storage',3,2)];
    const p=s.residents[0];s.residents=Array.from({length:8},(_,i)=>({...structuredClone(p),id:i+1,name:'居民'+(i+1),roomId:Math.floor(i/2)+1}));`;
  const config=(changes={})=>`localStorage.setItem('arkengine:auto-shelter:construction:v1',${JSON.stringify(JSON.stringify({build:true,upgrade:true,dig:true,scrapLimit:3000,partsLimit:100,scrapReserve:0,partsReserve:0,...changes}))});`;
  const digScene=scene+config()+`s.depth=1;s.rooms=s.rooms.filter(r=>r.floor===1);s.rooms.push(room(5,'quarters',1,6,2,3));
    s.resources.scrap=1000;localStorage.setItem('arkengine:auto-shelter:population:v1','20');
    for(let i=9;i<=16;i++)s.residents.push({...structuredClone(s.residents[0]),id:i,name:'儿童'+i,roomId:5,adultAt:clock+3600000});
    s.residents.filter(p=>p.adultAt===0).forEach(p=>{p.stats.agi=20;p.stats.per=20;p.stats.str=20;});`;
  const digLogs=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
  await t.test('大世界下挖：旧布局不能越过手动保留量或工业投料',async()=>{
    for(const options of [{scrapReserve:999999},{scrapReserve:100,steelTarget:5}]){
      await setupShelter(scene+config({build:false,upgrade:false,scrapLimit:1,...options})+`
        sm.ui20261109=true;s.resources.scrap=2500;`);
      await drive(done,'old layout respects reserved stock');
      assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate('sm.view.state.resources.scrap'),2500);
    }
  });
  await t.test('大世界下挖：扣完预留仍够时不受日额度和空岗限制，完工后接续下一层',async()=>{
    await setupShelter(scene+config({build:false,upgrade:false,scrapLimit:1,scrapReserve:100,steelTarget:1})+`
      sm.ui20261109=true;s.resources.scrap=2500;`);
    await drive(`sm.calls.filter(c=>c.type==='dig').length===1&&!${pending}`,'dig with vacant floors and no free resident');
    const firstCost=Math.ceil(120*4**1.4),secondCost=Math.ceil(120*5**1.4);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),2500-firstCost);
    assert.equal(await evaluate('sm.view.state.digging.floor'),4);
    await drive(done,'yield while dig in progress');await pulse(30000);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='dig').length`),1);
    await evaluate(`sm.view.state.depth=4;sm.view.state.digging=null;
      sm.view.state.rooms.push({...sm.view.state.rooms.find(r=>r.type==='elevator'),id:99,floor:4});`);
    await pulse(await evaluate(`Math.max(0,${state}.nextAt-clock)+1000`));
    await drive(`sm.calls.filter(c=>c.type==='dig').length===2&&!${pending}`,'next completed layer digs again',100);
    assert.equal(await evaluate('sm.view.state.digging.floor'),5);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),2500-firstCost-secondCost);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['dig','dig']);
  });

  const stockBudget=config({scrapLimit:10000,partsLimit:100,scrapReserve:100,partsReserve:0});
  const currentUpgrade=scene+config()+`sm.ui20261121=true;sm.ui20261109=true;`;
  const frozenUpgrade=currentUpgrade+`const style=document.createElement('style');style.textContent='@keyframes enter{from{opacity:0}to{opacity:1}}[role="alertdialog"][data-open]{animation:enter 1s both paused}';document.head.append(style);
    const mount=document.body.append.bind(document.body);document.body.append=(...nodes)=>{for(const d of nodes)if(d.getAttribute?.('role')==='alertdialog'){d.setAttribute('data-open','');d.classList.add('data-open:animate-in','data-open:fade-in-0');}return mount(...nodes)};`;
  await t.test('十二月后台升级：已归属的进场动画停在零透明度，仍要读新快照后只扣一次',async()=>{
    await setupShelter(frozenUpgrade);await withShelterBackground(async()=>{
      await drive(`${calls}.length===1&&!${pending}`,'hidden upgrade completed once',48);
      assert.equal(await evaluate('sm.view.state.resources.scrap'),100);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    });
  });
  await t.test('十二月后台升级：未知透明原因不点确认，限时返回，后台不马上重开同类窗口',async()=>{
    await setupShelter(frozenUpgrade+`style.textContent='[role="alertdialog"]{opacity:0!important}';`);
    await drive(`document.querySelector('[role="alertdialog"]')!==null`,'opaque guard fixture opened');
    await evaluate(`window.addEventListener('pagehide',()=>sessionStorage.setItem('upgrade-exit',JSON.stringify({calls:sm.calls,clock,p:${pending}})));`);
    await withShelterBackground(async()=>{
      for(let i=0;i<9&&await evaluate(`location.pathname==='/shelter'`);i++)await pulse(10000);
      await until(()=>evaluate(`location.pathname==='/activities/expedition'&&typeof addRuns==='function'`),'transparent upgrade yields within 90 seconds',2500);
      const proof=await evaluate(`JSON.parse(sessionStorage.getItem('upgrade-exit'))`);assert.equal(proof.p.lifecycle.phase,'prepared');assert.deepEqual(proof.calls,[]);
      await evaluate(`clock=${proof.clock};Math.random=()=>0;model.burst=0;addRuns(6);renderExp()`);await injectAutomation();await drive(`!${pending}`,'new page releases proven unsent upgrade',20);
      assert.ok(await evaluate(`${state}.hiddenUpgradeRetryAt>clock+5*60000`));
    });
  });
  await t.test('十二月后台升级：已决定撤销时人工确认，未交给传输不暂停避难所',async()=>{
    await setupShelter(frozenUpgrade+`style.textContent='[role="alertdialog"]{opacity:0}'`);await drive(`!!document.querySelector('[role="alertdialog"]')`,'original upgrade pending');
    await drive(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.some(e=>e.type==='shelter-work-control-wait'&&e.data.phase==='cancel')`,'cancel intent latched',45);
    await evaluate(`document.querySelector('[role="alertdialog"]').style.opacity='1';document.querySelector('[role="alertdialog"] button:last-child').focus()`);await trustedStaffKey('Enter');
    await pulse(1000);assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'true');
  });
  for(const bound of [false,true])await t.test('十二月旧升级：74分钟记录跨刷新，'+(bound?'已绑定未知结果不重发':'未绑定重查后只升级一次'),async()=>{
    await setupShelter(currentUpgrade);await drive(`!!document.querySelector('[role="alertdialog"]')`,'old upgrade prepared');
    const old=await evaluate(`(()=>{const p=${pending};p.at-=74*60000;if(${bound}){p.constructionKey='unknown-upgrade-key';p.lifecycle={version:1,phase:'request-bound',page:p.lifecycle.page,requestKey:p.constructionKey,boundAt:p.at};}localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify(p));return p;})()`);
    await reloadShelter();
    if(bound){await pulse(6000);await pulse(15000);assert.equal(await evaluate(`${pending}?.id`),old.id);assert.deepEqual(await evaluate(calls),[]);}
    else {await drive(`${calls}.length===1&&!${pending}`,'fresh upgrade after unsent preparation',75);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);}
  });
  for(const variant of ['同房间','错楼层','错房号','重复标题','错宽度','错等级'])await t.test('升级标题同步：'+variant,async()=>{
    await setupShelter(currentUpgrade+`sm.opened=0;
      const open=openConstruction;window.openConstruction=(kind,target)=>{
        open(kind,target);if(kind!=='upgrade')return;
        sm.opened++;
        const room=sm.view.state.rooms.find(r=>r.id===target),d=document.querySelector('[data-construction-dialog]'),h=d.querySelector('h2');
        d.dataset.roomId=String(room.id+Number('${variant}'==='错房号'));
        const floor=room.floor+Number('${variant}'==='错楼层');
        h.textContent='第 '+floor+' 层 • #'+room.id+' • '+h.textContent.replace('·','∙').replace('×','x');
        if('${variant}'==='重复标题')h.after(h.cloneNode(true));
        if('${variant}'==='错宽度')h.textContent=h.textContent.replace('∙','x9 ∙');
        if('${variant}'==='错等级')h.textContent=h.textContent.replace(/\\d+ 级$/,'9 级');
      };`);
    const ok=variant==='同房间';
    await drive(ok?`${calls}.length===1&&!${pending}`:done,'upgrade title gate',80);
    assert.equal(await evaluate('sm.opened'),1);
    assert.equal(await evaluate(calls+'.length'),Number(ok));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),ok?100:300);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('v136升级：原生二次确认只提交一次并核对扣款',async()=>{
    await setupShelter(currentUpgrade);
    await drive(`!!document.querySelector('[role="alertdialog"]')`,'current upgrade confirmation');
    assert.equal(await evaluate(calls+'.length'),0);
    assert.equal((await evaluate(pending)).lifecycle.phase,'prepared');
    assert.equal(await evaluate(`document.querySelector('[role="alertdialog"] h2').textContent`),'确认升级房间？');
    await drive(`${calls}.length===1&&!${pending}`,'current upgrade confirmed once',45);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),100);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(`!!document.querySelector('[role="alertdialog"]')`),false);
  });
  await t.test('v136升级：双层窗口人工接管后不自动确认，取消可清理未发送原单',async()=>{
    await setupShelter(currentUpgrade);
    await drive(`!!document.querySelector('[role="alertdialog"]')`,'upgrade before manual takeover');
    await evaluate(`document.querySelector('[role="alertdialog"] button').focus()`);
    await trustedStaffKey();await pulse(6000);
    assert.equal(await evaluate(calls+'.length'),0);
    assert.equal(await evaluate(`!!document.querySelector('[role="alertdialog"]')`),true);
    await evaluate(`document.querySelector('[role="alertdialog"] button').focus()`);
    await trustedStaffKey('Enter');await pulse(1000);
    await until(()=>evaluate(`${pending}===null`),'manual cancellation reconciled');
    assert.equal(await evaluate(pending),null,JSON.stringify(await evaluate(`({dialogs:[...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(dialog=>dialog.textContent),
      status:${panel}.getElementById('status').textContent,events:(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.slice(-8)})`)));
    assert.equal(await evaluate(calls+'.length'),0);
  });
  await t.test('v136升级：面板延迟不耗尽新快照，二次确认后仍只扣一次',async()=>{
    await setupShelter(currentUpgrade+'sm.confirmPanelCostMs=1600;');
    await drive(`${calls}.length===1&&!${pending}`,'upgrade before slow panel rendering',55);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  for(const [label,mutation] of [
    ['费用改变',`document.getElementById('fixture-confirm-description').textContent='将扣除 201 废料和 0 零件，施工期间暂停生产。';`],
    ['附加消费',`document.getElementById('fixture-confirm-description').textContent+='另扣 1 代币。';`],
    ['库存减少',`sm.view.state.resources.scrap=100;`],
    ['关闭升级',config({upgrade:false})],
    ['房间被替换',`sm.view.state.rooms.find(room=>room.id===4).type='water';`]
  ])await t.test('v136升级：'+label+'取消原生确认且不扣款',async()=>{
    await setupShelter(currentUpgrade);
    await drive(`!!document.querySelector('[role="alertdialog"]')`,'upgrade before change');
    await evaluate(mutation);
    await drive(`!document.querySelector('[role="dialog"],[role="alertdialog"]')&&!${pending}`,'changed upgrade cancelled',45);
    assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  const spent=`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:sm.view.vaultNo,nextAt:0,note:'已付历史',
    constructionLedger:[{id:'already-paid',at:clock-1000,scrap:10000,parts:100}]}));`;
  await t.test('实际库存预算浏览器：旧默认日额已用尽仍按库存开工，回执记账与刷新均不重复',async()=>{
    await setupShelter(digScene+stockBudget+spent+`sm.budgetFixtureSearch=location.search;`);
    const before=await evaluate('sm.view.state.resources.scrap'),search=await evaluate('location.search');
    await drive(done,'real inventory funds dig despite historical payments');
    assert.deepEqual((await evaluate(calls)).map(c=>c.type),['dig']);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),before-Math.ceil(120*2**1.4));
    assert.equal(await evaluate(`${state}.constructionLedger.length`),2);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-stock-budget').checked`),true);
    await pulse(1000);await evaluate(`document.querySelector('a[href="/shelter"]').click();history.replaceState({},'','/shelter'+${JSON.stringify(search)});`);
    await reloadShelter();await drive(done,'no replay after inventory-paid dig');
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='dig').length`),1,'原下挖不重发，建成后允许接续宿舍');
    assert.equal(await evaluate(`${state}.constructionLedger.filter(e=>e.scrap===Math.ceil(120*2**1.4)).length`),1);
  });
  await t.test('实际库存预算浏览器：24层单项费用超过一万，原生报价确认后真实扣款',async()=>{
    await setupShelter(digScene+stockBudget+`
      s.depth=23;s.resources={...s.resources,scrap:20000,parts:200,power:1000,food:1000,water:1000};
      s.rooms.filter(r=>['power','diner','water','scrap'].includes(r.type)).forEach(r=>r.level=3);
      for(let floor=2;floor<=23;floor++)s.rooms.push(room(100+floor,'elevator',floor,1),
        room(200+floor,'storage',floor,2,3,1),room(300+floor,'storage',floor,5,3,1));
      s.rooms.find(r=>r.id===202).type='medbay';s.resources.stimpak=5;
      s.residents.push({...structuredClone(s.residents[0]),id:17,name:'医生17',roomId:202});
      s.items=[{id:1,slot:'weapon',damage:[10,10]}];s.residents[0].weaponId=1;
      sm.ui20261109=true;`);
    await drive(done,'floor 24 funded under actual inventory');
    assert.deepEqual((await evaluate(calls)).map(c=>c.type),['dig'],JSON.stringify(await evaluate(`({note:${state}.constructionNote,development:${state}.development,operations:${state}.operations})`)));
    assert.equal(await evaluate('sm.view.state.depth'),23,'开工回执不能冒充下挖完工');
    assert.equal(await evaluate('sm.view.state.digging.floor'),24);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),20000-Math.ceil(120*24**1.4));
    assert.equal(await evaluate(`${state}.constructionLedger[0].scrap`),10268);
  });
  await t.test('实际库存预算浏览器：未知商队跨日预留拦截开工，不能重复花同一份库存',async()=>{
    await setupShelter(digScene+stockBudget+`sm.budgetFixtureSearch=location.search;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:sm.view.vaultNo,nextAt:0,note:'未知原单',
        caravan:{pending:{id:'original-caravan',at:clock-2*86400000,day:'old-day',vaultNo:sm.view.vaultNo,slot:0,
          key:'original-caravan-key',cost:{scrap:600,parts:0}}}}));`);
    const search=await evaluate('location.search');
    await drive(done,'unknown commitment preserved');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(`${state}.caravan.pending.id`),'original-caravan');
    await pulse(1000);await evaluate(`document.querySelector('a[href="/shelter"]').click();history.replaceState({},'','/shelter'+${JSON.stringify(search)});`);
    await reloadShelter();await drive(done,'unknown commitment survives refresh');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(`${state}.caravan.pending.cost.scrap`),600);
  });
  await t.test('实际库存预算浏览器：自定义日限额和临开工改回限额仍阻止发送',async()=>{
    await setupShelter(currentUpgrade+config({budgetMode:'daily',scrapLimit:10000,partsLimit:100})+spent);
    await drive(done,'explicit daily budget remains');assert.deepEqual(await evaluate(calls),[]);
    await setupShelter(currentUpgrade+stockBudget+spent);
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'actual-stock quote before policy change');
    await evaluate(`const c=JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'));c.budgetMode='daily';
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(c));`);
    await drive(done,'policy rechecked before send');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('实际库存预算浏览器：设置保存刷新保留模式，自定义数字和总暂停不被重置',async()=>{
    await setupShelter(scene+config({scrapLimit:5000,partsLimit:50,scrapReserve:200,partsReserve:5})+
      `localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const key='arkengine:auto-shelter:construction:v1',saved=`JSON.parse(localStorage.getItem('${key}'))`;
    assert.equal(await evaluate(`${panel}.getElementById('shelter-stock-budget').checked`),false);
    for(const stock of [true,false]){
      await evaluate(`${panel}.getElementById('shelter-stock-budget').checked=${stock};${panel}.getElementById('shelter-development-save').click();`);
      assert.deepEqual(await evaluate(saved),{build:true,upgrade:true,dig:true,budgetMode:stock?'stock':'daily',
        scrapLimit:5000,partsLimit:50,scrapReserve:200,partsReserve:5,worldGrowth:true,worldStaff:true,worldClaims:true});
      await reloadShelter();
      assert.equal(await evaluate(`${panel}.getElementById('shelter-stock-budget').checked`),stock);
      assert.equal(await evaluate(`${saved}.budgetMode`),stock?'stock':'daily');
      assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
      assert.deepEqual(await evaluate(calls),[]);
    }
  });

  await t.test('下挖弹窗更新：新版标题确认一次，关闭后继续其他玩法',async()=>{
    await setupShelter(digScene+`sm.ui20261109=true;`);
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'current dig dialog opened');
    assert.equal(await evaluate(`document.querySelector('[data-construction-dialog] h2').textContent`),'往下挖第 2 层？');
    await drive(done,'current dig dialog confirmed');
    assert.equal((await evaluate(calls)).length,1);assert.equal((await evaluate(calls))[0].type,'dig');
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(`!!document.querySelector('[data-construction-dialog]')`),false);
  });
  await t.test('下挖弹窗更新：旧标题仍确认一次',async()=>{
    await setupShelter(digScene+`sm.ui20261109=false;`);await drive(done,'legacy dig dialog confirmed');
    assert.equal((await evaluate(calls)).length,1);assert.equal((await evaluate(calls))[0].type,'dig');
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,mutation] of [
    ['楼层不符',`d.querySelector('h2').textContent='往下挖第 99 层？';`],
    ['未知标题',`d.querySelector('h2').textContent='新版建设提示';`],
    ['费用不符',`d.querySelector('[data-construction-description]').textContent='花 999 废料，把电梯井延伸一层。';`],
    ['额外消费说明',`d.querySelector('[data-construction-description]').textContent+='另花 1 代币。';`],
    ['错误说明引用',`d.setAttribute('aria-describedby','missing-description');`]
  ])await t.test('下挖弹窗更新：'+label+'只撤销本轮窗口，不消费也不整夜阻塞',async()=>{
    await setupShelter(digScene+`const open=openConstruction;window.openConstruction=(...args)=>{open(...args);const d=document.querySelector('[data-construction-dialog]');${mutation}};`);
    await drive(done,'changed dig dialog cancelled');
    assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    assert.equal(await evaluate(`!!document.querySelector('[data-construction-dialog]')`),false);
    const check=await evaluate(`(${digLogs}).filter(e=>e.type==='shelter-check').at(-1)`);
    assert.ok(check.data.nextAt-check.at<=62000,JSON.stringify(check));
  });
  await t.test('下挖弹窗更新：访问超时撤销，人工预先打开的相同窗口不接管',async()=>{
    await setupShelter(digScene);await drive(`!!document.querySelector('[data-construction-dialog]')`,'dig before timeout');
    // Valid native preparation may cross 30 seconds; the bounded visit still
    // expires at five minutes plus its existing 30-second window allowance.
    await pulse(331000);await drive(done,'dig visit timeout yields');assert.deepEqual(await evaluate(calls),[]);
    await setupShelter(digScene+`openConstruction('dig');`);await pulse(61000);await pulse(1000);
    assert.equal(await evaluate(`!!document.querySelector('[data-construction-dialog]')`),true);
    assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);
  });
  await t.test('下挖弹窗更新：确认前余额下降或人工接手，不发送下挖',async()=>{
    for(const manual of [false,true]){
      await setupShelter(digScene);await drive(`!!document.querySelector('[data-construction-dialog]')`,'dig before cancellation');
      if(manual){
        await evaluate(`document.querySelector('[data-construction-dialog] button').focus()`);
        await trustedStaffKey();
      }else await evaluate('sm.view.state.resources.scrap=0;');
      await pulse(manual?61000:1000);
      if(manual){
        assert.ok(await evaluate(`!!document.querySelector('[data-construction-dialog]')`));
        assert.deepEqual(await evaluate(calls),[]);
        await evaluate(`[...document.querySelectorAll('[data-construction-dialog] button')].find(button=>button.textContent==='取消').click()`);
      }
      await drive(done,'dig cancelled before submission');
      assert.deepEqual(await evaluate(calls),[],manual?'人工接手':'余额不足');assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('下挖弹窗更新：延后渲染的新标题仍绑定本轮，确认后不重复消费',async()=>{
    await setupShelter(digScene+`const open=openConstruction;window.openConstruction=(...args)=>setTimeout(()=>open(...args),50);`);
    await drive(done,'delayed native dig dialog');
    assert.equal((await evaluate(calls)).length,1);assert.equal((await evaluate(calls))[0].type,'dig');
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  await t.test('下挖弹窗更新：延后渲染且标题未知，也必须撤销而非卡住',async()=>{
    await setupShelter(digScene+`const open=openConstruction;window.openConstruction=(...args)=>setTimeout(()=>{
      open(...args);document.querySelector('[data-construction-dialog] h2').textContent='新版建设提示';},50);`);
    await drive(done,'delayed unknown native dialog cancelled');
    assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`!!document.querySelector('[data-construction-dialog]')`),false);
  });
  await t.test('避难所弹窗恢复：下挖窗口超过旧五秒识别期限仍可撤销，不能被当作未知弹窗',async()=>{
    await setupShelter(digScene+`const open=openConstruction;window.openConstruction=(...args)=>setTimeout(()=>{
      clock+=6000;open(...args);document.querySelector('[data-construction-dialog] h2').textContent='延后显示的新版提示';},50);`);
    await drive(done,'late unknown dig cancelled');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`document.querySelector('[data-construction-dialog]')`),null);
  });

  await t.test('建设规划耗时：重复决策不能耗尽提交新鲜度并撤销已可开工工程',async()=>{
    await setupShelter(scene+config()+`s.residents=s.residents.filter(p=>![2,4,6,8].includes(p.id));
      localStorage.setItem('arkengine:auto-shelter:staff:v1','production');sm.planCostMs=250;`);
    await drive(done,'construction with bounded per-plan computation cost');
    const report=await evaluate(`({calls:${calls},reads:sm.reads,planCalls:sm.planCalls,note:${state}.constructionNote})`);
    t.diagnostic(JSON.stringify(report));
    assert.equal(report.calls.length,1,JSON.stringify(report));
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  await t.test('建设撤销接续：确认控件不可用后一分钟重新核对，不误归为正常完成后闲等十五分钟',async()=>{
    for(const disabled of [true,false]){
      await setupShelter(scene+config()+(disabled?'':'sm.wrongConstructionPrice=1;'));
      await drive(`!!document.querySelector('[data-construction-dialog]')`,'construction dialog before timeout');
      if(disabled)await evaluate(`[...document.querySelectorAll('[data-construction-dialog] button')].find(b=>b.textContent.startsWith('升到 ')).disabled=true;`);
      await pulse(31000);await drive(done,'cancel unavailable construction without spending');
      assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);
      assert.equal(await evaluate('sm.view.state.resources.scrap'),300);
      const check=await evaluate(`(${digLogs}).filter(e=>e.type==='shelter-check').at(-1)`);
      const cancelled=await evaluate(`(${digLogs}).filter(e=>e.type==='shelter-construction-cancelled')`);
      assert.equal(cancelled.length,1);
      assert.equal(cancelled[0].data.quoteDisabled,disabled);
      assert.equal(cancelled[0].data.upgradeMissing,false);
      assert.ok(check.data.nextAt>check.at&&check.data.nextAt-check.at<=62000,JSON.stringify({wait:check.data.nextAt-check.at,note:check.detail}));
      if(disabled)assert.equal(check.detail,'升级报价相符，原生按钮仍禁用，本次未提交');
      else assert.equal(check.detail,'原生建设按钮或费用与规划不一致，本轮不消费');
    }
  });

  await t.test('运行修复浏览器：建设窗口已打开时跨过访问时限，先确认当前项目再返回',async()=>{
    await setupShelter(scene+config()+`sm.visitStart=clock;
      const originalData=shelterData;window.shelterData=()=>{if(!sm.lateRead){sm.lateRead=true;clock+=48000;}return originalData();};`);
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'late construction dialog');
    await pulse(await evaluate('sm.visitStart+62000-clock'));await drive(done,'finish late construction before returning');
    const list=await evaluate(calls);assert.equal(list.length,1);assert.equal(list[0].type,'upgrade');
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.match(await evaluate(`${state}.constructionNote`),/已确认开工/);
    const check=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-check').at(-1)`);
    assert.ok(check.data.visit.elapsedMs>60000);assert.ok(check.data.visit.elapsedMs<90000);
    assert.equal(check.data.visit.constructionConfirmed,true);
  });
  await t.test('运行修复浏览器：建设收尾延时有上限，不可用按钮不能持续占用页面',async()=>{
    await setupShelter(scene+config()+`sm.visitStart=clock;
      const originalData=shelterData;window.shelterData=()=>{if(!sm.lateRead){sm.lateRead=true;clock+=48000;}return originalData();};`);
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'late construction hard deadline');
    await evaluate(`[...document.querySelectorAll('[data-construction-dialog] button')].find(b=>b.textContent.startsWith('升到 ')).disabled=true;`);
    await pulse(await evaluate('sm.visitStart+331000-clock'));await drive(done,'hard deadline yields');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('运行修复浏览器：窗口收尾仍重核最新预算，不能借延时绕过额度下降',async()=>{
    await setupShelter(scene+config()+`sm.visitStart=clock;
      const originalData=shelterData;window.shelterData=()=>{if(!sm.lateRead){sm.lateRead=true;clock+=48000;}return originalData();};`);
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'late construction before new budget');
    await evaluate(config({scrapLimit:199}));await pulse(await evaluate('sm.visitStart+62000-clock'));
    await drive(done,'updated budget cancels finishing work');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(pending),null);
  });

  await t.test('自动建设：默认关闭，足额资源也只显示规划',async()=>{
    await setupShelter(scene);await drive(done,'default advisory');assert.deepEqual(await evaluate(calls),[]);
    assert.match(await evaluate(`${panel}.getElementById('shelter-construction-status').textContent`),/未开启/);
  });
  await t.test('自动建设设置：零额度和空保留量不保存，合法设置保存且保持折叠分组',async()=>{
    await setupShelter(scene+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const key='arkengine:auto-shelter:construction:v1';
    await evaluate(`${panel}.getElementById('shelter-build').checked=true;${panel}.getElementById('shelter-development-save').click();`);
    assert.equal(await evaluate(`localStorage.getItem('${key}')`),null);
    await evaluate(`${panel}.getElementById('shelter-scrap-limit').value='1000';${panel}.getElementById('shelter-scrap-reserve').value='';${panel}.getElementById('shelter-development-save').click();`);
    assert.equal(await evaluate(`localStorage.getItem('${key}')`),null);
    await evaluate(`${panel}.getElementById('shelter-scrap-reserve').value='200';${panel}.getElementById('shelter-development-save').click();`);
    const cfg=await evaluate(`JSON.parse(localStorage.getItem('${key}'))`);assert.equal(cfg.build,true);assert.equal(cfg.upgrade,false);assert.equal(cfg.scrapLimit,1000);assert.equal(cfg.scrapReserve,200);
    assert.equal(await evaluate(`${panel}.querySelector('[data-panel-section="shelter-development"]').open`),false);assert.deepEqual(await evaluate(calls),[]);
  });
  await t.test('自动建设：有空岗无人可补时执行增产升级，一次开工、预算记账和刷新保留',async()=>{
    await setupShelter(scene+config()+`s.residents=s.residents.filter(p=>![2,4,6,8].includes(p.id));`);
    const fixtureSearch=await evaluate('location.search');
    await drive(done,'upgrade incomplete occupancy');assert.equal((await evaluate(calls)).length,1);
    assert.equal((await evaluate(calls))[0].type,'upgrade');assert.equal(await evaluate(`${pending}`),null);
    assert.equal(await evaluate(`${state}.constructionLedger[0].scrap`),200);
    await pulse(1000);
    await evaluate(`document.querySelector('a[href="/shelter"]').click();history.replaceState({},'','/shelter'+${JSON.stringify(fixtureSearch)});`);
    await reloadShelter();await drive(done,'no duplicate upgrade after refresh');
    assert.equal((await evaluate(calls)).length,1);
  });
  await t.test('自动建设：有闲置人手才建新回收站，匹配楼层位置和原生费用',async()=>{
    await setupShelter(scene+config()+`localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      s.residents.push({...structuredClone(s.residents[0]),id:20,name:'待命居民',roomId:null});`);
    await drive(done,'new scrap room');const list=await evaluate(calls);assert.equal(list.length,1);
    assert.match(list[0].idempotencyKey,/^[A-Za-z0-9-]{8,64}$/);
    assert.deepEqual(list[0],{type:'build',room:'scrap',floor:1,col:6,trainStat:null,idempotencyKey:list[0].idempotencyKey});
    assert.equal(await evaluate(`${state}.constructionLedger[0].scrap`),96);
  });
  await t.test('自动建设：无可用空间且人口扩容确有需要才下挖，确认Promise绑定一次消费',async()=>{
    await setupShelter(digScene+`localStorage.setItem('arkengine:auto-shelter:diagnostics:v1','true');`);
    await drive(done,'dig capacity expansion');const list=await evaluate(calls);assert.equal(list.length,1,JSON.stringify(await evaluate(`({state:${state},pending:${pending}})`)));assert.equal(list[0].type,'dig');
    assert.equal(await evaluate(`${pending}`),null);assert.equal(await evaluate(`${state}.constructionLedger[0].scrap`),Math.ceil(120*2**1.4));
    const events=await evaluate(digLogs),request=events.find(e=>e.type==='shelter-dig-request');
    const timing=events.find(e=>e.type==='shelter-confirmed'&&e.data.kind==='dig').data.digTiming;
    assert.equal(timing.targetFloor,2);assert.equal(timing.submittedClientAt,request.data.submittedClientAt);
    assert.equal(timing.beforeSnapshotServerAt,request.data.beforeSnapshotServerAt);
    assert.ok(timing.confirmedClientAt>=timing.submittedClientAt);
    // 这里只核对夹具期限传递，不把夹具的一小时占位当网站规则。
    const original=await evaluate('sm.receipts[sm.calls.find(c=>c.type==="dig").idempotencyKey].view');
    assert.equal(timing.receiptObservation.serverAt,original.serverTime);
    assert.equal(timing.receiptObservation.digging.doneAt,original.state.digging.doneAt);
    assert.equal(timing.receiptObservation.digging.remainingMs,original.state.digging.doneAt-original.serverTime);
    assert.equal(events.filter(e=>e.type==='shelter-check').at(-1).data.digObservation.digging.doneAt,original.state.digging.doneAt);
    assert.ok(!JSON.stringify({timing,request}).includes(list[0].idempotencyKey));
  });
  await t.test('下挖时点浏览器：原回执跨刷新保留，后续期限和完工读取独立记录且不重复消费',async()=>{
    await setupShelter(digScene+`localStorage.setItem('arkengine:auto-shelter:diagnostics:v1','true');const originalData=shelterData;window.shelterData=()=>{
      const data=originalData();if(sm.calls.at(-1)?.type==='dig'&&!sm.digOriginal){
        sm.digOriginal={serverAt:data.serverTime,doneAt:data.state.digging.doneAt};
        sm.snapshotAt=data.serverTime+600000;s.digging.doneAt-=900000;sm.deferRead=true;
      }return data;};`);
    const search=await evaluate('location.search');
    await drive(`!!${pending}?.result?.constructionProof?.digObservation`,'dig receipt persisted');
    const saved=await evaluate(pending),original=await evaluate('sm.digOriginal');
    assert.equal(saved.result.constructionProof.digObservation.digging.doneAt,original.doneAt);
    await evaluate('sm.deferRead=false;');await reloadShelter();await drive(done,'confirm dig after reload');
    let events=await evaluate(digLogs);
    const confirmations=events.filter(e=>e.type==='shelter-confirmed'&&e.data.kind==='dig');
    assert.equal(confirmations.length,1);
    const timing=confirmations[0].data.digTiming;
    assert.equal(timing.submittedClientAt,saved.submittedClientAt);
    assert.equal(timing.receiptObservation.serverAt,original.serverAt);
    assert.equal(timing.receiptObservation.digging.doneAt,original.doneAt);
    assert.equal(timing.confirmationObservation.serverAt,original.serverAt+600000);
    assert.equal(timing.confirmationObservation.digging.doneAt,original.doneAt-900000);
    assert.equal(timing.confirmationObservation.digging.remainingMs,original.doneAt-900000-original.serverAt-600000);
    assert.equal((await evaluate(calls)).length,1);assert.equal(await evaluate(pending),null);
    // 用明确的完工状态验证后续观察，不靠占位工期推进真实规则。
    await pulse(1000);
    await evaluate(`sm.view.state.depth=2;sm.view.state.digging=null;sm.snapshotAt+=3600000;sm.view.state.lastSettledAt=sm.snapshotAt;
      clock=Math.max(clock,${state}.nextAt);
      ${config({build:false,upgrade:false,dig:false})}
      history.replaceState({},'','/shelter'+${JSON.stringify(search)});renderShelter();`);
    await reloadShelter();await drive(done,'observe completed dig');events=await evaluate(digLogs);
    const latest=events.filter(e=>e.type==='shelter-check').at(-1).data.digObservation;
    assert.ok(latest,JSON.stringify(events.filter(e=>e.type==='shelter-check').slice(-3)));
    assert.equal(latest.serverAt,await evaluate('sm.snapshotAt'));
    assert.equal(latest.status,'idle');assert.equal(latest.depth,2);assert.equal(latest.digging,null);
    assert.equal(events.filter(e=>e.type==='shelter-confirmed'&&e.data.kind==='dig').length,1);
    assert.equal((await evaluate(calls)).length,1);assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  for(const [label,options] of [['废料保留量',{scrapReserve:101}],['废料额度',{scrapLimit:199}],['升级开关',{upgrade:false}]]){
    await t.test('自动建设：'+label+'不满足时不跳去消费其他备选方案',async()=>{
      await setupShelter(scene+config(options));await drive(done,'construction limited');assert.deepEqual(await evaluate(calls),[]);
      assert.match(await evaluate(`${state}.constructionNote`),/保留量|额度|未开启/);
    });
  }
  await t.test('自动建设：原生按钮费用变化时撤销，无消费和预算扣记',async()=>{
    await setupShelter(scene+config()+`sm.wrongConstructionPrice=1;`);await drive(done,'price mismatch');
    assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('自动建设：未知结果跨刷新保留原记录和额度，不能重新提交',async()=>{
    await setupShelter(scene+config()+`sm.mode='unknown';`);await drive(`${calls}.length===1`,'unknown construction');
    const saved=await evaluate(pending);assert.equal(saved.kind,'upgrade');assert.equal(saved.constructionKey,await evaluate('sm.calls[0].idempotencyKey'));
    await reloadShelter();await drive(done,'unknown construction yields');assert.equal((await evaluate(calls)).length,1);
    assert.equal(await evaluate(`${pending}.id`),saved.id);
    assert.match(await evaluate(`${panel}.getElementById('shelter-construction-status').textContent`),/200\/3000/);
  });
  await t.test('自动建设：设置变化撤销，人工接管原生窗口则保留窗口并停止提交',async()=>{
    for(const manual of [false,true]){
      await setupShelter(scene+config());await drive(`!!document.querySelector('[data-construction-dialog]')`,'construction window opened');
      if(manual){await evaluate(`document.querySelector('[data-construction-dialog] button').focus();`);await trustedStaffKey();}
      else await evaluate(`${panel}.getElementById('shelter-upgrade').checked=false;${panel}.getElementById('shelter-development-save').click();`);
      await pulse(manual?61000:1000);
      if(manual){for(let i=0;i<8;i++)await pulse();assert.ok(await evaluate(`!!document.querySelector('[data-construction-dialog]')`));}
      else await drive(done,'construction cancelled');
      assert.deepEqual(await evaluate(calls),[]);assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('自动建设：原生发送目标错误时拦截，待确认预留保留',async()=>{
    await setupShelter(scene+config()+`sm.constructionWrong=true;`);
    await drive(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='false'`,'wrong target held');
    assert.deepEqual(await evaluate(calls),[]);assert.ok(await evaluate(pending));
  });
  await t.test('自动建设：等待点击期间余额下降或另一页降低额度会撤销消费',async()=>{
    for(const change of ['balance','shared']){
      await setupShelter(scene+config());await drive(`!!document.querySelector('[data-construction-dialog]')`,'opened before resource change');
      if(change==='balance')await evaluate(`sm.view.state.resources.scrap=199;`);
      else await evaluate(config({scrapLimit:199}));
      await drive(done,'new limits reread');assert.deepEqual(await evaluate(calls),[]);
    }
  });
  await t.test('自动建设：保存待确认或原请求键失败均不发送，原文保留',async()=>{
    for(const failKey of [false,true]){
      await setupShelter(scene+config()+`const originalSet=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){if(key==='arkengine:auto-shelter:pending:v1'&&${failKey?"JSON.parse(value)?.constructionKey":"JSON.parse(value)?.kind==='upgrade'"})throw Error('fixture storage failure');return originalSet.call(this,key,value);};`);
      await drive(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='false'`,'construction storage failure');
      assert.deepEqual(await evaluate(calls),[]);assert.equal(Boolean(await evaluate(pending)),failKey);
    }
  });
  await t.test('自动建设：已用额度跨刷新仍限制下一笔，不重置24小时预算',async()=>{
    await setupShelter(scene+config({scrapLimit:300})+`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'已有建设',vaultNo:77,constructionLedger:[{id:'prior',at:clock-1000,scrap:150,parts:0}]}));`);
    const fixtureSearch=await evaluate('location.search');await drive(done,'prior spending blocks upgrade');assert.deepEqual(await evaluate(calls),[]);
    await pulse(1000);await evaluate(`document.querySelector('a[href="/shelter"]').click();history.replaceState({},'','/shelter'+${JSON.stringify(fixtureSearch)});`);
    await reloadShelter();await drive(done,'prior spending persists');assert.deepEqual(await evaluate(calls),[]);
    assert.equal(await evaluate(`${state}.constructionLedger[0].scrap`),150);
  });
  await t.test('自动建设：修仙页与默认关闭时不接管手动建设窗口',async()=>{
    await setupShelter(scene+config(),'/cultivate');await pulse(5000);assert.deepEqual(await evaluate(calls),[]);
    await setupShelter(scene+`openConstruction('upgrade',4);`);await pulse(5000);
    assert.equal(await evaluate(`!!document.querySelector('[data-construction-dialog]')`),true);assert.deepEqual(await evaluate(calls),[]);
  });
}
