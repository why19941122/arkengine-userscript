import assert from 'node:assert/strict';
import {parentPreparationScene,priorParentUpgrade} from './arkengine-shelter-parent-preparation.fixture.mjs';

export async function shelterParentPreparationTests({t,setupShelter,reloadShelter,evaluate,pulse,drive}){
  const state=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`,
    pending=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))`,
    done=`location.pathname==='/activities/expedition'&&${state}?.nextAt>clock`;
  const scene=(extra='')=>{const f=parentPreparationScene();
    for(const person of f.view.state.residents.filter(person=>[4,5,6,7].includes(person.id)))
      for(const stat of Object.keys(person.stats))person.stats[stat]=stat==='cha'?9:10;
    return `sm.view=${JSON.stringify(f.view)};clock=sm.view.serverTime;
    sm.fixtureSearch=location.search;sm.ui20261109=true;sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;sm.quickAssign=false;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','population');
    localStorage.setItem('arkengine:auto-shelter:population:v1','18');
    localStorage.setItem('arkengine:auto-shelter:population-continuous:v1','false');
    localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(${JSON.stringify(f.campaign)}));
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(${JSON.stringify(f.construction)}));
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({...f.state,vaultNo:77,nextAt:0,note:'parent preparation fixture'})}));${extra}`;};
  for(const action of ['collect','stimpak','entry'])await t.test('十二月避难所停机重建：'+action+' 后升级训练跨格不关停也不重发',async()=>{
    await setupShelter(scene(`const s=sm.view.state,trainee=s.residents.find(person=>person.id===4);
      const room=s.rooms.find(room=>room.trainStat==='int');room.id=466;room.level=2;
      trainee.id=258;trainee.roomId=466;trainee.stats.int=5;trainee.training=.2;
      const partner=s.residents.find(person=>person.id===5);partner.id=956;
      const stored=${state};stored.parentPreparation={version:1,pairs:[{a:258,b:956,target:10,at:clock-86400000}]};
      stored.campaign.roles=[(${priorParentUpgrade.toString()})(clock)];
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(stored));
      ${action==='collect'?`s.rooms.find(room=>room.type==='scrap').stored=378;`:action==='stimpak'?`const cfg=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));
        cfg.medical=true;localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(cfg));s.residents.find(person=>person.id===1).hp=25;`:''}`));
    const stopped=`localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='false'`;
    await drive(`${stopped}||${state}?.campaign.roles.some(role=>role.id===258&&role.base===5)`,'next training cell or stop');
    const events=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`);
    const confirmed=events.findIndex(event=>event.type==='shelter-confirmed'&&event.data.kind===action);
    if(action!=='entry')assert.notEqual(confirmed,-1);
    assert.equal(await evaluate(stopped),false);
    assert.ok(events.slice(confirmed+1).some(event=>event.type==='shelter-training-adopted'&&event.data.roles.some(role=>role.id===258&&role.base===5)));
    const saved=await evaluate(`${state}.campaign.roles.filter(role=>role.id===258)`);assert.equal(saved.length,1);assert.equal(saved[0].upgradeUntil,undefined);
    if(action==='entry')assert.equal(await evaluate('sm.calls.length'),0);
    else assert.equal(await evaluate(`sm.calls.filter(call=>${action==='collect'?`call.type.startsWith('collect')`:`call.type==='stimpak'&&call.residentId===1`}).length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('发展提速：已达成的免费赛季档优先领取一次，同轮仍实际送训',async()=>{
    await setupShelter(scene(`sm.ui20261201=true;sm.view.state.season.points=60;`));
    await drive(`sm.calls.some(call=>call.type==='claim_season')&&sm.calls.some(call=>call.type==='assign'&&call.roomId===93)`,'train and collect',180);
    const calls=await evaluate('sm.calls');
    assert.equal(calls.filter(call=>call.type==='claim_season').length,1);
    assert.ok(calls.findIndex(call=>call.type==='claim_season')<calls.findIndex(call=>call.type==='assign'&&call.roomId===93));
  });
  const entryScene=(notice,quick)=>scene(`sm.quickAssign=${quick};sm.trainingEntryNotice=${JSON.stringify(notice)};
    const person=sm.view.state.residents.find(p=>p.id===4);person.id=327;person.name='周北辰';person.trainingByStat={end:1};
    for(const id of [5,6,7,327]){const candidate=sm.view.state.residents.find(p=>p.id===id);candidate.stats.cha=10;candidate.stats.end=9;}
    localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},parentPreparation:{version:1,pairs:[{a:5,b:327,at:clock,target:10},{a:6,b:7,at:clock,target:10}]}}));
    for(const id of [5,6,7])sm.view.state.residents.find(p=>p.id===id).stats.end=10;`);
  await t.test('父母定位恢复：未找到的本人没有原单，其他家长同轮实际送训',async()=>{
    await setupShelter(scene(`const stored=${state};stored.parentPreparation={version:1,pairs:[{a:4,b:5,at:clock,target:10},{a:6,b:7,at:clock,target:10}]};
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(stored));
      const render=renderShelter;window.renderShelter=()=>{render();for(const row of document.querySelectorAll('li'))
        if(row.querySelector('button')?.textContent.includes('培养居民4'))row.remove();};`));
    await drive(`sm.calls.some(call=>call.type==='assign'&&[5,6,7].includes(call.residentId)&&call.roomId===93)`,'another parent enters training',150);
    const events=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(event=>event.type==='shelter-resident-unlocated'&&event.data.residentId===4)`);
    assert.equal(events.length,1);assert.ok(events[0].data.retryAt>events[0].at);
    assert.equal(await evaluate(`sm.calls.some(call=>call.type==='assign'&&call.residentId===4)`),false);
  });
  for(const quick of [true,false])await t.test('十二月入训确认：耐力训练从100.0%开始，核对原居民后只送一次，快捷调岗='+quick,async()=>{
    await setupShelter(entryScene(true,quick));
    await drive(`document.querySelector('[role="alertdialog"] h2')?.textContent==='确认调动 #327 周北辰？'`,'original training dialog');
    assert.equal(await evaluate(`document.querySelector('[role="alertdialog"] [id]').textContent`),'耐力训练从 100.0% 开始。');
    await drive(`sm.view.state.residents.find(p=>p.id===327).roomId===92&&!${pending}`,'confirmed native training assignment',90);
    assert.equal(await evaluate(`sm.calls.filter(call=>call.type==='assign'&&call.residentId===327&&call.roomId===92).length`),1);
  });
  for(const text of ['魅力训练从 100.0% 开始','耐力训练从 101.0% 开始','耐力训练从 100.0% 开始；消耗 1 瓶汽水'])await t.test('十二月入训确认：不接受不匹配的说明 '+text,async()=>{
    await setupShelter(entryScene(text,true));
    await drive(`document.querySelector('[role="alertdialog"] h2')?.textContent==='确认调动 #327 周北辰？'`,'original training dialog');
    await drive(`!document.querySelector('[role="alertdialog"]')&&!${pending}`,'unexpected training notice cancelled',80);
    assert.equal(await evaluate(`sm.calls.filter(call=>call.residentId===327).length`),0);
  });
  await t.test('十二月留存训练：零进度与其他属性保留的完整说明只确认一次',async()=>{
    await setupShelter(entryScene('耐力训练从 0.0% 开始；其他属性的训练进度保留',true).replace('trainingByStat={end:1}','trainingByStat={end:0}'));
    await drive(`sm.view.state.residents.find(p=>p.id===327).roomId===92&&!${pending}`,'training entry with retained progress',100);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.residentId===327&&c.roomId===92).length`),1);
  });
  await t.test('十二月入训确认：重载后撤销十七分钟前未发送的327调岗，重新核对后只送一次',async()=>{
    await setupShelter(entryScene(true,true));
    await drive(`document.querySelector('[role="alertdialog"] h2')?.textContent==='确认调动 #327 周北辰？'`,'owned training preparation');
    const previous=await evaluate(`(()=>{const original=${pending};original.at-=17*60000;localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify(original));return original;})()`);
    assert.equal(previous.lifecycle.phase,'prepared');assert.equal(await evaluate(`sm.calls.filter(c=>c.residentId===327).length`),0);
    await reloadShelter();await drive(`sm.view.state.residents.find(p=>p.id===327).roomId===92&&!${pending}`,'old unsent entry replaced once',100);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.residentId===327&&c.roomId===92).length`),1);
    assert.ok(await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.some(e=>e.type==='shelter-preparation-recovered'&&e.data.operation===${JSON.stringify(previous.id)})`));
  });
  await t.test('发展提速：缺魅力训练室时先实际建房，不让普通赛季奖励占先',async()=>{
    await setupShelter(scene(`sm.ui20261201=true;sm.view.state.season.points=60;sm.view.state.rooms=sm.view.state.rooms.filter(room=>room.trainStat!=='cha');
      const config=JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'));Object.assign(config,{build:true,dig:true,upgrade:true});localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(config));`));
    await drive(`sm.calls.some(call=>call.type==='build'&&call.room==='training'&&call.trainStat==='cha')`,'funded training room starts',180);
    const calls=await evaluate('sm.calls');const build=calls.findIndex(call=>call.type==='build'),reward=calls.findIndex(call=>call.type==='claim_season');assert.ok(reward<0||reward>build);
  });
  for(const training of [true,false])await t.test('废料仓压开工：第一笔发展操作是'+(training?'急需的魅力训练室':'实际缓解溢出的仓库')+'而非回收补岗',async()=>{
    await setupShelter(scene(`sm.ui20261201=true;const s=sm.view.state;s.resources.scrap=8879;s.residents.find(p=>p.id===9).roomId=null;
      if(${training})s.rooms=s.rooms.filter(r=>r.trainStat!=='cha');
      const flags=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));Object.assign(flags,{training:${training},parentPreparation:${training}});localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(flags));
      const config=JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'));config.build=true;localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(config));`));
    await drive(`sm.calls.some(c=>['build','upgrade','assign'].includes(c.type))`,'first development action',180);
    const first=await evaluate(`sm.calls.find(c=>['build','upgrade','assign'].includes(c.type))`);
    assert.equal(first.type,'build',JSON.stringify(first));assert.equal(first.room,training?'training':'storage');if(training)assert.equal(first.trainStat,'cha');
  });
  for(const affordable of [true,false])await t.test('仓压与归队同时发生：歧义小队不领取，'+(affordable?'仍实际开工':'保留量不够开工时仍实际补岗'),async()=>{
    await setupShelter(scene(`sm.ui20261201=true;sm.modernQuestReturn=true;sm.duplicateQuestReturn=true;const s=sm.view.state;
      s.resources.scrap=8840;s.residents.find(p=>p.id===9).roomId=null;s.residents.find(p=>p.id===8).away={kind:'quest'};
      s.quests=[{id:91,questId:'w1',team:[8],status:'returning',returnAt:clock-1,snapshot:structuredClone(sm.view.env.quests[0])}];
      const flags=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));Object.assign(flags,{quests:true,training:false,parentPreparation:false});localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(flags));
      const config=JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'));Object.assign(config,{build:true,scrapReserve:${affordable?100:8840}});localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(config));`));
    await drive(`sm.calls.some(c=>['assign','build','upgrade'].includes(c.type))`,'independent development after ambiguous quest',150);
    const calls=await evaluate('sm.calls');assert.ok(!calls.some(c=>c.type==='quest_claim'));
    const first=calls.find(c=>['assign','build','upgrade'].includes(c.type));assert.equal(first.type,affordable?'build':'assign',JSON.stringify(first));
    assert.equal(affordable?first.room:first.roomId,affordable?'storage':4);
    assert.ok(await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.some(e=>e.type==='shelter-quest-claim-deferred'&&e.data.run===91)`));
  });
  await t.test('157生育接续：满属性原家庭先于闲置补岗，两人实际返回同一宿舍',async()=>{
    await setupShelter(scene(`const stored=JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'));
      stored.parentPreparation={version:1,pairs:[{a:8,b:9,at:clock,target:10}]};
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(stored));
      for(const parent of sm.view.state.residents.filter(person=>[8,9].includes(person.id))){
        parent.roomId=null;for(const stat of Object.keys(parent.stats))parent.stats[stat]=10;}
      const flags=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));
      flags.training=false;localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(flags));`));
    await drive(`sm.view.state.residents.filter(person=>[8,9].includes(person.id)).every(person=>person.roomId===7)`,
      'both original parents return to the same quarters',150);
    assert.deepEqual(await evaluate(`sm.calls.filter(call=>call.type==='assign'&&[8,9].includes(call.residentId)).map(call=>call.roomId)`),[7,7]);
  });
  await t.test('159滚动培养：老家庭毕业，发电替班先到岗，待训家长随后入感知训练室',async()=>{
    await setupShelter(scene(`const stored=JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'));
      stored.parentPreparation={version:1,pairs:[{a:8,b:9,at:clock,target:10},{a:4,b:5,at:clock,target:10}]};
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(stored));
      const s=sm.view.state;for(const p of s.residents.filter(p=>[4,5,8,9].includes(p.id)))for(const stat of Object.keys(p.stats))p.stats[stat]=10;
      s.residents.find(p=>p.id===4).stats.per=8;s.residents.find(p=>p.id===4).roomId=1;s.residents.find(p=>p.id===1).roomId=4;
      s.residents.find(p=>p.id===8).familyCooldownUntil=clock+3600000;`));
    await drive(`sm.calls.some(c=>c.type==='assign'&&c.residentId===4&&c.roomId===91)`,'single parent enters perception training after relief',180);
    const moves=await evaluate(`sm.calls.filter(c=>c.type==='assign').map(c=>[c.residentId,c.roomId])`);
    const cover=moves.findIndex(([id,room])=>id!==4&&room===1),train=moves.findIndex(([id,room])=>id===4&&room===91);
    assert.ok(cover>=0&&cover<train,JSON.stringify(moves));
    const stored=await evaluate(state);assert.ok(stored.families.some(f=>f.a===8&&f.b===9&&f.room===7));
    assert.equal(stored.parentPreparation.pairs.length,2);assert.ok(!stored.parentPreparation.pairs.some(f=>[8,9].includes(f.a)||[8,9].includes(f.b)));
  });
  await t.test('158深挖交班：替班先到医务室，原护士和伴侣再回同一宿舍',async()=>{
    await setupShelter(scene(`const stored=JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'));
      stored.parentPreparation={version:1,pairs:[{a:8,b:9,at:clock,target:10}]};
      stored.campaign.roles.push({id:8,room:301,role:'medical',at:clock});
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(stored));
      const flags=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));
      Object.assign(flags,{training:false,medical:true});localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(flags));
      const s=sm.view.state;s.digging={floor:40,doneAt:clock+3600000};s.rooms.push({...s.rooms[0],id:301,type:'medbay',floor:3,col:6,width:1,level:1});
      for(const parent of s.residents.filter(p=>[8,9].includes(p.id)))for(const stat of Object.keys(parent.stats))parent.stats[stat]=10;
      s.residents.find(p=>p.id===8).roomId=301;s.residents.find(p=>p.id===6).roomId=1;`));
    await drive(`sm.view.state.residents.filter(p=>[8,9].includes(p.id)).every(p=>p.roomId===7)`,'nurse and partner reunited after real relief',240);
    const moves=await evaluate(`sm.calls.filter(c=>c.type==='assign'&&(c.roomId===301||[8,9].includes(c.residentId))).map(c=>[c.residentId,c.roomId])`);
    assert.equal(moves.length,3);assert.equal(moves[0][1],301);assert.ok(![8,9].includes(moves[0][0]));assert.deepEqual(moves.slice(1),[[8,7],[9,7]]);
    assert.equal(await evaluate(`sm.view.state.residents.find(p=>p.id===${moves[0][0]}).roomId`),301);
    await drive(done,'completed shelter check after relief',180);
    const summary=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-check').at(-1)?.data`);
    assert.ok(summary?.constructionCheck?.basis);assert.ok(!Object.hasOwn(summary,'developmentNext'));
    assert.equal(summary.constructionCheck.materials.partsPerHour,0);
  });
  await t.test('157找不到单个居民：不发送该人调岗，下一位仍实际就业',async()=>{
    await setupShelter(scene(`localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      for(const person of sm.view.state.residents.filter(person=>[8,9].includes(person.id)))person.roomId=null;
      const render=renderShelter;window.renderShelter=()=>{render();for(const row of document.querySelectorAll('li'))
        if(row.querySelector('button')?.textContent.includes('培养居民8'))row.remove();};`));
    await drive(`sm.calls.some(call=>call.type==='assign'&&call.residentId===9)`,'next locatable worker employed',120);
    assert.equal(await evaluate(`sm.calls.some(call=>call.type==='assign'&&call.residentId===8)`),false);
    assert.ok(await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.some(event=>event.type==='shelter-resident-unlocated'&&event.data.residentId===8)`));
  });
  const revisit=async()=>{
    await pulse(1000);
    if(await evaluate(`location.pathname!=='/shelter'`))
      await evaluate(`document.querySelector('a[href="/shelter"]').click();`);
    await evaluate(`history.replaceState({},'','/shelter'+sm.fixtureSearch);`);
    await reloadShelter();
  };
  await t.test('父母预培养浏览器：旧父母未达10且同宿舍，未开始感情时退出并禁止重新配对',async()=>{
    await setupShelter(scene(`const cfg=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));
      cfg.training=false;localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(cfg));
      for(const person of sm.view.state.residents.filter(person=>[8,9].includes(person.id)))person.roomId=7;`));
    await drive(`sm.calls.some(call=>call.type==='assign'&&[8,9].includes(call.residentId)&&call.roomId===null)`,
      'unprepared parents leave quarters before new romance',180);
    await drive(done,'preparation gate settles',180);
    assert.equal(await evaluate(`sm.calls.some(call=>call.type==='assign'&&[8,9].includes(call.residentId)&&call.roomId===7)`),false);
    assert.ok(await evaluate(`sm.view.state.residents.filter(person=>[8,9].includes(person.id)).some(person=>person.roomId!==7)`));
    assert.equal(await evaluate(pending),null);
  });
  await t.test('父母预培养浏览器：两对分批训练、刷新保持、四人达标后实际开始生育安排',async()=>{
    await setupShelter(scene(`sm.confirmFamily=true;`));
    await drive(`${state}?.campaign.roles.some(r=>r.id===4&&r.preparation)&&!${pending}`,'first preparation receipt',180);
    const saved=await evaluate(`${state}.parentPreparation`),until=await evaluate(`${state}.campaign.roles.find(r=>r.id===4).until`);
    assert.deepEqual(saved.pairs.flatMap(f=>[f.a,f.b]),[4,5,6,7]);
    await evaluate('sm.view.state.residents.find(p=>p.id===4).training=.3;');await revisit();
    await drive(`${state}?.campaign.roles.some(r=>r.id===5&&r.preparation)&&!${pending}`,'original partner uses second seat',180);
    assert.equal(await evaluate(`${state}.campaign.roles.find(r=>r.id===4).until`),until);
    assert.equal(await evaluate(`sm.calls.some(c=>c.type==='assign'&&[6,7].includes(c.residentId)&&c.roomId===93)`),false);
    assert.equal(await evaluate(`sm.calls.some(c=>c.type==='assign'&&[4,5,6,7].includes(c.residentId)&&[5,7].includes(c.roomId))`),false);
    await evaluate(`sm.view.state.rooms.find(room=>room.id===93).width=2;`);await revisit();
    await drive(`[4,5,6,7].every(id=>${state}?.campaign.roles.some(r=>r.id===id&&r.preparation))&&!${pending}`,'both pairs use four confirmed seats',200);
    assert.deepEqual(await evaluate('sm.view.state.residents.filter(p=>p.roomId===93).map(p=>p.id)'),[4,5,6,7]);
    const checkpoint=await evaluate(`({view:sm.view,record:${state},clock})`);
    const view=checkpoint.view;view.serverTime=checkpoint.clock+12*3600000;view.state.lastSettledAt=view.serverTime;
    for(const person of view.state.residents.filter(p=>[4,5,6,7].includes(p.id))){person.stats.cha=10;person.training=0;}
    await setupShelter(scene(`sm.confirmFamily=true;sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({...checkpoint.record,nextAt:0})}));`));
    await drive(`[[4,5],[6,7]].some(([a,b])=>sm.view.state.residents.find(p=>p.id===a)?.romance?.partnerId===b&&sm.view.state.residents.find(p=>p.id===b)?.romance?.partnerId===a)`,
      'prepared original spouses start romance in the fixture',220);
    const after=await evaluate(state),graduates=[...after.families,...(after.parentPreparation.ready||[])];
    for(const pair of saved.pairs)assert.ok(graduates.some(f=>f.a===pair.a&&f.b===pair.b));
    assert.ok(after.parentPreparation.pairs.every(f=>![4,5,6,7].includes(f.a)&&![4,5,6,7].includes(f.b)));
    assert.ok(await evaluate('sm.view.state.residents.filter(p=>[4,5,6,7].includes(p.id)).every(p=>Object.values(p.stats).every(v=>v>=10))'));
  });

  await t.test('父母预培养浏览器：提交前断供撤销入训，恢复后不重复原请求',async()=>{
    await setupShelter(scene());
    await drive(`!!document.querySelector('[data-staff-dialog="4"]')`,'preparation dialog before supply changes',180);
    await evaluate('sm.view.state.resources.food=0;');
    await drive(done,'unsafe training cancelled',180);
    assert.equal(await evaluate(`sm.calls.some(c=>c.type==='assign'&&c.residentId===4&&c.roomId===93)`),false);
    await evaluate('sm.view.state.resources.food=1000;');await revisit();
    await drive(`${state}?.campaign.roles.some(r=>r.id===4&&r.preparation)&&!${pending}`,'training resumes with new safe read',180);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='assign'&&c.residentId===4&&c.roomId===93).length`),1);
  });

  await t.test('父母预培养浏览器：未知入训原单跨刷新保留，候选和用途不丢失、不重发',async()=>{
    await setupShelter(scene('sm.assignUnknown=true;'));
    await drive(`!!${pending}&&sm.calls.some(c=>c.type==='assign'&&c.residentId===4)`,'unknown preparation receipt',180);
    const original=await evaluate(pending),cohort=await evaluate(`${state}.parentPreparation`);
    assert.equal(original.before.campaign.choice.preparation,true);
    await revisit();await drive(done,'unknown preparation remains held',180);
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.deepEqual(await evaluate(`${state}.parentPreparation`),cohort);
    assert.equal(await evaluate(`sm.calls.filter(c=>c.type==='assign'&&c.residentId===4&&c.roomId===93).length`),1);
    assert.equal(await evaluate(`${state}.campaign.roles.some(r=>r.id===4)`),false,'unknown receipt cannot invent a confirmed role');
  });

  await t.test('父母预培养浏览器：旧配置自动兼容，预培养固定开启但居民训练可独立关闭',async()=>{
    const panel=`document.getElementById('ark-auto-expedition').shadowRoot`;
    await setupShelter(scene(`const cfg=JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'));
      delete cfg.parentPreparation;localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify(cfg));
      localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`));
    await pulse(1000);
    const settings=`['parentPreparation','training'].map(key=>{const field=${panel}.getElementById('shelter-campaign-'+key);return [field.checked,field.disabled]})`;
    assert.deepEqual(await evaluate(settings),[[true,true],[true,false]]);
    await evaluate(`${panel}.querySelector('[data-panel-section="shelter-campaign"]').open=true;`);
    await evaluate(`${panel}.getElementById('shelter-campaign-parentPreparation').checked=false;
      ${panel}.getElementById('shelter-campaign-training').click();
      ${panel}.getElementById('shelter-campaign-save').click();`);
    await reloadShelter();await pulse(1000);
    const saved=await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:campaign:v1'))`);
    assert.equal(saved.parentPreparation,true);assert.equal(saved.training,false);
    assert.deepEqual(await evaluate(settings),[[true,true],[false,false]]);
  });
}
