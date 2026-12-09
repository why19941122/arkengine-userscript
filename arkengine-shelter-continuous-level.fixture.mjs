import {capTrainingView} from './arkengine-shelter-cap-development.fixture.mjs';

export function continuousLevelView(gap=2){
  const v=capTrainingView(),s=v.state;
  for(const r of s.rooms)if(r.type!=='elevator')r.level=3;
  for(const p of s.residents)Object.assign(p.stats,{str:10,per:10,agi:10});
  s.rooms.push({...s.rooms[0],id:400,type:'storage',floor:24,col:3,width:1,level:1});
  // Reach a known late-game boundary without inventing residents or production.
  const score=()=>400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  const target=30+Math.ceil(2.25*23**2); // Owner is level 23; the next target is 24.
  let points=target-gap-score(),id=401;
  for(let floor=25;points>0;floor++){
    // One developed floor contributes its depth plus completed room units.
    s.depth=floor;points-=3;
    s.rooms.push({...s.rooms[0],id:id++,type:'elevator',floor,col:1,width:1,level:1});
    const units=Math.min(18,points);
    if(units>0){
      const width=Math.ceil(units/3),level=units%3||3;
      if(width>1)s.rooms.push({...s.rooms[0],id:id++,type:'quarters',floor,col:2,width:width-1,level:3});
      s.rooms.push({...s.rooms[0],id:id++,type:'quarters',floor,col:width+1,width:1,level});
      points-=units;
    }
  }
  s.resources={scrap:10000,parts:600,power:2000,food:2000,water:2000,stimpak:0};
  v.progress={score:score(),level:1+Math.floor(Math.sqrt(Math.max(0,score()-30))/1.5)};
  return v;
}

export const continuousLevelPolicy={build:true,upgrade:true,dig:false,budgetMode:'stock',
  scrapLimit:100000,partsLimit:10000,scrapReserve:0,partsReserve:0};

export function continuousLevelSeed(gap=2){
  return {view:continuousLevelView(gap),construction:{...continuousLevelPolicy},
    campaign:{explore:false,quests:false,training:false,medical:false,radio:false,combatGear:false,
      dailyGoals:false,craftDaily:false,surplusGear:false,help:false,workshop:false},
    state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}};
}

export function continuousLevelMaterialsSeed(upgrades=1){
  const f=continuousLevelSeed(65),s=f.view.state;
  for(const r of s.rooms)if(r.type==='quarters')r.level=3;
  s.rooms.find(r=>r.id===400).level=2;
  s.rooms.push({...s.rooms[0],id:500,type:'workshop',width:1,level:3,floor:24,col:4});
  if(upgrades===2)s.rooms.push({...s.rooms[0],id:501,type:'storage',width:1,level:2,floor:24,col:5});
  s.resources.parts=0;s.resources.scrap=6000;
  for(const p of s.residents)p.locked=true;
  Object.assign(s.residents[50],{locked:false,stats:{...s.residents[50].stats,int:10}});
  f.construction.build=false;
  const score=400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  f.view.progress={score,level:1+Math.floor(Math.sqrt((score-30))/1.5)};
  return f;
}
