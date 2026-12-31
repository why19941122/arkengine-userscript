export function campaignView(time=2_000_000_000){
  const room=(id,type,col,floor=1,level=3)=>({id,type,col,floor,width:1,level,builtAt:0,upgradeAt:null,stored:0,incident:null,unpowered:false});
  const residents=Array.from({length:6},(_,i)=>({id:i+1,name:`居民${i+1}`,roomId:i<4?i+1:null,away:null,deadAt:null,adultAt:0,xp:i<3?0:147,happiness:100,
    hp:i<3?100:142,stats:{str:8,per:8,end:8,cha:8,int:8,agi:8,lck:8},parents:[],romance:null,familyCooldownUntil:0,weaponId:null,outfitId:null}));
  return {vaultNo:77,serverTime:time,progress:{level:8},switches:{frozen:false},nameRequired:false,
    drops:{enabled:true,minMinutes:360,tierPermille:[50,70],perUserDaily:2},
    env:{week:'2026-W45',events:[],quests:[{id:'w1',title:'旧地铁站',difficulty:1,stages:3,stageMinutes:60,recommendedLevel:1,rewards:{scrap:30,parts:1,itemTier:null,seasonPoints:20}}]},
    state:{lastSettledAt:time,depth:7,digging:null,resources:{scrap:3000,power:400,food:400,water:400,parts:10,stimpak:9},
      stats:{collected:0},legacy:{perks:{}},items:[],births:[],achievements:[],explorers:[],quests:[],weekly:{completed:[]},
      daily:{day:'2026-10-10',claimed:[]},season:{month:'2026-10',points:0,claimedFree:[]},residents,
      rooms:[room(1,'power',2),room(2,'diner',3),room(3,'water',4),room(4,'scrap',5),{...room(5,'quarters',2,2),width:2},room(6,'storage',6),
        ...Array.from({length:7},(_,i)=>room(10+i,'elevator',1,i+1,1))]}};
}
export function fourExplorerView(time=2_000_000_000){
  const view=campaignView(time),state=view.state,base=state.residents[4];
  state.depth=27;state.resources.stimpak=40;view.drops.tierPermille=[50,70,90,110];
  state.rooms.push({...state.rooms[0],id:90,type:'medbay',floor:3,col:2,width:3,stored:0});
  state.residents=state.residents.slice(0,4);
  for(let id=5;id<=12;id++)state.residents.push({...structuredClone(base),id,name:'探险居民'+id,hp:149,
    stats:{...base.stats,str:10,end:10,agi:10,lck:id===12?10:3},roomId:null});
  Object.assign(state.residents.at(-1).stats,{str:1,end:1,agi:1});state.residents.at(-1).hp=118;
  return view;
}
export function worldFurnaceView(){
  const view=fullRosterAllocationView(200),{state}=view,base=state.rooms[0];
  state.depth=27;
  for(let floor=1;floor<=state.depth;floor++)state.rooms.push({...base,id:3000+floor,type:'elevator',floor,col:1,width:1,level:1});
  state.rooms.push({...base,id:2001,type:'smelter',width:5,level:1,floor:26,col:2},
    {...base,id:2002,type:'cooling_tower',width:1,level:1,floor:26,col:7},
    {...base,id:2003,type:'smelter',width:2,level:1,floor:27,col:2});
  for(const person of state.residents.slice(0,2)){
    Object.assign(person,{roomId:2001,xp:7203,happiness:92,hp:443,outfitId:4000+person.id});
    Object.assign(person.stats,{str:10,end:10});
    state.items.push({id:person.outfitId,bonus:{str:2}});
  }
  Object.assign(state.resources,{parts:26,scrap:37907});
  return view;
}
export function syncWorldLevel(view){
  const {state,serverTime}=view;
  const score=2*state.residents.filter(person=>person.deadAt===null).length+3*state.depth+
    state.rooms.filter(room=>room.builtAt<=serverTime&&!['door','elevator'].includes(room.type))
      .reduce((sum,room)=>sum+room.width*room.level,0);
  const level=1+Math.floor(Math.sqrt(Math.max(0,score-30))/1.5);
  view.progress={level,score,next:30+Math.ceil(2.25*level**2)};
  return view;
}
export function worldGrowthView(){
  const view=worldFurnaceView(),{state}=view;
  view.env.unlockedTechs=['tech_drone_network'];
  state.rooms=state.rooms.filter(room=>![2002,2003].includes(room.id));
  state.rooms.find(room=>room.id===2001).width=2;
  state.rooms.push({...state.rooms[0],id:2004,type:'storage',floor:25,col:5,width:1,level:1});
  state.residents.at(-1).roomId=null;
  return syncWorldLevel(view);
}
// 200 人，电力和食水均有盈余但不到 20%，另有一名闲人和多人回收站。
export function worldScoutReserveView(){
  const view=worldGrowthView(),s=view.state,base=s.rooms[0];
  s.depth=50;
  for(let floor=28;floor<=s.depth;floor++)s.rooms.push({...base,id:3000+floor,type:'elevator',floor,col:1,width:1,level:1});
  s.rooms.push({...base,id:900,type:'door',floor:1,col:0,width:1,level:1});
  for(let i=0;i<15;i++)s.rooms.push({...base,id:500+i,type:'scrap',floor:28+Math.floor(i/2),col:i%2?5:2,level:i<5?3:2});
  let workers=0;
  for(const room of s.rooms.filter(r=>['power','diner','water'].includes(r.type))){
    room.level=2;
    const people=s.residents.filter(p=>p.roomId===room.id);
    for(const p of people.slice(0,2))Object.assign(p.stats,{str:6,agi:4,per:room.id<=16?5:4});
    for(const p of people.slice(2))p.roomId=500+Math.floor(workers++/6);
  }
  Object.assign(s.resources,{power:28184,food:11162,water:10712,scrap:93654,stimpak:495});
  Object.assign(view.drops,{minMinutes:120,tierPermille:[50,70,90,110,130,150]});
  return syncWorldLevel(view);
}
export function industryView(view){
  const product=(key,room,scrap,parts,soda,dailyLimit)=>({key,sourceModule:'shelter',owned:0,craftedToday:0,
    dailyLimit,shelterRecipe:{scrap,parts,soda,requiresRoom:room}});
  const node=(key,alloySteelCost,prerequisites=[])=>({key,unlocked:view.env.unlockedTechs.includes(key),
    alloySteelCost,prerequisites,creditsCost:100,blueprintCost:1});
  return {serverTime:view.serverTime,forge:{craftEnabled:true},exchange:{soda:{bound:2,cooling:0,tradable:1}},
    craft:{shelter:{hasShelter:true,smelterLevel:1,freightHubLevel:0,scrap:view.state.resources.scrap,parts:view.state.resources.parts},
      specialties:[product('ark_alloy_steel','smelter',320,12,0,10),product('ark_disaster_core','freight_hub',450,15,1,6),
        product('ark_auto_farm_module','freight_hub',500,18,1,6)]},
    tech:{techTreeEnabled:true,balances:{alloySteel:0,credits:2000,blueprints:8},nodes:[
      node('tech_deep_radar',2),node('tech_drone_network',3,['tech_deep_radar']),
      node('tech_thermal_t1',0),node('tech_grid_stabilizer',2,['tech_thermal_t1']),
      node('tech_fusion_core',4,['tech_grid_stabilizer']),node('tech_mod_bench',3,['tech_thermal_t1']),
      node('tech_awakening_lab',6,['tech_fusion_core','tech_mod_bench'])]}};
}
export function researchView(view){
  const world=industryView(view),{tech}=world;
  tech.nodes.push({key:'tech_surface_defense',alloySteelCost:4,prerequisites:['tech_deep_radar'],creditsCost:240,blueprintCost:1});
  const names=['深空灾变遥感','自主巡检机群','工业隔热材料','低温电网稳压','受控核聚变腔','星核装备精工','星核基因觉醒','自动防卫炮塔'];
  for(const [i,node] of tech.nodes.entries()){
    node.name=names[i];node.unlocked=view.env.unlockedTechs.includes(node.key);
    node.canUnlock=!node.unlocked&&node.prerequisites.every(k=>view.env.unlockedTechs.includes(k));
  }
  tech.balances.alloySteel=world.craft.specialties[0].owned=3;
  return world;
}
// 复现两类混建、两层餐厅和另一个净水半层。仅换用样本的空楼层与房号。
export function mixedRushView(){
  const v=worldRushView(),s=v.state,template=s.rooms.find(r=>r.id===2004),rushFloors=[];
  for(const [floor,rooms] of [[33,[[6100,'power',1],[6101,'water',2]]],[32,[[6102,'water',2]]],
    [31,[[6103,'diner',2]]],[30,[[6104,'diner',2]]]]){
    let col=2;
    const signature=rooms.map(([id,type,width])=>{
      const start=col;col+=width;
      s.rooms.push({...template,id,type,width,col:start,floor,level:1,sleeping:false,invested:{scrap:500*width,parts:0}});
      return [id,type,start,width,1,false];
    });
    rushFloors.push({vault:v.vaultNo,floor,signature:JSON.stringify(signature)});
  }
  return {v:syncWorldLevel(v),record:{rushFloors}};
}

