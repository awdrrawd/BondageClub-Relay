(() => {
  const $=id=>document.getElementById(id);
  let zh=/^(zh|tw)([-_]|$)/i.test(navigator.language), busy=false, lastAttempt=0, current, view='overview', selectedHour=null;
  try { const saved=localStorage.getItem('bc-relay-site-language'); if(saved==='zh'||saved==='en')zh=saved==='zh'; } catch { /* Browser language remains the fallback. */ }
  function renderFreshness(){
    const age=Date.now()-Date.parse(current?.updatedAt);
    const known=['ready','no_data'].includes(current?.state)&&Number.isFinite(age)&&age>=0;
    $('freshness').dataset.state=known&&age>600000?'stale':'unknown';
    $('freshness').textContent=known
      ? (zh?`取得於 ${Math.floor(age/60000)} 分鐘前 · 統計可能延遲`:`Fetched ${Math.floor(age/60000)} min ago · metrics may lag`)
        +(age>600000?(zh?' · 資料已過期':' · stale snapshot'):'')
      : (zh?'每 5 分鐘更新 · 背景頁暫停':'Refresh every 5 min · paused in background');
  }
  const languages={
    zh:{title:'負載監看',intro:'供維護者查看用量與負載，也開放其他人參考。只讀取彙總數據，不探測遊戲連線。',dashboard:'Cloudflare 管理台 ↗',integration:'接入／移植說明',refresh:'重新整理',chart:'最近 24 小時請求量',table:'每小時數據（UTC）',requests:'請求',errors:'錯誤',loading:'讀取中…',ready:'資料已更新（Cloudflare 統計可能延遲）',disabled:'監看尚未啟用。',not_configured:'管理者尚未完成監看設定。',unavailable:'目前無法取得統計，請稍後重試；這不代表遊戲故障。',no_data:'查詢未回傳資料，請管理者確認 scriptName、資料集或等待統計；不代表用量為 0。',updated:'統計取得時間',range:'查詢範圍',empty:'沒有可顯示的每小時數據',cards:['今日請求（UTC）','24h 請求','24h 執行錯誤','CPU P50（μs）','CPU P99（μs）'],limits:'每 5 分鐘更新，手動更新最短間隔 1 分鐘；背景頁面暫停查詢。數據可能抽樣、延遲，不是帳單或即時在線人數。CPU 是單次執行的百分位數，非累積 CPU／連線延遲。錯誤是 Worker 執行錯誤，非所有 HTTP 錯誤。只公開本站數據；帳號共享額度及剩餘百分比不在此頁推算。'},
    en:{title:'Load monitor',intro:'An operator dashboard for usage and load, also available for public reference. Aggregate metrics only; no game probes.',dashboard:'Cloudflare dashboard ↗',integration:'Integration / reuse guide',refresh:'Refresh',chart:'Requests over the last 24 hours',table:'Hourly data (UTC)',requests:'Requests',errors:'Errors',loading:'Loading…',ready:'Updated (Cloudflare metrics may be delayed)',disabled:'Monitoring is not enabled.',not_configured:'The operator has not completed monitoring setup.',unavailable:'Metrics are temporarily unavailable. This does not indicate a game outage.',no_data:'No data returned. Verify the script name/dataset or wait for metrics; this does not mean zero usage.',updated:'Metrics fetched',range:'Query range',empty:'No hourly data available',cards:['Today’s requests (UTC)','24h requests','24h execution errors','CPU P50 (μs)','CPU P99 (μs)'],limits:'Refreshes every 5 minutes; manual refresh has a 1-minute cooldown. Hidden tabs pause queries. Metrics may be sampled or delayed; these are not billing figures or online-player counts. CPU shows per-execution percentiles, not total CPU or connection latency. Errors are Worker invocation errors, not all HTTP errors. Only this project is exposed; shared account quota and remaining allowance are not estimated here.'},
  };
  const reasons = {
    authorization: ['Token 權限或驗證失敗', 'Token authorization failed'],
    rate_limit: ['Cloudflare 限流', 'Cloudflare rate limit'],
    upstream_http: ['Cloudflare HTTP 錯誤', 'Cloudflare HTTP error'],
    invalid_response: ['回應不是有效 JSON', 'Invalid JSON response'],
    query_limit: ['查詢超過資料集限制', 'Dataset query limit'],
    query_schema: ['GraphQL 查詢格式不相容', 'Incompatible GraphQL query'],
    graphql: ['Cloudflare 拒絕查詢', 'Cloudflare rejected the query'],
    response_shape: ['統計回應結構不符', 'Unexpected metrics structure'],
    network: ['查詢連線失敗', 'Query connection failed'],
    timeout: ['查詢逾時', 'Query timed out'],
    internal: ['監看服務內部錯誤', 'Monitor internal error'],
  };
  const numberFormats = {
    zh: new Intl.NumberFormat('zh-TW', {maximumFractionDigits:2}),
    en: new Intl.NumberFormat('en', {maximumFractionDigits:2}),
  };
  const format=value=>typeof value==='number'&&Number.isFinite(value)?numberFormats[zh?'zh':'en'].format(value):'—';
  const views={overview:[0,1,4,5],history:[2,3],errors:[4,5],performance:[6,7]};
  const tabs=Array.from(document.querySelectorAll('[data-view]'));
  function selectView(next){view=next;render();}
  for(const tab of tabs){
    tab.addEventListener('click',()=>selectView(tab.dataset.view));
    tab.addEventListener('keydown',event=>{
      const index=tabs.indexOf(tab);
      const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
      if(next!==null){event.preventDefault();selectView(tabs[next].dataset.view);tabs[next].focus();}
    });
  }
  function render() {
    const tabLabels=zh?['總覽','週月統計','錯誤','效能']:['Overview','History','Errors','Performance'];
    tabs.forEach((tab,i)=>{tab.textContent=tabLabels[i];tab.setAttribute('aria-selected',String(tab.dataset.view===view));tab.tabIndex=tab.dataset.view===view?0:-1;});
    $('view-panel').setAttribute('aria-labelledby','tab-'+view);
    $('notes-label').textContent=zh?'統計說明與限制':'Methodology & limitations';
    $('chart-panel').hidden=view==='history'||view==='performance';
    const t=languages[zh?'zh':'en'];document.documentElement.lang=zh?'zh-Hant':'en';
    document.title=zh?'BC Relay · 負載監看':'BC Relay · Load monitor';
    $('home-link').textContent=zh?'遊戲入口':'Game entries';
    $('monitor-link').textContent=t.title;
    for(const [id,key] of Object.entries({dashboard:'dashboard',integration:'integration',title:'title',intro:'intro',refresh:'refresh',chartTitle:'chart',tableTitle:'table',requestsLabel:'requests',errorsLabel:'errors',limits:'limits'})) $(id).textContent=t[key];
    $('language').textContent=zh?'English':'中文';$('project').textContent=current?.project||'—';
    $('status').textContent=busy?t.loading:t[current?.state]||t.unavailable;
    if (!busy && current?.state === 'unavailable' && Object.hasOwn(reasons, current.reason)) $('status').textContent += ` (${current.reason}: ${reasons[current.reason][zh ? 0 : 1]})`;
    const usable=current?.state==='ready'||current?.state==='no_data';
    const data=usable?current:{};
    const week=data.history?.week,month=data.history?.month;
    const rate=typeof data.requests==='number' && data.requests>0 && typeof data.errors==='number' ? data.errors/data.requests*100 : null;
    const metrics=[
      [t.cards[0],data.todayRequests,zh?'UTC 今日累計，尚未滿一天':'UTC day to date; incomplete day'],
      [t.cards[1],data.requests,zh?'最近 24 小時滾動總量':'Rolling 24-hour total'],
      [zh?'週平均 / 日':'Weekly average / day',week?.dailyAverage,zh?'前 7 個完整 UTC 日 ÷ 7':'Previous 7 complete UTC days ÷ 7'],
      [zh?'月平均 / 日':'Monthly average / day',month?.dailyAverage,zh?'前 30 個完整 UTC 日 ÷ 30':'Previous 30 complete UTC days ÷ 30'],
      [t.cards[2],data.errors,zh?'未捕捉例外、資源超限或內部錯誤':'Uncaught exceptions, resource limits or internal errors'],
      [zh?'24h 執行錯誤率':'24h invocation error rate',rate,zh?'執行錯誤 ÷ 請求；無請求時未知':'Invocation errors ÷ requests; unknown without requests','%'],
      [t.cards[3],data.cpuP50Us,zh?'單次 CPU 中位數，不含等待網路時間':'Median CPU per invocation; excludes network wait'],
      [t.cards[4],data.cpuP99Us,zh?'99% 執行的 CPU 時間不超過此值':'99% of invocations used at most this CPU time'],
    ];
    $('cards').replaceChildren(...metrics.filter((_,i)=>views[view].includes(i)).map(([label,amount,hint,unit],i)=>{
      const card=document.createElement('article');card.className='card'+(i<2?' featured':'')+(label===t.cards[2]&&amount>0?' warning':'');
      const name=document.createElement('span'),value=document.createElement('strong'),note=document.createElement('small');
      name.textContent=label;value.textContent=format(amount)+(typeof amount==='number'&&unit?unit:'');note.textContent=hint;
      card.append(name,value,note);return card;
    }));
    $('status').dataset.state=busy?'loading':current?.state||'unavailable';
    const hours=usable&&Array.isArray(current.hours)?[...current.hours].sort((a,b)=>Date.parse(b.hour)-Date.parse(a.hour)):[];
    const errorRate=row=>typeof row?.requests==='number'&&row.requests>0&&typeof row.errors==='number'?format(row.errors/row.requests*100)+'%':'—';
    const hourLabel=hour=>hour.slice(0,16).replace('T',' ');
    if(!hours.some(h=>h.hour===selectedHour))selectedHour=hours[0]?.hour||null;
    $('tableTitle').textContent=zh?'每小時數據（UTC，最新優先）':'Hourly data (UTC, newest first)';
    $('rateLabel').textContent=zh?'執行錯誤率':'Invocation error rate';
    $('chart-help').textContent=zh?'點選柱狀圖或表格時段查看明細，也可用 Tab 與 Enter 操作。圖表由左至右為時間先後；表格最新優先。未回傳的時段不視為零，首尾時段可能不足一小時。':'Select a bar or table hour for details; Tab and Enter also work. Chart runs chronologically; table shows newest first. Missing hours are not assumed zero; boundary hours may be partial.';
    function showHour(hour){
      selectedHour=hour;
      const row=hours.find(h=>h.hour===hour);
      $('hour-detail').replaceChildren();
      if(!row)return;
      const title=document.createElement('h3');
      const start=Math.max(Date.parse(row.hour),Date.parse(data.from)||Date.parse(row.hour));
      const end=Math.min(Date.parse(row.hour)+3600000,Date.parse(data.to)||Date.parse(row.hour)+3600000);
      title.textContent=`${hourLabel(new Date(start).toISOString())} – ${hourLabel(new Date(end).toISOString())} UTC`;
      const values=document.createElement('p');values.textContent=`${t.requests}: ${format(row.requests)} · ${t.errors}: ${format(row.errors)} · ${zh?'執行錯誤率':'Invocation error rate'}: ${errorRate(row)}`;
      $('hour-detail').append(title,values);
      document.querySelectorAll('[data-hour]').forEach(el=>{
        const active=el.dataset.hour===hour;
        if(el.tagName.toLowerCase()==='tr')el.classList.toggle('selected',active);
        else el.setAttribute('aria-pressed',String(active));
      });
    }
    $('insight-title').textContent=zh?'重點與錯誤說明':'Highlights & error guidance';
    const peak=hours.filter(h=>typeof h.requests==='number').reduce((best,h)=>!best||h.requests>best.requests?h:best,null);
    const insights=[
      [zh?'尖峰時段（UTC）':'Peak hour (UTC)',peak?`${peak.hour} · ${format(peak.requests)} ${t.requests}`:t.empty],
      [zh?'歷史統計':'Historical metrics',data.history?.state==='ready'
        ? `${week.from.slice(0,10)} → ${week.to.slice(0,10)} · ${zh?'7 日總量':'7-day total'} ${format(week.requests)} / ${zh?'30 日總量':'30-day total'} ${format(month.requests)}. ${zh?'月統計起日：':'30-day start: '}${month.from.slice(0,10)}`
        : zh?'歷史資料未取得；不以 24 小時數據推估週月平均。':'History unavailable; weekly/monthly averages are not extrapolated from 24 hours.'],
      [zh?'如何判讀錯誤':'Reading errors',zh?'執行錯誤不等於 HTTP 4xx/5xx 或遊戲斷線。這裡不提供原始錯誤訊息；請到 Cloudflare 管理台的執行日誌查看例外與 stack。':'Invocation errors are not HTTP 4xx/5xx or game disconnects. Raw errors are not exposed here; inspect exceptions and stacks in Cloudflare logs.'],
      [zh?'平均值範圍':'Average scope',zh?'以完整 7／30 日為分母，含無流量日與部署前的日期，不代表活躍日平均；API 無資料時顯示未知。':'Uses full 7/30-day denominators, including zero-traffic and pre-deployment days, not active days. No API data means unknown.'],
    ];
    const worst=hours.filter(h=>typeof h.errors==='number'&&h.errors>0).reduce((best,h)=>!best||h.errors>best.errors?h:best,null);
    insights.push([zh?'錯誤最多的時段（UTC）':'Hour with most errors (UTC)',worst?`${hourLabel(worst.hour)} · ${format(worst.errors)} / ${format(worst.requests)} · ${errorRate(worst)}`:zh?'目前沒有已回報的錯誤時段。':'No reported error hours.']);
    insights.push([zh?'目前能確認的原因範圍':'What these metrics can establish',zh?'錯誤率直接以 Cloudflare errors ÷ requests 計算，並非遊戲失敗率。一般 Client Disconnected 不計入執行錯誤；已捕捉後回傳的 HTTP 502 也不等於未捕捉例外。現有資料沒有執行狀態分類或例外日誌，不能判定根因。請在管理台 Metrics → Errors 查看分類，再對照上述時段的日誌。':'Rate is Cloudflare errors ÷ requests, not game failure rate. Client Disconnected is not an invocation error; a caught exception returning HTTP 502 is not an uncaught exception. This API has no invocation status breakdown or exception logs, so it cannot establish root cause. Check Metrics → Errors and correlate logs with the hours above.']);
    const shownInsights=view==='overview'?[insights[0],insights[4]]:view==='history'?[insights[1],insights[3]]:view==='errors'?[insights[4],insights[5],insights[2]]:[
      [zh?'CPU P50 / P99':'CPU P50 / P99',zh?'P50 反映典型執行成本，P99 反映較慢的尾端執行；兩者皆為最近 24 小時、單位 μs。':'P50 describes typical execution cost; P99 describes slower tail invocations. Both cover the last 24 hours in μs.'],
      [zh?'不是連線速度':'Not connection speed',zh?'CPU 不包含等待網路的時間，不能用來判斷遊戲延遲或可用性。目前未收集 CPU 時序資料，因此不繪製推估趨勢。':'CPU excludes network waits and does not measure game latency or availability. No CPU time series is collected, so no estimated trend is drawn.'],
    ];
    $('insights').replaceChildren(...shownInsights.map(([title,text])=>{const item=document.createElement('article'),heading=document.createElement('h3'),body=document.createElement('p');heading.textContent=title;body.textContent=text;item.append(heading,body);return item}));
    $('rows').replaceChildren(...hours.map(row=>{
      const tr=document.createElement('tr');tr.dataset.hour=row.hour;
      const time=document.createElement('td'),button=document.createElement('button');
      button.type='button';button.className='hour-button';button.dataset.hour=row.hour;button.textContent=hourLabel(row.hour);button.addEventListener('click',()=>showHour(row.hour));time.append(button);tr.append(time);
      for(const value of [format(row.requests),format(row.errors),errorRate(row)]){const td=document.createElement('td');td.textContent=value;tr.append(td)}return tr;
    }));
    const chartMetric=view==='errors'?'errors':'requests';
    if(view==='errors') $('chartTitle').textContent=zh?'最近 24 小時執行錯誤':'Invocation errors over the last 24 hours';
    $('chart').replaceChildren();$('chart').setAttribute('aria-label',$('chartTitle').textContent);
    if(hours.length){
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 720 260');svg.setAttribute('role','group');svg.setAttribute('aria-label',$('chartTitle').textContent);
      const node=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));if(text!==undefined)el.textContent=text;svg.append(el);return el};
      const left=88,top=30,plotWidth=612,plotHeight=175;
      const peak=Math.max(0,...hours.map(h=>h[chartMetric]||0));
      const step=Math.max(1,10**Math.floor(Math.log10(Math.max(1,peak/4))));
      const tickStep=Math.max(1,Math.ceil(peak/4/step)*step),max=tickStep*4;
      node('text',{x:left,y:16,class:'axis-caption'},view==='errors'?t.errors:t.requests);
      for(let i=0;i<=4;i++){
        const y=top+plotHeight-i*plotHeight/4;
        node('line',{x1:left,x2:left+plotWidth,y1:y,y2:y,class:'grid-line'});
        node('text',{x:left-10,y:y+4,'text-anchor':'end',class:'axis-label'},format(i*tickStep));
      }
      const sorted=[...hours].reverse();
      const start=Date.parse(sorted[0].hour),end=Date.parse(sorted.at(-1).hour)+3600000,span=end-start;
      const width=plotWidth*3600000/span;
      sorted.forEach(h=>{
        const value=h[chartMetric],height=(value||0)/max*plotHeight;
        const x=left+(Date.parse(h.hour)-start)/span*plotWidth+2;
        node('rect',{x,y:top+plotHeight-height,width:Math.max(1,width-4),height,class:'bar','aria-hidden':'true'});
        const rect=node('rect',{x,y:top,width:Math.max(1,width-4),height:plotHeight,class:'bar-target',role:'button',tabindex:0,'data-hour':h.hour,'aria-label':`${hourLabel(h.hour)} UTC · ${format(h.requests)} ${t.requests} · ${format(h.errors)} ${t.errors} · ${errorRate(h)}`});
        rect.addEventListener('click',()=>showHour(h.hour));
        rect.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();showHour(h.hour)}});
        const tip=document.createElementNS(ns,'title');tip.textContent=rect.getAttribute('aria-label');rect.append(tip);
      });
      for(let i=0;i<=4;i++){
        const time=new Date(start+span*i/4),x=left+plotWidth*i/4;
        node('text',{x,y:226,'text-anchor':i===0?'start':i===4?'end':'middle',class:'axis-label'},time.toISOString().slice(11,16));
        node('text',{x,y:244,'text-anchor':i===0?'start':i===4?'end':'middle',class:'axis-label'},time.toISOString().slice(5,10));
      }
      node('text',{x:10,y:236,class:'axis-caption'},'UTC');
      $('chart').append(svg);
    }else $('chart').textContent=t.empty;
    // Hourly aggregates, not uptime heartbeats: missing buckets stay unknown.
    $('activity-title').textContent=zh?'每小時執行狀態':'Hourly invocation status';
    $('activity-help').textContent=zh?'每格一個 UTC 小時，由舊到新；數字為小時。點選查看明細，首尾可能不足一小時。':'One UTC hour per tile, oldest to newest; numbers show the hour. Select for details; boundary hours may be partial.';
    const labels=zh?{clear:'無執行錯誤',errors:'有執行錯誤',zero:'零請求',missing:'資料缺失'}:{clear:'No invocation errors',errors:'Invocation errors',zero:'Zero requests',missing:'Missing data'};
    $('activity-legend').textContent=zh?'綠：無執行錯誤 · 黃：有執行錯誤 · 灰：零請求 · 斜線：資料缺失。這不是在線率或遊戲健康檢查。':'Green: no invocation errors · Amber: errors · Gray: zero requests · Hatched: missing data. Not uptime or game health.';
    const grid=$('activity-grid');grid.replaceChildren();grid.setAttribute('aria-label',$('activity-title').textContent);
    const from=Date.parse(data.from),to=Date.parse(data.to);
    if(Number.isFinite(from)&&Number.isFinite(to)&&to>from&&to-from<=86400000){
      const buckets=new Map(hours.map(row=>[Date.parse(row.hour),row]));
      for(let time=Math.floor(from/3600000)*3600000;time<to;time+=3600000){
        const row=buckets.get(time),hour=new Date(time).toISOString();
        const known=Number.isFinite(row?.requests)&&Number.isFinite(row?.errors)&&row.requests>=0&&row.errors>=0;
        const state=!known?'missing':row.errors>0?'errors':row.requests===0?'zero':'clear';
        const tile=document.createElement('button');tile.type='button';tile.className='activity-cell';tile.dataset.state=state;
        tile.textContent=hour.slice(11,13);tile.title=hourLabel(hour)+' UTC · '+labels[state];
        tile.setAttribute('aria-label',tile.title);tile.disabled=!row;
        if(row){tile.dataset.hour=row.hour;tile.addEventListener('click',()=>showHour(row.hour));}
        grid.append(tile);
      }
    }else grid.textContent=t.empty;
    showHour(selectedHour);
    renderFreshness();
    $('updated').textContent=current?.updatedAt?`${t.updated}: ${current.updatedAt}${current.from?` · ${t.range}: ${current.from} — ${current.to}`:''}`:'—';
    $('refresh').disabled=busy||Date.now()-lastAttempt<60000;
  }
  async function refresh(){
    if(busy||document.hidden||Date.now()-lastAttempt<60000)return;
    busy=true;lastAttempt=Date.now();render();
    try{const res=await fetch('/api/monitor',{signal:AbortSignal.timeout(15000)});if(!res.ok)throw new Error('HTTP '+res.status);current=await res.json();}
    catch(error){console.warn('[monitor] refresh failed',error);current={state:'unavailable'};}
    finally{busy=false;render();setTimeout(()=>{$('refresh').disabled=busy},60000);}
  }
  $('refresh').addEventListener('click',refresh);$('language').addEventListener('click',()=>{zh=!zh;try{localStorage.setItem('bc-relay-site-language',zh?'zh':'en')}catch{}render()});
  setInterval(()=>{if(!document.hidden)renderFreshness()},60000);
  setInterval(refresh,300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastAttempt>=300000)refresh()});refresh();
})();
