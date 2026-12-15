import assert from 'node:assert/strict';
import {fullRosterAllocationView,worldFurnaceView,worldGrowthView,worldLifeView,worldAcademyView,worldEconomyView,worldTransferView,worldTransferPoolView,worldSwapView,worldSwapPoolView,worldSwapStandbyView,industryView,researchView,syncWorldLevel} from './arkengine-shelter-campaign.fixture.mjs';
import {allocationSupplyScene} from './arkengine-shelter-allocation-supply.fixture.mjs';
import {recordedAllocation} from './arkengine-shelter.fixture.mjs';

export async function shelterProductionTests({t,setupShelter,reloadShelter,evaluate,pulse,drive}) {
  const panel = `document.getElementById('ark-auto-expedition').shadowRoot`;
  const state = `JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`;
  const pending = `JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))`;
  const moves = `sm.calls.filter(c=>c.type==='assign')`;
  const equips = `sm.calls.filter(c=>c.type==='equip')`;
  const done = `location.pathname==='/activities/expedition' && ${state}?.nextAt>clock`;
  const waiting = `${done}&&localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='true'&&${pending}!==null&&${state}.pendingReadOnly===${pending}.id`;
  const industry=`Object.assign(sm.view.state.rooms[0],{type:'smelter',width:5,floor:14,col:1});
    sm.view.state.resources.parts=26;sm.view.state.resources.scrap=37907;
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,worldGrowth:false,worldStaff:false,worldClaims:false,
      scrapReserve:200,partsReserve:5,scrapLimit:50000,partsLimit:100}));`;
  const worldToggles=`['growth','staff','claims'].map(name=>${panel}.getElementById('shelter-world-'+name).checked)`;
  const paused=`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`;
  const oldBudget={build:false,upgrade:false,dig:false,scrapReserve:300,partsReserve:50,scrapLimit:0,partsLimit:0};
  const budgetKey='arkengine:auto-shelter:construction:v1';
  for(const legacy of [false,true])await t.test(`大世界默认：${legacy?'旧版预算':'无建设配置'}三项开启，关掉刷新及应用推荐后不复开`,async()=>{
    await setupShelter(paused+(legacy?`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify(oldBudget)}));`:''));
    assert.deepEqual(await evaluate(worldToggles),[true,true,true]);
    await evaluate(`for(const name of ['growth','staff','claims'])${panel}.getElementById('shelter-world-'+name).checked=false;
      ${panel}.getElementById('shelter-development-save').click()`);
    await reloadShelter();assert.deepEqual(await evaluate(worldToggles),[false,false,false]);
    await evaluate(`${panel}.getElementById('shelter-preset').click()`);
    await reloadShelter();assert.deepEqual(await evaluate(worldToggles),[false,false,false]);
    if(legacy)assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}'))`),
      {...oldBudget,budgetMode:'daily',worldGrowth:false,worldStaff:false,worldClaims:false,worldLife:true});
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('大世界默认：旧配置只有受限领取时补全缺失项，建造升级下挖继续关闭',async()=>{
    await setupShelter(paused+`localStorage.setItem('${budgetKey}',JSON.stringify(${JSON.stringify({...oldBudget,worldClaims:true})}));`);
    assert.deepEqual(await evaluate(worldToggles),[true,true,true]);
    assert.deepEqual(await evaluate(`['build','upgrade','dig'].map(id=>${panel}.getElementById('shelter-'+id).checked)`),[false,false,false]);
  });
  await t.test('大世界避难所：新建筑能读档，展示热量和预留而不动资源、岗位和开关',async()=>{
    await setupShelter(industry);await drive(done,'world industry preview');
    const report=await evaluate(`${panel}.getElementById('shelter-world').textContent`);
    assert.match(report,/14层 15\/8/);assert.match(report,/缺 99.*3596 废料/);
    assert.match(report,/仅分析/);assert.match(report,/日缺/);
    assert.match(await evaluate(`${state}.note`),/仅分析/);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'true');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).dig`),true);
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界避难所：未确认原单只读留档，不重发也不另起操作',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[1,101],at:clock-60000,vaultNo:77,
      before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(waiting,'world pending preserved');
    await evaluate(`${panel}.getElementById('shelter-world-details').open=true`);
    await drive(`${panel}.getElementById('shelter-world-plan').textContent.includes('原操作仍待核对')`,'pending plan held');
    await evaluate(`${panel}.getElementById('shelter-layout-details').open=true`);
    await drive(`${panel}.getElementById('shelter-layout-plan').textContent.includes('原操作仍待核对')`,'pending layout held');
    assert.equal(await evaluate(`${pending}.id`),'old');assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界避难所：确认旧请求后不启动下一个动作，事件只提醒',async()=>{
    await setupShelter(industry+`sm.view.state.rooms[0].incident={kind:'fire'};sm.view.state.residents[0].outfitId=101;
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[1,101],at:clock-60000,vaultNo:77,
      before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(done,'world pending reconciled');assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(`${panel}.getElementById('shelter-world').textContent`),/1 个房间事件/);
  });
  const limited=industry+`sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
    sm.view.state.resources.scrap=500;sm.view.state.depth=7;sm.view.state.digging=null;
    const settings='arkengine:auto-shelter:construction:v1';
    localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),worldClaims:true,steelTarget:2}));`;
  const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
  const growthConfig={worldGrowth:true,worldStaff:true,build:true,upgrade:true,dig:true,budgetMode:'stock',
    scrapLimit:0,partsLimit:0,scrapReserve:100,partsReserve:0,steelTarget:10};
  const growth=(changes={},view=worldGrowthView())=>`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;
    sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;sm.ui20261121=true;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');localStorage.setItem('arkengine:auto-shelter:level-target:v1','auto');
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify(${JSON.stringify({...growthConfig,...changes})}));`;
  const growthText=`${panel}.getElementById('shelter-growth').textContent`;
  const reloadGrowth=async()=>{
    const expedition=await evaluate(`history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();
      ({runs:model.runs,burst:model.burst,nextId:model.nextId})`);
    await reloadShelter();
    await evaluate(`Object.assign(model,${JSON.stringify(expedition)});`);
  };
  const furnaceRescue=(defense,kind)=>growth()+`sm.endRescue=true;
    sm.view.state.rooms.find(room=>room.id===2001).incident={kind:'${kind}',hp:10,maxHp:10};
    localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,training:false,medical:false,
      radio:false,combatGear:false,defense:${defense},tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  await t.test('大世界救灾：200人冶炼炉漏水先救援，核实回执后才恢复发展',async()=>{
    await setupShelter(furnaceRescue(true,'leak'));
    await drive(`${events}.some(event=>event.type==='shelter-rescue-result')`,'world furnace rescue verified',45);
    assert.equal(await evaluate('sm.view.state.residents.length'),200);
    assert.equal(await evaluate('sm.calls[0].type'),'rescue_incident');
    assert.equal(await evaluate('sm.calls[0].roomId'),2001);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).incident'),null);
    await drive(done,'world development resumes',140);
    assert.equal(await evaluate(`sm.calls.filter(action=>action.type==='rescue_incident').length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界救灾：人工调岗跨刷新保留，事件结束后下一次救援不被永久拦截',async()=>{
    await setupShelter(furnaceRescue(true,'leak')+`sm.fixtureSearch=location.search;sm.endRescue=false;sm.rescueNoProgress=true;`);
    await drive(done,'world native batch has no progress',60);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident']);
    await evaluate(`(async()=>{await shelterAct({type:'assign',residentId:1,roomId:null});clock=${state}.nextAt+60000;})()`);
    await reloadGrowth();await drive(done,'manual worker remains outside the leak',60);
    assert.equal(await evaluate('sm.view.state.residents[0].roomId'),null);
    assert.deepEqual(await evaluate(`${state}.campaign.defenseManual`),[1]);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident','assign']);
    await evaluate(`sm.view.state.rooms.find(room=>room.id===2001).incident=null;sm.view.switches.frozen=true;clock=${state}.nextAt;`);
    await reloadGrowth();await drive(done,'observe end of world leak',60);
    assert.deepEqual(await evaluate(`${state}.campaign.defenseManual`),[]);
    await evaluate(`sm.view.switches.frozen=false;sm.view.state.rooms.find(room=>room.id===2001).incident={kind:'fire',hp:5,maxHp:5};clock=${state}.nextAt;`);
    await reloadGrowth();await drive(done,'next world incident allows another native batch',60);
    assert.deepEqual(await evaluate('sm.calls.map(call=>call.type)'),['rescue_incident','assign','rescue_incident']);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界救灾：关闭救援、未知事件与维护时不调人或建设',async()=>{
    for(const scene of [furnaceRescue(false,'fire'),furnaceRescue(true,'unknown'),furnaceRescue(true,'rats')+'sm.view.switches.frozen=true;']){
      await setupShelter(scene);await drive(done,'world incident requires manual action',35);
      assert.deepEqual(await evaluate('sm.calls'),[]);
    }
  });
  const growthSave=`${panel}.getElementById('shelter-development-save').click()`;
  const lifeConfig={build:false,upgrade:false,dig:false,worldLife:true,worldFamily:true,steelTarget:0};
  await t.test('批量练级：大世界200人只在受限领取授权后调整一岗，按新快照记录经验估算',async()=>{
    const inspect=`${events}.filter(event=>event.type==='shelter-check').at(-1).data.batchLearning`;
    for(const worldClaims of [false,true]){
      await setupShelter(growth({...lifeConfig,worldClaims},worldLifeView())+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
      await drive(done,'world batch authorization',95);
      assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),worldClaims?['assign']:[],await evaluate(growthText));
      const summary=await evaluate(inspect);
      assert.equal(summary.hours,6);assert.equal(summary.learners,196);
      assert.equal(summary.finishers,0);
      assert.equal(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent.includes('集中练级仅估算，未开启：大世界受限领取')`),!worldClaims);
      assert.equal(summary.xp,worldClaims?884:866);
      assert.deepEqual(summary.blocked,[{key:'scrap',missing:1376}]);
      assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/在岗最接近满级（按 6 小时估算，同房共享批次）：\n#\d+/);
      assert.equal(JSON.stringify(summary).includes('房 #'),false);
      assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/练级优先核对废料：若能腾出 1376 容量.*点收取经验/);
      assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('整批复查：大世界有仓位时按下一刻预约，机器人、关闭授权或放不下整批不提前',async()=>{
    for(const mode of ['ready','robot','full','off']){
      const view=worldLifeView();view.state.rooms[0].stored=188;
      if(mode==='robot')view.state.handies=[{floor:1}];
      if(mode==='full')view.state.resources.power=16750-188;
      await setupShelter(growth({...lifeConfig,worldGrowth:false,worldClaims:mode!=='off'},view));
      await drive(done,'world batch check '+mode,45);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      const next=await evaluate(`${state}.nextAt-clock`);
      if(mode==='ready')assert.ok(next>500000&&next<=602000,String(next));
      else assert.ok(next>800000,mode+': '+next);
    }
  });
  const familyMode=`localStorage.setItem('arkengine:auto-shelter:staff:v1','population');`;
  const trainingMode=`localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,
    training:true,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  await t.test('长期发展：人口模式满员预备亲本，确认后保存并分轮入住，不消费或退休',async()=>{
    await setupShelter(growth(lifeConfig,worldLifeView())+familyMode);
    await drive(done,'first partner');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['assign'],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldDuties[0].partner`),200);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/在世 200\/200/);
    await evaluate('clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(`sm.calls.length>=2&&${done}&&!${pending}`,'second partner');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId])'),[['assign',199],['assign',200]]);
    assert.equal(await evaluate(`${state}.worldDuties.length`),2);
  });
  await t.test('长期发展：在训记录、毕业按实际空位返岗，不消费经验课程',async()=>{
    await setupShelter(growth(lifeConfig,worldLifeView(true))+trainingMode);
    await drive(done,'student');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,5001]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldDuties[0].stat`),'end');
    await evaluate('sm.view.state.residents.at(-2).stats.end=10;clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(`sm.calls.length>=2&&${done}&&!${pending}`,'return student');
    assert.equal(await evaluate(`${state}.worldDuties.length`),0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId])'),[['assign',199],['assign',199]]);
  });
  await t.test('训练室巡检：旧档两人占席，一人转训、另一人返岗，刷新后接续且不重复',async()=>{
    const view=worldLifeView(true),s=view.state;
    s.rooms.push({...s.rooms.at(-1),id:5002,col:3,trainStat:'int'});
    for(const p of s.residents.slice(-2)){p.roomId=5001;p.stats.end=10;}
    s.residents.at(-2).stats.int=9;
    await setupShelter(growth(lifeConfig,syncWorldLevel(view))+trainingMode+'sm.fixtureSearch=location.search;');
    await drive(done,'graduate transfers to intelligence');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId,a.roomId])'),[['assign',199,5002]]);
    assert.equal(await evaluate(`${state}.worldDuties[0].origin`),null);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'second graduate goes to work');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199],['assign',200]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.calls[1].roomId)?.type'),'scrap');
    await evaluate(`sm.view.state.residents.at(-2).stats.int=10;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'transfer graduates');
    assert.equal(await evaluate(`${state}.worldDuties.length`),0);
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199],['assign',200],['assign',199]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('训练室巡检：只在返岗确认后释放旧训练预约，其他居民的记录不动',async()=>{
    const view=worldLifeView(true),p=view.state.residents.at(-2);
    p.roomId=5001;p.stats.end=10;
    await setupShelter(growth(lifeConfig,view)+trainingMode+`
      const roles=[{id:199,room:5001,role:'training',stat:'end',base:9,at:clock-60000},{id:200,room:99,role:'medical',at:clock-60000}];
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:77,nextAt:0,note:'旧训练',campaign:{roles,trips:[],attempts:[],heals:[],trainingRest:[]}}));`);
    await drive(done,'legacy training finished');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199]]);
    assert.deepEqual(await evaluate(`${state}.campaign.roles.map(r=>r.id)`),[200]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('训练室巡检：长期发展关闭时只提示本项已满和锁定人数，保留课程',async()=>{
    const view=worldLifeView(true);
    for(const p of view.state.residents.slice(-2)){p.roomId=5001;p.stats.end=10;}
    view.state.residents.at(-1).locked=true;
    await setupShelter(growth({...lifeConfig,worldLife:false},view)+trainingMode);
    await drive(done,'training control disabled');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/本项已满 2 人，七项全满 2 人，已锁定 1 人.*长期发展/);
    assert.deepEqual(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.industrySnapshot.trainingCheck`),
      {completed:2,full:2,locked:1,missing:['长期发展']});
  });
  await t.test('长期发展：七项各六格三级，使用第15席并只读展开7天和30天库存',async()=>{
    const view=worldAcademyView();
    for(const room of view.state.rooms.filter(room=>room.type==='training'&&room.col===2))room.width=6;
    view.state.rooms=view.state.rooms.filter(room=>room.type!=='training'||room.col===2);
    for(const person of view.state.residents)if(person.roomId===5002)person.roomId=5001;
    await setupShelter(growth(lifeConfig,syncWorldLevel(view))+trainingMode);
    await drive(done,'existing training seats');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,5003]],await evaluate(growthText));
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/训练室 42 格（三级 42 格）.*\/84 席/);
    assert.match(await evaluate(`${panel}.getElementById('shelter-lifecycle-report').textContent`),/基础生产练级：未满级在岗 \d+ 人.*6 小时/);
    await evaluate(`${panel}.getElementById('shelter-outlook-details').open=true`);
    const report=`${panel}.getElementById('shelter-outlook-plan').textContent`;
    await drive(`${report}.includes('检查快照')`,'outlook panel');
    assert.match(await evaluate(report),/训练室42格[\s\S]*第 7 天预计库存[\s\S]*第 30 天预计库存/);
    const summary=await evaluate(`${events}.find(entry=>entry.type==='shelter-check').data.industrySnapshot.life`);
    assert.equal(summary.population,200);assert.equal(summary.training.length,7);
    assert.equal(summary.training.reduce((total,row)=>total+row.top,0),42);
    assert.equal(Object.values(summary.jobs).reduce((total,count)=>total+count,0),summary.home);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('长期发展：缺省开启，满属性家庭独立授权，手动关闭后刷新仍关闭',async()=>{
    const controls=`['world-life','world-family'].map(id=>${panel}.getElementById('shelter-'+id))`;
    await setupShelter(paused+growth({},worldLifeView()));
    assert.deepEqual(await evaluate(`${controls}.map(element=>element.checked)`),[true,false]);
    for(const checked of [true,false]){
      await evaluate(`${controls}.forEach(element=>element.checked=${checked});${growthSave}`);
      await reloadShelter();assert.deepEqual(await evaluate(`${controls}.map(element=>element.checked)`),[checked,checked]);
    }
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  const checkGrowth=async(type,scrap,parts=0)=>{
    await drive(done,'world '+type);
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),[type],await evaluate(`[${state}.note,${growthText}].join(' / ')`));
    assert.equal(await evaluate(pending),null);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[37907-scrap,26-parts]);
    assert.deepEqual(await evaluate(`(${state}.constructionLedger||[]).map(entry=>[entry.scrap,entry.parts])`),scrap?[[scrap,parts]]:[]);
  };
  await t.test('大世界持续发展：满编建首港，扣费一次，完工下一轮只补岗不重建',async()=>{
    await setupShelter(growth());await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.room,action.floor,action.col])'),[['drone_bay',25,6]]);
    assert.match(await evaluate(`${state}.note`),/工程已确认/);
    await evaluate(`clock+=660000;sm.view.state.lastSettledAt=clock;sm.view.progress.score++;`);
    await drive(`sm.calls.length>1&&${done}&&!${pending}`,'completed port staffed');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['build','assign']);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.match(await evaluate(growthText),/施工 0\/4/);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  await t.test('三星商队：报价未知时暂停付费工程，满项学员仍可返岗',async()=>{
    await setupShelter(growth({steelTarget:0,upgrade:false,dig:false,worldPriority:'drone_bay'},worldGrowthView())+'sm.caravan={offers:[]};');
    await drive(done,'hold construction without a quote');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    const view=worldLifeView(true),student=view.state.residents.at(-2);
    student.stats.end=10;
    student.roomId=5001;
    await setupShelter(growth(lifeConfig,view)+trainingMode+'sm.caravan={offers:[]};');
    await drive(done,'graduate returns despite missing quote');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.residentId])'),[['assign',199]]);
    assert.equal(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.calls[0].roomId)?.type'),'scrap');
  });
  await t.test('三星商队：200人避难所按今日订单锁料，已交付才释放工程本金',async()=>{
    const view=worldGrowthView();
    await setupShelter(growth({steelTarget:0,scrapReserve:34800,upgrade:false,dig:false,worldPriority:'drone_bay'},view)+`
      sm.caravan={offers:[{slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,caravanReserve:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`);
    await drive(done,'world materials reserved');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.match(await evaluate(`${panel}.getElementById('shelter-world').textContent`),/还缺 0 废料、24 零件/);
    await evaluate(`sm.caravan.offers[0].delivered=true;clock+=1000000;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(done,'world order released');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.room])'),[['build','drone_bay']]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36907);
  });
  const demandScene=(changes={})=>{
    const view=worldGrowthView();
    return growth({worldIndustry:true,steelTarget:2,worldPriority:'drone_bay',upgrade:false,dig:false,
      scrapReserve:36500,...changes},view)+`sm.industry=${JSON.stringify(industryView(view))};`;
  };
  const industryText=`${panel}.getElementById('shelter-world').textContent`;
  const disasterScene=(type,hours=2)=>{
    const view=worldGrowthView(),prepEndsAt=view.serverTime+hours*3600000;
    view.env.disaster={type,prepEndsAt,peakEndsAt:prepEndsAt+21600000};
    view.env.unlockedTechs.push('tech_surface_defense');
    return growth({worldLife:true,worldClaims:true,worldPriority:'drone_bay',steelTarget:0},view);
  };
  await t.test('灾前准备：极寒前只补一个发电岗，按整批核算高峰前电力',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+`
      const readStormView=window.shelterData;
      window.shelterData=()=>{const view=readStormView();sm.stormAt=view.serverTime;return view;};`);
    await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.residentId,row.roomId])'),[[200,1]]);
    const hours=await evaluate('(sm.view.env.disaster.prepEndsAt-sm.stormAt)/3600000');
    assert.ok(hours>16/6&&hours<=2.8);
    const forecast=Math.floor(1000+12*189-313*hours);
    assert.match(await evaluate(industryText),/极寒[\s\S]*储备目标 3005/);
    assert.ok((await evaluate(industryText)).includes(`高峰前可存 ${forecast}，距目标差 ${3005-forecast}。`));
  });
  await t.test('灾后恢复：刷新后先等实际入仓，再撤临时发电岗，下一轮只建一次港口',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+'sm.fixtureSearch=location.search;');await checkGrowth('assign',0);
    assert.equal(await evaluate(`${state}.worldDuties[0].disaster`),'deep_freeze');
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;delete sm.view.env.disaster;
      sm.view.state.lastSettledAt=clock;sm.view.state.resources.power=625;`);
    await reloadGrowth();await drive(done,'restock before releasing the worker');
    assert.match(await evaluate(growthText),/灾后.*电力 625\/626/);
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.power=1000;');
    await pulse();await drive(done,'release the temporary worker');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',200,1],['assign',200,null]],await evaluate(growthText));
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;');await pulse();await drive(done,'restart construction');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','assign','build']);
    assert.equal(await evaluate('sm.calls[2].room'),'drone_bay');
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36907);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`model.calls.some(call=>call.type==='dispatch')`),false);
  });
  await t.test('灾后恢复：没有调岗的虫潮也记住高峰，维修只提示，实存不足不建港',async()=>{
    const view=worldGrowthView();
    view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime-60000,peakEndsAt:view.serverTime+1200000};
    view.state.resources.water=399;view.state.rooms.find(room=>room.type==='water').damaged=true;
    await setupShelter(growth({worldPriority:'drone_bay',worldStaff:false,upgrade:false,dig:false},view)+'sm.fixtureSearch=location.search;');
    await drive(done,'remember peak');assert.equal(await evaluate(`${state}.worldPeakEndsAt`),view.env.disaster.peakEndsAt);
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;delete sm.view.env.disaster;sm.view.state.lastSettledAt=clock;
      const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),worldStaff:true}));
      history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'peak gone, low water');
    assert.match(await evaluate(growthText),/灾后.*净水 399\/400/);
    assert.match(await evaluate(industryText),/手动维修.*净水站/);
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('灾后交接：新预警覆盖预报并刷新后，仍保护上轮食物底线，入仓才复工',async()=>{
    const view=worldGrowthView(),end=view.serverTime+1200000;
    view.env.disaster={type:'insect_swarm',prepEndsAt:view.serverTime-60000,peakEndsAt:end};
    view.state.resources.food=399;
    await setupShelter(growth({worldPriority:'drone_bay',worldStaff:false,upgrade:false,dig:false},view)+'sm.fixtureSearch=location.search;');
    await drive(done,'record first peak');assert.equal(await evaluate(`${state}.worldPeakEndsAt`),end);
    await evaluate(`clock=${end}+60000;sm.view.state.lastSettledAt=clock;
      sm.view.env.disaster={type:'insect_swarm',prepEndsAt:clock+23*3600000,peakEndsAt:clock+25*3600000};
      const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),worldStaff:true}));
      history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'next warning must preserve recovery');
    assert.equal(await evaluate(`${state}.worldLastPeakEndsAt`),end);
    assert.match(await evaluate(growthText),/食物 399\/400/);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock+=1000000;sm.view.state.lastSettledAt=clock;history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'recheck saved prior end');assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.food=400;');
    await pulse();await drive(done,'resume port after restock');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.room)'),['drone_bay']);
  });
  await t.test('灾后恢复：补岗原单未知，刷新后保留原请求，未确认不记入临时岗',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8)+'sm.assignUnknown=true;');
    await drive(`${moves}.length===1`,'unconfirmed temporary assignment');
    const original=await evaluate(pending);assert.equal(original.before.worldDuty.disaster,'deep_freeze');
    await reloadShelter();await drive(waiting,'preserve pending temporary assignment');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate(`${state}.worldDuties?.length??0`),0);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('灾后恢复：人工换岗优先，清除旧回执不把人调回待命',async()=>{
    await setupShelter(disasterScene('deep_freeze',2.8));await checkGrowth('assign',0);
    await evaluate(`clock=sm.view.env.disaster.peakEndsAt;sm.view.state.lastSettledAt=clock;
      sm.view.state.residents.at(-1).roomId=4;`);
    await pulse();await drive(done,'respect manual reassignment');
    assert.deepEqual(await evaluate(`${state}.worldDuties`),[]);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId'),4);
    assert.equal(await evaluate(`${moves}.length`),1);
  });
  for(const [type,facility,cost] of [['radiation_storm','air_scrubber',800],['insect_swarm','surface_turret',950]])
    await t.test('灾前准备：'+type+'优先建设已授权设施，只支付一笔',async()=>{
      await setupShelter(disasterScene(type));await checkGrowth('build',cost);
      assert.equal(await evaluate('sm.calls[0].room'),facility);
    });
  await t.test('灾前准备：建港窗口打开后进入极寒高峰，确认前撤销',async()=>{
    await setupShelter(growth({worldPriority:'drone_bay'}));
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'world build before cold peak');
    await evaluate(`sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock,peakEndsAt:clock+3600000};clock+=3000`);
    await drive(done,'cold peak cancels build');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.equal(await evaluate(pending),null);
  });
  const researchText=`${panel}.getElementById('shelter-research-report').textContent`;
  const researchScene=(changes={})=>{
    const view=worldGrowthView();view.env.unlockedTechs=['tech_thermal_t1','tech_grid_stabilizer'];
    return growth({worldResearch:true,worldPriority:'awakening_pod',steelTarget:0,build:false,dig:false,upgrade:false,
      ...changes},view)+`sm.industry=${JSON.stringify(researchView(view))};`;
  };
  await t.test('科技优先级：独立保存，不打开建设或按需备料，取消后隐藏',async()=>{
    await setupShelter(paused+growth({build:false,worldGrowth:false}));
    const check=`${panel}.getElementById('shelter-world-research')`;
    assert.equal(await evaluate(check+'.checked'),false);
    for(const value of [true,false]){
      await evaluate(`${check}.checked=${value};${growthSave}`);
      await reloadShelter();
      assert.equal(await evaluate(check+'.checked'),value);
      assert.equal(await evaluate(`${panel}.getElementById('shelter-research-details').hidden`),!value);
      assert.deepEqual(await evaluate(`['world-growth','build','world-industry'].map(k=>${panel}.getElementById('shelter-'+k).checked)`),[false,false,false]);
    }
  });
  for(const dynamic of [false,true])await t.test('科技优先级：'+(dynamic?'与按需备料共享快照':'关闭持续发展仍可分析')+'，仅查一次不消费',async()=>{
    await setupShelter(researchScene({worldGrowth:dynamic,worldIndustry:dynamic,worldStaff:false,worldClaims:false}));
    await drive(done,'technology preview');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(researchText),/下一项 · 星核装备精工（可手动研发）[\s\S]*13 钢.*缺 10 钢/);
    if(dynamic)assert.match(await evaluate(industryText),/科技尚需 13 钢/);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-research-details').hidden`),false);
  });
  await t.test('科技优先级：单独分析失败不改变已授权首港建设',async()=>{
    await setupShelter(growth({worldResearch:true,worldPriority:'drone_bay'})+'sm.industryStatus=503;');
    await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(researchText),/过期或读取失败/);
  });
  await t.test('按需备料：默认关闭，保存和刷新保留设置，不改变固定份数',async()=>{
    await setupShelter(paused+growth());
    const check=`${panel}.getElementById('shelter-world-industry')`;
    assert.equal(await evaluate(check+'.checked'),false);
    for(const value of [true,false]){
      await evaluate(`${check}.checked=${value};${growthSave}`);
      await reloadShelter();
      assert.equal(await evaluate(check+'.checked'),value);
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('${budgetKey}')).steelTarget`),10);
    }
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
  });
  await t.test('按需备料：只读工坊，缺两钢时留料，背包补齐下一轮建港',async()=>{
    await setupShelter(demandScene());await drive(done,'reserve steel');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(industryText),/背包 0，缺 2.*待做 2 份/);
    assert.match(await evaluate(industryText),/现货可手动加工 2 钢/);
    await evaluate('sm.industry.tech.balances.alloySteel=sm.industry.craft.specialties[0].owned=2;clock+=1000000;sm.view.state.lastSettledAt=clock;');
    await pulse();await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET','GET']);
    assert.match(await evaluate(industryText),/背包 2，缺 0.*已备齐/);
  });
  await t.test('按需备料：工坊查询失败时不解锁预算、不重试、不提交',async()=>{
    await setupShelter(demandScene({scrapReserve:100})+'sm.industryStatus=503;');
    await drive(done,'industry read failed');
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/工坊.*暂缓工程/);
  });
  await t.test('按需备料：首港科技已解锁且成品目标为空，无需查询工坊也能建设',async()=>{
    await setupShelter(demandScene({steelTarget:0})+'sm.industryStatus=503;');
    await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.industryReads?.length??0'),0);
  });
  const worldCaravan=(delivered,changes={})=>{
    const view=worldGrowthView();view.state.daily.counters={caravan:0};
    for(const item of view.state.items)Object.assign(item,{slot:'outfit',tier:3});
    return growth({steelTarget:0,upgrade:false,dig:false,worldPriority:'drone_bay',budgetMode:'daily',scrapLimit:3000,partsLimit:50,...changes},view)+`
      sm.supplyMode='supplies';sm.caravanFallback={boundSoda:1,item:'六档装备',scrap:576,parts:10};
      sm.caravan={offers:[{slot:1,difficulty:1,scrap:960,parts:16,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:5}},
        {slot:2,difficulty:2,scrap:1920,parts:33,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:5}},
        {slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:${delivered},canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,caravanReserve:true,caravanSoda:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  };
  await t.test('三星商队：26 零件时不抢日额建港，补到 50 只交三星并按全价记一次',async()=>{
    await setupShelter(worldCaravan(false));await drive(done,'protect pending caravan budget');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/本轮可用 120 废料、0 零件[\s\S]*先交三星/);
    await evaluate('sm.view.state.resources.parts=50;clock+=1000000;sm.view.state.lastSettledAt=clock;');
    await pulse();await drive(done,'spend protected caravan budget');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.slot,row.rewardMode])'),[['caravan',8,'supplies']]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>[row.scrap,row.parts])`),[[2880,50]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[35603,10]);
    assert.match(await evaluate(growthText),/一星.*全额还差 960 废料、16 零件/);
  });
  await t.test('按需备料：先交三星再以真实余料计算工业缺口，仍不交低星',async()=>{
    await setupShelter(worldCaravan(false,{worldIndustry:true,steelTarget:2})+
      `sm.industry=${JSON.stringify(industryView(worldGrowthView()))};sm.view.state.resources.parts=50;`);
    await drive(done,'caravan before flexible industrial targets');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.slot])'),[['caravan',8]]);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.match(await evaluate(industryText),/另留 24 零件（缺 14）/);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>[row.scrap,row.parts])`),[[2880,50]]);
  });
  await t.test('低星商队：三星已手动交付时面板按剩余额度建议一星，不交低星单',async()=>{
    await setupShelter(worldCaravan(true,{build:false}));await drive(done,'lower star preview');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.match(await evaluate(growthText),/只读补给建议.*可用 2000 废料、26 零件[\s\S]*一星.*可手动考虑[\s\S]*二星.*差 0 废料、7 零件/);
  });
  const scoutMode=`localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:true,sodaEfficiency:true,quests:false,
    training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`;
  await t.test('首格联动：核对三星留料和工坊后才派新探险，不提前交单或抢走唯一值班人',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    for(const person of view.state.residents)person.locked=person.id!==200;
    await setupShelter(growth({worldPriority:'drone_bay',worldIndustry:true,steelTarget:2,upgrade:false,dig:false},view)+
      scoutMode.replace('explore:true','explore:true,caravanReserve:true')+`
      sm.industry=${JSON.stringify(industryView(view))};
      sm.caravan={offers:[{slot:8,difficulty:3,scrap:2880,parts:50,reward:0,delivered:false,canChooseSupplies:true,supplies:{itemTier:6,boundSoda:1}}]};`);
    await drive(done,'reserve only after checking both sources',160);
    assert.deepEqual(await evaluate('sm.industryReads'),['GET']);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.room])'),[['build','drone_bay']],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),4);assert.equal(await evaluate(pending),null);
  });
  await t.test('首格联动：先补整批更早的回收站，再建港和值班，普通探险不抽走两名必要居民',async()=>{
    const view=worldEconomyView(true),config={...lifeConfig,build:true,worldPriority:'drone_bay',worldClaims:true,budgetMode:'daily',scrapLimit:1000};
    view.state.resources.scrap=1300;view.state.resources.stimpak=4;view.drops.minMinutes=120;
    view.state.residents.at(-2).stats.end=5;view.state.rooms.find(room=>room.id===12).stored=90;
    await setupShelter(growth(config,view)+scoutMode+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'reserve worker and restore recycling',160);
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',199,12]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),1300);
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;');await pulse();await drive(done,'build staffed port');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','build'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[1].room'),'drone_bay');
    await evaluate('clock+=1000000;sm.view.state.lastSettledAt=clock;sm.view.progress.score++;');await pulse();
    await drive(done,'staff before exploring');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['assign','build','assign'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[2].residentId'),200);
    assert.equal(await evaluate('sm.view.state.residents.at(-1).roomId===sm.view.state.rooms.at(-1).id'),true);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>row.scrap)`),[1000]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),300);assert.equal(await evaluate(pending),null);
  });
  await t.test('首格联动：有替补时普通探险照常出发，剩余人员仍可建港',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    for(const person of view.state.residents)if(person.id<199)person.locked=true;else person.roomId=null;
    await setupShelter(growth({worldPriority:'drone_bay',steelTarget:0},view)+scoutMode);
    await drive(done,'scout with a spare worker',160);
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['explore_start','build'],await evaluate(growthText));
    assert.equal(await evaluate('sm.calls[1].room'),'drone_bay');assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界联动：满编补派后仍能逐房收料和建设，保留两针且不重复记账',async()=>{
    const view=worldGrowthView();view.state.resources.stimpak=4;view.drops.minMinutes=120;
    view.state.rooms.find(room=>room.id===2001).stored=9;
    await setupShelter(growth({worldClaims:true},view)+`sm.resultMessages={collect:'收到 8 零件'};
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:true,sodaEfficiency:true,quests:false,
        training:false,medical:false,radio:false,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:6}));`);
    await drive(done,'world expedition then collect and build',160);
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['explore_start','collect','build']);
    assert.equal(await evaluate('sm.calls[0].abyss'),false);
    assert.deepEqual(await evaluate('[sm.view.state.resources.stimpak,sm.view.state.resources.parts,sm.view.state.resources.scrap]'),[2,34,36907]);
    assert.deepEqual(await evaluate(`${state}.campaign.trips.map(trip=>trip.hours)`),[2]);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(row=>row.scrap)`),[1000]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界持续发展：合并一级仓库，按目标列和新增格数确认',async()=>{
    await setupShelter(growth({worldStaff:false,dig:false,upgrade:false})+'sm.mergeStorage=true;');
    await checkGrowth('build',96);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2004).width'),2);
  });
  await t.test('大世界持续发展：先收实有整批，再按新库存提交一项工程',async()=>{
    const view=worldGrowthView();view.state.rooms.find(room=>room.id===2001).stored=9;
    await setupShelter(growth({worldClaims:true},view)+`sm.resultMessages={collect:'收到 8 零件'};`);
    await drive(done,'world collect then build');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['collect','build'],await evaluate(`${state}.note`));
    assert.equal(await evaluate('sm.view.state.resources.parts'),34);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2001).stored'),1);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界持续发展：展开管理、二次确认升级仓库',async()=>{
    await setupShelter(growth({build:false,dig:false})+'sm.collapsedManagement=true;');await checkGrowth('upgrade',200);
    assert.equal(await evaluate('sm.calls[0].roomId'),2004);
    assert.ok(await evaluate('sm.view.state.rooms.find(room=>room.id===2004).upgradeAt>clock'));
  });
  const upgradeScene=growth({build:false,dig:false})+`sm.collapsedManagement=true;`;
  await t.test('大世界升级复核：原生确认后回执晚到，等到新快照再记账，无五分钟误停',async()=>{
    await setupShelter(upgradeScene+`
      const previous=window.fetch;
      window.fetch=(url,options)=>{
        const response=previous(url,options);
        if(url==='/api/shelter/action')return response.then(r=>new Promise(resolve=>{sm.releaseUpgrade=()=>resolve(r);}));
        if(url==='/api/shelter'&&sm.upgradeReleased)sm.readAfterUpgrade=true;
        return response;
      };`);
    await drive('!!sm.releaseUpgrade','pending upgrade response');
    for(let i=0;i<8;i++)await pulse(1000);
    assert.ok(await evaluate(`${pending}?.kind==='upgrade'&&${state}.pendingReadOnly!==${pending}.id`));
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    await evaluate('sm.upgradeReleased=true;sm.releaseUpgrade();');
    await checkGrowth('upgrade',200);
    assert.equal(await evaluate('sm.readAfterUpgrade'),true);
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
  });
  await t.test('大世界升级复核：收到回执后首份快照仍是旧仓库，短等重读，不重发',async()=>{
    await setupShelter(upgradeScene+`
      const previous=window.fetch,before=structuredClone(sm.view);
      sm.afterUpgradeReads=0;
      window.fetch=(url,options)=>{
        if(url==='/api/shelter'&&sm.calls.length&&++sm.afterUpgradeReads===1)
          return Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock}),{headers:{'Content-Type':'application/json'}}));
        return previous(url,options);
      };`);
    await checkGrowth('upgrade',200);
    assert.ok(await evaluate('sm.afterUpgradeReads>=2'));
    assert.equal(await evaluate(`${events}.some(e=>e.type==='shelter-check'&&e.data.pendingReadOnly)`),false);
  });
  await t.test('大世界升级复核：没有成功凭据时限时返回，保留原单且不重发',async()=>{
    await setupShelter(upgradeScene+`sm.mode='unknown';`);
    await drive(waiting,'unknown world upgrade');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['upgrade']);
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    assert.equal(await evaluate(`${pending}.kind`),'upgrade');
    assert.ok(await evaluate(`clock-${pending}.lifecycle.boundAt<60000`));
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(waiting,'unknown world upgrade recheck');
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界升级复核：刷新后先核实保留的仓库升级，再恢复普通探险，不重复扣料',async()=>{
    await setupShelter(upgradeScene+scoutMode+`sm.fixtureSearch=location.search;sm.view.drops.minMinutes=120;
      const previous=window.fetch,before=structuredClone(sm.view);
      window.fetch=(url,options)=>url==='/api/shelter'&&sm.calls.length?
        Promise.resolve(new Response(JSON.stringify({...before,serverTime:clock}),{headers:{'Content-Type':'application/json'}})):
        previous(url,options);`);
    await drive(waiting,'world upgrade awaiting a current room state');
    assert.ok(await evaluate(`!!${pending}?.result?.constructionProof`));
    assert.equal(await evaluate(`(${state}.constructionLedger||[]).length`),0);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;sm.view.state.resources.stimpak=4;`);
    await reloadGrowth();
    await checkGrowth('upgrade',200);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock;`);
    await pulse();await drive(`sm.view.state.explorers.length===1&&${pending}===null`,'scouting after confirmed upgrade');
    assert.deepEqual(await evaluate('sm.calls.map(row=>row.type)'),['upgrade','explore_start']);
    assert.equal(await evaluate('sm.calls[1].abyss'),false);
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),2);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);
  });
  const swapSetup=(view,changes={},train=false)=>growth({...lifeConfig,...changes},view)+(train?'':trainingMode.replace('training:true','training:false'))+`sm.fixtureSearch=location.search;
    localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const swapScene=swapSetup(worldSwapView('water'));
  await t.test('满员互换：训练默认开启时先安排有空位的课程，不启动岗位互换',async()=>{
    await setupShelter(swapSetup(worldSwapView('water'),{},true));
    await drive(done,'training before optional swap');
    assert.deepEqual(await evaluate('sm.calls.map(row=>[row.type,row.residentId,row.roomId])'),[['assign',199,5001]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
  });
  const nextSwap=async()=>{
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'world swap review');
  };
  await t.test('满员互换：计入待命后不足一批，不发调岗原单',async()=>{
    await setupShelter(swapScene+`sm.view.state.residents.at(-1).stats.end=1;
      sm.view.state.rooms.find(room=>room.id===4).stored=31;`);
    await drive(done,'no whole batch after swap delay');
    assert.deepEqual(await evaluate('sm.calls'),[],await evaluate(growthText));
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(-2).map(person=>person.roomId)'),[4,3]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：面板显示计入待命后的整批差，而非立即换完的库存差',async()=>{
    await setupShelter(swapScene+`sm.view.state.rooms.find(room=>room.id===4).stored=90;`);
    await drive(done,'conservative swap estimate');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    assert.match(await evaluate(growthText),/剩余.*20 分钟.*24 \/ 72 小时废料库存差 378 \/ 1323/);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('满员互换：从七组中选出整批增产的回收站，刷新后不改派其他候选',async()=>{
    await setupShelter(swapSetup(worldSwapPoolView()));await drive(done,'choose productive swap');
    assert.deepEqual(await evaluate(`${state}.worldSwap && [${state}.worldSwap.scrap,${state}.worldSwap.recycler,${state}.worldSwap.step]`),[8,8,1],await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 189/);
    await evaluate(`sm.view.state.rooms.find(room=>room.id===4).stored=80;clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'keep the confirmed swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),2,await evaluate(growthText));
    await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：四组提前出批却卡仓，选择能多入仓的回收站并按原组合完成',async()=>{
    const view=worldSwapPoolView(80,34);
    view.state.resources.scrap=36954;view.state.handies=[{floor:4}];view.state.lastSettledAt-=60000;
    await setupShelter(swapSetup(view));await drive(done,'capacity-aware swap');
    assert.equal(await evaluate(`${state}.worldSwap?.scrap`),8,await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 176/);
    await nextSwap();await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),36954);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：高收益组待命会破底线，只派另一站，刷新提高预留后不再接岗',async()=>{
    await setupShelter(swapSetup(worldSwapPoolView(80,34),{scrapReserve:28948}));
    await drive(done,'fallback after unsafe vacancy');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),
      [['assign',8,null]],await evaluate(growthText));
    assert.equal(await evaluate(`${state}.worldSwap?.scrap`),8);
    await evaluate(`const settings='arkengine:auto-shelter:construction:v1';
      localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),scrapReserve:28958}));
      clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'stop swap after reserve increase');
    assert.equal(await evaluate('sm.calls.length'),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.residents.find(person=>person.id===8).roomId'),null);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：六种离岗损失都破底线，只让另一站的安全人选待命，预留下调也不换人',async()=>{
    const view=worldSwapStandbyView();
    view.state.lastSettledAt-=60000;
    await setupShelter(swapSetup(view,{scrapReserve:28951}));await drive(done,'standby reserve shortlist');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),
      [['assign',8,null]],await evaluate(growthText));
    assert.match(await evaluate(growthText),/废料库存差 0 \/ 189/);
    await evaluate(`const settings='arkengine:auto-shelter:construction:v1';
      localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),scrapReserve:28950}));
      clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'keep safe swap after reserve decrease');
    await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[8,8,null],[200,3,8],[8,null,3]]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：逐次确认、跨刷新接续，每轮只动一人，不扣费不重复',async()=>{
    await setupShelter(swapScene);await drive(done,'start world swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1,await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.length'),1);
    await evaluate(`clock=${state}.nextAt;sm.view.state.lastSettledAt=clock`);
    await reloadGrowth();await drive(done,'resume world swap');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),2,await evaluate(growthText));
    assert.equal(await evaluate('sm.calls.length'),2);
    await nextSwap();await nextSwap();
    assert.deepEqual(await evaluate('sm.assignmentOrigins.map(action=>[action.residentId,action.from,action.roomId])'),
      [[199,4,null],[200,3,4],[199,null,3]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[29000,60]);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：手动改岗后保留现状，不走第二步',async()=>{
    await setupShelter(swapScene);await drive(done,'world swap first step');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    await evaluate('sm.view.state.residents.at(-2).roomId=5');await nextSwap();
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    assert.equal(await evaluate('sm.view.state.residents.at(-2).roomId'),5);
  });
  await t.test('满员互换：首步确认后关闭优化，刷新不再调人也不回滚',async()=>{
    await setupShelter(swapScene);await drive(done,'first step before disabling optimization');
    assert.equal(await evaluate(`${state}.worldSwap?.step`),1);
    await evaluate(`${panel}.getElementById('shelter-optimize').click()`);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:optimize:v1')`),'false');
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    await reloadGrowth();await drive(done,'disabled world swap');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(-2).map(person=>person.roomId)'),[null,3]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('满员互换：第二步原单未知，刷新只核对，不记为已换岗也不重发',async()=>{
    await setupShelter(swapScene);await drive(done,'first confirmed world swap step');
    await evaluate(`sm.assignUnknown=true;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(`${moves}.length===2`,'second world swap step');
    const original=await evaluate(pending);
    assert.deepEqual(original.targets,[200,4]);assert.equal(original.before.worldSwap.step,1);
    await reloadGrowth();await drive(waiting,'world swap stays pending');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate(`${state}.worldSwap.step`),1);assert.equal(await evaluate('sm.calls.length'),2);
  });
  await t.test('满员互换：原单没有回执，手动调到同一目标也不能续走第三步',async()=>{
    await setupShelter(swapScene);await drive(done,'confirmed before missing receipt');
    await evaluate(`sm.assignUnknown=true;clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(`${moves}.length===2`,'unconfirmed world swap');
    const original=await evaluate(pending);
    await evaluate('sm.view.state.residents.at(-1).roomId=4;');
    await reloadGrowth();await drive(done,'manual destination is not a native receipt');
    assert.equal(await evaluate(`${pending}?.id`),original.id);
    assert.equal(await evaluate(`${state}.pendingReadOnly`),original.id);
    assert.equal(await evaluate(`${state}.worldSwap.step`),1);assert.equal(await evaluate('sm.calls.length'),2);
  });
  const transferScene=(view,scrapReserve=growthConfig.scrapReserve)=>growth({...lifeConfig,scrapReserve},view)+
    `localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const partialTransfer=stored=>{
    const view=worldTransferPoolView(stored);
    view.state.lastSettledAt-=60000;
    return view;
  };
  const tightTransfer=worldTransferPoolView(150,92);
  tightTransfer.state.resources.scrap=36309;tightTransfer.state.lastSettledAt-=60000;
  const transfers=[['scrap',worldTransferView(),199,4,12],['diner',worldTransferView('diner'),18,2,6],
    ['本期已开始，差 0.01 不足一批时选先出批的回收站',partialTransfer(79.79),199,4,24],
    ['本期已开始，四间先出批仍选三天多收的回收站',partialTransfer(79.8),199,4,12],
    ['四间早出批的回收站卡仓，改选三天能多入仓的空房',tightTransfer,199,4,28],
    ['四间在产站赶不上投料，改选保住本金的第五间',worldTransferPoolView(150,92),199,4,12,1460]];
  for(const [type,view,id,from,room,scrapReserve] of transfers)await t.test(`同类调岗：${type} 只直调一次，确认后不来回、不扣费`,async()=>{
    await setupShelter(transferScene(view,scrapReserve));
    await drive(done,'same-type transfer');
    assert.deepEqual(await evaluate('sm.assignmentOrigins?.map(action=>[action.type,action.residentId,action.from,action.roomId])'),
      [['assign',id,from,room]],await evaluate(growthText));
    assert.equal(await evaluate(`sm.view.state.residents.find(person=>person.id===${id}).roomId`),room);
    assert.equal(await evaluate(`!!${state}.worldSwap`),false);
    assert.equal(await evaluate(pending),null);
    await evaluate(`clock=${state}.nextAt+1000;sm.view.state.lastSettledAt=clock`);
    await pulse();await drive(done,'confirmed transfer stays put');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.parts]'),[view.state.resources.scrap,view.state.resources.parts]);
    assert.equal(await evaluate(`${state}.worldDuties?.length??0`),0);
  });
  await t.test('同类调岗：未知原单遇到手动改岗，刷新后保留待核对状态，不重发',async()=>{
    await setupShelter(transferScene(worldTransferView())+'sm.assignUnknown=true;');
    await drive(`${moves}.length===1`,'pending same-type transfer');
    const original=await evaluate(pending);
    assert.deepEqual(original.targets,[199,12]);
    await evaluate('sm.view.state.residents.at(-2).roomId=5;');
    await reloadShelter();await drive(waiting,'manual transfer wins');
    assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate('sm.view.state.residents.at(-2).roomId'),5);
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界经济：同价回收站只提交整批净增量更高的一间，按原生确认入账',async()=>{
    const config={build:false,dig:false,worldStaff:false,budgetMode:'daily',scrapLimit:600,steelTarget:0};
    await setupShelter(growth(config,worldEconomyView())+'sm.collapsedManagement=true;');
    await drive(done,'recycling investment');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['upgrade',8]],await evaluate(growthText));
    assert.equal(await evaluate('sm.view.state.resources.scrap'),2400);
    assert.deepEqual(await evaluate(`${state}.constructionLedger.map(entry=>[entry.scrap,entry.parts])`),[[600,0]]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界经济：废料赤字按回执逐次补岗，下一人改为锁定后不继续',async()=>{
    const view=worldEconomyView(true);
    await setupShelter(growth(lifeConfig,view)+`localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`);
    await drive(done,'recycling recovery');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.residentId,action.roomId])'),[['assign',199,8]],await evaluate(growthText));
    await evaluate('sm.view.state.residents.at(-1).locked=true;clock+=660000;sm.view.state.lastSettledAt=clock');
    await drive(done,'locked recovery worker');
    assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),1500);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界持续发展：旧布局可建首个大世界房间，关闭补岗不造需值班设施',async()=>{
    const view=worldGrowthView();
    view.state.rooms=view.state.rooms.filter(room=>room.type!=='smelter');
    for(const person of view.state.residents.slice(0,2))person.roomId=null;
    syncWorldLevel(view);
    const config={worldPriority:'drone_bay'};
    await setupShelter(growth({...config,worldStaff:false},view));await drive(done,'ordinary layout missing staff');
    assert.equal(await evaluate('sm.calls.length'),0);assert.match(await evaluate(growthText),/需开启人员管理/);
    await setupShelter(growth(config,view));await checkGrowth('build',1000);
    assert.equal(await evaluate('sm.calls[0].room'),'drone_bay');
  });
  await t.test('大世界持续发展：仓库升三级核对零件，二次确认前撤回发展或追加预留不会付款',async()=>{
    const view=worldGrowthView();view.state.rooms.find(room=>room.id===2004).level=2;syncWorldLevel(view);
    const config={build:false,dig:false,steelTarget:0,budgetMode:'daily',scrapLimit:480,partsLimit:15};
    for(const change of [`${panel}.getElementById('shelter-world-growth').checked=false`,`${panel}.getElementById('shelter-steel-target').value='1'`]){
      await setupShelter(growth(config,view));
      await drive(`!!document.querySelector('[role="alertdialog"]')`,'room upgrade before revoke');
      assert.equal(await evaluate(`${pending}.lifecycle.phase`),'prepared');
      await evaluate(`${change};${growthSave}`);
      await drive(`!document.querySelector('[role="dialog"],[role="alertdialog"]')&&!${pending}`,'cancel world upgrade');
      assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    }
    await setupShelter(growth(config,view));await checkGrowth('upgrade',480,15);
  });
  await t.test('大世界持续发展：原生目标偏离当前房间时拦截并保留原记录',async()=>{
    await setupShelter(growth({build:false,dig:false})+'sm.constructionWrong=true;');
    await drive(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')==='false'`,'world target mismatch');
    assert.equal(await evaluate('sm.calls.length'),0);assert.deepEqual(await evaluate(`${pending}.targets`),[2004]);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('大世界持续发展：下挖须经自定义日额和工业预留两重核对',async()=>{
    const cost=Math.ceil(120*28**1.4),dig={build:false,upgrade:false,budgetMode:'daily'};
    await setupShelter(growth({...dig,scrapLimit:cost-1}));await drive(done,'dig daily budget');
    assert.equal(await evaluate('sm.calls.length'),0);
    await setupShelter(growth({...dig,scrapLimit:cost}));await checkGrowth('dig',cost);
    assert.equal(await evaluate('sm.view.state.digging.floor'),28);
  });
  await t.test('大世界持续发展：下挖确认前改回已耗尽的日限额，撤销原窗口',async()=>{
    await setupShelter(growth({build:false,upgrade:false})+`localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({vaultNo:77,nextAt:0,note:'已付历史',
      constructionLedger:[{id:'paid',at:clock-1000,scrap:13000,parts:0}]}));`);
    await drive(`!!document.querySelector('[data-construction-dialog="dig"]')`,'dig before daily budget change');
    await evaluate(`const key='arkengine:auto-shelter:construction:v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),budgetMode:'daily',scrapLimit:13000}));`);
    await drive(done,'world daily budget restored');
    assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`${state}.constructionLedger.length`),1);assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
  });
  const gateGrowthView=()=>{
    const view=worldGrowthView(),s=view.state,generator=s.rooms.find(r=>r.id===1);
    generator.id=4010;
    for(const person of s.residents)if(person.roomId===1)person.roomId=generator.id;
    s.rooms.unshift({...generator,id:1,type:'door',floor:1,col:0,width:1,level:1,stored:0});
    return view;
  };
  await t.test('大世界首层大门浏览器：1号门在第0列，正常开工且没有重叠误报',async()=>{
    await setupShelter(growth({},gateGrowthView()));
    await checkGrowth('build',1000);
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.room,c.floor,c.col])'),[['drone_bay',25,6]]);
    assert.doesNotMatch(await evaluate(growthText),/重叠|布局待核对/);
    assert.equal(await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck??null`),null);
  });
  await t.test('大世界首层大门浏览器：提交前大门挤占电梯，撤销工程，日志保留房型和宽度',async()=>{
    await setupShelter(growth({},gateGrowthView()));
    await drive(`!!document.querySelector('[data-construction-dialog]')`,'valid gate before build confirmation');
    await evaluate('sm.view.state.rooms.find(r=>r.id===1).width=2;');
    await drive(done,'changed gate cancels build');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),37907);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    const issue=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck.issues[0]`);
    assert.deepEqual([issue.floor,issue.room,issue.col,issue.type,issue.width],[1,1,0,'door',2]);
  });
  const partialPowerView=()=>{
    const view=worldGrowthView(),s=view.state;
    s.rooms.find(r=>r.id===2004).col=6;
    const generators=new Set(s.rooms.filter(r=>r.type==='power').map(r=>r.id));
    for(const person of s.residents){
      if(generators.has(person.roomId))person.roomId=null;
      person.locked=person.id!==200;
    }
    s.resources.power=20;
    return view;
  };
  await t.test('大世界局部布局浏览器：断档不阻塞其他层补电，默认日志记录楼层和房号',async()=>{
    const view=partialPowerView();
    await setupShelter(growth({},view)+'sm.fixtureSearch=location.search;');
    await checkGrowth('assign',0);
    const [job]=await evaluate(moves);
    assert.equal(job.residentId,200);
    assert.equal(view.state.rooms.find(r=>r.id===job.roomId).type,'power');
    assert.match(await evaluate(growthText),/25 层.*#2004.*断档/);
    const check=await evaluate(`${events}.filter(e=>e.type==='shelter-check').at(-1).data.layoutCheck`);
    assert.equal(check.count,1);assert.equal(check.global,false);
    assert.deepEqual([check.issues[0].floor,check.issues[0].room,check.issues[0].col],[25,2004,6]);
    assert.match(check.issues[0].reason,/断档/);
    await reloadGrowth();await drive(done,'partial layout recheck');
    assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('大世界局部布局浏览器：补电窗口打开后目标层缺电梯，撤销该层调岗',async()=>{
    await setupShelter(growth({},partialPowerView())+'sm.quickAssign=false;');
    await drive(`!!document.querySelector('[data-staff-dialog="200"] select')`,'check before layout change');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(growthText),/1 层.*#1 补岗/);
    await evaluate(`const s=sm.view.state;s.rooms=s.rooms.filter(r=>r.id!==3001);`);
    await drive(done,'cancel first floor staffing');
    assert.equal(await evaluate('sm.calls.filter(c=>c.roomId===1).length'),0);
    assert.ok(await evaluate("sm.calls.every(c=>c.type==='assign'&&c.residentId===200)"));
    assert.equal(await evaluate(pending),null);
    assert.match(await evaluate(growthText),/1 层 缺少电梯/);
  });
  await t.test('大世界局部布局浏览器：电梯错位期间不扣费，恢复后原工程只开工一次',async()=>{
    const view=worldGrowthView();
    view.state.rooms.find(r=>r.id===3027).col=2;
    await setupShelter(growth({},view));await drive(done,'hold payment for invalid elevator');
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.match(await evaluate(`${state}.note`),/暂停施工.*27 层.*#3027.*电梯/);
    await evaluate(`sm.view.state.rooms.find(r=>r.id===3027).col=1;${panel}.getElementById('shelter-check').click();`);
    await drive(`sm.calls.length>0&&${done}`,'resume after layout verified');
    await checkGrowth('build',1000);
    assert.doesNotMatch(await evaluate(growthText),/电梯位置/);
  });
  await t.test('大世界持续发展：仅授权补岗，独立开关关闭时不动居民',async()=>{
    const view=worldGrowthView(),config={build:false,upgrade:false,dig:false};
    view.state.rooms.push({...view.state.rooms[0],id:4000,type:'drone_bay',floor:25,col:6,width:1,level:1});
    syncWorldLevel(view);
    await setupShelter(growth({...config,worldStaff:false},view));await drive(done,'staff off');
    assert.equal(await evaluate('sm.calls.length'),0);
    await setupShelter(growth(config,view));await checkGrowth('assign',0);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.residentId,action.roomId])'),[[200,4000]]);
  });
  await t.test('大世界持续发展：价格与原窗口不符不扣款，已打开时撤销授权不提交',async()=>{
    for(const changed of ['price','authorization','technology']){
      await setupShelter(growth()+(changed==='price'?'sm.wrongConstructionPrice=1;':''));
      if(changed!=='price'){
        await drive(`!!document.querySelector('[data-construction-dialog]')`,'world build dialog');
        await evaluate(changed==='authorization'?`${panel}.getElementById('shelter-world-growth').checked=false;${growthSave}`:'sm.view.env.unlockedTechs=[];');
      }
      await drive(done,'world cancelled '+changed);assert.equal(await evaluate('sm.calls.length'),0,changed);
      assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
    }
  });
  await t.test('大世界持续发展：新房型未决原单跨刷新保留，不重发不改账',async()=>{
    await setupShelter(growth()+`sm.mode='unknown';`);await drive('sm.calls.length===1','world pending port');
    const saved=await evaluate(pending);assert.equal(saved.before.construction.project.type,'drone_bay');
    await reloadShelter();await drive(waiting,'world pending port preserved');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.id`),saved.id);
    assert.equal(await evaluate(`${state}.constructionLedger?.length||0`),0);
  });
  await t.test('大世界持续发展：首格与授权保存刷新，既不恢复总暂停也不打开受限领取',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const option=key=>`${panel}.getElementById('shelter-world-'+${JSON.stringify(key)})`;
    assert.equal(await evaluate(`${option('priority')}.options.length`),14);
    await evaluate(`${option('growth')}.checked=true;${option('staff')}.checked=true;${option('priority')}.value='drone_bay';${growthSave}`);
    await reloadShelter();
    assert.deepEqual(await evaluate(`[${option('growth')}.checked,${option('staff')}.checked,${option('priority')}.value,${option('claims')}.checked]`),[true,true,'drone_bay',false]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界建设规划：展开比较两炉和工期，不支付、不施工、不调岗、不记收入',async()=>{
    const view=worldFurnaceView();
    await setupShelter(`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.snapshotAt=clock;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:true,upgrade:true,dig:true,
        budgetMode:'stock',scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0,steelTarget:10}));`);
    await drive(done,'world construction preview');
    const details=`${panel}.getElementById('shelter-world-details')`,plan=`${panel}.getElementById('shelter-world-plan').textContent`;
    const layout=`${panel}.getElementById('shelter-layout-plan').textContent`;
    await evaluate(`${panel}.getElementById('shelter-layout-details').open=true`);
    await drive(`${layout}.includes('检查快照')`,'open layout first');
    const route=await evaluate(layout);
    assert.match(route,/只补当前目标可不搬/);
    assert.match(route,/移动 1：.*发电站.*27 层/);assert.match(route,/调整后入仓 136 \/ 352，比仅调岗多 24 \/ 0/);
    assert.match(route,/拆分本身不降热/);assert.match(route,/3500 废料.*停产 2 小时/);
    assert.match(route,/新建 1 格仓库.*80 废料.*10 分钟.*380 → 440.*136 \/ 408.*净增 0 \/ \+56/);
    assert.match(route,/不扩仓、不加工.*61 小时 20 分钟后首次放不下整批/);
    assert.match(route,/零件仓容 380 → 440.*70 小时 50 分钟后首次放不下整批/);
    assert.match(route,/加工腾仓.*16 小时 20 分钟.*3200 废料、120 零件.*136 \/ 416.*余 322 零件/);
    await evaluate(`${details}.open=true`);
    await drive(`${plan}.includes('检查快照')`,'open construction comparison');
    const text=await evaluate(plan);
    assert.match(text,/建议：整组转炉：26 层 #2001 → 27 层 #2003/);
    assert.match(text,/入仓 112 \/ 352（\+32 \/ \+112）/);
    assert.match(text,/8750 废料，5 小时/);
    assert.match(text,/三日没有净增零件/);
    const order=`${panel}.getElementById('shelter-order-plan').textContent`;
    await evaluate(`${panel}.getElementById('shelter-order-steel').value=10;${panel}.getElementById('shelter-order-details').open=true`);
    await drive(`${order}.includes('现货缺 94 零件')`,'world orders match reservation');
    assert.match(await evaluate(order),/约 29 小时 30 分钟后可凑齐首批/);
    await evaluate(`{const field=${panel}.getElementById('shelter-order-cores');field.value=1;field.dispatchEvent(new Event('input',{bubbles:true}));}`);
    assert.match(await evaluate(order),/汽水未知/);assert.doesNotMatch(await evaluate(order),/可凑齐/);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).steelTarget`),10);
    assert.equal(await evaluate('sm.calls.length'),0);
    for(const key of ['rooms','residents','resources'])assert.deepEqual(await evaluate('sm.view.state.'+key),view.state[key]);
    assert.equal(await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').length`),0);
  });
  await t.test('大世界避难所：200人满编只读展示实际调岗和整批增量，不向收入账本写预测',async()=>{
    const view=fullRosterAllocationView(200),base=view.state.rooms[0];
    view.state.rooms.push({...base,id:2001,type:'smelter',width:5,level:1,floor:27,col:2},
      {...base,id:2002,type:'cooling_tower',width:1,level:1,floor:27,col:7});
    Object.assign(view.state.resources,{parts:26,scrap:37907});
    await setupShelter(`sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.snapshotAt=clock;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
        scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0,steelTarget:10}));`);
    await drive(done,'industrial read-only roster');
    const text=await evaluate(`${panel}.getElementById('shelter-world').textContent`);
    assert.match(text,/硬预留 10 钢.*缺 94.*3576 废料/);assert.match(text,/仓库 26.*房内整批 0/);
    assert.match(text,/手动调岗试算 · 27 层：.*回收.*冶炼.*冷却/);
    assert.match(text,/24 小时入仓 100（多 100），约 20 小时 40 分钟后达标/);
    assert.match(text,/回收减少 58.8、多投料 19.4，净废料 763.4/);
    assert.equal(await evaluate('sm.calls.length'),0);
    assert.deepEqual(await evaluate('sm.view.state.resources'),view.state.resources);
    assert.deepEqual(await evaluate('sm.view.state.residents.map(person=>person.roomId)'),view.state.residents.map(person=>person.roomId));
    assert.equal(await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').length`),0);
    assert.equal(await evaluate(`${events}.find(entry=>entry.type==='shelter-check').data.industrySnapshot.stock.parts`),26);
  });
  await t.test('大世界设置：仅保存明确授权，刷新保留原暂停，超限或小数不覆盖原设置',async()=>{
    await setupShelter(industry+`localStorage.setItem('arkengine:auto-expedition:enabled:v1','false');`);
    const key=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1'))`;
    const saved=await evaluate(key),claims=`${panel}.getElementById('shelter-world-claims')`,target=`${panel}.getElementById('shelter-steel-target')`;
    const save=`${panel}.getElementById('shelter-development-save').click()`;
    assert.equal(await evaluate(`${claims}.checked`),false);assert.equal(await evaluate(`${target}.value`),'0');
    for(const invalid of ['11','2.5','-1','']){
      await evaluate(`${claims}.checked=true;${target}.value='${invalid}';${save}`);assert.deepEqual(await evaluate(key),saved);
    }
    const cores=`${panel}.getElementById('shelter-core-target')`,machines=`${panel}.getElementById('shelter-machine-target')`;
    await evaluate(`${claims}.checked=true;${target}.value='10';${cores}.value='7';${save}`);assert.deepEqual(await evaluate(key),saved);
    await evaluate(`${cores}.value='2';${machines}.value='3';${save}`);await reloadShelter();
    assert.equal(await evaluate(`${claims}.checked`),true);assert.equal(await evaluate(`${target}.value`),'10');
    assert.deepEqual(await evaluate(key),{...saved,budgetMode:'daily',worldClaims:true,steelTarget:10,coreTarget:2,machineTarget:3});
    assert.equal(await evaluate(`${cores}.value`),'2');assert.equal(await evaluate(`${machines}.value`),'3');
    await evaluate(`${claims}.checked=false;${target}.value='0';${cores}.value='0';${machines}.value='0';${save}`);
    assert.deepEqual(await evaluate(key),{...saved,budgetMode:'daily'});
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
    assert.equal(await evaluate('sm.calls.length'),0);
  });
  await t.test('大世界受限领取：排队中关闭授权，取消未发收取且不改原建设开关',async()=>{
    await setupShelter(limited);
    await drive(`${panel}.getElementById('status').textContent.includes('秒后收取避难所')`,'limited claim queued');
    await evaluate(`${panel}.getElementById('shelter-world-claims').checked=false;${panel}.getElementById('shelter-development-save').click()`);
    await drive(done,'limited mode opted out');assert.equal(await evaluate('sm.calls.length'),0);
    assert.equal(await evaluate(pending),null);assert.match(await evaluate(`${state}.note`),/仅分析/);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('arkengine:auto-shelter:construction:v1')).dig`),true);
  });
  await t.test('大世界受限领取：目标排队跨日不沿用旧按钮',async()=>{
    await setupShelter(limited+`clock=Date.parse('2026-10-10T23:59:45+08:00');sm.view.state.lastSettledAt=clock;
      sm.view.state.rooms[0].stored=0;sm.dailyIncomplete=false;sm.dailyGoalRows=true;
      Object.assign(sm.view.state.daily,{picks:['collect','craft','build'].map(key=>({key,target:2,reward:{scrap:160,parts:1,points:30}})),counters:{collect:2}});`);
    await drive(`/随机等待.*今日目标/.test(${panel}.getElementById('status').textContent)`,'limited daily queued');
    await evaluate(`clock=Date.parse('2026-10-11T00:00:01+08:00');sm.view.state.lastSettledAt=clock;
      sm.view.state.daily.day='2026-10-11';sm.view.state.daily.counters={};sm.dailyIncomplete=true;`);
    await pulse();await drive(done,'limited daily crossed midnight');
    assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
  });
  await t.test('探险留仓：大世界同时授权持续发展和归队才为返程零件留仓',async()=>{
    for(const worldGrowth of [true,false]){
      await setupShelter(limited+`const vault=sm.view.state;vault.resources.parts=280;
        vault.residents[0].away={kind:'explore'};vault.residents[0].roomId=null;
        vault.explorers=[{id:11,residentId:1,startedAt:clock-3600000,recalledAt:clock-1200000,returnAt:clock+600000,
          tier:0,abyss:false,stimpaks:0,loot:{scrap:0,parts:1,stimpak:0,items:[]}}];
        localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');
        localStorage.setItem(settings,JSON.stringify({...JSON.parse(localStorage.getItem(settings)),worldGrowth:${worldGrowth},build:false,upgrade:false,dig:false}));`);
      await drive(done,'world return capacity permissions');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),worldGrowth?[]:[['collect',1]]);
      assert.equal(await evaluate('sm.view.state.resources.parts'),worldGrowth?280:300);
    }
  });
  await t.test('大世界受限领取：满仓房间跳过仍收取其他房间，不使用全部收取',async()=>{
    await setupShelter(limited+`sm.view.state.resources.parts=281;
      sm.view.state.rooms.push({...sm.view.state.rooms[0],id:2,type:'hydroponics',width:1,stored:60});`);
    await drive(done,'limited capacity fallback');assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',2]]);
    assert.equal(await evaluate('sm.view.state.resources.food'),160);assert.equal(await evaluate('sm.view.state.resources.parts'),281);
    for(const [amounts,space,expected] of [[[90,60,60],120,[3,4]],[[60,60,60],60,[4]]]){
      await setupShelter(limited+`sm.fixtureSearch=location.search;const vault=sm.view.state;vault.rooms[0].stored=0;
        vault.resources.scrap=3300-${space};
        vault.rooms.push(...${JSON.stringify(amounts)}.map((stored,index)=>({...vault.rooms[0],type:'scrap',width:1,
          id:index+2,floor:index+1,stored})));
        vault.residents=[7203,100,7202].map((xp,index)=>({...structuredClone(vault.residents[0]),id:index+1,
          name:'回收员'+index,roomId:index+2,xp}));`);
      await drive(done,'capacity-constrained single room collection');
      const actions=expected.map(id=>['collect',id]);
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),actions);
      assert.equal(await evaluate('sm.view.state.resources.scrap'),3300);
      assert.equal(await evaluate(pending),null);
      await reloadGrowth();await drive(done,'recheck tight capacity after reload');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),actions);
      assert.equal(await evaluate('sm.view.state.rooms[1].stored'),amounts[0]);
    }
  });
  await t.test('大世界受限领取：超过80间生产房仍按全体可收的整批择优，日志只保留前80间',async()=>{
    await setupShelter(limited+`localStorage.setItem('arkengine:auto-shelter:diagnostics:v1','true');
      const vault=sm.view.state;vault.rooms[0].stored=0;vault.resources.scrap=3180;
      const base={...vault.rooms[0],width:1,type:'power',stored:0};
      vault.rooms.push({...base,id:2,floor:1,type:'scrap',stored:90});
      for(let index=0;index<78;index++)vault.rooms.push({...base,id:100+index,floor:2+Math.floor(index/6),col:2+index%6});
      vault.rooms.push(...[3,4].map(id=>({...base,id,floor:20+id,type:'scrap',stored:60})));
      vault.residents=[7203,100,7202].map((xp,index)=>({...structuredClone(vault.residents[0]),id:index+1,
        name:'回收员'+index,roomId:index+2,xp}));`);
    await drive(done,'large shelter keeps the best two full batches',120);
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',3],['collect',4]]);
    assert.equal(await evaluate('sm.view.state.resources.scrap'),3300);
    assert.equal(await evaluate('sm.view.state.rooms.find(room=>room.id===2).stored'),90);
    const records=await evaluate(`${events}.filter(event=>event.type.startsWith('shelter-check'))`);
    const check=records.filter(event=>event.type==='shelter-check').at(-1).data;
    const collection=check.collection||JSON.parse(records.filter(event=>event.type==='shelter-check-detail'&&event.data.diagnosticId===check.diagnosticId)
      .sort((left,right)=>left.data.part-right.data.part).map(event=>event.data.json).join('')).collection;
    assert.equal(collection.roomCount,82);assert.equal(collection.truncated,true);assert.equal(collection.rooms.length,80);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('大世界受限领取：逐房收取、保留零头，按回执记账，不发建设或调岗',async()=>{
    await setupShelter(limited+`sm.resultMessages={collect:'收到 20 零件'};sm.view.state.rooms.push(
      {...sm.view.state.rooms[0],id:2,floor:15,damaged:true},{...sm.view.state.rooms[0],id:3,floor:16,sleeping:true},
      {...sm.view.state.rooms[0],id:4,floor:17,unpowered:true},{...sm.view.state.rooms[0],id:5,floor:18,upgradeAt:clock+600000});`);
    await drive(done,'limited smelter');
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.roomId])'),[['collect',1]]);
    assert.equal(await evaluate('sm.view.state.rooms[0].stored'),10);assert.equal(await evaluate(pending),null);
    const entries=await evaluate(`${events}.filter(entry=>['shelter-income','shelter-check'].includes(entry.type))`);
    const income=entries.filter(entry=>entry.type==='shelter-income');assert.equal(income.length,1);
    assert.equal(income[0].data.industry.parts,20);assert.equal(income[0].data.industry.scrap,null);
    const snapshot=entries.find(entry=>entry.type==='shelter-check').data.industrySnapshot;
    assert.equal(snapshot.stock.parts,46);assert.equal(snapshot.reserve.partsReserve,29);assert.equal(snapshot.reserve.scrapReserve,840);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-world-claims').checked`),true);
    assert.equal(await evaluate(`${panel}.getElementById('shelter-steel-target').value`),'2');
  });
  await t.test('大世界受限领取：无金额回执不把预测或仓库变化当作实收',async()=>{
    await setupShelter(limited);await drive(done,'unknown industrial amount');
    const receipts=await evaluate(`${events}.filter(entry=>entry.type==='shelter-income').map(entry=>entry.data)`);
    assert.equal(receipts.length,1);assert.equal(receipts[0].industry.parts,null);assert.equal(receipts[0].reward['避难所金额待核对'],1);
  });
  await t.test('大世界受限领取：已完成日常和免费档，跳过未完成、付费与消费任务',async()=>{
    await setupShelter(limited+`sm.view.state.rooms[0].stored=0;sm.dailyIncomplete=false;sm.dailyGoalRows=true;sm.ui20261109=true;sm.ui20261201=true;
      Object.assign(sm.view.state.daily,{picks:['collect','craft','build'].map(key=>({key,target:2,reward:{scrap:160,parts:1,points:30}})),counters:{collect:2}});
      sm.view.state.season.points=90;sm.paidBadge=2;`);
    await drive(done,'limited free rewards',180);
    assert.deepEqual(await evaluate('sm.calls.map(call=>[call.type,call.index??call.tier,call.premium??false])'),
      [['claim_objective',0,false],['claim_season',1,false],['claim_season',2,false]]);
    assert.equal(await evaluate(pending),null);
  });
  for(const [label,change] of [['事件',`sm.view.state.rooms[0].incident={kind:'fire'}`],['冻结','sm.view.switches.frozen=true'],
    ['未命名','sm.view.nameRequired=true'],['整批放不下','sm.view.state.resources.parts=281'],['机器人楼层','sm.view.state.handies=[{floor:14}]'],
    ['极寒高峰',`sm.view.env.disaster={type:'deep_freeze',prepEndsAt:clock-1000,peakEndsAt:clock+600000}`]]){
    await t.test('大世界受限领取：'+label+'不收取',async()=>{
      await setupShelter(limited+change+';');await drive(done,'world hold '+label);
      assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(pending),null);
    });
  }
  await t.test('大世界受限领取：原单结果未知时只读，不能发起其他领取',async()=>{
    await setupShelter(limited+`localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'open',kind:'collect',targets:[1],at:clock-60000,
      vaultNo:77,before:{collected:0,rooms:[{id:1,stored:30}],day:'2026-10-10',month:'2026-10'}}));`);
    await drive(waiting,'world unresolved');assert.equal(await evaluate('sm.calls.length'),0);assert.equal(await evaluate(`${pending}.id`),'open');
  });
  const supplySequence=legacy=>{
    const {view,record,targets}=allocationSupplyScene();
    const steps=legacy?targets:[{id:21,room:7},{id:94,room:83}];
    const swap={id:'growth-reserve',kind:'allocation',at:view.serverTime,step:0,futureSupply:true,
      people:steps.map(t=>({id:t.id,room:view.state.residents.find(p=>p.id===t.id).roomId})),targets:steps,moves:steps,
      supplyFloor:{power:66.6,food:legacy?43.2:46.8,water:legacy?43.2:46.8}};
    return `sm.view=${JSON.stringify(view)};clock=sm.view.serverTime;sm.fixtureSearch=location.search;
      sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
      localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      localStorage.setItem('arkengine:auto-shelter:population:v1','50');
      localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
      localStorage.setItem('arkengine:auto-shelter:campaign:v1',JSON.stringify({explore:false,quests:false,training:true,
        medical:false,radio:true,combatGear:false,tier:0,hours:6,stimpaks:2,reserve:2,chance:70,attempts:1,trainTarget:2}));
      localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
        scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0}));
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(${JSON.stringify({vaultNo:10,planPolicy:1,campaign:record,swap,nextAt:0,note:'供给保护调岗'})}));`;
  };
  await t.test('供给保护浏览器：旧八步方案重读后停止，不抽走餐厅人员或中断训练',async()=>{
    await setupShelter(supplySequence(true));
    await drive(`${state}?.swap===null&&${panel}.getElementById('shelter-staff-status').textContent.includes('供应、人员或房间条件')`,
      'unsafe old allocation held',180);
    const calls=await evaluate(moves);
    assert.ok(!calls.some(a=>[70,115,45,177].includes(a.residentId)),JSON.stringify(calls));
    assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/供应、人员或房间条件/);
  });
  await t.test('供给保护浏览器：安全两步跨刷新完成，原三名训练者保留进度和期限',async()=>{
    await setupShelter(supplySequence(false));
    await drive(`sm.calls.some(a=>a.type==='assign'&&a.residentId===21&&a.roomId===7)&&${pending}===null`,
      'safe growth reserve first move',180);
    await reloadShelter();
    await drive(`sm.calls.some(a=>a.type==='assign'&&a.residentId===94&&a.roomId===83)&&${pending}===null`,
      'safe growth reserve second move',180);
    const calls=await evaluate(moves),original=allocationSupplyScene();
    for(const [id,room] of [[21,7],[94,83]])assert.equal(calls.filter(a=>a.residentId===id&&a.roomId===room).length,1);
    assert.ok(!calls.some(a=>[115,45,177].includes(a.residentId)),JSON.stringify(calls));
    const saved=await evaluate(`${state}.campaign.roles`),residents=await evaluate('sm.view.state.residents');
    for(const role of original.record.roles.filter(r=>r.purpose==='production')){
      const after=saved.find(r=>r.id===role.id),p=residents.find(p=>p.id===role.id);
      assert.equal(after.until,role.until);assert.equal(after.windowEnd,role.windowEnd);
      assert.equal(p.roomId,role.room);assert.equal(p.training,original.view.state.residents.find(q=>q.id===p.id).training);
    }
  });
  const scene = `sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
    const original=sm.view.state.rooms[0],adult=sm.view.state.residents[0];
    sm.view.state.rooms=['scrap','power','diner','water','quarters'].map((type,i)=>({...original,id:i+1,type,width:i===4?3:1,stored:0}));
    sm.view.state.residents=Array.from({length:8},(_,i)=>({...structuredClone(adult),id:i+1,name:'居民'+(i+1),roomId:[2,3,4,1,1,2,3,4][i],
      stats:{str:3,per:3,end:3,cha:3,int:3,agi:3,lck:3}}));
    sm.view.state.residents[0].stats.str=10;sm.view.state.residents[1].stats.agi=10;sm.view.state.residents[2].stats.per=10;
    sm.view.state.residents[3].stats.end=1;sm.view.state.residents[4].stats.end=5;sm.view.state.residents[5].stats.end=10;`;
  const gear = `${scene}localStorage.setItem('arkengine:auto-shelter:gear:v1','true');
    sm.view.state.items=[{id:101,slot:'outfit',name:'回收服',bonus:{end:2}},{id:102,slot:'outfit',name:'净水服',bonus:{per:2}}];
    sm.view.state.residents[4].stats.end=17;`;
  const swap = `${scene}localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');`;
  const turnOff = id => `${panel}.getElementById('${id}').checked=false;${panel}.getElementById('${id}').dispatchEvent(new Event('change'));`;
  const mismatch = `${swap}
    Object.assign(sm.view.state.residents[0].stats,{str:5,agi:17,per:0,end:0});
    Object.assign(sm.view.state.residents[1].stats,{str:0,agi:10,per:17,end:0});
    Object.assign(sm.view.state.residents[2].stats,{str:10,agi:0,per:10,end:0});
    for(const p of sm.view.state.residents.slice(3)){p.hp=1;p.stats={str:10,agi:10,per:10,end:17,cha:3,int:3,lck:3};}`;
  const cycle=mismatch+recordedAllocation([[1,null],[3,2],[2,4],[1,3]]);

  const largeSteps=Array.from({length:6},(_,index)=>{
    const start=index*4+1;return [[start,null],[start+3,1],[start+2,4],[start+1,3],[start,2]];
  }).flat();
  const fullRoster=`sm.view=${JSON.stringify(fullRosterAllocationView())};clock=sm.view.serverTime;
    sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;sm.fixtureSearch=location.search;
    localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
    localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');
    localStorage.setItem('arkengine:auto-shelter:construction:v1',JSON.stringify({build:false,upgrade:false,dig:false,
      scrapLimit:0,partsLimit:0,scrapReserve:0,partsReserve:0}));`+recordedAllocation(largeSteps,{power:37.8,food:28.8,water:28.8});
  await t.test('全员分配浏览器：24名调整者跨访问与刷新完成30步，逐笔回执不重复',async()=>{
    await setupShelter(fullRoster);
    await drive(`${moves}.length>=1&&${pending}===null&&${state}?.swap?.kind==='allocation'`,'full roster first confirmed move',240);
    const original=await evaluate(`${state}.swap`);assert.equal(original.people.length,24);assert.equal(original.moves.length,30);
    await reloadShelter();
    let finished=false;
    for(let visit=0;visit<12;visit++){
      await drive(done,'full roster visit completes',500);
      if(await evaluate(`${state}.swap===null&&${moves}.length===30`)){finished=true;break;}
      await evaluate(`${panel}.getElementById('shelter-check').click();`);
      await drive(`location.pathname==='/shelter'`,'full roster next visit');
    }
    assert.equal(finished,true,'all thirty recorded steps complete');
    const actions=await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`);
    assert.deepEqual(actions,original.moves.map(m=>[m.id,m.room]));
    const residents=await evaluate('sm.view.state.residents');
    for(const target of original.targets)assert.equal(residents.find(p=>p.id===target.id).roomId,target.room);
    const rooms=await evaluate('sm.view.state.rooms'),rates={power:['str',12],diner:['agi',8],water:['per',8]};
    for(const positions of await evaluate('sm.snapshots'))for(const [type,[stat,base]] of Object.entries(rates)){
      const value=rooms.filter(r=>r.type===type).reduce((total,r)=>total+positions.filter(p=>p.room===r.id).slice(0,r.width*2)
        .reduce((sum,p)=>sum+base*2.1*(.5+residents.find(q=>q.id===p.id).stats[stat]/10),0),0);
      assert.ok(value>=original.supplyFloor[type==='diner'?'food':type]-1e-7,type);
    }
    assert.equal(await evaluate(pending),null);
    assert.equal(await evaluate(`sm.calls.filter(c=>['build','upgrade','dig','rush','caravan','retire'].includes(c.type)).length`),0);
  });
  await t.test('全员分配浏览器：24人原单未知时刷新保持原请求和完整方案',async()=>{
    await setupShelter(`${fullRoster}sm.assignUnknown=true;`);
    await drive(`${moves}.length===1`,'large allocation unknown native assignment',240);
    const original=await evaluate(pending),plan=await evaluate(`${state}.swap`);assert.equal(plan.people.length,24);
    await reloadShelter();await drive(waiting,'large allocation unknown after reload',240);
    assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.deepEqual(await evaluate(`${state}.swap.moves`),plan.moves);
  });
  await t.test('全员分配浏览器：24人调岗中关闭优化，已确认岗位保留且停止余下步骤',async()=>{
    await setupShelter(fullRoster);await drive(`${moves}.length===1&&${pending}===null`,'large allocation before pause',240);
    const positions=await evaluate('sm.view.state.residents.map(p=>[p.id,p.roomId])');
    await evaluate(turnOff('shelter-optimize'));await drive(done,'large allocation paused',240);
    assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    assert.deepEqual(await evaluate('sm.view.state.residents.map(p=>[p.id,p.roomId])'),positions);
  });

  await t.test('服装整批分配：为其他岗位保留多属性服，跨刷新继续核对且不重复穿戴',async()=>{
    await setupShelter(`${gear}sm.view.state.items=[{id:101,slot:'outfit',name:'多用途服',bonus:{end:5,per:4}},
      {id:102,slot:'outfit',name:'回收专用服',bonus:{end:5}}];`);
    await drive(`${equips}.length===1&&${pending}===null`,'first batch outfit confirmed');
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`),[[4,102]]);
    await reloadShelter();await drive(done,'batch outfit plan after reload',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`),[[4,102],[3,101]]);
    const entries=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-gear-plan')`);
    assert.equal(entries.length,2);assert.equal(entries[0].data.count,2);assert.equal(entries[0].data.complete,true);
    assert.ok(entries[0].data.after.water>entries[0].data.before.water);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next batch visit');
    await drive(done,'batch outfits remain stable');assert.equal(await evaluate(`${equips}.length`),2);
  });

  await t.test('生产穿衣187：超过64个组合时留出稀缺服，刷新只完成另一岗位',async()=>{
    await setupShelter(`${gear}sm.view.state.items=[{id:101,slot:'outfit',name:'多用途服',bonus:{end:5,per:4}},
      {id:102,slot:'outfit',name:'回收专用服',bonus:{end:5}},
      ...Array.from({length:63},(_,i)=>({id:200+i,slot:'outfit',name:'普通回收服'+i,bonus:{end:1}}))];`);
    const receipts=()=>evaluate(`${equips}.map(c=>[c.residentId,c.itemId])`);
    await drive(`${equips}.length===1&&${pending}===null`,'first large-roster outfit confirmed');
    assert.deepEqual(await receipts(),[[4,102]]);
    await reloadShelter();await drive(done,'remaining large-roster outfit confirmed',180);
    assert.deepEqual(await receipts(),[[4,102],[3,101]]);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next large-roster visit');
    await drive(done,'both large-roster outfits remain equipped');
    assert.deepEqual(await receipts(),[[4,102],[3,101]]);
  });

  await t.test('人员整体分配：供给充足时不在线穷举，已有三人轮换则核对产出后接续',async()=>{
    await setupShelter(mismatch);await drive(done,'no online exhaustive search',180);
    assert.deepEqual(await evaluate(moves),[]);assert.ok(!await evaluate(`${state}.swap`));
    await setupShelter(cycle);await drive(done,'three-way production allocation',240);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,3).map(p=>p.roomId)'),[3,4,2]);
    assert.equal(await evaluate(`${moves}.length`),4,'满员三人轮换只需一次腾位和三次归位');
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(3).map(p=>p.roomId)'),[1,1,2,3,4],'保护不参与调岗的居民');
    const count=await evaluate(`${moves}.length`);
    await evaluate(`${panel}.getElementById('shelter-check').click();`);await drive(`location.pathname==='/shelter'`,'review allocation');await drive(done,'stable allocation',180);
    assert.equal(await evaluate(`${moves}.length`),count,'达到本轮最优分配后不反复换人');
  });
  await t.test('人员整体分配：轮换中刷新接续原计划，已确认步骤不重复',async()=>{
    for(const completed of [1,2]){
      await setupShelter(cycle);await drive(`${moves}.length===${completed}`,'allocation before reload');
      await reloadShelter();await drive(done,'resume allocation',240);
      assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,3).map(p=>p.roomId)'),[3,4,2]);
      assert.equal(await evaluate(`${moves}.length`),4);
      assert.equal(await evaluate(`${state}.swap`),null);assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('人员整体分配：关闭优化或手动改动计划人员后停止剩余轮换',async()=>{
    for(const change of [turnOff('shelter-optimize'),`sm.view.state.residents[1].roomId=5;`]){
      await setupShelter(cycle);await drive(`${moves}.length===1&&${pending}===null`,'first allocation step confirmed');
      await evaluate(change);await drive(done,'allocation cancelled after user change',180);
      assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('人员整体分配：腾位结果未知时只读等待，刷新不执行后续调岗',async()=>{
    await setupShelter(`${cycle}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unknown first allocation step');
    await reloadShelter();await drive(waiting,'unknown allocation waits',180);
    assert.equal(await evaluate(`${moves}.length`),1);assert.ok(await evaluate(`${state}.swap`));
    assert.equal(await evaluate(`${pending}.kind`),'assign');
  });
  await t.test('人员整体分配：暂时腾位后属性或服装改变，不执行已失去收益的旧方案',async()=>{
    for(const [setup,change] of [['',`sm.view.state.residents[5].stats.end=0;`],
      [`sm.view.state.residents[5].stats.end=0;sm.view.state.residents[5].outfitId=101;sm.view.state.items=[{id:101,slot:'outfit',bonus:{end:10}}];`,
        `sm.view.state.residents[5].outfitId=null;`]]){
      await setupShelter(`${swap}${setup}`);await drive(`${moves}.length===1&&${pending}===null`,'first vacancy confirmed before stats change');
      await evaluate(change);await drive(done,'obsolete allocation stopped',180);
      assert.equal(await evaluate(`${moves}.length`),1);
      assert.equal(await evaluate(`${state}.swap`),null);
      assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/收益|增益/);
    }
  });
  await t.test('人员整体分配：餐厅无人能安全离岗时仍优化其他房间，不被高属性留守者卡住',async()=>{
    await setupShelter(`${swap}
      const specs=[{str:5,per:17,end:0,agi:0},{str:0,per:10,end:17,agi:0},{str:10,per:0,end:10,agi:0},
        {str:17,per:17,end:17,agi:5},{str:17,per:17,end:17,agi:5},{str:10},{per:10},{end:17}];
      sm.view.state.residents.forEach((p,i)=>{p.roomId=[2,4,1,3,3,2,4,1][i];Object.assign(p.stats,specs[i]);if(i>=5)p.hp=1;});
      for(let id=6;id<=8;id++)sm.view.state.rooms.push({...sm.view.state.rooms[1],id});`+
      recordedAllocation([[3,6],[2,1],[1,4]],{power:9,food:9.6,water:9.6}));
    await drive(done,'safe allocation around locked diner',240);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(0,2).map(p=>p.roomId)'),[4,1]);
    assert.ok(await evaluate('sm.view.state.rooms.find(r=>r.id===sm.view.state.residents[2].roomId).type===\'power\''));
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(3).map(p=>p.roomId)'),[3,3,2,4,1]);
    assert.ok(await evaluate(`${moves}.length>0`));
    assert.ok(await evaluate(`${moves}.every(c=>[1,2,3].includes(c.residentId))`));
  });
  await t.test('人员整体分配：刷新读到重复目标、外来动作或缺失终点时停止调岗并保留奖励领取',async()=>{
    for(const change of [`saved.swap.targets[1]=saved.swap.targets[0];`,
      `saved.swap.moves[1].id=999;`,`saved.swap.targets[0].room=1;`]){
      await setupShelter(cycle);await drive(`${moves}.length===1&&${pending}===null`,'allocation stored before corruption');
      await evaluate(`const saved=${state};${change}localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(saved));sm.achievementIncomplete=false;`);
      await reloadShelter();await drive(done,'bad allocation isolated',180);
      assert.equal(await evaluate(`${moves}.length`),1);
      assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
    }
  });

  await t.test('避难所请求绑定：服装、居民或装备槽变化时不发送，不替换原穿戴记录',async()=>{
    for(const change of [`itemId:102`,`residentId:1`,`slot:'weapon'`]){
      await setupShelter(`${gear}window.shelterTransport=(u,o)=>{const body=JSON.parse(o.body);
        return fetch(u,{...o,body:JSON.stringify({...body,action:{...body.action,${change}}})});};`);
      await drive(`${pending}!==null`,'outfit reserved');await pulse(3000);
      assert.deepEqual(await evaluate('sm.calls'),[]);
      assert.deepEqual(await evaluate(`${pending}.targets`),[4,101]);
      assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'false');
    }
  });

  await t.test('生产强化：默认不穿衣或满员换位，人员管理关闭时两项开关也不执行',async()=>{
    await setupShelter(scene);await drive(done,'enhancements default off');assert.deepEqual(await evaluate('sm.calls'),[]);
    await setupShelter(`${gear}localStorage.setItem('arkengine:auto-shelter:optimize:v1','true');localStorage.setItem('arkengine:auto-shelter:staff:v1','off');`);
    await drive(done,'manual staff mode');assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('生产强化：闲置服装按实际产量分配，属性达到17后不浪费服装且下轮不重穿',async()=>{
    await setupShelter(gear);await drive(done,'equip production outfits',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>[c.residentId,c.itemId,c.slot])`),[[4,101,'outfit'],[3,102,'outfit']]);
    assert.equal(await evaluate(pending),null);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'next visit');await drive(done,'stable outfits');
    assert.equal(await evaluate(`${equips}.length`),2);
  });
  await t.test('生产强化：供应缺口先用对应服装补足，再安排废料服装',async()=>{
    await setupShelter(`${gear}sm.view.state.residents[2].stats.per=0;sm.view.state.residents[7].stats.per=0;`);
    await drive(done,'gear fixes supply first',180);
    assert.deepEqual(await evaluate(`${equips}.map(c=>c.itemId)`),[102,101]);
  });
  await t.test('生产强化：不抽走任何人穿着的服装，不用武器或无生产收益服装替换',async()=>{
    await setupShelter(`${gear}sm.view.state.residents[6].outfitId=101;sm.view.state.residents[7].outfitId=102;
      sm.view.state.items.push({id:103,slot:'weapon',bonus:{end:10}},{id:104,slot:'outfit',bonus:{lck:10}});`);
    await drive(done,'occupied and unrelated items');assert.equal(await evaluate(`${equips}.length`),0);
    assert.deepEqual(await evaluate('sm.view.state.residents.slice(6).map(p=>p.outfitId)'),[101,102]);
  });
  await t.test('生产强化：房间额外驻留者不计入生产时不占用闲置服装',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);sm.view.state.residents[3].stats.end=17;
      sm.view.state.residents.push({...structuredClone(sm.view.state.residents[3]),id:9,name:'额外驻留者',stats:{str:3,per:3,end:1,cha:3,int:3,agi:3,lck:3}});`);
    await drive(done,'extra resident does not produce');assert.equal(await evaluate(`${equips}.length`),0);
    assert.equal(await evaluate('sm.view.state.residents[8].outfitId'),null);
  });
  await t.test('生产强化：等待穿衣时服装被手动占用，撤销排队操作',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);`);
    await drive(`!!document.querySelector('[data-staff-dialog]') && ${panel}.getElementById('status').textContent.includes('随机等待')`,'equip queued');
    await evaluate('sm.view.state.residents[6].outfitId=101;');await drive(done,'item no longer unused');
    assert.equal(await evaluate(`${equips}.length`),0);
  });
  await t.test('生产强化：关闭穿衣开关撤销待提交操作并退出自己的窗口',async()=>{
    await setupShelter(gear);await drive(`!!document.querySelector('[data-staff-dialog]')`,'outfit dialog');
    await evaluate(turnOff('shelter-gear'));await drive(done,'outfits disabled');assert.equal(await evaluate(`${equips}.length`),0);
    assert.equal(await evaluate(`document.querySelector('[role="dialog"]')`),null);
  });
  await t.test('生产强化：未知穿衣结果刷新后不重试，只读核对且不阻塞远征',async()=>{
    await setupShelter(`${gear}sm.equipUnknown=true;`);await drive(`${equips}.length===1`,'unknown equip');
    await reloadShelter();await drive(waiting,'unknown equip isolated');
    assert.equal(await evaluate(`${equips}.length`),1);assert.equal(await evaluate(`${pending}.kind`),'equip');
    assert.notEqual(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
  });
  await t.test('生产强化：已穿好的旧记录只核对，损坏装备归属时仍收奖励',async()=>{
    await setupShelter(`${gear}sm.view.state.items=sm.view.state.items.slice(0,1);sm.view.state.residents[3].outfitId=101;
      localStorage.setItem('arkengine:auto-shelter:pending:v1',JSON.stringify({id:'old',kind:'equip',targets:[4,101],at:clock-60000,vaultNo:77,
        before:{collected:0,day:'2026-10-10',month:'2026-10',outfit:null}}));`);
    await drive(done,'reconcile old outfit');assert.equal(await evaluate(pending),null);assert.equal(await evaluate(`${equips}.length`),0);
    await setupShelter(`${gear}delete sm.view.state.residents[0].weaponId;sm.achievementIncomplete=false;`);
    await drive(done,'bad item ownership holds staff');assert.equal(await evaluate(`${equips}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：满员生产房间三步换位，每步保留供应余量，后续不来回交换',async()=>{
    await setupShelter(swap);await drive(done,'full room swap',200);
    assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[6,1],[4,2]]);
    const snapshots=await evaluate('sm.snapshots'), residents=await evaluate('sm.view.state.residents');
    for(const positions of snapshots){
      for(const [room,stat,base,min] of [[2,'str',12,5.4],[3,'agi',8,9.6],[4,'per',8,9.6]]){
        const workers=positions.filter(p=>p.room===room);assert.ok(workers.length<=2);
        const output=workers.reduce((n,p)=>n+base*(.5+residents.find(r=>r.id===p.id).stats[stat]/10),0);
        assert.ok(output>=min-1e-9,`${stat} supply: ${output}`);
      }
    }
    assert.equal(await evaluate(`${state}.swap`),null);assert.equal(await evaluate(pending),null);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'stable swap visit');await drive(done,'stable placement');
    assert.equal(await evaluate(`${moves}.length`),3);
  });
  await t.test('生产强化：闲置高产居民替换满员回收站人员，原岗位有空位时继续比较基础产出',async()=>{
    await setupShelter(`${swap}sm.view.state.residents[5].stats.end=3;
      sm.view.state.residents.push({...structuredClone(adult),id:9,name:'闲置回收员',roomId:null,stats:{str:3,per:3,end:17,cha:3,int:3,agi:3,lck:3}});`);
    await drive(done,'idle replacement',180);assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[9,1]]);
    await setupShelter(`${swap}sm.view.state.residents[0].roomId=5;`);
    await drive(done,'source has spare capacity',180);
    assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[1,2],[4,null],[6,1],[4,2]]);
    // First employ the dorm resident, then safely execute the scrap replacement.
    // Both water workers stay; the employed adult has actually improved power.
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===4).reduce((n,p)=>n+8*(.5+p.stats.per/10),0)'),18.4);
    assert.equal(await evaluate('sm.view.state.residents.filter(p=>p.roomId===2).reduce((n,p)=>n+12*(.5+p.stats.str/10),0)'),27.6);
    const count=await evaluate(`${moves}.length`);
    await evaluate(`${panel}.getElementById('shelter-check').click()`);await drive(`location.pathname==='/shelter'`,'recheck vacancy allocation');await drive(done,'stable vacancy allocation');
    assert.equal(await evaluate(`${moves}.length`),count);
  });
  await t.test('生产强化：换位任一步完成后刷新，接续剩余步骤而不重放',async()=>{
    for(const completed of [1,2]){
      await setupShelter(swap);await drive(`${moves}.length===${completed}`,'move before reload');await reloadShelter();await drive(done,'resume swap',200);
      assert.deepEqual(await evaluate(`${moves}.map(c=>[c.residentId,c.roomId])`),[[4,null],[6,1],[4,2]]);
      assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('生产强化：腾位结果未知时保留含空房间目标的记录，刷新不重复提交',async()=>{
    await setupShelter(`${swap}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unknown rest');await reloadShelter();
    await drive(waiting,'rest pending isolated');
    assert.deepEqual(await evaluate(`${pending}.targets`),[4,null]);assert.equal(await evaluate(`${moves}.length`),1);
  });
  await t.test('生产强化：换位中关闭优化、房间满员或手动改岗时不继续旧计划',async()=>{
    for(const mutation of [turnOff('shelter-optimize'),
      `localStorage.setItem('arkengine:auto-shelter:optimize:v1','false');const saved=${state};saved.swap=null;
       localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify(saved));window.dispatchEvent(new StorageEvent('storage',{key:'arkengine:auto-shelter:optimize:v1',newValue:'false'}));`,
      `sm.view.state.residents.push({...structuredClone(sm.view.state.residents[0]),id:9,name:'手动补员',roomId:2});`,
      `sm.view.state.residents[3].roomId=5;`]){
      await setupShelter(swap);await drive(`${moves}.length===1 && ${pending}===null`,'confirmed first move before interruption');
      assert.ok(await evaluate(`${state}.swap`));await evaluate(mutation);
      await drive(done,'swap interrupted',180);assert.equal(await evaluate(`${moves}.length`),1);assert.equal(await evaluate(`${state}.swap`),null);
    }
  });
  await t.test('生产强化：原调岗尚未确认时被手动改岗，保留未知记录而不猜测完成',async()=>{
    await setupShelter(`${swap}sm.assignUnknown=true;`);await drive(`${moves}.length===1`,'unconfirmed first move');
    assert.ok(await evaluate(pending));await evaluate('sm.view.state.residents[3].roomId=5;');
    await drive(waiting,'manual change before confirmation');
    assert.deepEqual(await evaluate(`${pending}.targets`),[4,null]);assert.equal(await evaluate(`${moves}.length`),1);
  });
  await t.test('生产强化：无法保存换位计划时不执行腾位，仍可收取奖励',async()=>{
    await setupShelter(`${swap}sm.achievementIncomplete=false;const save=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){if(key==='arkengine:auto-shelter:schedule:v1'&&JSON.parse(value).swap)throw new Error('fixture full');return save.call(this,key,value);};`);
    await drive(done,'swap storage failure isolated');assert.equal(await evaluate(`${moves}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：任何中间步骤会损失基础供应余量时不换位',async()=>{
    await setupShelter(`${swap}sm.view.state.rooms[4].level=3;
      for(const p of sm.view.state.residents){if(p.roomId===2)p.stats.str=0;if(p.roomId===3)p.stats.agi=1;if(p.roomId===4)p.stats.per=1;}`);
    await drive(done,'no safe vacancy');assert.equal(await evaluate(`${moves}.length`),0);
  });
  await t.test('生产强化：损坏换位计划只停止人员调整，继续领取奖励',async()=>{
    await setupShelter(`${swap}sm.achievementIncomplete=false;
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:0,note:'旧计划',swap:{people:[],moves:[],step:0}}));`);
    await drive(done,'bad swap isolated');assert.equal(await evaluate(`${moves}.length`),0);
    assert.ok(await evaluate(`sm.calls.some(c=>c.type==='claim_achievement')`));
  });
  await t.test('生产强化：接近人口上限且满员岗位已平衡时不制造无收益调岗',async()=>{
    await setupShelter(`${swap}sm.view.state.rooms=[];sm.view.state.residents=[];
      for(let r=0;r<33;r++){
        sm.view.state.rooms.push({...original,id:r+1,type:['power','diner','water','scrap'][r%4],width:3,stored:0});
        for(let i=0;i<6;i++)sm.view.state.residents.push({...structuredClone(adult),id:r*6+i+1,name:'居民'+(r*6+i+1),roomId:r+1,
          stats:{str:3,per:3,end:3,cha:3,int:3,agi:3,lck:3}});
      }`);
    await drive(done,'198 residents balanced');assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`),'true');
    assert.match(await evaluate(`${panel}.getElementById('shelter-staff-status').textContent`),/本轮有界比较未找到可执行的更优分配.*未穷尽全部排列.*不代表已经最优/);
  });
}