// 截图中的空岗房型与格数。人员、资源、授权和施工记录均为测试数据。
export function supplyRowsView(){
  const {v,record}=mixedRushView(),s=v.state,levels={33:59,30:60,31:61,32:62};
  for(const r of s.rooms)if(r.id>=6100&&r.id<=6104)r.floor=levels[r.floor];
  for(const entry of record.rushFloors)entry.floor=levels[entry.floor];
  for(let floor=37;floor<=65;floor++)s.rooms.push({...s.rooms.find(r=>r.type==='elevator'),id:3000+floor,floor});
  s.depth=65;s.digging={floor:66,doneAt:v.serverTime+43200000};
  return {v:syncWorldLevel(v),record};
}
export function worldRushView(){
  const view=worldGrowthView(),s=view.state;
  for(let floor=28;floor<=36;floor++)s.rooms.push({...s.rooms.find(r=>r.type==='elevator'),id:3000+floor,floor});
  s.depth=36;
  for(let i=0;i<3;i++)s.rooms.push({...s.rooms.find(r=>r.id===2004),floor:27+i,id:5100+i,col:2,width:6,level:3});
  s.rooms.push({...s.rooms.find(r=>r.id===2004),floor:25,id:5200,col:6,type:'freight_hub',level:3});
  return syncWorldLevel(view);
}

