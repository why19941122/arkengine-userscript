import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';

// At 200 adults, trainee #1 can leave safely, but recycler-specialist #2 cannot.
// One AGI point lets #1 cover #2's food output. Everyone else has a protected job.
export function capTrainingView(time=2_000_000_000){
  const v=campaignView(time),s=v.state,base=s.rooms[0],person=s.residents[0];
  const room=(id,type,width=6)=>({...base,id,type,width,floor:id,col:2});
  s.rooms=[room(1,'power'),room(2,'diner',1),room(3,'diner'),room(4,'water'),room(5,'power'),
    ...Array.from({length:13},(_,i)=>room(6+i,'scrap')),
    ...Array.from({length:5},(_,i)=>room(19+i,'quarters')),
    {...room(24,'training',1),trainStat:'agi'}];
  s.rooms.push(...Array.from({length:24},(_,i)=>({...room(100+i,'elevator',1),floor:i+1,col:1,level:1})));
  s.depth=24;
  s.residents=Array.from({length:200},(_,i)=>({...structuredClone(person),id:i+1,name:`封顶居民${i+1}`,
    roomId:i<2?2:i<14?3:i<26?4:i<38?1:i<50?5:6+Math.floor((i-50)/12),
    locked:i>=2,stats:{str:10,per:10,end:i===0?1:10,cha:5,int:5,agi:i===0?5:6,lck:5},xp:0,hp:100}));
  s.resources={scrap:1000,parts:0,power:2000,food:2000,water:2000,stimpak:0};
  const score=400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  v.progress={score,level:1+Math.floor(Math.sqrt(Math.max(0,score-30))/1.5)};
  return v;
}

export function capMaterialsView(time=2_000_000_000){
  const v=capTrainingView(time),s=v.state;
  s.rooms.find(r=>r.id===3).level=2;
  s.residents.filter(p=>p.roomId===3).forEach(p=>{p.stats.agi=10;p.locked=false;});
  s.residents.slice(0,2).forEach(p=>p.locked=true);
  Object.assign(s.residents[50],{locked:false,stats:{...s.residents[50].stats,int:10}});
  s.rooms.push({...s.rooms[0],id:25,type:'workshop',level:3,width:1,floor:24,col:3});
  s.resources.scrap=6000;
  s.resources.food=3375;
  s.handies=[{floor:3},{floor:4}];
  const score=400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  v.progress={score,level:1+Math.floor(Math.sqrt(Math.max(0,score-30))/1.5)};
  return v;
}

export function capMaterialTeamView(time=2_000_000_000){
  const v=capMaterialsView(time),s=v.state;
  s.rooms.find(r=>r.id===25).level=1;
  Object.assign(s.residents[51],{locked:false,stats:{...s.residents[51].stats,int:10}});
  const score=400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  v.progress={score,level:1+Math.floor(Math.sqrt(Math.max(0,score-30))/1.5)};
  return v;
}

export function capWorkshopInvestmentView(time=2_000_000_000){
  const v=capMaterialTeamView(time);
  for(const id of [51,52])v.state.residents[id-1].roomId=25;
  v.state.residents.slice(0,2).forEach(p=>p.stats.agi=7);
  return v;
}
