import assert from 'node:assert/strict';
import {holdShelterClaimReads as holdClaimReads} from './arkengine-shelter.fixture.mjs';

export async function shelterExplorationTests({t,setupShelter,reloadShelter,evaluate,pulse,drive,until,expStatus,trustedStaffKey}) {
  const panel=`document.getElementById('ark-auto-expedition').shadowRoot`,pending=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:pending:v1'))`;
  const state=`JSON.parse(localStorage.getItem('arkengine:auto-shelter:schedule:v1'))`,enabled=`localStorage.getItem('arkengine:auto-shelter:enabled:v1')`;
  const done=`location.pathname==='/activities/expedition'&&${state}?.nextAt>clock`;
  const flag=`localStorage.setItem('arkengine:auto-shelter:explore-claim:v1','true');`;
  const assertWait=async(reason,note,hasSuccessProof)=>{
    assert.match(await evaluate(`${state}.note`),note);
    const event=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-pending-wait').at(-1)`);
    assert.ok(event,'等待日志应保留可核对的原因');
    assert.equal(event.data.reason,reason);assert.equal(event.data.kind,'explore');
    assert.equal(event.data.hasSuccessProof,hasSuccessProof);
    assert.equal(event.data.explorerListReadable,reason!=='explorer-list-unavailable');
    assert.equal(event.data.explorerListed,reason==='explorer-list-unavailable'?null:reason==='explorer-still-listed');
    assert.equal(event.data.proofAt===null,!hasSuccessProof);
    assert.doesNotMatch(JSON.stringify(event.data),/original-key|idempotencyKey|vaultNo|residentId|explorerId/);
  };
  const scene=`sm.tutorial=false;sm.dailyIncomplete=true;sm.achievementIncomplete=true;const s=sm.view.state;
    s.rooms[0].stored=0;s.residents[0].away={kind:'explore'};
    s.explorers=[{id:11,residentId:1,startedAt:clock-3600000,recalledAt:clock-1200000,returnAt:clock-1,
      tier:0,abyss:false,stimpaks:2,loot:{scrap:50,parts:1,stimpak:1,items:[]}}];`;
  const staffOff=`localStorage.setItem('arkengine:auto-shelter:staff:v1','off');`;
  const claimOnly=scene+flag+staffOff;
  await t.test('避难所页签等待：废土页签晚到后同轮领取归来探险并释放居民',async()=>{
    await setupShelter(`${claimOnly}sm.delayedExplore=true;const originalRender=renderShelter;window.renderShelter=()=>{originalRender();
      if(sm.delayedExplore)[...game.querySelectorAll('[role="tablist"] button')].find(b=>b.textContent==='废土')?.remove();};`);
    await until(async()=>/等待避难所.*废土.*页签/.test(await expStatus()),'exploration tab pending');
    await pulse(5000);assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate('sm.delayedExplore=false;renderShelter();');await drive(done,'claim after exploration tab appears');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['explore_claim']);
    assert.equal(await evaluate('sm.view.state.residents[0].away'),null);
  });
  await t.test('阻塞接续：返程徽标未同步时安排五秒唤醒，不依赖下一次页面变化',async()=>{
    await setupShelter(`${scene}${flag}const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.tab==='废土')for(const badge of game.querySelectorAll('li p'))if(badge.textContent==='到家了')badge.textContent='返程中';};
      sm.deadlines=[];const originalTimer=window.setTimeout;window.setTimeout=(callback,ms,...args)=>{
        if(document.getElementById('ark-auto-expedition')?.shadowRoot.getElementById('status').textContent.includes('归家标记'))sm.deadlines.push(ms);
        return originalTimer(callback,ms,...args);};`);
    await drive(`/等待.*归家标记/.test(${panel}.getElementById('status').textContent)`,'wait for badge');
    await pulse(1000);
    assert.ok(await evaluate('sm.deadlines.some(ms=>ms===5000||ms===4000)'),JSON.stringify(await evaluate('sm.deadlines')));
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('探险迟到快照：已收到成功回执但页面仍显示原探险时保留原记录，不再次领取',async()=>{
    await setupShelter(`${claimOnly}${holdClaimReads}sm.beforeClaimView=structuredClone(sm.view);`);
    await drive('sm.calls.length===1','explorer claim executed');
    await until(()=>evaluate(`Boolean(${pending}?.result?.proof)`),'explorer success proof saved');
    const original=await evaluate(pending);
    // 模拟领取响应已经成功，但随后的页面和只读读取仍给出旧数据；重复提交不得发生。
    await evaluate(`sm.afterClaimView=structuredClone(sm.view);sm.view=structuredClone(sm.beforeClaimView);sm.mode='unknown';sm.releaseClaimReads();renderShelter();`);
    await drive(done,'stale explorer view yields to expedition');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.deepEqual(await evaluate(`${pending}.result.proof`),original.result.proof);
    assert.equal(await evaluate(enabled),'true');
    await assertWait('explorer-still-listed',/已收到原领取成功凭据.*列表仍含原探险/,true);
    await evaluate(`sm.view=sm.afterClaimView;sm.mode='success';`);
    await pulse(await evaluate(`${state}.nextAt-clock+1000`));await drive(`${pending}===null&&${done}`,'fresh explorer state reconciles once');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',11]]);
    assert.equal(await evaluate(`${state}.pendingReadOnly`),undefined);
  });
  await t.test('探险迟到快照刷新：旧探险等待跨刷新保留，实际列表更新且居民重新出发后核对旧领取',async()=>{
    await setupShelter(`${scene}${flag}${holdClaimReads}sm.beforeClaimView=structuredClone(sm.view);`);
    await drive('sm.calls.length===1','original explorer claimed before reload');
    await until(()=>evaluate(`Boolean(${pending}?.result?.proof)`),'proof before stale reload');
    const original=await evaluate(pending);
    await evaluate(`sm.afterClaimView=structuredClone(sm.view);sm.view=structuredClone(sm.beforeClaimView);sm.mode='unknown';sm.releaseClaimReads();renderShelter();`);
    await reloadShelter();await drive(done,'stale explorer survives reload');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.deepEqual(await evaluate(`${pending}.result.proof`),original.result.proof);
    await assertWait('explorer-still-listed',/已收到原领取成功凭据.*列表仍含原探险/,true);
    await evaluate(`sm.view=sm.afterClaimView;sm.mode='success';sm.view.state.residents[0].away={kind:'explore'};
      sm.view.state.explorers=[{...sm.beforeClaimView.state.explorers[0],id:22,startedAt:clock,returnAt:clock+3600000}];`);
    await pulse(await evaluate(`${state}.nextAt-clock+1000`));await drive(`${pending}===null&&${done}`,'proof reconciles old explorer while new trip exists');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate('sm.view.state.explorers[0].id'),22);
    assert.equal(await evaluate(enabled),'true');
  });
  await t.test('探险迟到快照时间：早于成功回执的读取不提前解除记录，时间同步后仍不重复领取',async()=>{
    await setupShelter(`${scene}${flag}${holdClaimReads}const originalData=shelterData;
      window.shelterTransport=(u,o)=>{clock+=1000;return fetch(u,o);};
      window.shelterData=()=>{const v=originalData();if(Number.isFinite(sm.readTime))v.serverTime=sm.readTime;return v;};`);
    await drive('sm.calls.length===1','explorer before regressing read time');
    await until(()=>evaluate(`Boolean(${pending}?.result?.proof)`),'success proof before clock regression');
    const original=await evaluate(pending);
    assert.ok(original.result.proof.at>original.before.serverTime,'本场景必须区分原请求时间与成功凭据时间');
    await evaluate(`sm.readTime=${original.result.proof.at}-1;sm.view.state.residents[0].away={kind:'explore'};
      sm.view.state.explorers=[{id:22,residentId:1,startedAt:clock,returnAt:clock+3600000,tier:0,abyss:false,
        stimpaks:0,loot:{scrap:0,parts:0,stimpak:0,items:[]}}];sm.releaseClaimReads();renderShelter();`);
    await drive(done,'older snapshot waits');assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate('sm.calls.length'),1);
    await assertWait('snapshot-before-proof',/快照时间早于原领取成功凭据/,true);
    await evaluate('delete sm.readTime;');await pulse(await evaluate(`${state}.nextAt-clock+1000`));
    await drive(`${pending}===null&&${done}`,'current snapshot reconciles proof');assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('探险迟到快照缺失：已有成功凭据但探险列表暂缺时等待，列表恢复后正常核对',async()=>{
    await setupShelter(`${scene}${flag}${holdClaimReads}`);await drive('sm.calls.length===1','explorer before missing list');
    await until(()=>evaluate(`Boolean(${pending}?.result?.proof)`),'proof before missing list');
    const original=await evaluate(pending);await evaluate('delete sm.view.state.explorers;sm.releaseClaimReads();renderShelter();');
    await drive(done,'missing explorer list waits');assert.equal(await evaluate(`${pending}.id`),original.id);
    assert.equal(await evaluate(enabled),'true');assert.equal(await evaluate('sm.calls.length'),1);
    await assertWait('explorer-list-unavailable',/探险列表暂不可核对/,true);
    await evaluate('sm.view.state.explorers=[];');await pulse(await evaluate(`${state}.nextAt-clock+1000`));
    await drive(`${pending}===null&&${done}`,'list returns after original success');assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('探险迟到快照未知结果：没有成功凭据且居民已在新探险中，不能猜旧领取完成',async()=>{
    await setupShelter(`${scene}${flag}sm.mode='unknown';`);await drive('sm.calls.length===1','unknown original explorer claim');
    const original=await evaluate(pending);
    await evaluate(`sm.view.state.explorers=[{...sm.view.state.explorers[0],id:22,startedAt:clock,returnAt:clock+3600000}];`);
    await drive(done,'new trip without original proof remains unknown');
    assert.equal(await evaluate(`${pending}.id`),original.id);assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(`${pending}.result?.proof`),undefined);assert.equal(await evaluate(`${state}.pendingReadOnly`),original.id);
    await assertWait('result-unconfirmed',/探险原领取结果仍未确认/,false);
  });
  await t.test('探险请求边界：错误地址或方法不发送，支持Request配显式正文',async()=>{
    for(const transport of [`(u,o)=>fetch('/api/unexpected-shelter',o)`,
      `(u,o)=>fetch('https://unexpected.invalid/api/shelter/action',o)`,
      `(u,o)=>fetch(u,{...o,method:'PUT'})`,
      `(u,o)=>fetch(new Request(new URL(u,location.href),o))`]){
      await setupShelter(`${scene}${flag}sm.forwarded=[];const prior=window.fetch;
        window.fetch=(u,o)=>{const method=o?.method||(u instanceof Request?u.method:'GET');
          if(method!=='GET'){sm.forwarded.push(String(u instanceof Request?u.url:u));return Promise.resolve(new Response('{}'));}
          return prior(u,o);};window.shelterTransport=${transport};`);
      await drive(`${pending}!==null`,'explorer intent reserved');await pulse(3000);
      assert.deepEqual(await evaluate('sm.forwarded'),[],transport);assert.equal(await evaluate(enabled),'false');
      assert.equal(await evaluate(`${pending}.kind`),'explore');
    }
    await setupShelter(`${scene}${flag}window.shelterTransport=(u,o)=>fetch(new Request(new URL(u,location.href),{method:'POST'}),{body:o.body});`);
    await drive(done,'explorer with explicit Request body');assert.equal(await evaluate('sm.calls.length'),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('探险归来：默认关闭，开启后只领取已归来的探险并释放居民',async()=>{
    await setupShelter(scene+staffOff);await drive(done,'default off');assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`sm.tabs.includes('废土')`),false);
    await setupShelter(claimOnly);await drive(done,'claim returned explorer');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',11]]);
    assert.equal(await evaluate('sm.view.state.residents[0].away'),null);assert.equal(await evaluate('sm.view.state.resources.scrap'),319);
    assert.equal(await evaluate('sm.view.state.resources.stimpak'),3);assert.equal(await evaluate(pending),null);
  });
  const modernTrips=`${scene}${flag}sm.ui20261109=true;sm.modernExploreReturn=true;
    Object.assign(s.residents[0],{id:116,name:'钱拾光'});Object.assign(s.explorers[0],{residentId:116,tier:4});
    s.residents.push({...s.residents[0],id:36,name:'孙安然'});s.explorers.push({...s.explorers[0],id:12,residentId:36});`;
  await t.test('夜间阻塞修复：单人探险归家标记允许同义字样，仍逐行核对居民后领取',async()=>{
    await setupShelter(`${modernTrips}const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.tab==='废土')for(const badge of game.querySelectorAll('li span'))if(badge.textContent.includes('到家了'))badge.textContent='已到家 · 可领取';};`);
    await drive(done,'claim after alternate arrival labels');
    assert.deepEqual(await evaluate("sm.calls.filter(a=>a.type==='explore_claim').map(a=>a.explorerId)"),[11,12]);
  });
  await t.test('阻塞恢复：两队原生返程中按行程预约，到家后各领一次，重叠等待不累加',async()=>{
    const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
    await setupShelter(`${modernTrips}sm.returning=true;const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.returning&&sm.tab==='废土')for(const badge of game.querySelectorAll('li span'))if(badge.textContent.includes('到家了'))badge.textContent='返程中';};`);
    await drive(done,'returning wait');assert.deepEqual(await evaluate('sm.calls'),[]);
    const waits=await evaluate(`${events}.filter(event=>event.type==='shelter-explore-deferred').map(event=>event.data.blocking)`);
    assert.equal(waits.length,2);assert.ok(waits.every(wait=>wait?.kind==='returning'&&wait.retryAt-wait.at===60000));
    assert.equal(waits[1].at,waits[0].at);
    assert.equal(await evaluate(`${state}.nextAt`),waits[0].retryAt);
    await evaluate(`clock=${state}.nextAt+1;sm.returning=false;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive(`${done}&&sm.view.state.explorers.length===0`,'settle trips after native arrival');
    assert.deepEqual(await evaluate('sm.calls.map(action=>action.type)'),['explore_claim','explore_claim','assign','assign']);
    assert.deepEqual(await evaluate('sm.calls.slice(0,2).map(action=>action.explorerId)'),[11,12]);
    assert.deepEqual(await evaluate('sm.calls.slice(2).map(action=>action.residentId).sort((left,right)=>left-right)'),[36,116]);
    assert.equal(await evaluate(pending),null);
    const recovered=await evaluate(`${events}.filter(event=>event.type==='shelter-block-recovered'&&event.data.kind==='returning').map(event=>event.data)`);
    assert.equal(recovered.length,2);assert.ok(recovered.every(entry=>entry.reason==='native-arrived'));
    assert.ok(recovered[1].totalBlockedMs>=60000&&recovered[1].totalBlockedMs<90000);
  });
  await t.test('返程同步：到期复查仍显示返程中，重开废土后才允许领取',async()=>{
    await setupShelter(`${scene}${flag}const show=renderShelter;window.renderShelter=()=>{show();
      if(sm.tab==='废土'&&sm.tabs.filter(tab=>tab==='废土').length<3)
        for(const node of game.querySelectorAll('li p'))if(node.textContent==='到家了')node.textContent='返程中';};`);
    await drive(done,'first stale badge');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive('sm.calls.some(c=>c.type==="explore_claim")','recheck after fresh wasteland tab');
    assert.equal(await evaluate('sm.calls.filter(c=>c.type==="explore_claim").length'),1);
  });
  await t.test('返程同步：已到家但领取禁用时不误报恢复，启用后只领一次',async()=>{
    const recoveries=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events
      .filter(e=>e.type==='shelter-block-recovered'&&e.data.kind==='returning'&&e.data.reason==='native-arrived').length`;
    await setupShelter(`${claimOnly}const show=renderShelter;sm.stage=0;window.renderShelter=()=>{show();
      if(sm.tab==='废土')for(const badge of game.querySelectorAll('li p'))if(badge.textContent==='到家了'){
        if(!sm.stage)badge.textContent='返程中';
        if(sm.stage===1)badge.closest('li').querySelector('button').disabled=true;
      }};`);
    await drive(done,'returning');
    await evaluate(`clock=${state}.nextAt+1;sm.stage=1;sm.view.state.lastSettledAt=clock;`);await pulse();
    await drive("sm.tab==='废土'&&!!game.querySelector('li button:disabled')",'waiting for claim control');
    await pulse(1000);
    assert.equal(await evaluate(recoveries),0);
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate('sm.stage=2;renderShelter()');await pulse();
    await drive(`${done}&&sm.view.state.explorers.length===0`,'late claim control');
    assert.equal(await evaluate(recoveries),1);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['explore_claim']);
  });
  await t.test('阻塞恢复：同一返程跨刷新不反复查徽标，真实归家时间更新后改约',async()=>{
    const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
    await setupShelter(`${scene}${flag}sm.fixtureSearch=location.search;const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.tab==='废土')for(const badge of game.querySelectorAll('li p'))if(badge.textContent==='到家了')badge.textContent='返程中';};`);
    await drive(done,'initial returning hold');
    const first=await evaluate(`${state}.nextAt`);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-explore-deferred').length`),1);
    await evaluate(`history.replaceState({},'','/shelter'+sm.fixtureSearch);sm.tab='避难所';sm.tabs=[];
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({...${state},nextAt:0}));`);
    await reloadShelter(-110000);await drive(done,'skip early badge lookup');
    assert.deepEqual(await evaluate('sm.calls'),[]);assert.equal(await evaluate(`sm.tabs.includes('废土')`),false);
    assert.equal(await evaluate(`${state}.nextAt`),first);
    await evaluate(`clock=${state}.nextAt+1;sm.view.state.lastSettledAt=clock;sm.view.state.explorers[0].returnAt=clock+180000;`);await pulse();
    await drive(`${done}&&${state}.nextAt>clock+120000`,'schedule updated server arrival');
    assert.ok(await evaluate(`Math.abs(${state}.nextAt-sm.view.state.explorers[0].returnAt)<20000`));
    assert.ok(await evaluate(`${events}.some(event=>event.type==='shelter-block-recovered'&&event.data.reason==='schedule-changed')`));
    assert.deepEqual(await evaluate('sm.calls'),[]);
  });
  await t.test('返程同步：两次预约已过仍无按钮，持久化一次刷新标记，冷却期间不连刷',async()=>{
    const key="arkengine:auto-shelter:blocks:v1";
    const stale=`${claimOnly}const e=s.explorers[0],ledger={vault:sm.view.vaultNo,at:clock,total:0,
      rows:[{kind:'returning',target:e.id,identity:JSON.stringify([e.residentId,e.startedAt,e.returnAt]),
        failures:2,blockedMs:180000,retryAt:clock,reopened:true}]};
      localStorage.setItem('arkengine:auto-shelter:schedule:v1',JSON.stringify({nextAt:clock,note:'返程复查',vaultNo:ledger.vault}));
      const render=renderShelter;window.renderShelter=()=>{render();
        if(sm.tab==='废土')for(const node of game.querySelectorAll('li p'))if(node.textContent==='到家了')node.textContent='返程中';};`;
    await setupShelter(stale+`sessionStorage.setItem('${key}',JSON.stringify(ledger));`);
    const marker=`JSON.parse(sessionStorage.getItem('${key}'))`;
    await until(async()=>{
      await pulse(1000).catch(()=>{});
      return evaluate(`${marker}?.rows?.some(r=>r.kind==='returning'&&r.synced)&&${marker}.uiReloadAt>0`).catch(()=>false);
    },'one return sync');
    await setupShelter(stale+`ledger.uiReloadAt=clock-30000;sessionStorage.setItem('${key}',JSON.stringify(ledger));`);
    await drive(done,'return reload cooldown');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.ok(await evaluate(`${state}.nextAt<=clock+120000`));
  });
  const modern=modernTrips+staffOff;
  await t.test('阻塞接续：领取另一队时已看到原队归家，不再空等返程预约',async()=>{
    await setupShelter(`${modern}const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.tab==='废土'&&!sm.calls.length)for(const badge of game.querySelectorAll('li span'))
        if(badge.closest('li').querySelector('p')?.textContent.includes('#116 ')&&badge.textContent.includes('到家了'))badge.textContent='返程中';};`);
    await drive(done,'recover home badge while already on wasteland');
    const events=`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events`;
    const wait=await evaluate(`${events}.find(event=>event.type==='shelter-explore-deferred')?.data.blocking`);
    assert.equal(wait.target,11);assert.ok(await evaluate('clock')<wait.retryAt);
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.explorerId])'),[['explore_claim',12],['explore_claim',11]]);
    assert.equal(await evaluate(`${events}.filter(event=>event.type==='shelter-block-recovered'&&event.data.reason==='native-arrived').length`),1);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('新版废土领取：两名静默高架归来者按原行程各领取一次并释放',async()=>{
    await setupShelter(modern);await drive(done,'two returned badges');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',11],['explore_claim',12]]);
    assert.equal(await evaluate('sm.view.state.explorers.length'),0);assert.equal(await evaluate('sm.view.state.residents.every(p=>p.away===null)'),true);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('v170归家：服务器先到家而徽标迟到，同轮等待同步后每队仅领取一次',async()=>{
    await setupShelter(`${modern}sm.badgeDelayed=true;const render=renderShelter;window.renderShelter=()=>{render();
      if(sm.badgeDelayed&&sm.tab==='废土')for(const badge of game.querySelectorAll('li span'))if(badge.textContent.includes('到家了'))badge.textContent='返程中';};`);
    await drive(`/等待.*归家标记/.test(${panel}.getElementById('status').textContent)`,'wait for returned badge');
    assert.deepEqual(await evaluate('sm.calls'),[]);
    await evaluate('sm.badgeDelayed=false;renderShelter();');await drive(done,'late returned badges settled');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',11],['explore_claim',12]]);
    assert.equal(await evaluate(pending),null);
  });
  for(const problem of ['返程中','冲突','重复','溢出'])await t.test('新版废土领取：只跳过有问题的那队且摘要说明原因 '+problem,async()=>{
    await setupShelter(`${modern}const render=renderShelter;window.renderShelter=()=>{render();if(sm.tab!=='废土')return;
      const row=[...document.querySelectorAll('li')].find(li=>li.querySelector('p')?.textContent==='#116 钱拾光 · 静默高架');if(!row)return;
      const badge=row.querySelector('span');${problem==='返程中'?`badge.textContent='返程中';const log=document.createElement('p');log.textContent='到家了';row.append(log);`:
        problem==='冲突'?`const other=badge.cloneNode(true);other.textContent='已倒下';badge.after(other);`:
        problem==='重复'?`const copy=row.cloneNode(true);copy.querySelector('span').textContent='返程中';row.after(copy);`:''}};
      ${problem==='溢出'?`s.explorers[0].loot={...s.explorers[0].loot,scrap:99999};`:''}`);
    await drive(done,'preserve one reward and claim the other');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',12]]);
    assert.deepEqual(await evaluate('sm.view.state.explorers.map(e=>e.id)'),[11]);assert.equal(await evaluate(pending),null);
    const check=await evaluate(`(await window.__arkTestLogs.read('expedition',undefined,Infinity)).events.filter(e=>e.type==='shelter-check').at(-1)`);
    assert.match(check.data.exploreCheck.claimNote,problem==='溢出'?/溢出/:/核对|定位/);
    assert.notEqual(check.detail,'本轮检查完成');
  });
  await t.test('探险归来：多名归来者逐个处理，返程中、倒下和小队领取不误点',async()=>{
    await setupShelter(`${scene}${flag}
      for(let i=2;i<=4;i++){s.residents.push({...s.residents[0],id:i,name:'居民'+i,deadAt:i===4?clock-1:null});
        s.explorers.push({...s.explorers[0],id:10+i,residentId:i,returnAt:i===3?clock+600000:clock-1,stimpaks:0});}
      s.quests=[{id:99,returnAt:clock-1}];`);
    await drive(done,'claim only safe arrived explorers');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId??c.residentId,c.roomId??null])'),
      [['explore_claim',11,null],['explore_claim',12,null],['assign',1,1]]);
    assert.deepEqual(await evaluate('sm.view.state.explorers.map(e=>e.id)'),[13,14]);
  });
  await t.test('探险留仓：归来者恰好能入库时，不能先收整批废料挤掉探险',async()=>{
    await setupShelter(`${scene}${flag}s.resources.scrap=2050;s.rooms[0].stored=30;`);
    await drive(done,'protect last fifty scrap slots');
    // 默认人员管理会在归队确认后补岗，仍不能先收掉留给探险的仓容。
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.explorerId??a.residentId,a.roomId??null])'),
      [['explore_claim',11,null],['assign',1,1]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.rooms[0].stored,sm.view.state.explorers.length]'),[2100,30,0]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('探险留仓：两队返程合并预留，照收电力，归队后逐队释放名额',async()=>{
    await setupShelter(`${scene}${flag}sm.fixtureSearch=location.search;sm.tutorial=true;
      s.resources.scrap=2000;s.rooms[0].stored=30;s.rooms.push({...s.rooms[0],type:'power',id:2});
      s.explorers[0].returnAt=clock+600000;s.residents.push({...s.residents[0],name:'居民乙',id:2});
      s.explorers.push({...s.explorers[0],id:12,residentId:2});`);
    await drive(done,'leave both returning packs room');
    assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.roomId])'),[['collect',2]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.resources.power]'),[2000,130]);
    assert.match(await evaluate(`${panel}.getElementById('shelter-operations').textContent`),/为返程探险预留仓容/);
    await evaluate(`clock=Math.max(${state}.nextAt,sm.view.state.explorers[0].returnAt);sm.view.state.lastSettledAt=clock;
      history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'claim protected trips');
    assert.deepEqual(await evaluate('sm.calls.map(a=>[a.type,a.explorerId??a.residentId??null,a.roomId??null])'),
      [['collect',null,2],['explore_claim',11,null],['explore_claim',12,null],['assign',1,2],['assign',2,1]]);
    assert.deepEqual(await evaluate('[sm.view.state.resources.scrap,sm.view.state.explorers.length,sm.view.state.rooms[0].stored]'),[2100,0,30]);
    assert.equal(await evaluate(pending),null);
  });
  await t.test('探险留仓：免费档不抢返程装备的最后一格，关闭自动领取后不再预留',async()=>{
    for(const enabled of [true,false]){
      await setupShelter(`${scene}${enabled?flag:''}sm.ui20261109=true;sm.ui20261201=true;
        s.explorers[0].returnAt=clock+600000;s.explorers[0].loot.items=[{id:20}];
        s.items=Array.from({length:19},(_,index)=>({id:index+1}));
        s.season.points=300;s.season.claimedFree=[1,2,3,4];`);
      await drive(done,'reserve the final equipment slot');
      assert.deepEqual(await evaluate('sm.calls.map(action=>[action.type,action.tier])'),enabled?[]:[['claim_season',5]]);
      assert.equal(await evaluate('sm.view.state.explorers.length'),1);
    }
  });
  await t.test('探险归来：背包、装备或携带治疗针可能溢出时保留奖励',async()=>{
    for(const extra of [`s.resources.scrap=2090;`,`s.resources.stimpak=8;`,
      `s.items=Array.from({length:20},(_,i)=>({id:i+1}));s.explorers[0].loot.items=[{id:30}];`]){
      await setupShelter(`${scene}${flag}${extra}`);await drive(done,'preserve overflowing explorer loot');
      assert.deepEqual(await evaluate('sm.calls'),[]);assert.match(await evaluate(`${state}.exploreNote`),/溢出/);
      assert.match(await evaluate(`${panel}.getElementById('shelter-operations').textContent`),/已归来.*背包入库可能溢出/);
    }
  });
  await t.test('探险归来：等待期间关闭开关或库存变满，撤销尚未发送的领取',async()=>{
    for(const change of [`const c=${panel}.getElementById('shelter-explore-claim');c.checked=false;c.dispatchEvent(new Event('change'));`,
      `sm.view.state.resources.scrap=2100;`]){
      await setupShelter(`${scene}${flag}`);await drive(`/随机等待.*归来的探险奖励/.test(${panel}.getElementById('status').textContent)`,'explorer claim queued');
      await evaluate(change);await drive(done,'cancel changed explorer claim');assert.deepEqual(await evaluate('sm.calls'),[]);assert.equal(await evaluate(pending),null);
    }
  });
  await t.test('探险归来：结果未知跨刷新保留原记录，不再次领取或救援',async()=>{
    await setupShelter(`${scene}${flag}sm.mode='unknown';`);await drive('sm.calls.length===1','unknown explorer claim');
    await reloadShelter();await drive(`${done}&&${enabled}==='true'&&${pending}!==null&&${state}.pendingReadOnly===${pending}.id`,'unknown explorer isolated');
    assert.equal(await evaluate('sm.calls.length'),1);assert.equal(await evaluate(`${pending}.kind`),'explore');
    assert.notEqual(await evaluate(`localStorage.getItem('arkengine:auto-expedition:enabled:v1')`),'false');
  });
  await t.test('探险归来：用户正在废土页操作时撤销排队领取，等待一分钟后再检查',async()=>{
    await setupShelter(claimOnly);
    await drive(`/随机等待.*归来的探险奖励/.test(${panel}.getElementById('status').textContent)`,'queued before manual interaction');
    await evaluate(`game.tabIndex=-1;game.focus();`);
    assert.equal(await evaluate('document.activeElement===game'),true,'keyboard takeover starts in the game, outside the script panel');
    await trustedStaffKey();await pulse(10000);assert.deepEqual(await evaluate('sm.calls'),[]);assert.match(await expStatus(),/等待一分钟/);
    await pulse(49000);assert.deepEqual(await evaluate('sm.calls'),[],'the full manual minute is protected');
    await pulse(2000);await drive(done,'automatic work resumes after the manual minute');
    assert.deepEqual(await evaluate('sm.calls.map(c=>[c.type,c.explorerId])'),[['explore_claim',11]]);
  });
  await t.test('探险归来：本次返回状态证明跨刷新保留，不因居民随后再次出发重复领取旧探险',async()=>{
    await setupShelter(`${scene}${flag}${holdClaimReads}`);await drive('sm.calls.length===1','explorer claim sent');
    await until(()=>evaluate(`Boolean(${pending}?.result?.proof)`),'explorer response proof');
    await evaluate(`sm.view.state.residents[0].away={kind:'explore'};sm.view.state.explorers=[{id:22,residentId:1,startedAt:clock,
      returnAt:clock+3600000,tier:0,abyss:false,stimpaks:0,loot:{scrap:0,parts:0,stimpak:0,items:[]}}];`);
    await reloadShelter();await drive(done,'reconcile original after a manual new trip');
    assert.equal(await evaluate(pending),null);assert.equal(await evaluate('sm.calls.length'),1);
  });
  await t.test('探险归来：原生按钮发出的目标不符时在发送前拦住，保留记录',async()=>{
    await setupShelter(`${scene}${flag}const act=shelterAct;window.shelterAct=a=>act(a.type==='explore_claim'?{type:'revive',residentId:1}:a);`);
    await drive(`${enabled}==='false'`,'reject mismatched explorer intent');assert.deepEqual(await evaluate('sm.calls'),[]);
    assert.equal(await evaluate(`${pending}.kind`),'explore');
  });
  await t.test('探险归来：重名、缺失或新增背包字段只停止该领取，其他产出继续收取',async()=>{
    for(const extra of [`s.residents.push({...s.residents[0],id:2});`, `delete s.explorers[0].loot.parts;`,
      `s.explorers[0].loot.unknownResource=3;`, `delete s.explorers;`]){
      await setupShelter(`${scene}${flag}sm.ui20261109=false;s.rooms[0].stored=30;${extra}`);await drive(done,'optional exploration fields isolated');
      assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all']);assert.equal(await evaluate(enabled),'true');
    }
  });
  await t.test('探险归来：新版编号区分同名居民，只领取原探险且刷新不重发',async()=>{
    await setupShelter(`${claimOnly}sm.ui20261109=true;sm.fixtureSearch=location.search;s.rooms[0].stored=30;
      s.residents.push({...s.residents[0],id:2,away:null});`);
    await drive(done,'native numbered identity disambiguates equal names');
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['collect_all','explore_claim']);
    assert.equal(await evaluate('sm.calls.find(c=>c.type==="explore_claim").explorerId'),11);
    await pulse();await evaluate(`history.replaceState({},'','/shelter'+sm.fixtureSearch);renderShelter();`);
    await reloadShelter();await drive(done,'numbered claim survives refresh');
    assert.equal(await evaluate('sm.calls.filter(c=>c.type==="explore_claim").length'),1);
  });
  await t.test('探险归来：隐藏副本不误点，可见重名卡片不猜测也不来回切页',async()=>{
    for(const hidden of [true,false]){
      await setupShelter(`${claimOnly}const render=renderShelter;window.renderShelter=()=>{render();if(sm.tab==='废土'){
        const root=game.querySelector('section'),copy=root.cloneNode(true);copy.hidden=${hidden};
        copy.querySelectorAll('button').forEach(b=>b.onclick=()=>sm.calls.push({type:'wrong-copy'}));root.after(copy);}};`);
      await drive(done,'unique explorer card');
      assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),hidden?['explore_claim']:[]);
      assert.equal(await evaluate(`sm.tabs.filter(t=>t==='废土').length`),1);
    }
  });
  await t.test('探险归来：领取释放居民后接续现有生产管理，补入回收站',async()=>{
    await setupShelter(`${scene}${flag}localStorage.setItem('arkengine:auto-shelter:staff:v1','production');
      for(const [i,type]of ['power','diner','water'].entries()){const id=i+2;s.rooms.push({...s.rooms[0],id,type});
        s.residents.push({...s.residents[0],id,name:'生产员'+id,roomId:id,away:null});}`);
    await drive(done,'returned resident resumes production',150);
    assert.deepEqual(await evaluate('sm.calls.map(c=>c.type)'),['explore_claim','assign']);
    assert.equal(await evaluate('sm.view.state.residents[0].roomId'),1);
  });
}