export function worldLevelStorageView(){
  const view=worldGrowthView(),{state}=view;
  const store=state.rooms.find(room=>room.id===2004);
  store.level=3;
  state.rooms.push({...store,id:4000,type:'freight_hub',floor:27,col:2},{...store,id:4001,floor:27,col:3});
  state.digging={floor:28,doneAt:view.serverTime+43200000};
  return syncWorldLevel(view);
}
// 同样的工程队列，两层可追加的回收站。31 层先出现但只有一人，32 层满员。
export function worldProductionFloorView(){
  const view=worldSurplusView(),s=view.state,base=s.rooms.find(r=>r.id===2004);
  for(const floor of [31,32])s.rooms.push({...base,id:8100+floor,floor,type:'scrap',width:4,col:2,level:3});
  s.residents.filter(p=>p.roomId%4===0&&p.roomId<41).slice(0,9).forEach((p,i)=>p.roomId=i===8?8131:8132);
  s.resources.scrap=106000;
  return syncWorldLevel(view);
}
export function worldRefitView(){
  const view=worldProductionFloorView(),s=view.state;
  s.rooms.find(r=>r.id===8132).width=5;
  s.residents.filter(p=>p.roomId%4===0&&p.roomId<41).slice(0,2).forEach(p=>p.roomId=8132);
  s.rooms.push({...s.rooms.find(r=>r.id===2004),id:9000,type:'water',floor:32,col:7});
  return syncWorldLevel(view);
}
export function hotSmelterView(){
  const v=worldLayoutView(),s=v.state,oven=s.rooms.find(r=>r.id===8132);
  Object.assign(oven,{type:'smelter',width:5});
  const tower={...oven,type:'cooling_tower',id:9981,col:7,width:1,stored:0,invested:{scrap:3500,parts:12}};
  s.rooms.push(tower);
  const crew=s.residents.filter(p=>p.roomId===oven.id);
  crew[10].roomId=tower.id;crew[11].roomId=8131;
  return syncWorldLevel(v);
}
export function fullShift(type,partner=null,hot=false){
  const v=hot?hotSmelterView():worldLayoutView(),s=v.state;
  const room=s.rooms.find(r=>r.id===8132);
  room.type=type;
  if(type==='fusion_reactor')v.env.unlockedTechs.push('tech_fusion_core');
  if(partner){
    const dest={...s.rooms.find(r=>r.id===2004),id:8133,floor:33,type:partner,level:3,col:2,invested:{scrap:3100,parts:50}};
    s.rooms.push(dest);
    s.residents.find(p=>p.roomId===1).roomId=dest.id;
  }
  if(['hydroponics','fusion_reactor'].includes(type)){
    const key=type==='hydroponics'?'food':'power',origin=key==='food'?'diner':'power';
    // 固定在 20% 到 30% 的供给余量区间，独立于规划器的决策。
    const count=key==='power'?(hot?42:partner?38:39):partner==='diner'?49:48;
    for(const p of s.residents.filter(p=>p.roomId!==8133&&s.rooms.find(r=>r.id===p.roomId)?.type===origin).slice(0,count)){
      p.roomId=null;p.locked=true;
    }
  }
  return syncWorldLevel(v);
}
// 五格生产房和一格已有配套。原层有且仅有一间，整间迁走应当空出一层。
export function partialShift(type='scrap'){
  const v=fullShift(type,type==='hydroponics'?'diner':'cooling_tower'),s=v.state;
  s.rooms.find(r=>r.id===8132).width=5;
  for(const p of s.residents.filter(p=>p.roomId===8132).slice(10))p.roomId=p.id;
  if(type==='hydroponics')for(const p of s.residents.filter(p=>p.roomId===null&&p.locked&&
      s.rooms.find(r=>r.id===p.id)?.type==='diner').slice(0,2)){
    p.roomId=p.id;p.locked=false;
  }
  return syncWorldLevel(v);
}
export function worldLayoutView(){
  const view=worldRefitView(),s=view.state;
  s.rooms=s.rooms.filter(r=>r.id!==9000);
  Object.assign(s.rooms.find(r=>r.id===8132),{width:6,stored:2.4,invested:{scrap:27301,parts:91}});
  s.rooms.find(r=>r.id===8131).invested={scrap:18400,parts:60};
  for(const id of [48,52])s.residents.find(p=>p.id===id).roomId=8132;
  s.rooms.find(r=>r.id===6053).builtAt=view.serverTime+3600000;
  s.rooms.find(r=>r.id===6054).upgradeAt=view.serverTime+7200000;
  return syncWorldLevel(view);
}
// 高库存、有可用空层的一轮决策。只复现日志中的施工负载，不依赖账号数据。
export function worldSurplusView(){
  const view=worldRushView(),{state:s,serverTime:now}=view;
  const store=s.rooms.find(r=>r.id===2004),lift=s.rooms.find(r=>r.type==='elevator');
  for(let floor=37;floor<=72;floor++)s.rooms.push({...lift,id:3000+floor,floor});
  for(let floor=45;floor<=53;floor++)s.rooms.push({...store,id:7000+floor,floor,col:2,width:6,level:3});
  s.depth=72;s.builderHired=true;
  s.rooms.push({...store,id:6050,type:'drone_bay',floor:30,col:2,level:3},
    {...store,id:6051,type:'power',floor:42,col:2,width:3,level:2,upgradeQueuedAt:now-172800000},
    {...store,id:6052,type:'smelter',floor:41,col:2,width:5,upgradeQueuedAt:now-172800000},
    {...store,id:6053,floor:43,col:2,builtAt:now+360000},
    {...store,id:6054,floor:44,col:2,upgradeAt:now+720000});
  s.residents.at(-1).roomId=6050;
  Object.assign(s.resources,{scrap:298995,parts:8624,power:6000,food:3000,water:3000});
  return syncWorldLevel(view);
}
export function warmReactorView(){
  const v=worldSurplusView(),s=v.state;
  v.env.unlockedTechs.push('tech_fusion_core');
  for(const [i,type] of ['fusion_reactor','hydroponics','air_scrubber','battery_bank'].entries()){
    const room={...s.rooms.find(r=>r.id===2004),type,col:2,floor:31+i,id:8131+i,level:i?3:2};
    s.rooms.push(room);
    if(i<3)s.residents[i+4].roomId=room.id;
  }
  s.residents[7].roomId=8131;
  return syncWorldLevel(v);
}
export function greenhouseFloor(){
  const v=worldRushView(),s=v.state;
  const add=(type,floor)=>{
    const r={...s.rooms.find(r=>r.id===2004),type,id:8100+floor,col:2,floor};
    s.rooms.push(r);return r.id;
  };
  s.residents.at(-1).roomId=add('hydroponics',31);
  for(const r of s.rooms)if(r.type==='diner'&&r.floor>7)r.sleeping=true;
  s.rooms.find(r=>r.id===14).level=2;
  s.residents.find(p=>p.roomId===18).roomId=add('drone_bay',33);
  return syncWorldLevel(v);
}
export function gearPartsView(){
  const v=worldRushView(),s=v.state,store=s.rooms.find(r=>r.id===2004);
  s.rooms.find(r=>r.id===2001).width=1;
  s.resources.parts=0;
  s.rooms.push({...store,id:8133,floor:33,col:2,type:'drone_bay'});
  s.residents.at(-1).roomId=8133;
  for(const p of s.residents.slice(0,2)){p.stats.str=4;p.outfitId=null;}
  for(const [i,type] of ['armory','tailor'].entries()){
    s.rooms.push({...store,id:8131+i,floor:31+i,type,level:3,width:5,col:2});
    s.residents[8+i].roomId=8131+i;
  }
  return syncWorldLevel(v);
}
export function towerUpgradeView(){
  const v=warmReactorView(),s=v.state;
  s.rooms.find(r=>r.id===8131).width=2;
  s.rooms.push({...s.rooms.find(r=>r.id===2004),id:8999,floor:31,col:4,type:'cooling_tower',level:1});
  s.residents[9].roomId=8999;
  return syncWorldLevel(v);
}
export function worldLifeView(training=false){
  const view=worldGrowthView(),{state}=view;
  Object.assign(state.resources,{power:1500,water:1500,food:1500});
  state.radioRecruitmentPaused=true;
  state.legacy.points=0;
  for(const person of state.residents.slice(-2))Object.assign(person,{roomId:null,xp:0,hp:100,training:0,
    stats:{str:10,end:training?9:10,per:10,int:10,cha:10,agi:10,lck:10}});
  if(training)state.rooms.push({...state.rooms[0],id:5001,type:'training',level:3,width:1,col:2,floor:27,trainStat:'end'});
  return syncWorldLevel(view);
}
export function worldExpansionView(type='fusion_reactor'){
  const view=worldLifeView(),{state}=view,power=type==='fusion_reactor';
  const base=power?'power':'diner',supply=state.rooms.filter(room=>room.type===base);
  const crew=state.residents.filter(person=>supply.some(room=>room.id===person.roomId));
  for(const room of supply.slice(1))room.type='quarters';
  for(const [index,person] of crew.entries()){
    person.roomId=index<6?supply[0].id:index<8?6001:power&&index===8?6002:null;
    person.locked=person.roomId===null;
    Object.assign(person.stats,{str:8,int:10,agi:10,per:10});
    if(!power&&index<3)Object.assign(person,{xp:768,hp:196});
  }
  view.env.unlockedTechs=['tech_fusion_core'];
  const unit={...supply[0],id:6001,type,width:1,floor:27,col:2};
  state.rooms.push(unit);
  if(power)state.rooms.push({...unit,id:6002,type:'cooling_tower',level:1,col:3});
  return syncWorldLevel(view);
}
export function worldAcademyView(){
  const view=worldLifeView(),{state}=view;
  for(const [index,trainStat] of ['end','int','str','per','agi','cha','lck'].entries()){
    const floor=++state.depth;
    state.rooms.push({...state.rooms[0],id:3000+floor,type:'elevator',floor,col:1,width:1,level:1});
    for(const offset of [0,1])state.rooms.push({...state.rooms[0],id:5001+index*2+offset,type:'training',trainStat,
      floor,col:2+3*offset,width:3,level:3});
  }
  // 补位样本的 14 名学员都还没练满当前课程。
  for(const [index,person] of state.residents.slice(2,16).entries()){
    person.roomId=5001+Math.floor(index/6);
    const stat=index<12?'end':'int';
    person.stats[stat]=Math.min(person.stats[stat],9);
  }
  Object.assign(state.residents.at(-2).stats,{end:9,int:9});
  return syncWorldLevel(view);
}
export function worldEconomyView(deficit=false){
  const view=worldAcademyView(),{state}=view;
  const recycling=state.rooms.filter(room=>room.type==='scrap');
  const workers=state.residents.filter(person=>recycling.some(room=>room.id===person.roomId));
  const students=state.rooms.filter(room=>room.type==='training').flatMap(room=>Array(room.width*2).fill(room.id));
  let occupied=state.residents.filter(person=>students.includes(person.roomId)).length;
  for(const person of workers){
    if(deficit&&person===workers[0]){person.roomId=4;person.stats.end=0;}
    else if(!deficit&&[4,8].includes(person.roomId))person.stats.end=person.roomId===8?10:0;
    else person.roomId=students[occupied++];
  }
  recycling[0].level=1;
  if(deficit){
    for(const person of state.residents)person.locked=person.id<199;
    for(const person of state.residents.slice(-2))person.stats.end=0;
  }else recycling[1].level=1;
  state.rooms.find(room=>room.id===2004).level=3;
  Object.assign(state.resources,{scrap:deficit?1500:3000,parts:60});
  return syncWorldLevel(view);
}
export function worldTransferView(type='scrap'){
  const view=worldEconomyView(true),{state}=view;
  for(const person of state.residents.slice(-2))Object.assign(person,{roomId:4,locked:person.id!==199||type!=='scrap'});
  state.residents.at(-2).stats.end=10;
  state.rooms.find(room=>room.id===12).stored=90;
  if(type==='scrap')return view;
  const rooms=state.rooms.filter(room=>room.type===type),stat={power:'str',diner:'agi',water:'per'}[type];
  const workers=state.residents.filter(person=>rooms.some(room=>room.id===person.roomId));
  rooms[0].level=1;
  const power=type==='power';
  for(const [index,person] of workers.entries()){
    person.roomId=index<2?rooms[0].id:index<(power?14:11)?rooms[1+Math.floor((index-2)/5)].id:null;
    person.stats[stat]=index<2?(power?[6,0]:[10,5])[index]:9;
    person.locked=index>=2;
  }
  return syncWorldLevel(view);
}
export function worldTransferPoolView(empty=76,occupied=0,end=6){
  const view=worldTransferView(),{state}=view;
  state.rooms.find(room=>room.id===12).stored=empty;
  const crew=state.residents.filter(person=>person.roomId>=5001);
  for(const [index,roomId] of [8,16,20,24].entries()){
    const person=crew[index];
    person.roomId=roomId;person.locked=true;person.stats.end=end;
    state.rooms.find(room=>room.id===roomId).stored=occupied+index/4;
  }
  return view;
}
export function worldSwapView(type='diner'){
  const view=worldTransferView(),{state}=view;
  const supply=state.rooms.find(room=>room.type===type),stat={power:'str',diner:'agi',water:'per'}[type];
  state.rooms.find(room=>room.id===4).level=3;
  const [recycler,supplier]=state.residents.slice(-2);
  supplier.roomId=supply.id;supplier.locked=false;
  recycler.stats.end=supplier.stats[stat]=0;
  recycler.stats[stat]=supplier.stats.end=10;
  const extras=state.residents.filter(person=>person.roomId===5001);
  for(const room of [supply.id,4]){
    const count=state.residents.filter(person=>person.roomId===room).length;
    for(const worker of extras.splice(0,6-count)){worker.roomId=room;worker.stats.end=0;}
  }
  state.resources.scrap=29000;
  return syncWorldLevel(view);
}
export function worldSwapPoolView(first=31,second=34){
  const view=worldSwapView('water'),{state}=view;
  state.residents.at(-1).stats.end=1;
  const primary=state.residents.filter(person=>person.roomId===4);
  for(const [index,person] of primary.entries()){person.locked=false;person.stats.per=5+index;}
  const crew=state.residents.filter(person=>person.roomId>=5001).slice(0,6);
  for(const person of crew){person.roomId=8;person.stats.end=0;person.stats.per=1;}
  crew[0].locked=false;
  state.rooms.find(room=>room.id===4).stored=first;
  state.rooms.find(room=>room.id===8).stored=second;
  return view;
}
export function worldSwapStandbyView(first=90){
  const view=worldSwapPoolView(first,34);
  const recyclers=view.state.residents.filter(person=>person.roomId===4);
  for(const [index,person] of recyclers.entries())person.happiness=100-index;
  return view;
}
export function fullRosterAllocationView(count=24,time=2_000_000_000){
  const v=campaignView(time),base=v.state.residents[0],room=v.state.rooms[0],types=['power','diner','water','scrap'];
  if(![24,200].includes(count))throw Error('Explicit full-roster fixture size required');
  const rooms=count===24?4:40;
  v.state.rooms=Array.from({length:rooms},(_,i)=>({...room,id:i+1,type:types[i%4],width:3,
    floor:Math.floor(i/2)+1,col:i%2?5:2,stored:0}));
  const quarters=Math.ceil(count/24);
  v.state.rooms.push(...Array.from({length:quarters},(_,i)=>({...room,id:1000+i,type:'quarters',width:3,level:3,
    floor:Math.floor(rooms/2)+1+Math.floor(i/2),col:i%2?5:2,stored:0})));
  v.state.residents=Array.from({length:count},(_,i)=>({...structuredClone(base),id:i+1,name:'全员居民'+(i+1),roomId:i%rooms+1,
    stats:{str:(i*7)%11,agi:(i*3)%11,per:(i*5)%11,end:(i*9)%11,cha:3,int:3,lck:3}}));
  if(count===24)for(const [i,p] of v.state.residents.entries()){
    p.stats={str:0,agi:0,per:0,end:0,cha:3,int:3,lck:3};p.stats[['agi','per','end','str'][i%4]]=10;
  }
  v.state.resources={scrap:1000,parts:0,power:1000,food:1000,water:1000,stimpak:0};
  v.state.depth=Math.ceil(rooms/2)+Math.ceil(quarters/2);v.progress={level:8};
  return v;
}
export function levelGateView(time=2_000_000_000){
  const v=campaignView(time),s=v.state,base=s.rooms[0];
  const room=(id,type,floor,col,width,level=1)=>({...base,id,type,floor,col,width,level});
  s.depth=4;s.rooms=[room(1,'power',1,2,2),room(2,'diner',1,4,2),room(3,'water',1,6,2),
    room(4,'scrap',2,4,3,2),room(5,'quarters',2,2,2),room(6,'quarters',3,2,3),room(7,'medbay',2,7,1),
    {...room(8,'training',3,5,1,2),trainStat:'agi'},...Array.from({length:4},(_,i)=>room(20+i,'elevator',i+1,1,1))];
  const p=s.residents[4];s.residents=Array.from({length:15},(_,i)=>({...structuredClone(p),id:i+1,name:'居民'+(i+1),
    roomId:[1,1,2,2,2,3,3,3,4,4,8,8,5,5,null][i],stats:{...p.stats}}));
  s.resources={scrap:722,parts:19,power:500,food:500,water:500,stimpak:7};
  v.progress={level:4,score:62,next:66};return v;
}
export function upperStageView(time=2_000_000_000){
  const v=levelGateView(time),s=v.state;
  s.depth=7;s.rooms.filter(r=>['power','diner','water'].includes(r.type)).forEach(r=>r.level=2);
  s.rooms.find(r=>r.type==='scrap').level=3;s.rooms.find(r=>r.id===6).level=3;s.rooms.find(r=>r.type==='medbay').level=2;
  s.rooms.push({...s.rooms[0],id:90,type:'storage',floor:4,col:2,width:3,level:3});
  for(let floor=5;floor<=7;floor++)s.rooms.push({...s.rooms[0],id:100+floor,type:'elevator',floor,col:1,width:1,level:1});
  s.residents.at(-1).roomId=7;s.resources={scrap:1200,parts:0,power:500,food:500,water:500,stimpak:7};
  v.progress={level:6,score:96,next:111};return v;
}
export function materialCycleView(time=2_000_000_000){
  const v=upperStageView(time),s=v.state;
  for(const id of [3,6])s.residents.find(p=>p.id===id).roomId=4;
  s.rooms.push({...s.rooms[0],id:108,type:'workshop',floor:3,col:6,width:1,level:1,stored:2.6429});
  s.resources={scrap:1629.1426,parts:0,power:691,food:705,water:705,stimpak:16};
  v.progress={level:6,score:97,next:111};return v;
}
export function workshopChurnView(time=2_000_000_000){
  // 等价现场：5级67分、17/20人口、28零件、工坊自动值班、训练结束两人闲置。
  // 日志缺少完整居民属性；此处只复现调度边界，不是完整实号回放。
  const v=levelGateView(time),s=v.state;
  s.rooms=s.rooms.filter(r=>r.type!=='medbay');
  s.rooms.find(r=>r.id===1).level=2;
  Object.assign(s.rooms.find(r=>r.type==='training'),{level:1,floor:2,col:7});
  s.rooms.push({...s.rooms[0],id:50,type:'workshop',floor:3,col:5,width:1,level:1,stored:.2112});
  const posts=[1,1,2,2,2,2,3,3,3,4,4,4,4,4,50,null,null],base=s.residents[0];
  s.residents=posts.map((roomId,i)=>({...structuredClone(base),id:i<14?i+1:[21,35,36][i-14],
    name:i===14?'杨初一':'居民'+(i+1),roomId,xp:0,hp:100,happiness:75,
    stats:{str:5,per:5,end:5,cha:5,int:5,agi:5,lck:5}}));
  s.rooms.find(r=>r.id===3).stored=55.9243;s.rooms.find(r=>r.id===4).stored=162.453;
  s.resources={scrap:1784.7327,parts:28,power:513.1667,food:416.75,water:303.75,stimpak:9};
  v.progress={level:5,score:67,next:87};return v;
}
export function populationGrowthView(time=2_000_000_000){
  // Fifteen residents: water covers their 20% margin, but not a sixteenth adult mouth. Its two slots are full.
  const v=upperStageView(time),s=v.state;
  Object.assign(s.rooms.find(r=>r.id===3),{width:1,level:1});
  for(const p of s.residents){p.stats.per=0;if(p.roomId===3)p.roomId=4;}
  for(const id of [6,7]){
    const p=s.residents.find(p=>p.id===id);Object.assign(p,{roomId:3,happiness:75,xp:0,hp:100});p.stats.per=8;
  }
  s.resources={scrap:3000,parts:60,power:500,food:500,water:500,stimpak:7};
  v.progress.score=2*s.residents.length+3*s.depth+s.rooms.filter(r=>!['door','elevator'].includes(r.type)).reduce((n,r)=>n+r.width*r.level,0);
  return v;
}
export function reservedGrowthView(time=2_000_000_000){
  // 21人、两对感情预约、24床；供给够23人但不够24人。合成边界场景，不含实号资料。
  const v=levelGateView(time),s=v.state,base=s.residents[0];
  s.rooms.find(r=>r.id===1).level=2;
  Object.assign(s.rooms.find(r=>r.id===8),{floor:3,col:6});
  s.rooms.push({...s.rooms[0],id:9,type:'quarters',floor:3,col:5,width:1,level:1});
  const posts=[1,1,2,2,2,3,3,3,4,4,4,4,4,4,8,8,5,5,9,9,null];
  s.residents=posts.map((roomId,i)=>({...structuredClone(base),id:i+1,name:'居民'+(i+1),roomId,
    happiness:75,xp:0,hp:100,stats:{str:8,per:8,end:8,cha:8,int:8,agi:8,lck:8}}));
  for(const [a,b] of [[17,18],[19,20]])for(const [id,other] of [[a,b],[b,a]])
    s.residents.find(p=>p.id===id).romance={partnerId:other,progress:.2};
  s.residents.at(-1).away={kind:'explore'};
  s.resources={scrap:820,parts:10,power:718,food:721,water:533,stimpak:7};
  v.progress={level:5,score:84,next:87};return v;
}
export function storageChoiceView(time=2_000_000_000){
  // 独立7级快照：装备近满，已有一格仓库可升级；不代表连续发展或实号状态。
  const v=upperStageView(time),s=v.state,base=s.rooms[0];
  s.rooms.filter(r=>['power','diner','water','medbay'].includes(r.type)).forEach(r=>r.level=3);
  s.rooms.push({...base,id:108,type:'workshop',floor:7,col:2,width:1,level:1});
  for(const [id,floor,col,width] of [[201,3,6,2],[202,4,5,1],[203,5,2,3],[204,6,2,2]])
    s.rooms.push({...base,id,type:'storage',floor,col,width,level:1});
  const posts=[1,1,4,6,2,6,6,3,6,6,8,8,5,5,7];s.residents.forEach((p,i)=>p.roomId=posts[i]);
  const worker=s.residents[2];Object.assign(worker,{xp:0,happiness:0,hp:100});worker.stats.end=0;
  s.resources={scrap:200,parts:0,power:4600,food:2300,water:2700,stimpak:60};
  s.items=Array.from({length:171},(_,i)=>({id:1000+i,slot:'weapon',damage:[0,0]}));
  v.progress={level:7,score:112,next:141};return v;
}
export function familyGrowthView(time=2_000_000_000){
  // 原家庭6/7在水站；当前够用，但其余居民的感知不足以在现有两岗接替。
  const v=populationGrowthView(time),s=v.state;
  for(const p of s.residents){p.familyCooldownUntil=time-1;if(p.roomId===5)p.roomId=4;}
  for(const id of [6,7])s.residents.find(p=>p.id===id).stats.per=17;
  s.residents.find(p=>p.id===15).parents=[6,7];s.residents.find(p=>p.id===3).roomId=4;
  return v;
}
export function familyTrainingSeatView(time=2_000_000_000){
  // 两名在训居民已预约三级水站的两席；表面空房不能再用于家庭接替。
  const v=familyGrowthView(time),s=v.state;
  s.rooms.push({...s.rooms.find(r=>r.id===3),id:108,floor:1,col:7,level:3});
  Object.assign(s.rooms.find(r=>r.id===8),{trainStat:'per',level:1});
  for(const id of [11,12])s.residents.find(p=>p.id===id).training=.5;
  return v;
}
export function dormWorkshopCycleView(time=2_000_000_000){
  // 17→30连续模拟在26人出现的工坊往返状态，非实号快照。
  const v=workshopChurnView(time),s=v.state,base=s.rooms[0],person=s.residents[0];
  s.rooms=s.rooms.filter(r=>r.type==='elevator');
  for(const [id,type,floor,col,width,level,stored] of [
    [1,'power',1,2,2,2,58.5],[2,'diner',1,4,2,2,40.2],[3,'water',1,6,2,2,42.5243],[4,'scrap',2,4,3,2,81.453],
    [5,'quarters',2,2,2,1,0],[6,'quarters',3,2,3,1,0],[8,'training',2,7,1,1,0],[50,'workshop',3,5,1,1,.2112],
    [1000,'quarters',3,6,1,1,0],[1001,'scrap',3,7,1,3,47.76],[1002,'scrap',4,2,1,2,40.8],
    [1003,'scrap',4,3,1,1,1.2],[1004,'quarters',4,4,1,1,0],[1005,'scrap',4,5,1,2,3]])
    s.rooms.push({...base,id,type,floor,col,width,level,stored});
  const posts=[[1,50],[2,2],[3,1003],[4,2],[5,2],[6,1],[7,3],[8,3],[9,3],[10,1001],[11,1],[12,4],[13,4],[14,4],
    [21,1002],[35,4],[36,4],[37,4],[38,1002],[39,1001],[40,1005],[41,1005],[42,1000],[43,1004],[44,5],[45,6]];
  const parents={35:[13,14],37:[13,14],38:[1,3],39:[2,10],40:[13,14],41:[1,3],42:[2,10],43:[12,21],44:[13,14],45:[1,3]};
  s.residents=posts.map(([id,roomId])=>({...structuredClone(person),id,name:'居民'+id,roomId,parents:parents[id]||[],
    familyCooldownUntil:[1,2,3,10,12,13,14,21].includes(id)?time-600000:0}));
  s.resources={scrap:1310.7327,parts:13,power:813.1667,food:625.0833,water:562.0833,stimpak:9};
  v.progress={level:6,score:99,next:111};return v;
}
export function familyWorkshopCycleView(time=2_000_000_000){
  // 低遗传连续模拟的28人状态：工坊抽人留下回收空岗，但并未改善原家庭的口粮接替。
  const v=dormWorkshopCycleView(time),s=v.state,base=s.residents[0];
  s.rooms.find(r=>r.id===1).level=3;
  s.rooms.push({...s.rooms.find(r=>r.id===1004),id:1006,col:6});
  const posts=[[1,3],[2,1002],[3,2],[4,1003],[5,2],[6,1002],[7,3],[8,2],[9,1005],[10,1003],
    [11,1001],[12,1001],[13,3],[14,2],[21,4],[35,4],[36,4],[37,null],[38,3],[39,1],[40,1],
    [41,1005],[42,4],[43,null],[44,4],[45,4],[46,1000],[47,1004]];
  const parents={35:[13,14],37:[13,14],38:[1,3],39:[2,10],40:[13,14],41:[1,3],42:[2,10],
    43:[4,11],44:[13,14],45:[1,3],46:[2,10],47:[4,11]};
  s.residents=posts.map(([id,roomId])=>({...structuredClone(base),id,name:'居民'+id,roomId,parents:parents[id]||[],
    stats:Object.fromEntries(Object.keys(base.stats).map(k=>[k,id>=37?4:5])),
    familyCooldownUntil:[1,2,3,4,10,11,13,14].includes(id)?time-600000:0}));
  const stored={1:65.304,2:6.48,3:28.3643,4:82.713,50:.0312,1001:37.68,1002:18.66,1003:26.04,1005:32.76};
  for(const r of s.rooms)r.stored=stored[r.id]||0;
  s.resources={scrap:5318.8127,parts:1,power:826.6667,food:1257.9167,water:1119.9167,stimpak:9};
  v.progress={level:6,score:106,next:111};return v;
}
export function familyWorkshopSupplyView(time=2_000_000_000){
  const view=familyWorkshopCycleView(time),state=view.state;
  state.rooms.push({...state.rooms.find(room=>room.id===1006),id:1100,col:7,stored:0});view.progress.score++;
  for(const person of state.residents){
    if(person.id===1)person.roomId=2;
    if(person.id===14)person.roomId=3;
    if([1,3].includes(person.id))for(const stat of Object.keys(person.stats))person.stats[stat]=10;
    else person.stats.agi=2;
  }
  return view;
}
export function workshopFamilyReturnView(time=2_000_000_000){
  const v=familyWorkshopCycleView(time),s=v.state;
  s.rooms.find(r=>r.id===2).level=3;s.rooms.find(r=>r.id===1003).level=2;
  s.rooms.push({...s.rooms.find(r=>r.id===1003),id:1007,col:7,stored:3.6});
  const posts={1:3,2:3,3:2,4:50,5:2,6:null,7:3,8:2,9:4,10:1001,11:1002,12:1001,13:5,14:5,21:3,35:2,36:4,
    37:1003,38:1,39:1,40:1005,41:1005,42:4,43:1002,44:1003,45:4,46:4,47:4};
  for(const p of s.residents){p.roomId=posts[p.id];if([13,14].includes(p.id))p.romance={partnerId:p.id===13?14:13,progress:0};}
  for(const person of s.residents.filter(person=>[4,11].includes(person.id)))
    for(const stat of Object.keys(person.stats))person.stats[stat]=10;
  const stored={1:65.916,2:121.08,3:219.4643,4:50.853,50:1.9512,1001:2.652,1002:13.98,1003:6.48,1005:9.54,1007:3.6};
  for(const r of s.rooms)r.stored=stored[r.id]||0;
  s.resources={scrap:6013.2927,parts:4,power:1173.75003,food:1147.4167,water:1234.4167,stimpak:9};
  v.progress={level:7,score:111,next:141};return v;
}
export function workshopFamilyRelief(time=2_000_000_000){
  const view=workshopFamilyReturnView(time),person=id=>view.state.residents.find(entry=>entry.id===id);
  person(11).roomId=2;person(35).roomId=1002;person(8).stats.int=10;
  const parentPreparation={version:1,pairs:[[37,43],[39,40]].map(([a,b])=>({a,b,at:time,target:10}))};
  return {view,parentPreparation};
}
export function handyMaterialView(time=2_000_000_000){
  // 真实容量公式为3600废料；两格医务室升3也需3600，回收站存180但库存只空100。
  const v=upperStageView(time),s=v.state;
  s.rooms.filter(r=>['power','diner','water'].includes(r.type)).forEach(r=>r.level=3);
  Object.assign(s.rooms.find(r=>r.id===4),{width:1,level:2,stored:180});
  Object.assign(s.rooms.find(r=>r.id===7),{col:5,width:2});
  Object.assign(s.rooms.find(r=>r.id===90),{width:1,level:1});
  // 原回收人员已调到宿舍；仅收取留下的存量，不额外假设新产出或触发持续产能扩仓需求。
  s.residents.filter(p=>p.roomId===4).forEach(p=>p.roomId=6);
  s.resources={scrap:3500,parts:30,power:500,food:500,water:500,stimpak:7};
  s.handies=[{id:1,floor:2}];v.progress={level:6,score:89,next:111};return v;
}
export function capacityRouteView(time=2_000_000_000){
  const v=handyMaterialView(time),s=v.state;
  s.handies=[];s.residents.find(p=>p.id===9).roomId=4;
  const quarters=s.rooms.find(r=>r.id===6);
  for(const [id,floor] of [[201,5],[202,6]])s.rooms.push({...quarters,id,floor,col:2});
  s.rooms.find(r=>r.id===8).level=3;v.progress={level:6,score:108,next:111};return v;
}
export function powerPrerequisiteView(time=2_000_000_000){
  // 连续探索在8级148分遇到的供电边界，作为独立回归快照；不是实号或新的初始资源补给。
  const v=upperStageView(time),s=v.state,base=s.rooms[0];
  s.rooms.filter(r=>['power','diner','water','medbay'].includes(r.type)).forEach(r=>r.level=3);
  s.rooms.push({...base,id:1000,type:'workshop',floor:3,col:6,width:1,level:1});
  for(const [id,floor,col,width] of [[1001,3,7,1],[1002,4,5,3],[1005,5,2,3],[1008,5,5,3],
    [1011,6,2,3],[1014,6,5,3],[1017,7,2,3],[1020,7,5,3]])
    s.rooms.push({...base,id,type:'storage',floor,col,width,level:2});
  const posts=[1,1,4,4,2,4,4,3,4,4,8,8,5,5,7];s.residents.forEach((p,i)=>p.roomId=posts[i]);
  s.resources={scrap:68700,parts:15,power:20500,food:10200,water:10600,stimpak:270};
  v.progress={level:8,score:148,next:174};return v;
}
export function digPowerPrerequisiteView(time=2_000_000_000){
  const v=powerPrerequisiteView(time),s=v.state;
  s.rooms.filter(r=>r.type==='storage').forEach(r=>r.level=3);
  const p=s.residents.find(p=>p.id===3);p.roomId=1;p.stats.str=0;p.stats.end=0;p.hp=114;p.happiness=96;
  s.resources.scrap=88000;v.progress={level:8,score:170,next:174};return v;
}
export function fullPowerPrerequisiteView(time=2_000_000_000){
  // 30人口连续模拟的9级停滞边界：四个发电岗满员满级，无闲置成人；下一工程仍缺电。
  const v=workshopChurnView(time),s=v.state,base=s.rooms[0],person=s.residents[0];
  const rows=[[1,'power',1,2,2,3],[2,'diner',1,4,2,3],[3,'water',1,6,2,3],
    [4,'scrap',2,4,3,3],[5,'quarters',2,2,2,1],[6,'quarters',3,2,3,1],[8,'training',2,7,1,1],
    [50,'workshop',3,5,1,1],[1000,'quarters',3,6,1,1],[1001,'scrap',3,7,1,3],
    [1002,'scrap',4,2,1,3],[1003,'scrap',4,3,1,3],[1004,'quarters',4,4,1,1],
    [1005,'scrap',4,5,1,3],[1006,'quarters',4,6,1,1],[1007,'scrap',4,7,1,3],
    [1009,'storage',5,2,1,3],[1010,'scrap',5,3,2,3],[1012,'storage',5,5,3,3],
    [1016,'storage',6,2,3,3],[1019,'storage',6,5,3,3],[1023,'storage',7,2,3,3],
    [1026,'storage',7,5,3,3],[1030,'storage',8,2,3,1],[1033,'storage',8,5,3,1]];
  s.rooms=rows.map(([id,type,floor,col,width,level])=>({...base,id,type,floor,col,width,level,stored:0,
    ...(type==='training'?{trainStat:'agi'}:{})}));
  for(let floor=1;floor<=8;floor++)s.rooms.push({...base,id:2000+floor,type:'elevator',floor,col:1,width:1,level:1,stored:0});
  const ids=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,21,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49];
  const posts=[1,1,4,4,2,1,1010,3,3,1002,1,1007,3,2,1007,4,1010,4,1002,1001,1005,1005,2,1001,4,4,1003,1003,1010,1010];
  s.residents=ids.map((id,i)=>({...structuredClone(person),id,name:`居民${id}`,roomId:posts[i]}));
  s.depth=8;s.resources={scrap:78857,parts:1,power:23197,food:22921,water:23173,stimpak:9};
  v.progress={level:9,score:196,next:213};return v;
}
export function workshopUpgradeView(time=2_000_000_000){
  // 7级30人、双人工坊1.08零件/h，当前回收升级缺17零件；固定场景用于扩产等待比较。
  const v=fullPowerPrerequisiteView(time),s=v.state;
  s.rooms=s.rooms.filter(r=>r.floor<=5&&![1012].includes(r.id));s.depth=5;
  for(const id of [2,3,4,1010])s.rooms.find(r=>r.id===id).level=2;
  s.rooms.find(r=>r.id===1009).level=1;
  const posts=[1,1002,1010,2,2,1,3,3,3,50,1,1007,3,2,1007,50,4,4,1002,1001,1005,1005,2,1001,4,4,1003,1003,1010,1010];
  s.residents.forEach((p,i)=>p.roomId=posts[i]);
  s.rooms.find(r=>r.id===50).stored=1.1112;
  s.resources={scrap:11172,parts:13,power:1862,food:1601,water:1688,stimpak:9};
  v.progress={level:7,score:125,next:141};return v;
}
export function multiWorkshopView(time=2_000_000_000){
  // Existing full level-2 workshop plus a completed empty workshop, with a real 30-part project shortage.
  const v=workshopUpgradeView(time),s=v.state,workshop=s.rooms.find(r=>r.id===50);
  workshop.level=2;s.resources.parts=0;v.progress.score++;
  s.rooms.push({...workshop,id:3000,floor:5,col:5,width:1,level:1,stored:0});v.progress.score++;
  return v;
}
export function workshopBuildView(time=2_000_000_000){
  const v=multiWorkshopView(time);
  v.state.rooms=v.state.rooms.filter(r=>r.id!==3000);v.progress.score--;
  return v;
}
export function workshopBudgetCycleView(time=2_000_000_000){
  const v=workshopBuildView(time),s=v.state,w=s.rooms.find(r=>r.id===50);
  w.level=1;w.stored=.21;
  for(const id of [2,1010])s.rooms.find(r=>r.id===id).level=3;
  s.rooms.push({...w,id:1012,floor:5,col:5,width:3,stored:.24});
  const posts=[1,1012,1012,4,2,1,3,3,3,1012,1,1002,3,2,50,50,1012,1012,1012,1001,1005,1005,2,1001,1010,1002,1003,1003,1010,1010];
  s.residents.forEach((p,i)=>p.roomId=posts[i]);s.resources.parts=37;
  v.progress.score=132;return v;
}
export function workshopPowerCycleView(time=2_000_000_000){
  const v=workshopUpgradeView(time),s=v.state;
  s.rooms=s.rooms.filter(r=>![1009,1010].includes(r.id));
  s.rooms.find(r=>r.id===2).upgradeAt=time+13/6*3600000;
  Object.assign(s.rooms.find(r=>r.id===50),{level:2,stored:1.4712});
  s.residents.find(p=>p.id===3).roomId=50;s.residents.find(p=>p.id===10).roomId=null;
  s.residents.find(p=>p.id===35).roomId=4;
  for(const [id,roomId,parents] of [[48,6,[1,3]],[49,1000,[2,10]]])Object.assign(s.residents.find(p=>p.id===id),{roomId,parents});
  s.resources={scrap:8207.1727,parts:5.5,power:1451.8334,food:1231.5833,water:1318.5833,stimpak:9};
  v.progress={level:7,score:121,next:141};return v;
}
export function materialProducerCycleView(time=2_000_000_000){
  const v=fullPowerPrerequisiteView(time),s=v.state,base=s.rooms[0];
  s.rooms=s.rooms.filter(r=>r.floor<=4);s.depth=6;
  for(const [id,type,floor,col,width,level] of [[1008,'elevator',5,1,1,1],[1009,'storage',5,2,3,2],
    [1012,'storage',5,5,1,2],[1013,'scrap',5,6,2,3],[1015,'elevator',6,1,1,1],
    [1016,'scrap',6,2,1,2],[1017,'storage',6,3,1,1]])s.rooms.push({...base,id,type,floor,col,width,level,stored:0});
  Object.assign(s.rooms.find(r=>r.id===50),{level:2,stored:4.3962});
  const posts=[1,1002,null,1013,2,1,1013,3,3,1013,1,1007,3,2,1007,4,4,4,1002,1001,1005,1005,2,1001,4,4,1003,1003,4,1013];
  s.residents.forEach((p,i)=>p.roomId=posts[i]);
  s.resources={scrap:22883.6227,parts:13,power:3597.9167,food:2941.5833,water:2458.5833,stimpak:9};
  v.progress={level:8,score:148,next:174};return v;
}
