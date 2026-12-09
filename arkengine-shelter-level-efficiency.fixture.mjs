import {campaignView} from './arkengine-shelter-campaign.fixture.mjs';

export function levelEfficiencySeed({scrap=1500,rate=10}={}){
  const v=campaignView(),s=v.state,base=s.rooms[0],person=s.residents[0];
  const room=(id,type,width=6,level=3)=>({...base,id,type,width,level,floor:id,col:2});
  s.rooms=[room(1,'power'),room(2,'diner'),room(3,'water'),room(4,'scrap',6,1),
    room(5,'power'),...Array.from({length:12},(_,i)=>({...room(6+i,'training'),trainStat:'cha'})),
    ...Array.from({length:5},(_,i)=>room(18+i,'quarters')),room(23,'storage',1,1)];
  s.residents=Array.from({length:200},(_,i)=>({...structuredClone(person),id:i+1,name:`比较居民${i+1}`,locked:true,
    roomId:i<60?Math.floor(i/12)+1:6+Math.floor((i-60)/12),
    stats:{str:10,per:10,end:rate,cha:10,int:10,agi:10,lck:10},xp:7203,hp:500}));
  // Existing depth puts this fixed 200-person roster in level 23. Open floors
  // are already excavated; neither comparison receives free future digging.
  s.depth=142;
  s.rooms.push(...Array.from({length:s.depth},(_,i)=>({...room(1000+i,'elevator',1,1),floor:i+1,col:1})));
  s.resources={scrap,parts:2000,power:10000,food:10000,water:10000,stimpak:0};
  s.legacy.perks.production=10;
  const score=400+3*s.depth+s.rooms.filter(r=>r.type!=='elevator').reduce((n,r)=>n+r.width*r.level,0);
  v.progress={score,level:1+Math.floor(Math.sqrt((score-30))/1.5)};
  return {view:v,construction:{build:true,upgrade:true,dig:false,budgetMode:'stock',scrapLimit:100000,
    partsLimit:10000,scrapReserve:0,partsReserve:0},
    campaign:{explore:false,quests:false,training:false,medical:false,radio:false,combatGear:false,
      dailyGoals:false,craftDaily:false,surplusGear:false,help:false,workshop:false},
    state:{families:[],campaign:{roles:[],trips:[],attempts:[],heals:[],trainingRest:[]}}};
}
