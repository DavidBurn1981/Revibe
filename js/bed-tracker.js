function exclusiveSessionType(which){
  let r=document.getElementById('sessionRlt'),h=document.getElementById('sessionHybrid');
  if(which==='rlt'&&r.checked){
    h.checked=false;
    alert('Ensure bed is set to RLT Only for Customer');
  }
  if(which==='hybrid'&&h.checked){
    r.checked=false;
    let customerId=document.getElementById('sessionCustomerId').value;
    let c=customerId?data.customers.find(x=>x.id===customerId):null;
    if(c&&!c.uvAllowed)alert('This Customer can not use UV. Please check their Customer record to see why.');
  }
}
function editExclusiveSessionType(which){
  let r=document.getElementById('editSessionRlt'),h=document.getElementById('editSessionHybrid');
  if(which==='rlt'&&r.checked){
    h.checked=false;
    alert('Ensure bed is set to RLT Only for Customer');
  }
  if(which==='hybrid'&&h.checked)r.checked=false;
}
function normalizeSessionType(x){if(x.sessionType)return x.sessionType;if(x.redLight)return 'Red Light Therapy';if(x.hybrid)return 'Hybrid';return 'Standard UV'}
function perfMinutes(x){return (+x.length||0)-(+x.rerunMinutes||0)-(+x.staffMinutes||0)}
function paidMinutes(x){return (+x.cashMinutes||0)+(+x.cardMinutes||0)+(+x.accountMinutes||0)+(+x.bookedMinutes||0)}
function isPerformanceSession(x){let p=String(x?.payment||'').trim().toLowerCase();return p!=='free session'&&p!=='free'}
function performanceSessions(rows){return (rows||[]).filter(isPerformanceSession)}
function isLastDayOfCurrentMonth(){
  let d=new Date();
  return d.getDate()===new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
}
function renderMonthlyReviewsRecorder(){
  let tile=document.getElementById('monthlyReviewsRecorder');if(!tile)return;
  if(!isLastDayOfCurrentMonth()){tile.style.display='none';return;}

  tile.style.display='block';
  let now=currentMonthIdentity(),existing=getReviewCountRecord(now.month,now.year);
  document.getElementById('monthEndFacebookReviews').value=existing?existing.facebook:'';
  document.getElementById('monthEndGoogleReviews').value=existing?existing.google:'';

  let canEdit=hasRolePermission('performance_reporting','edit');
  document.getElementById('monthEndFacebookReviews').readOnly=!canEdit;
  document.getElementById('monthEndGoogleReviews').readOnly=!canEdit;
  document.getElementById('monthEndReviewSaveBtn').style.display=canEdit?'inline-block':'none';
}
async function saveMonthEndReviews(){
  if(!requireRolePermission('performance_reporting','edit'))return;
  let facebook=+document.getElementById('monthEndFacebookReviews').value,
      google=+document.getElementById('monthEndGoogleReviews').value,
      err=document.getElementById('monthEndReviewError'),
      btn=document.getElementById('monthEndReviewSaveBtn'),
      now=currentMonthIdentity();

  err.style.display='none';
  if(!Number.isInteger(facebook)||facebook<0||!Number.isInteger(google)||google<0){
    err.textContent='Please enter valid Facebook and Google review totals.';
    err.style.display='block';
    return;
  }

  btn.disabled=true;btn.textContent='Saving...';
  try{
    let {error}=await sb.from('monthly_review_counts').upsert({
      review_month:now.month,
      review_year:now.year,
      facebook_reviews:facebook,
      google_reviews:google,
      updated_at:new Date().toISOString()
    },{onConflict:'review_year,review_month'});
    if(error)throw error;
    await loadLiveData();
    renderMonthlyReviewsRecorder();
    renderPerformanceReporting();
  }catch(e){
    err.textContent=e.message||'Could not save review totals.';
    err.style.display='block';
  }finally{
    btn.disabled=false;btn.textContent='Record Review Totals';
  }
}
function getDailyTakings(dateKey){return (data.dailyTakings||[]).find(x=>x.date===dateKey)||null}
// ---- Revenue target -------------------------------------------------------
// Revenue that counts towards the monthly revenue target: ALL revenue - cash + bed card +
// treatments card + online sales.
// From 1 Dec 2026 there is only one business / one card machine, so everything sits in a single pot (the
// old "Sunbed" side). Days before that keep their original Treatments / Sunbed split.
const SINGLE_POT_FROM='2026-12-01';
function isSinglePot(key){return String(key||'')>=SINGLE_POT_FROM}
function setPotTileVisible(id,show){let el=document.getElementById(id);if(!el)return;let t=el.closest('.headerKpiTile')||el.closest('.bedSessionsKpi')||el.closest('.revenueMetric')||el.parentElement;if(t)t.style.display=show?'':'none'}
function setPotLabel(id,text){let el=document.getElementById(id);if(!el)return;let l=(el.closest('.headerKpiTile')||el.closest('.bedSessionsKpi')||el.closest('.revenueMetric')||el.parentElement)?.querySelector('.label');if(l)l.textContent=text}
function revenueForTargetOnDate(key){
  let cash,bed,treat;
  if(key===localDateKey()){
    // Today is still in progress - live from actual purchases (same as the End of Day panel).
    let purchases=(data.customerPurchases||[]).filter(p=>p.date===key),payg=paygSessionTotalsForDay(key);
    cash=purchases.reduce((s,p)=>s+p.glowStudioCashAmount+p.treatmentsCashAmount,0)+payg.cash;
    bed=purchases.reduce((s,p)=>s+p.glowStudioCardAmount,0)+(isSinglePot(key)?payg.card:0);
    treat=purchases.reduce((s,p)=>s+p.treatmentsCardAmount,0)+(isSinglePot(key)?0:payg.card);
  }else{
    let row=getDailyTakings(key);cash=+row?.cash||0;bed=+row?.bedCard||0;treat=+row?.treatmentsCard||0;
  }
  return cash+bed+treat+onlineSalesForDate(key).reduce((s,o)=>s+o.amount,0);
}
// The target for one day: whatever is still needed for the month (the monthly
// target minus everything taken on EARLIER days), spread evenly over every
// opening hour from that day to the end of the month, times that day's hours.
// Recalculated live each time, so correcting an earlier day updates later targets.
function revenueTargetForDate(key){
  let d=parseLocalDateKey(key),month=d.getMonth()+1,year=d.getFullYear();
  let stack=(data.monthlyTargets||[]).find(x=>x.monthNumber===month&&x.year===year);
  let monthTarget=+stack?.revenueTarget||0;
  if(!monthTarget)return null;
  let keys=dateRangeKeys(new Date(year,month-1,1),new Date(year,month,0));
  let hours=k=>hoursDuration(effectiveHoursForDate(k));
  let revenueBefore=0,hoursLeft=0;
  keys.forEach(k=>{if(k<key)revenueBefore+=revenueForTargetOnDate(k);else hoursLeft+=hours(k)});
  let dayHours=hours(key),remaining=Math.max(0,monthTarget-revenueBefore);
  let perHour=hoursLeft>0?remaining/hoursLeft:0;
  return {target:perHour*dayHours,perHour,dayHours,hoursLeft,revenueBefore,remaining,monthTarget};
}
function setRevenueTargetTiles(key,targetId,actualId,tileId){
  let t=revenueTargetForDate(key),actual=revenueForTargetOnDate(key);
  let tEl=document.getElementById(targetId),aEl=document.getElementById(actualId),tile=document.getElementById(tileId);
  if(tEl)tEl.textContent=t?`£${t.target.toFixed(2)}`:'Not set';
  if(aEl)aEl.textContent=`£${actual.toFixed(2)}`;
  if(tile){
    tile.classList.remove('kpiAboveTarget','kpiBelowTarget');
    if(t&&t.dayHours>0)tile.classList.add(actual>=t.target?'kpiAboveTarget':'kpiBelowTarget');
  }
}
function takingsTotal(x){return x?(+x.cash||0)+(+x.treatmentsCard||0)+(+x.bedCard||0):0}
function updateDailyTakingsTotal(){
  let total=(+document.getElementById('dailyCashTaken').value||0)+(+document.getElementById('dailyTreatmentsCardTaken').value||0)+(+document.getElementById('dailyBedCardTaken').value||0)+(+(document.getElementById('dailyOnlineSalesTaken')?.value)||0);
  document.getElementById('dailyTakingsTotal').textContent=`£${total.toFixed(2)}`;
}
function setDailyTakingsDate(key){document.getElementById('dailyTakingsDate').value=key;document.getElementById('dailyTakingsDateDisplay').value=formatSunbedDisplayDate(key);renderDailyTakings()}
function renderDailyTakings(){
  let hidden=document.getElementById('dailyTakingsDate');if(!hidden)return;
  if(!hidden.value)hidden.value=localDateKey();let key=hidden.value,row=getDailyTakings(key);
  document.getElementById('dailyTakingsDateDisplay').value=formatSunbedDisplayDate(key);
  let cashValue,treatmentsCardValue,bedCardValue;
  if(key===localDateKey()){
    // Today is still in progress - recalculate live from actual purchases rather than trusting
    // a separately-accumulated running total, so a missed increment can never understate the day.
    let purchasesForDay=(data.customerPurchases||[]).filter(p=>p.date===key);
    let paygForDay=paygSessionTotalsForDay(key);
    cashValue=purchasesForDay.reduce((s,p)=>s+p.glowStudioCashAmount+p.treatmentsCashAmount,0)+paygForDay.cash;
    treatmentsCardValue=purchasesForDay.reduce((s,p)=>s+p.treatmentsCardAmount,0)+(isSinglePot(key)?0:paygForDay.card);
    bedCardValue=purchasesForDay.reduce((s,p)=>s+p.glowStudioCardAmount,0)+(isSinglePot(key)?paygForDay.card:0);
  }else{
    // Past days are already finalised - respect whatever was saved (including any manual
    // till-reconciliation correction staff made at the time) rather than recalculating over it.
    cashValue=+row?.cash||0;treatmentsCardValue=+row?.treatmentsCard||0;bedCardValue=+row?.bedCard||0;
  }
  document.getElementById('dailyCashTaken').value=cashValue.toFixed(2);document.getElementById('dailyTreatmentsCardTaken').value=treatmentsCardValue.toFixed(2);document.getElementById('dailyBedCardTaken').value=bedCardValue.toFixed(2);
  // Online sales revenue is always recalculated live from the actual online transaction/subscription
  // records for the given date, whatever day is being viewed - there's nothing to "finalise" or save here.
  let onlineTakenEl=document.getElementById('dailyOnlineSalesTaken');
  if(onlineTakenEl)onlineTakenEl.value=onlineSalesForDate(key).reduce((s,o)=>s+o.amount,0).toFixed(2);
  document.getElementById('dailyFridgeReading').value=row?.fridgeReading===''||row?.fridgeReading===undefined||row?.fridgeReading===null?'':row.fridgeReading;document.getElementById('dailyGoogleReviews').value=row?.googleReviews===''||row?.googleReviews===undefined||row?.googleReviews===null?'':row.googleReviews;document.getElementById('dailyFacebookReviews').value=row?.facebookReviews===''||row?.facebookReviews===undefined||row?.facebookReviews===null?'':row.facebookReviews;document.getElementById('dailyEndOfDayNotes').value=row?.endOfDayNotes||'';updateDailyTakingsTotal();
  {let single=isSinglePot(key),tf=document.getElementById('dailyTreatmentsCardTaken'),bf=document.getElementById('dailyBedCardTaken');
   if(tf&&tf.parentElement)tf.parentElement.style.display=single?'none':'';
   if(bf&&bf.parentElement){let l=bf.parentElement.querySelector('label');if(l){if(!l.dataset.orig)l.dataset.orig=l.textContent;l.textContent=single?'Card Taken (£)':l.dataset.orig}}}
  let canEdit=hasRolePermission('daily_session_tracker','edit');['dailyCashTaken','dailyTreatmentsCardTaken','dailyBedCardTaken','dailyFridgeReading','dailyGoogleReviews','dailyFacebookReviews','dailyEndOfDayNotes'].forEach(id=>document.getElementById(id).readOnly=!canEdit);document.getElementById('saveDailyTakingsBtn').style.display=canEdit?'inline-block':'none';
}
async function saveDailyTakings(){if(!requireRolePermission('daily_session_tracker','edit'))return;let key=document.getElementById('dailyTakingsDate').value||localDateKey(),cash=+document.getElementById('dailyCashTaken').value,treatments=+document.getElementById('dailyTreatmentsCardTaken').value,beds=+document.getElementById('dailyBedCardTaken').value,fridgeRaw=document.getElementById('dailyFridgeReading').value,fridge=fridgeRaw===''?null:+fridgeRaw,googleRaw=document.getElementById('dailyGoogleReviews').value,facebookRaw=document.getElementById('dailyFacebookReviews').value,endOfDayNotes=document.getElementById('dailyEndOfDayNotes').value.trim(),err=document.getElementById('dailyTakingsError'),btn=document.getElementById('saveDailyTakingsBtn');err.style.display='none';let missingFields=[];if(googleRaw==='')missingFields.push('Google Reviews');if(facebookRaw==='')missingFields.push('Facebook Reviews');if(missingFields.length){alert(`You have not entered data into ${missingFields.join(', ')}. Please do this before being able to save`);return}let googleReviews=+googleRaw,facebookReviews=+facebookRaw;if([cash,treatments,beds].some(x=>!Number.isFinite(x)||x<0)){err.textContent='Please enter valid takings amounts.';err.style.display='block';return}if(fridge!==null&&!Number.isFinite(fridge)){err.textContent='Please enter a valid Fridge Reading.';err.style.display='block';return}if(!Number.isFinite(googleReviews)||googleReviews<0){err.textContent='Please enter a valid number of Google Reviews.';err.style.display='block';return}if(!Number.isFinite(facebookReviews)||facebookReviews<0){err.textContent='Please enter a valid number of Facebook Reviews.';err.style.display='block';return}btn.disabled=true;btn.textContent='Saving...';try{let {error}=await sb.from('daily_takings').upsert({takings_date:key,cash_taken:cash,treatments_card_taken:treatments,bed_card_taken:beds,fridge_reading:fridge,google_reviews:googleReviews,facebook_reviews:facebookReviews,end_of_day_notes:endOfDayNotes||null,updated_at:new Date().toISOString()},{onConflict:'takings_date'});if(error)throw error;await loadLiveData();renderDailyTakings();renderPerformanceReporting()}catch(e){err.textContent=e.message||'Could not save Daily Takings.';err.style.display='block'}finally{btn.disabled=false;btn.textContent='Save Daily Takings'}}
function periodRevenue(keys){
  let rows=(data.dailyTakings||[]).filter(x=>keys.includes(x.date)),
      cash=rows.reduce((s,x)=>s+(+x.cash||0),0),
      treatments=rows.reduce((s,x)=>s+(+x.treatmentsCard||0),0),
      beds=rows.reduce((s,x)=>s+(+x.bedCard||0),0),
      online=keys.reduce((s,k)=>s+onlineSalesForDate(k).reduce((ss,o)=>ss+o.amount,0),0);
  return {cash,treatments,beds,online,total:cash+treatments+beds,totalWithOnline:cash+treatments+beds+online};
}
const DAILY_AVERAGE_COMPARISON_ENABLED=false; // temporarily disabled while historic session data is added - see renderDailyAverageComparison()
function renderDailyAverageComparison(){
 let out=document.getElementById('metricDailyAverage'),detail=document.getElementById('metricDailyAverageDetail');if(!out)return;
 if(!DAILY_AVERAGE_COMPARISON_ENABLED){out.textContent='—';detail.textContent='Temporarily disabled while historic session data is added.';out.style.color='';return}
 let now=new Date(),today=localDateKey(),weekday=now.getDay(),
     nowMin=now.getHours()*60+now.getMinutes(),
     actual=performanceSessions(data.bedSessions.filter(x=>x.date===today)).reduce((s,x)=>s+x.length,0),
     day=now.toLocaleDateString('en-GB',{weekday:'long'});
 let historical=[...new Set(data.bedSessions.map(x=>x.date))].filter(k=>k!==today&&parseLocalDateKey(k).getDay()===weekday).sort().slice(-8);
 let vals=historical.map(k=>performanceSessions(data.bedSessions.filter(x=>x.date===k&&timeToMinutes(x.time)<=nowMin)).reduce((s,x)=>s+x.length,0));
 if(!vals.length){out.textContent='—';detail.textContent=`No previous ${day} data yet.`;return}
 let avg=vals.reduce((a,b)=>a+b,0)/vals.length,diff=Math.round(actual-avg);out.textContent=`${diff>=0?'+':''}${diff} mins`;detail.textContent=`${diff>=0?'+':''}${diff} mins v Average ${day}`;out.style.color=diff>=0?'var(--green)':'#ff7777';
}
function renderBedNextBooked(){
  let nowKey=localDateKey(),now=new Date(),nowMin=now.getHours()*60+now.getMinutes();
  for(let i=1;i<=4;i++){
    let el=document.getElementById('bedNextBooked'+i);
    if(!el)continue;
    let bedName='Bed '+i;
    let upcoming=(data.sunbedBookings||[])
      .filter(b=>b.bed===bedName&&b.status==='Booked'&&(b.date>nowKey||(b.date===nowKey&&minutesFromTime(b.time)>=nowMin)))
      .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0];
    if(upcoming){
      let dateLabel=upcoming.date===nowKey?'Today':formatSunbedDisplayDate(upcoming.date);
      el.textContent=`Next Booked: ${dateLabel} at ${upcoming.time} — ${upcoming.name||'Unknown Customer'}`;
    }else{
      el.textContent='Next Booked: None';
    }
  }
}
function renderBedTracker(){
  if(!data.bedSessions)data.bedSessions=[];
  if(!data.sunbedBookings)data.sunbedBookings=[];
  renderBedNextBooked();
  let sd=document.getElementById('sessionDate');if(sd){if(!sd.value)sd.value=localDateKey();let sdDisplay=document.getElementById('sessionDateDisplay');if(sdDisplay)sdDisplay.value=formatSunbedDisplayDate(sd.value)}
  let td=document.getElementById('dailyTakingsDate');if(td&&!td.value){td.value=localDateKey();document.getElementById('dailyTakingsDateDisplay').value=formatSunbedDisplayDate(td.value)}

  let today=localDateKey(),
      rows=performanceSessions(data.bedSessions.filter(x=>x.date===today)),
      el=document.getElementById('trackerDate');
  if(!el)return;

  let now=new Date();
  el.textContent=now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});

  let total=rows.reduce((a,b)=>a+perfMinutes(b),0),
      paidTotal=rows.reduce((a,b)=>a+paidMinutes(b),0),
      signups=rows.filter(x=>x.newSignup==='Yes'||x.newSignup===true).length,
      rlt=rows.filter(x=>normalizeSessionType(x)==='Red Light Therapy').reduce((a,b)=>a+perfMinutes(b),0),
      hybrid=rows.filter(x=>normalizeSessionType(x)==='Hybrid').reduce((a,b)=>a+perfMinutes(b),0),
      elapsed=getElapsedOpeningHours(now),
      kpi=elapsed>0?total/BED_COUNT/elapsed:0,
      paidKpi=elapsed>0?paidTotal/BED_COUNT/elapsed:0;

  document.getElementById('metricSessions').textContent=rows.length;
  document.getElementById('metricMinutes').textContent=total;
  setRevenueTargetTiles(localDateKey(),'headerRevenueTargetValue','headerRevenueActualValue','headerRevenueActualTile');
  let headerSessionsEl=document.getElementById('headerSessionsValue');
  if(headerSessionsEl)headerSessionsEl.textContent=rows.length;
  document.getElementById('metricSignups').textContent=signups;
  let headerNewSignUpsEl=document.getElementById('headerNewSignUpsValue');
  if(headerNewSignUpsEl)headerNewSignUpsEl.textContent=signups;
  let headerTotalMinsEl=document.getElementById('headerTotalMinsValue');
  if(headerTotalMinsEl)headerTotalMinsEl.textContent=total;
  let headerSubscriberMinsEl=document.getElementById('headerSubscriberMinsValue');
  if(headerSubscriberMinsEl)headerSubscriberMinsEl.textContent=rows.reduce((a,b)=>a+(+b.subscriberMinutes||0),0);
  document.getElementById('metricRltMinutes').textContent=rlt;
  document.getElementById('metricHybridMinutes').textContent=hybrid;
  let todayKey=localDateKey();
  let purchasesToday=(data.customerPurchases||[]).filter(p=>p.date===todayKey);
  let paygToday=paygSessionTotalsForDay(todayKey);
  let headerCashEl=document.getElementById('headerCashValue');
  if(headerCashEl)headerCashEl.textContent=`£${(purchasesToday.reduce((s,p)=>s+p.glowStudioCashAmount+p.treatmentsCashAmount,0)+paygToday.cash).toFixed(2)}`;
  let headerTreatmentsCardEl=document.getElementById('headerTreatmentsCardValue');
  if(headerTreatmentsCardEl)headerTreatmentsCardEl.textContent=`£${(purchasesToday.reduce((s,p)=>s+p.treatmentsCardAmount,0)+(isSinglePot(todayKey)?0:paygToday.card)).toFixed(2)}`;
  setPotTileVisible('headerTreatmentsCardValue',!isSinglePot(todayKey));setPotLabel('headerBedCardValue',isSinglePot(todayKey)?'Total Card':'Total Sunbed Card');
  let headerBedCardEl=document.getElementById('headerBedCardValue');
  if(headerBedCardEl)headerBedCardEl.textContent=`£${(purchasesToday.reduce((s,p)=>s+p.glowStudioCardAmount,0)+(isSinglePot(todayKey)?paygToday.card:0)).toFixed(2)}`;
  // Online sales (weekly passes, memberships bought through the portal) get their
  // own figure here, and are also folded into Total Purchases below - but they
  // stay out of Total Sunbed Card, which is till/card takings only.
  let onlineTotalToday=onlineSalesForDate(todayKey).reduce((s,o)=>s+o.amount,0);
  let headerOnlineSalesEl=document.getElementById('headerOnlineSalesValue');
  if(headerOnlineSalesEl)headerOnlineSalesEl.textContent=`£${onlineTotalToday.toFixed(2)}`;
  let headerPurchasesEl=document.getElementById('headerPurchasesValue');
  if(headerPurchasesEl)headerPurchasesEl.textContent=`£${(purchasesToday.reduce((s,p)=>s+p.grandTotal,0)+paygToday.cash+paygToday.card+onlineTotalToday).toFixed(2)}`;
  let headerWeeklyPassesEl=document.getElementById('headerWeeklyPassesValue');
  if(headerWeeklyPassesEl)headerWeeklyPassesEl.textContent=weeklyPassesSoldOnDate(todayKey);
  let headerMonthlyUnlimitedEl=document.getElementById('headerMonthlyUnlimitedValue');
  if(headerMonthlyUnlimitedEl)headerMonthlyUnlimitedEl.textContent=monthlyUnlimitedSoldOnDate(todayKey);
  let headerBookingsMadeEl=document.getElementById('headerBookingsMadeValue');
  if(headerBookingsMadeEl)headerBookingsMadeEl.textContent=bookingsMadeOnDate(todayKey);
  let headerPortalRegistrationsEl=document.getElementById('headerPortalRegistrationsValue');
  if(headerPortalRegistrationsEl)headerPortalRegistrationsEl.textContent=portalRegistrationsOnDate(todayKey);
  renderMonthlyReviewsRecorder();
  renderDailyTakings();
renderDailyAverageComparison();
}
function parseLocalDateKey(key){let [y,m,d]=key.split('-').map(Number);return new Date(y,m-1,d)}
function dayKpi(dateKey,totalMinutes){let today=localDateKey(),h=effectiveHoursForDate(dateKey);let hours=dateKey===today?getElapsedOpeningHours(new Date()):hoursDuration(h);return hours>0?totalMinutes/BED_COUNT/hours:0}
function aggregateSessions(rows){rows=performanceSessions(rows);let total=rows.reduce((a,b)=>a+perfMinutes(b),0),paid=rows.reduce((a,b)=>a+paidMinutes(b),0);return {sessions:rows.length,minutes:total,paidMinutes:paid,signups:rows.filter(x=>x.newSignup==='Yes'||x.newSignup===true).length,rlt:rows.filter(x=>normalizeSessionType(x)==='Red Light Therapy').reduce((a,b)=>a+perfMinutes(b),0),hybrid:rows.filter(x=>normalizeSessionType(x)==='Hybrid').reduce((a,b)=>a+perfMinutes(b),0),staffMinutes:rows.reduce((a,b)=>a+(+b.staffMinutes||0),0),freeMinutes:rows.reduce((a,b)=>a+(+b.freeMinutes||0),0),subscriberMinutes:rows.reduce((a,b)=>a+(+b.subscriberMinutes||0),0)}}
function dateRangeKeys(start,end){let keys=[],d=new Date(start);d.setHours(12,0,0,0);let e=new Date(end);e.setHours(12,0,0,0);while(d<=e){keys.push(localDateKey(d));d.setDate(d.getDate()+1)}return keys}
function summaryMetricsHtml(a,kpi,paidKpi,extraMinuteTiles,showSubscriberTile){return `<div class='perfMetrics'><div class='metric'><div class='label'>Sessions</div><div class='value'>${a.sessions}</div></div><div class='metric'><div class='label'>Total Minutes</div><div class='value'>${a.minutes}</div></div>${extraMinuteTiles?`<div class='metric'><div class='label'>Staff Minutes Used</div><div class='value'>${a.staffMinutes}</div></div><div class='metric'><div class='label'>Free Minutes Used</div><div class='value'>${a.freeMinutes}</div></div>`:''}${showSubscriberTile?`<div class='metric'><div class='label'>Subscriber Minutes Used</div><div class='value'>${a.subscriberMinutes}</div></div>`:''}<div class='metric'><div class='label'>New Sign Ups</div><div class='value'>${a.signups}</div></div><div class='metric'><div class='label'>Red Light Minutes</div><div class='value'>${a.rlt}</div></div><div class='metric'><div class='label'>Hybrid Minutes</div><div class='value'>${a.hybrid}</div></div></div>`}
function periodOpenHours(keys){let today=localDateKey();return keys.reduce((sum,k)=>sum+(k===today?getElapsedOpeningHours(new Date()):hoursDuration(effectiveHoursForDate(k))),0)}
let currentPeriodMode=null,currentPeriodRefDate=null;
function renderPeriodPerformance(mode,refDate){
  let now=new Date(),ref=refDate?new Date(refDate):new Date(now),start,end,title,isCurrent;
  currentPeriodMode=mode;currentPeriodRefDate=ref;

  if(mode==='week'){
    let refDay=(ref.getDay()+6)%7;
    start=new Date(ref);start.setDate(ref.getDate()-refDay);
    let weekEnd=new Date(start);weekEnd.setDate(start.getDate()+6);
    let todayDay=(now.getDay()+6)%7,thisWeekStart=new Date(now);thisWeekStart.setDate(now.getDate()-todayDay);
    isCurrent=start.toDateString()===thisWeekStart.toDateString();
    end=isCurrent?new Date(now):weekEnd;
    title='Week Detailed View';
  }else{
    start=new Date(ref.getFullYear(),ref.getMonth(),1);
    let monthEnd=new Date(ref.getFullYear(),ref.getMonth()+1,0);
    isCurrent=ref.getFullYear()===now.getFullYear()&&ref.getMonth()===now.getMonth();
    end=isCurrent?new Date(now):monthEnd;
    title='Month Detail View';
  }

  let nav=document.getElementById('perfPeriodNav');
  if(nav){nav.style.display='flex';let nextBtn=document.getElementById('perfPeriodNext');if(nextBtn)nextBtn.disabled=isCurrent;let curBtn=document.getElementById('perfPeriodCurrent');if(curBtn)curBtn.style.display=isCurrent?'none':'inline-block'}

  let keys=dateRangeKeys(start,end),
      rows=(data.bedSessions||[]).filter(x=>keys.includes(x.date)),
      a=aggregateSessions(rows),
      hours=periodOpenHours(keys),
      kpi=hours>0?a.minutes/BED_COUNT/hours:0,
      paidKpi=hours>0?a.paidMinutes/BED_COUNT/hours:0,
      revenue=periodRevenue(keys);

  document.getElementById('perfTitle').textContent=title;
  document.getElementById('perfSubtitle').textContent=
    `${start.toLocaleDateString('en-GB',{day:'numeric',month:'short'})} – ${end.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}`;

  let daily=keys.map(k=>{
    let r=rows.filter(x=>x.date===k),m=aggregateSessions(r),t=getDailyTakings(k);
    return {key:k,...m,kpi:dayKpi(k,m.minutes),paidKpi:dayKpi(k,m.paidMinutes),takings:t,weeklyPasses:weeklyPassesSoldOnDate(k),monthlyUnlimited:monthlyUnlimitedSoldOnDate(k),onlineSales:onlineSalesForDate(k).reduce((s,o)=>s+o.amount,0),rtTarget:revenueTargetForDate(k),rtActual:revenueForTargetOnDate(k)};
  });

  let revenueSummary=`<div class='periodRevenueSummary'>
    <div class='periodRevenueCard'><div class='label'>Total Cash</div><div class='value'>£${revenue.cash.toFixed(2)}</div></div>
    <div class='periodRevenueCard'><div class='label'>Total Bed Card</div><div class='value'>£${revenue.beds.toFixed(2)}</div></div>
    <div class='periodRevenueCard'><div class='label'>Total Treatment Card</div><div class='value'>£${revenue.treatments.toFixed(2)}</div></div>
    <div class='periodRevenueCard'><div class='label'>Total Online Sales</div><div class='value'>£${revenue.online.toFixed(2)}</div></div>
    <div class='periodRevenueCard'><div class='label'>TOTAL</div><div class='value'>£${revenue.totalWithOnline.toFixed(2)}</div></div>
  </div>`;

  document.getElementById('perfContent').innerHTML=
    revenueSummary+
    summaryMetricsHtml(a,kpi,paidKpi,mode==='month',mode==='week')+
    `<div class='card perfTableWrap'><table class='table'>
      <tr><th>Day</th><th>Sessions</th><th>Minutes</th><th>RLT</th><th>Hybrid</th><th>Sign Ups</th><th>Cash</th><th>Treatments Card</th><th>Bed Card</th><th>Online Sales</th><th>Total Revenue</th><th>Revenue Target</th><th>Revenue vs Target</th><th>Weekly Passes Sold</th><th>Monthly Unlimited Sold</th><th>Google Reviews</th><th>Facebook Reviews</th></tr>
      ${daily.map(d=>`<tr>
        <td><b>${parseLocalDateKey(d.key).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}</b></td>
        <td>${d.sessions}</td><td>${d.minutes}</td><td>${d.rlt}</td><td>${d.hybrid}</td><td>${d.signups}</td>
        <td>£${(+d.takings?.cash||0).toFixed(2)}</td><td>£${(+d.takings?.treatmentsCard||0).toFixed(2)}</td><td>£${(+d.takings?.bedCard||0).toFixed(2)}</td><td>£${d.onlineSales.toFixed(2)}</td><td>£${(takingsTotal(d.takings)+d.onlineSales).toFixed(2)}</td>
        ${d.rtTarget?`<td>£${d.rtTarget.target.toFixed(2)}</td><td><span class='${d.rtActual>=d.rtTarget.target?'historyStatusGood':'historyStatusBad'}'>£${d.rtActual.toFixed(2)}</span></td>`:`<td>—</td><td>£${d.rtActual.toFixed(2)}</td>`}
        <td>${d.weeklyPasses}</td><td>${d.monthlyUnlimited}</td>
        <td>${d.takings?.googleReviews===''||d.takings?.googleReviews==null?'—':d.takings.googleReviews}</td><td>${d.takings?.facebookReviews===''||d.takings?.facebookReviews==null?'—':d.takings.facebookReviews}</td>
      </tr>`).join('')}
      ${(()=>{
        let sum=f=>daily.reduce((t,d)=>t+(+f(d)||0),0),
            rev=(d,k)=>+d.takings?.[k]||0;
        return `<tr class='perfTotalRow' style='font-weight:800;border-top:2px solid var(--line)'>
        <td><b>TOTAL</b></td>
        <td>${sum(d=>d.sessions)}</td><td>${sum(d=>d.minutes)}</td><td>${sum(d=>d.rlt)}</td><td>${sum(d=>d.hybrid)}</td><td>${sum(d=>d.signups)}</td>
        <td>£${sum(d=>rev(d,'cash')).toFixed(2)}</td><td>£${sum(d=>rev(d,'treatmentsCard')).toFixed(2)}</td><td>£${sum(d=>rev(d,'bedCard')).toFixed(2)}</td><td>£${sum(d=>d.onlineSales).toFixed(2)}</td><td>£${sum(d=>takingsTotal(d.takings)+d.onlineSales).toFixed(2)}</td><td>—</td><td>£${sum(d=>d.rtActual).toFixed(2)}</td>
        <td>${sum(d=>d.weeklyPasses)}</td><td>${sum(d=>d.monthlyUnlimited)}</td>
        <td>${sum(d=>d.takings?.googleReviews)}</td><td>${sum(d=>d.takings?.facebookReviews)}</td>
      </tr>`})()}
    </table></div>`;
}
function drawBarChart(canvas,labels,values,valueSuffix=''){let ctx=canvas.getContext('2d'),ratio=window.devicePixelRatio||1,w=Math.max(canvas.parentElement.clientWidth,700),h=280;canvas.width=w*ratio;canvas.height=h*ratio;canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.scale(ratio,ratio);ctx.clearRect(0,0,w,h);let pad={l:48,r:18,t:22,b:52},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b,max=Math.max(...values,1),step=cw/Math.max(labels.length,1),bar=Math.max(10,step*.62);ctx.font='11px Segoe UI';ctx.fillStyle='#9da3ad';ctx.strokeStyle='#30353d';ctx.lineWidth=1;for(let i=0;i<=4;i++){let y=pad.t+ch-(ch*i/4),v=Math.round(max*i/4);ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();ctx.fillText(v,pad.l-38,y+4)}values.forEach((v,i)=>{let x=pad.l+i*step+(step-bar)/2,bh=max?ch*(v/max):0,y=pad.t+ch-bh;ctx.fillStyle='#ff2d78';ctx.fillRect(x,y,bar,bh);ctx.fillStyle='#f5f5f7';ctx.textAlign='center';ctx.fillText(`${Number(v).toFixed(valueSuffix?1:0)}${valueSuffix}`,x+bar/2,Math.max(12,y-6));ctx.save();ctx.translate(x+bar/2,pad.t+ch+15);ctx.rotate(-.55);ctx.fillStyle='#9da3ad';ctx.fillText(labels[i],0,0);ctx.restore()});ctx.textAlign='left'}
function renderWeekdayTrendChart(){
  let canvas=document.getElementById('weekdayTrendChart');if(!canvas)return;
  let sessions=data.bedSessions||[],today=new Date();
  let weekdayLabels=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  // JS getDay(): 0=Sunday...6=Saturday. Convert to Monday-first index (0=Monday...6=Sunday).
  let jsDayToMonFirst=d=>(d+6)%7;
  let series=weekdayLabels.map((label,monFirstIdx)=>{
    let dates=[];
    let cursor=new Date(today);
    // Walk back day by day until we've collected 6 dates matching this weekday
    while(dates.length<6){
      if(jsDayToMonFirst(cursor.getDay())===monFirstIdx)dates.push(iso(cursor));
      cursor.setDate(cursor.getDate()-1);
    }
    dates.reverse(); // oldest to newest, left to right
    let values=dates.map(k=>aggregateSessions(sessions.filter(x=>x.date===k)).minutes);
    return {label,dates,values};
  });
  requestAnimationFrame(()=>drawWeekdayTrendChart(canvas,series));
}
function drawWeekdayTrendChart(canvas,series){
  let ctx=canvas.getContext('2d'),ratio=window.devicePixelRatio||1,w=Math.max(canvas.parentElement.clientWidth,700),h=200;
  canvas.width=w*ratio;canvas.height=h*ratio;canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.scale(ratio,ratio);
  ctx.clearRect(0,0,w,h);
  let sectionW=w/series.length,pad={t:16,b:32},plotH=h-pad.t-pad.b;
  ctx.font='11px Segoe UI';ctx.textAlign='center';
  series.forEach((day,i)=>{
    let x0=i*sectionW,x1=(i+1)*sectionW,innerPad=14,px0=x0+innerPad,px1=x1-innerPad,pw=px1-px0;
    if(i>0){ctx.strokeStyle='#2a2f38';ctx.beginPath();ctx.moveTo(x0,pad.t);ctx.lineTo(x0,pad.t+plotH);ctx.stroke()}
    let max=Math.max(...day.values,1),min=Math.min(...day.values,0);
    if(max===min)max=min+1;
    let pointX=idx=>px0+(pw*idx/(day.values.length-1||1)),
        pointY=v=>pad.t+plotH-((v-min)/(max-min))*plotH;
    ctx.strokeStyle='#ff2d78';ctx.lineWidth=2;ctx.beginPath();
    day.values.forEach((v,idx)=>{let x=pointX(idx),y=pointY(v);idx===0?ctx.moveTo(x,y):ctx.lineTo(x,y)});
    ctx.stroke();
    ctx.fillStyle='#ff2d78';
    day.values.forEach((v,idx)=>{let x=pointX(idx),y=pointY(v);ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.fill()});
    // Label the first and last point's value so the trend is readable at a glance
    ctx.fillStyle='#9da3ad';ctx.font='10px Segoe UI';
    ctx.fillText(Math.round(day.values[0]),pointX(0),pointY(day.values[0])-8);
    ctx.fillText(Math.round(day.values[day.values.length-1]),pointX(day.values.length-1),pointY(day.values[day.values.length-1])-8);
    ctx.fillStyle='#f5f5f7';ctx.font='11px Segoe UI';
    ctx.fillText(day.label,x0+sectionW/2,h-14);
  });
  ctx.textAlign='left';
}
function renderPerformanceCharts(){let nav=document.getElementById('perfPeriodNav');if(nav)nav.style.display='none';let sessions=data.bedSessions||[],today=new Date(),first=new Date(today.getFullYear(),today.getMonth(),1),keys=dateRangeKeys(first,today);let days=keys.map(k=>{let a=aggregateSessions(sessions.filter(x=>x.date===k));return {key:k,minutes:a.minutes,kpi:dayKpi(k,a.minutes)}});document.getElementById('perfTitle').textContent='Performance Charts';document.getElementById('perfSubtitle').textContent='Calendar month to date';document.getElementById('perfContent').innerHTML=`<div class='chartCard'><h3>Total Minutes by Day</h3><div class='chartWrap'><canvas id='minutesChart' class='chartCanvas'></canvas></div></div><div class='chartCard'><h3>Minutes Per Bed Per Hour KPI by Day</h3><div class='chartWrap'><canvas id='kpiChart' class='chartCanvas'></canvas></div></div><div class='chartCard'><h3>Growth by Day of Week — Last 6 Weeks</h3><div class='muted' style='margin-bottom:10px'>Each section shows the same weekday over the last 6 weeks — e.g. the Monday section plots the last 6 Mondays — so you can spot whether that day is trending up or down. Each section scales to its own range, since a quiet day's growth would otherwise be flattened next to a busy one.</div><div class='chartWrap' style='height:220px'><canvas id='weekdayTrendChart' class='chartCanvas' style='height:200px'></canvas></div></div><div class='chartCard'><h3>Sessions Logged by Time of Day</h3><div class='muted' style='margin-bottom:10px'>Shows how many sessions started in each hour, so you can spot busy and quiet times of day. Defaults to the last 8 weeks, never earlier than 29 Aug — data before that was entered in bulk rather than logged as sessions happened, so it doesn't reflect real intraday timing.</div><div class='hourChartRange'><label>From <input type='date' id='hourChartFrom' onchange='renderHourOfDayChart()'></label><label>To <input type='date' id='hourChartTo' onchange='renderHourOfDayChart()'></label></div><div class='chartWrap'><canvas id='hourChart' class='chartCanvas'></canvas></div></div>`;let labels=days.map(d=>parseLocalDateKey(d.key).toLocaleDateString('en-GB',{day:'numeric',month:'short'}));let hourFloor=new Date(2026,7,29),eightWeeksAgo=new Date(today);eightWeeksAgo.setDate(eightWeeksAgo.getDate()-56);let hourDefaultFrom=eightWeeksAgo>hourFloor?eightWeeksAgo:hourFloor;document.getElementById('hourChartFrom').value=iso(hourDefaultFrom);document.getElementById('hourChartTo').value=localDateKey();requestAnimationFrame(()=>{drawBarChart(document.getElementById('minutesChart'),labels,days.map(d=>d.minutes));drawBarChart(document.getElementById('kpiChart'),labels,days.map(d=>d.kpi),'');renderWeekdayTrendChart();renderHourOfDayChart()})}
function renderHourOfDayChart(){
  let canvas=document.getElementById('hourChart');if(!canvas)return;
  let from=document.getElementById('hourChartFrom').value,to=document.getElementById('hourChartTo').value;
  if(!from||!to)return;
  let sessions=(data.bedSessions||[]).filter(x=>x.date>=from&&x.date<=to&&x.time);
  let hours=Array.from({length:24},(_,h)=>0);
  sessions.forEach(x=>{let h=+x.time.slice(0,2);if(h>=0&&h<24)hours[h]++});
  let firstHour=hours.findIndex(v=>v>0),lastHour=hours.length-1-[...hours].reverse().findIndex(v=>v>0);
  if(firstHour===-1){firstHour=8;lastHour=20}
  let rangeHours=[],rangeCounts=[];
  for(let h=firstHour;h<=lastHour;h++){rangeHours.push(`${h%12||12}${h<12?'am':'pm'}–${(h+1)%12||12}${h+1<12||h+1===24?'am':'pm'}`);rangeCounts.push(hours[h])}
  drawBarChart(canvas,rangeHours,rangeCounts);
}
function customerProfilingPurchaseTypeCustomers(weeks,productType){
  let cutoff=iso(new Date(new Date().getTime()-weeks*7*24*60*60*1000));
  let purchaseMeta={};
  (data.customerPurchases||[]).forEach(p=>{if(p.customerId&&p.date>=cutoff)purchaseMeta[p.id]={customerId:p.customerId,date:p.date}});
  let byCustomer={};
  (data.customerPurchaseItems||[]).forEach(item=>{
    if(item.productType!==productType)return;
    let meta=purchaseMeta[item.purchaseId];if(!meta)return;
    if(!byCustomer[meta.customerId])byCustomer[meta.customerId]={minutes:0,amount:0,items:0,latestDate:meta.date,extras:[]};
    let entry=byCustomer[meta.customerId];
    if(productType==='Block Minutes'){
      let prod=(data.tanningProducts||[]).find(x=>x.id===item.tanningProductId);
      if((prod&&prod.grantsUnlimitedPass)||/pass/i.test(item.title||'')){entry.extras.push(item.title||'1 Week Pass')}
      else{let m=item.title.match(/(\d+)/);entry.minutes+=m?+m[1]:0}
    }
    entry.amount+=+item.price||0;
    entry.items+=1;
    if(meta.date>entry.latestDate)entry.latestDate=meta.date;
  });
  // "Purchased Minutes" also counts everything bought online (minutes blocks and 1 Week Passes) and Unlimited
  // Membership sign-ups and renewals - none of which are shop purchases, so they live in other tables.
  if(productType==='Block Minutes'){
    let addExtra=(customerId,dateIso,label,mins,amount)=>{
      if(!customerId||!dateIso)return;
      let day=localDateKey(new Date(dateIso));if(day<cutoff)return;
      if(!byCustomer[customerId])byCustomer[customerId]={minutes:0,amount:0,items:0,latestDate:day,extras:[]};
      let entry=byCustomer[customerId];
      if(mins)entry.minutes+=mins;else entry.extras.push(label);
      entry.amount+=amount||0;entry.items+=1;
      if(day>entry.latestDate)entry.latestDate=day;
    };
    (data.customerTransactions||[]).forEach(t=>{
      let m=(t.product||'').match(/^(1 Week Pass|(\d+) Minutes) \(Online Purchase\)$/);
      if(m)addExtra(t.customerId,t.createdAt,'1 Week Pass (online)',m[2]?+m[2]:0,t.value);
    });
    (data.subscriptionEvents||[]).forEach(e=>{
      if(e.eventType==='subscription_started')addExtra(e.customerId,e.occurredAt,'Unlimited Membership (new)',0,(e.details?.amount_paid_pence||0)/100);
      else if(e.eventType==='payment_succeeded'&&e.details?.billing_reason==='subscription_cycle')addExtra(e.customerId,e.occurredAt,'Unlimited Membership (renewal)',0,(e.details?.amount_paid_pence||0)/100);
    });
  }
  return Object.keys(byCustomer).map(customerId=>{
    let c=(data.customers||[]).find(x=>x.id===customerId);
    return c?{customer:c,...byCustomer[customerId]}:null;
  }).filter(Boolean);
}
function customerProfilingLastSessionMap(){
  let map={};
  (data.bedSessions||[]).forEach(s=>{
    if(!s.customerId)return;
    if(!map[s.customerId]||s.date>map[s.customerId])map[s.customerId]=s.date;
  });
  return map;
}
function customerProfilingActiveCustomerIds(weeks){
  let cutoff=iso(new Date(new Date().getTime()-weeks*7*24*60*60*1000));
  let ids=new Set();
  (data.bedSessions||[]).forEach(s=>{if(s.customerId&&s.date>=cutoff)ids.add(s.customerId)});
  return ids;
}
function customerProfilingInactiveCustomers(weeks,minMinutes){
  let cutoff=iso(new Date(new Date().getTime()-weeks*7*24*60*60*1000));
  let lastSession=customerProfilingLastSessionMap();
  return (data.customers||[]).filter(c=>{
    if(c.active===false)return false;
    if(minMinutes!=null&&(+c.minutesLeft||0)<=minMinutes)return false;
    let last=lastSession[c.id];
    return !last||last<cutoff;
  });
}
function openCustomerProfiling(){
  let nav=document.getElementById('perfPeriodNav');if(nav)nav.style.display='none';
  document.getElementById('perfBox').classList.add('perfBoxFullScreen');
  document.getElementById('perfTitle').textContent='Customer Profiling';
  document.getElementById('perfSubtitle').textContent='Customer volumes and activity breakdown.';
  let activeRecentCount=customerProfilingActiveCustomerIds(2).size;
  let inactive4=customerProfilingInactiveCustomers(4).length;
  let inactive6=customerProfilingInactiveCustomers(6).length;
  let inactive2=customerProfilingInactiveCustomers(2).length;
  let inactive3With10=customerProfilingInactiveCustomers(3,10).length;
  let inactive3With20=customerProfilingInactiveCustomers(3,20).length;
  let inactive3With40=customerProfilingInactiveCustomers(3,40).length;
  let minutes2wk=customerProfilingPurchaseTypeCustomers(2,'Block Minutes').length;
  let tangibles2wk=customerProfilingPurchaseTypeCustomers(2,'Tangible').length;
  let minutes4wk=customerProfilingPurchaseTypeCustomers(4,'Block Minutes').length;
  let tangibles4wk=customerProfilingPurchaseTypeCustomers(4,'Tangible').length;
  document.getElementById('perfContent').innerHTML=`
    <div class='perfSectionTitle'>Customer Retention Data</div>
    <div class='perfMetrics'>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('active2')"><div class='label'>Unique Customers — Session in Last 2 Weeks</div><div class='value'>${activeRecentCount}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('minutes2wk')"><div class='label'>Purchased Minutes in Last 2 Weeks</div><div class='value'>${minutes2wk}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('tangibles2wk')"><div class='label'>Purchased Tangibles in Last 2 Weeks</div><div class='value'>${tangibles2wk}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('minutes4wk')"><div class='label'>Purchased Minutes in Last 4 Weeks</div><div class='value'>${minutes4wk}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('tangibles4wk')"><div class='label'>Purchased Tangibles in Last 4 Weeks</div><div class='value'>${tangibles4wk}</div></div>
    </div>
    <div class='perfSectionTitle'>Customer Loss Data</div>
    <div class='perfMetrics'>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive2')"><div class='label'>Haven't Had a Session in 2 Weeks</div><div class='value'>${inactive2}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive4')"><div class='label'>Haven't Had a Session in 4 Weeks</div><div class='value'>${inactive4}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive6')"><div class='label'>Haven't Had a Session in 6 Weeks</div><div class='value'>${inactive6}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive3with10')"><div class='label'>Over 10 Mins on Account, No Session in 3+ Weeks</div><div class='value'>${inactive3With10}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive3with20')"><div class='label'>Over 20 Mins on Account, No Session in 3+ Weeks</div><div class='value'>${inactive3With20}</div></div>
      <div class='metric' style='cursor:pointer' onclick="openCustomerProfilingList('inactive3with40')"><div class='label'>Over 40 Mins on Account, No Session in 3+ Weeks</div><div class='value'>${inactive3With40}</div></div>
    </div>`;
  document.getElementById('performanceOverlay').classList.add('show');
}
function openCustomerProfilingList(type){
  let title,rows,extraCol=null;
  if(type==='active2'){
    title='Session in Last 2 Weeks';
    let ids=customerProfilingActiveCustomerIds(2);
    rows=(data.customers||[]).filter(c=>ids.has(c.id));
  }else if(type==='minutes2wk'||type==='minutes4wk'||type==='tangibles2wk'||type==='tangibles4wk'){
    let weeks=type.includes('2wk')?2:4;
    let productType=type.startsWith('minutes')?'Block Minutes':'Tangible';
    title=`Purchased ${productType==='Block Minutes'?'Minutes':'Tangibles'} in Last ${weeks} Weeks`;
    let entries=customerProfilingPurchaseTypeCustomers(weeks,productType);
    let extraByCustomer={};
    entries.forEach(e=>{extraByCustomer[e.customer.id]=productType==='Block Minutes'?[e.minutes?`${e.minutes} mins`:'',...[...new Set(e.extras||[])]].filter(Boolean).join(' + ')||'—':`£${e.amount.toFixed(2)}`});
    rows=entries.map(e=>e.customer);
    extraCol={label:productType==='Block Minutes'?'What They Bought':'Amount Spent',get:c=>extraByCustomer[c.id]||'—'};
  }else{
    let weeksMap={inactive2:2,inactive4:4,inactive6:6,inactive3with10:3,inactive3with20:3,inactive3with40:3};
    let minutesMap={inactive3with10:10,inactive3with20:20,inactive3with40:40};
    let weeks=weeksMap[type];
    title=minutesMap[type]?`Over ${minutesMap[type]} Mins on Account, No Session in ${weeks}+ Weeks`:`No Session in ${weeks}+ Weeks`;
    rows=customerProfilingInactiveCustomers(weeks,minutesMap[type]||null);
  }
  rows=[...rows].sort((a,b)=>a.lastName.localeCompare(b.lastName)||a.firstName.localeCompare(b.firstName));
  let maps=customerStandardColumnMaps();
  lastCustomerProfilingListExport={title,rows,extraCol,maps};
  document.getElementById('customerProfilingListTitle').textContent=title;
  let header=`<tr><th>Date Signed Up</th>${customerStandardColumnsHeader()}${extraCol?`<th>${extraCol.label}</th>`:''}</tr>`;
  document.getElementById('customerProfilingListTable').innerHTML=header+(rows.length?rows.map(c=>{
    return `<tr class='clinicRow' onclick="document.getElementById('customerProfilingListModal').classList.remove('show');openCustomer('${c.id}')">
      <td>${c.createdAt?formatSunbedDisplayDate(iso(new Date(c.createdAt))):'—'}</td>${customerStandardColumnsRow(c,maps)}${extraCol?`<td>${extraCol.get(c)}</td>`:''}
    </tr>`;
  }).join(''):`<tr><td colspan='11' class='muted' style='text-align:center;padding:20px'>No customers match this.</td></tr>`);
  document.getElementById('customerProfilingListModal').classList.add('show');
}
let lastCustomerProfilingListExport=null;
function exportCustomerProfilingListToExcel(){
  if(!lastCustomerProfilingListExport||!lastCustomerProfilingListExport.rows.length){alert('No customers to export.');return}
  let {title,rows,extraCol,maps}=lastCustomerProfilingListExport;
  let sheetRows=rows.map(c=>{
    let row={
      'Date Signed Up':c.createdAt?formatSunbedDisplayDate(iso(new Date(c.createdAt))):'',
      'Account':c.accountNumber||'',
      'Name':`${c.firstName} ${c.lastName}`,
      'Last Sunbed Session':maps.lastSessionByCustomer[c.id]?formatSunbedDisplayDate(maps.lastSessionByCustomer[c.id]):'',
      'Last Purchase':maps.lastPurchaseByCustomer[c.id]?formatSunbedDisplayDate(maps.lastPurchaseByCustomer[c.id]):'',
      'Sessions (Last 3 Wks)':maps.recentSessionCountByCustomer[c.id]||0,
      'Purchases Spend (Last 4 Wks)':+((maps.recentSpendByCustomer[c.id]||0).toFixed(2)),
      'Phone':c.phone||'',
      'Minutes Left':c.minutesLeft,
      'UV Allowed':c.uvAllowed?'Yes':'No',
      'ID Checked':c.idChecked?'Yes':'No',
    };
    if(extraCol)row[extraCol.label]=extraCol.get(c);
    return row;
  });
  let ws=XLSX.utils.json_to_sheet(sheetRows);
  let wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Customers');
  XLSX.writeFile(wb,`REVIBE ${title} ${localDateKey()}.xlsx`);
}
let lastPortalUsersExport=null;
function portalUserDateTime(v){return v?new Date(v).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):''}
async function openPortalUsersList(){
  let modal=document.getElementById('portalUsersListModal'),table=document.getElementById('portalUsersListTable'),err=document.getElementById('portalUsersListError');
  err.style.display='none';
  table.innerHTML=`<tr><td class='muted' style='text-align:center;padding:24px'>Loading...</td></tr>`;
  document.getElementById('portalUsersListSubtitle').textContent='';
  modal.classList.add('show');
  try{
    let {data:rows,error}=await sb.rpc('get_portal_users');
    if(error)throw error;
    rows=rows||[];
    lastPortalUsersExport=rows;
    let activeCount=rows.filter(r=>r.activated_at).length;
    document.getElementById('portalUsersListSubtitle').textContent=`${rows.length} portal account${rows.length===1?'':'s'} - ${activeCount} active, ${rows.length-activeCount} invited but not set up yet. "Last Used" is the last time they logged in.`;
    table.innerHTML='<tr><th>Account</th><th>Customer</th><th>Email</th><th>Status</th><th>Registered</th><th>Last Used</th></tr>'+
      (rows.length?rows.map(r=>{
        let status=r.activated_at?`<span style='color:var(--green);font-weight:700'>Active</span>`:`<span style='color:var(--amber);font-weight:700'>Invited - not set up yet</span>`;
        let lastUsed=r.last_login?portalUserDateTime(r.last_login):`<span class='muted'>Never</span>`;
        return `<tr class='clinicRow' onclick="document.getElementById('portalUsersListModal').classList.remove('show');openCustomer('${r.customer_id}')"><td>${escapeHtml(r.account_number||'')}</td><td><a href='javascript:void(0)' style='color:var(--pink);text-decoration:underline'>${escapeHtml(r.first_name)} ${escapeHtml(r.last_name)}</a></td><td>${escapeHtml(r.email||'')}</td><td>${status}</td><td>${portalUserDateTime(r.registered_at)}</td><td>${lastUsed}</td></tr>`;
      }).join(''):`<tr><td colspan='6' class='muted' style='text-align:center;padding:24px'>No customers have a portal account yet.</td></tr>`);
  }catch(e){
    table.innerHTML='';
    err.textContent=e.message||'Could not load portal users.';err.style.display='block';
  }
}
function exportPortalUsersToExcel(){
  if(!lastPortalUsersExport||!lastPortalUsersExport.length){alert('No portal users to export.');return}
  let sheetRows=lastPortalUsersExport.map(r=>({
    'Account':r.account_number||'',
    'Customer':`${r.first_name} ${r.last_name}`,
    'Email':r.email||'',
    'Status':r.activated_at?'Active':'Invited - not set up yet',
    'Registered':portalUserDateTime(r.registered_at),
    'Last Used':r.last_login?portalUserDateTime(r.last_login):'Never',
  }));
  let ws=XLSX.utils.json_to_sheet(sheetRows),wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Portal Users');
  XLSX.writeFile(wb,`REVIBE Portal Users ${localDateKey()}.xlsx`);
}
let lastManualAdjustmentsExport=null;
function openManualAdjustmentsList(){
  let rows=(data.customerTransactions||[])
    .filter(t=>t.type==='Adjustment'&&t.product==='Manual Adjustment')
    .sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));

  lastManualAdjustmentsExport=rows;
  document.getElementById('manualAdjustmentsListSubtitle').textContent=`${rows.length} manual adjustment${rows.length===1?'':'s'} on record`;

  let table=document.getElementById('manualAdjustmentsListTable');
  table.innerHTML='<tr><th>Date</th><th>Account</th><th>Customer</th><th>Minutes</th><th>Balance After</th><th>Reason Category</th><th>Notes</th></tr>'+
    (rows.length?rows.map(t=>{
      let c=t.customerId?data.customers.find(x=>x.id===t.customerId):null;
      let customerLabel=c?`<a href='javascript:void(0)' onclick="event.stopPropagation();document.getElementById('manualAdjustmentsListModal').classList.remove('show');openCustomer('${c.id}')" style='color:var(--pink);text-decoration:underline'>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}</a>`:'—';
      let minutesLabel=t.minutes>0?`+${t.minutes}`:t.minutes;
      let minutesColor=t.minutes>0?'var(--green)':'#ff3131';
      return `<tr class='clinicRow' onclick="document.getElementById('manualAdjustmentsListModal').classList.remove('show');openCustomer('${t.customerId||''}')"><td>${formatSunbedDisplayDate(iso(new Date(t.createdAt)))}</td><td>${escapeHtml(c?.accountNumber||'')}</td><td>${customerLabel}</td><td style='color:${minutesColor};font-weight:800'>${minutesLabel}</td><td>${t.balance}</td><td>${escapeHtml(t.reasonCategory||'—')}</td><td>${escapeHtml(t.notes)}</td></tr>`;
    }).join(''):`<tr><td colspan='7' class='muted' style='text-align:center;padding:24px'>No manual minute adjustments on record.</td></tr>`);

  document.getElementById('manualAdjustmentsListModal').classList.add('show');
}
function exportManualAdjustmentsToExcel(){
  if(!lastManualAdjustmentsExport||!lastManualAdjustmentsExport.length){alert('No manual adjustments to export.');return}
  let sheetRows=lastManualAdjustmentsExport.map(t=>{
    let c=t.customerId?data.customers.find(x=>x.id===t.customerId):null;
    return {
      'Date':t.createdAt?formatSunbedDisplayDate(iso(new Date(t.createdAt))):'',
      'Account':c?.accountNumber||'',
      'Customer':c?`${c.firstName} ${c.lastName}`:'',
      'Minutes Change':t.minutes,
      'Balance After':t.balance,
      'Reason Category':t.reasonCategory||'',
      'Notes':t.notes||'',
    };
  });
  let ws=XLSX.utils.json_to_sheet(sheetRows);
  let wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,'Manual Adjustments');
  XLSX.writeFile(wb,`REVIBE Manually Adjusted Minutes ${localDateKey()}.xlsx`);
}
function openBonusPerformance(){
 let n=currentMonthIdentity(),s=getTargetStackFor(n.month,n.year);if(!s)return alert('No target stack exists for the current month.');
 let nav=document.getElementById('perfPeriodNav');if(nav)nav.style.display='none';
 document.getElementById('perfBox').classList.remove('perfBoxFullScreen');
 let a=monthPerformanceActuals(n.month,n.year);document.getElementById('perfTitle').textContent='Bonus Performance';document.getElementById('perfSubtitle').textContent=`${MONTH_NAMES[n.month-1]} ${n.year} · Current actual ${a.kpi.toFixed(2)} mins / bed / hour`;
 document.getElementById('perfContent').innerHTML=[1,2,3].map(i=>{let t=s[`bonus${i}Kpi`],amt=s[`bonus${i}Amount`],pct=t?a.kpi/t*100:0;return `<div class='card'><h3>Bonus Level ${i} · £${amt.toFixed(2)}</h3><div style='font-size:28px;font-weight:900'>${pct.toFixed(0)}%</div><div>${a.kpi.toFixed(2)} actual vs ${t.toFixed(2)} target</div><div class='progressTrack'><div class='progressFill' style='width:${Math.min(100,pct)}%'></div></div></div>`}).join('');
 document.getElementById('performanceOverlay').classList.add('show');
}
function navigatePeriod(delta){
  if(!currentPeriodMode)return;
  let d=new Date(currentPeriodRefDate),now=new Date();
  if(currentPeriodMode==='week'){
    d.setDate(d.getDate()+delta*7);
    let targetDay=(d.getDay()+6)%7,targetWeekStart=new Date(d);targetWeekStart.setDate(d.getDate()-targetDay);
    let nowDay=(now.getDay()+6)%7,thisWeekStart=new Date(now);thisWeekStart.setDate(now.getDate()-nowDay);
    if(targetWeekStart>thisWeekStart)return;
  }else{
    d.setMonth(d.getMonth()+delta);
    let targetMonthStart=new Date(d.getFullYear(),d.getMonth(),1),thisMonthStart=new Date(now.getFullYear(),now.getMonth(),1);
    if(targetMonthStart>thisMonthStart)return;
  }
  renderPeriodPerformance(currentPeriodMode,d);
}
function resetPeriodToCurrent(){if(currentPeriodMode)renderPeriodPerformance(currentPeriodMode,new Date())}
function openPerformance(mode){document.getElementById('perfBox').classList.remove('perfBoxFullScreen');document.getElementById('performanceOverlay').classList.add('show');if(mode==='charts')renderPerformanceCharts();else renderPeriodPerformance(mode)}
function closePerformance(){document.getElementById('performanceOverlay').classList.remove('show')}
function bedSessionHistoryRows(){
  return (data.bedSessions||[]).map(x=>({
    id:x.id,
    date:x.date||'',
    time:x.time||'',
    length:+x.length||0,
    payment:x.payment||'',
    type:normalizeSessionType(x),
    newSignup:(x.newSignup==='Yes'||x.newSignup===true)?'Yes':'No',
    block:(x.purchasedBlockBooking==='Yes'||x.purchasedBlockBooking===true)?'Yes':'No',
    cashMinutes:+x.cashMinutes||0,
    cardMinutes:+x.cardMinutes||0,
    accountMinutes:+x.accountMinutes||0,
    freeMinutes:+x.freeMinutes||0,
    staffMinutes:+x.staffMinutes||0,
    staffMemberName:x.staffMemberName||'',
    rerunMinutes:+x.rerunMinutes||0,
    subscriberMinutes:+x.subscriberMinutes||0,
    bookedMinutes:+x.bookedMinutes||0,
    customerId:x.customerId||null
  }));
}
function bedSessionHistoryKpi(dateKey){
  let rows=(data.bedSessions||[]).filter(x=>x.date===dateKey);
  let performanceMinutes=performanceSessions(rows).reduce((sum,x)=>sum+perfMinutes(x),0);
  return dayKpi(dateKey,performanceMinutes);
}
function bedSessionHistoryPaidKpi(dateKey){
  let rows=(data.bedSessions||[]).filter(x=>x.date===dateKey);
  let paid=performanceSessions(rows).reduce((sum,x)=>sum+paidMinutes(x),0);
  return dayKpi(dateKey,paid);
}
function getBedSessionHistoryData(){
  return {sessions:bedSessionHistoryRows()};
}
async function deleteBedSessionFromHistory(id){
  if(!requireRolePermission('daily_session_tracker','edit','Your role does not have permission to delete sessions.'))return {ok:false,error:'Permission denied.'};
  let row=(data.bedSessions||[]).find(x=>String(x.id)===String(id));
  if(!row)return {ok:false,error:'The session could not be found.'};

  let {error}=await sb.rpc('revibe_delete_bed_session',{p_session_id:id});
  if(error)return {ok:false,error:error.message};

  try{
    await loadLiveData();
    renderBedTracker();
  }catch(refreshError){
    console.error('Session deleted but REVIBE refresh failed:',refreshError);
  }
  return {ok:true,sessions:bedSessionHistoryRows()};
}
function formatBedSessionsDate(key){
  if(!key)return '';
  let [y,m,d]=key.split('-').map(Number);
  return new Date(y,m-1,d).toLocaleDateString('en-GB',{
    weekday:'long',day:'numeric',month:'long',year:'numeric'
  });
}
function showTodaysSessions(){
  goToPage('dailysessions');
  let today=localDateKey();
  let picker=document.getElementById('dailySessionsDatePicker');
  if(picker)picker.value=today;
  renderDailySessionsPage(today);
}
function openDailySessionsCalendar(){
  let picker=document.getElementById('dailySessionsDatePicker');
  if(!picker)return;
  try{
    if(typeof picker.showPicker==='function')picker.showPicker();
    else picker.focus();
  }catch(_){
    picker.focus();
  }
}
// Online (portal/Stripe) sales never go through the till's own purchase cart,
// so they never create a customer_purchases/customer_purchase_items row - a
// 1 Week Pass bought online is recorded on customer_transactions instead (see
// weeklyPassesSoldOnDate above), and a Monthly Unlimited membership starting
// is recorded on subscription_events only, never as a "purchase" row at all.
// Both are still real money taken that day, so they're folded into this list
// as their own rows rather than being invisible here.
function onlineSalesForDate(dateKey){
  let passRows=(data.customerTransactions||[])
    .filter(t=>/^(1 Week Pass|\d+ Minutes) \(Online Purchase\)$/.test(t.product||'')&&t.createdAt&&localDateKey(new Date(t.createdAt))===dateKey)
    .map(t=>({createdAt:t.createdAt,customerId:t.customerId,item:t.product,amount:+t.value||0}));
  // The real amount Stripe actually charged at signup, straight from the
  // checkout session - not the product's list price, which a coupon or
  // proration could make wrong. Only falls back to today's list price for
  // an older event recorded before this was captured.
  let fallbackMembershipPrice=((data.subscriptionProductConfig||[]).find(x=>x.active)?.pricePence||0)/100;
  let membershipRows=(data.subscriptionEvents||[])
    .filter(e=>e.eventType==='subscription_started'&&e.occurredAt&&localDateKey(new Date(e.occurredAt))===dateKey)
    .map(e=>({createdAt:e.occurredAt,customerId:e.customerId,item:'Monthly Unlimited Membership (Online Purchase)',amount:e.details?.amount_paid_pence!=null?e.details.amount_paid_pence/100:fallbackMembershipPrice}));
  // Monthly renewals: counted on the day Stripe confirms the payment was taken
  // (invoice.payment_succeeded), at the amount actually collected. A retry after
  // a failed card payment therefore lands on the day it finally succeeds. The
  // first invoice (subscription_create) is skipped - it's already counted above.
  let renewalRows=(data.subscriptionEvents||[])
    .filter(e=>e.eventType==='payment_succeeded'&&e.details?.billing_reason==='subscription_cycle'&&e.details?.amount_paid_pence!=null&&e.occurredAt&&localDateKey(new Date(e.occurredAt))===dateKey)
    .map(e=>({createdAt:e.occurredAt,customerId:e.customerId,item:'Monthly Unlimited Membership (Renewal)',amount:e.details.amount_paid_pence/100}));
  return [...passRows,...membershipRows,...renewalRows];
}
function renderTodaysPurchasesPage(){
  let key=localDateKey();
  renderDailySessionsPurchases(key);
  let src=document.getElementById('dailySessionsPurchasesTable'),dst=document.getElementById('todaysPurchasesTable');
  if(src&&dst)dst.innerHTML=src.innerHTML;
}
function renderDailySessionsPurchases(key){
  let table=document.getElementById('dailySessionsPurchasesTable');if(!table)return;
  let rows=(data.customerPurchases||[])
    .filter(p=>p.date===key)
    .sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
  let onlineRows=onlineSalesForDate(key);

  let dayTotal=rows.reduce((s,p)=>s+p.grandTotal,0)+onlineRows.reduce((s,o)=>s+o.amount,0);
  let paygForPurchasesTotal=paygSessionTotalsForDay(key);
  dayTotal+=paygForPurchasesTotal.cash+paygForPurchasesTotal.card;
  let totalEl=document.getElementById('dailySessionsPurchasesValue');
  if(totalEl)totalEl.textContent=`£${dayTotal.toFixed(2)}`;

  let treatmentsTotal=rows.reduce((s,p)=>s+(p.treatmentsTotal||0),0);
  let glowStudioTotal=rows.reduce((s,p)=>s+(p.glowStudioTotal||0),0);
  let treatmentsTotalEl=document.getElementById('dailySessionsTreatmentsTotalValue');
  let singlePot=isSinglePot(key);
  if(treatmentsTotalEl)treatmentsTotalEl.textContent=`£${(treatmentsTotal+(singlePot?0:paygForPurchasesTotal.cash+paygForPurchasesTotal.card)).toFixed(2)}`;
  let glowStudioTotalEl=document.getElementById('dailySessionsGlowStudioTotalValue');
  if(glowStudioTotalEl)glowStudioTotalEl.textContent=`£${(glowStudioTotal+(singlePot?paygForPurchasesTotal.cash+paygForPurchasesTotal.card:0)).toFixed(2)}`;
  setPotTileVisible('dailySessionsTreatmentsTotalValue',!singlePot);
  setPotLabel('dailySessionsTreatmentsTotalValue','Total Treatments (incl. Pay As You Go)');
  setPotLabel('dailySessionsGlowStudioTotalValue',singlePot?'Total Shop Sales (incl. Pay As You Go)':'Total Glow Studio');
  // Bottom panel must tally with the top "Total Purchases": shop purchases
  // (Treatments + Glow Studio) + pay-as-you-go sessions + online sales.
  let paygDayTotal=paygForPurchasesTotal.cash+paygForPurchasesTotal.card;
  let onlineDayTotal=onlineRows.reduce((s,o)=>s+o.amount,0);
  let setTxt=(id,v)=>{let el=document.getElementById(id);if(el)el.textContent=`£${v.toFixed(2)}`;};
  setTxt('dailySessionsPaygTotalValue',paygDayTotal);
  setTxt('dailySessionsPurchasesOnlineValue',onlineDayTotal);
  setTxt('dailySessionsAllTotalValue',dayTotal);

  let shopRowsHtml=rows.map(p=>{
    let items=(data.customerPurchaseItems||[]).filter(i=>i.purchaseId===p.id);
    let itemSummary=items.map(i=>escapeHtml(i.title)).join(', ')||'—';
    let timeLabel=p.createdAt?new Date(p.createdAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'—';
    let customer=p.customerId?data.customers.find(c=>c.id===p.customerId):null;
    let customerLabel=customer?`<a href='javascript:void(0)' onclick="event.stopPropagation();openCustomer('${customer.id}')" style='color:var(--pink);text-decoration:underline'>${escapeHtml(customer.firstName)} ${escapeHtml(customer.lastName)}</a>`:'—';
    let cashTotal=(p.glowStudioCashAmount||0)+(p.treatmentsCashAmount||0);
    return {sortKey:p.createdAt||'',html:`<tr class='clinicRow' onclick="openCustomerPurchaseDetail('${p.id}')"><td>${timeLabel}</td><td>Shop</td><td>${customerLabel}</td><td>${itemSummary}</td><td>£${cashTotal.toFixed(2)}</td><td>£${p.treatmentsTotal.toFixed(2)}</td><td>£${p.glowStudioTotal.toFixed(2)}</td><td>—</td><td><b>£${p.grandTotal.toFixed(2)}</b></td></tr>`};
  });
  let onlineRowsHtml=onlineRows.map(o=>{
    let timeLabel=o.createdAt?new Date(o.createdAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'—';
    let customer=o.customerId?data.customers.find(c=>c.id===o.customerId):null;
    let customerLabel=customer?`<a href='javascript:void(0)' onclick="event.stopPropagation();openCustomer('${customer.id}')" style='color:var(--pink);text-decoration:underline'>${escapeHtml(customer.firstName)} ${escapeHtml(customer.lastName)}</a>`:'—';
    return {sortKey:o.createdAt||'',html:`<tr><td>${timeLabel}</td><td>Online</td><td>${customerLabel}</td><td>${escapeHtml(o.item)}</td><td>—</td><td>—</td><td>—</td><td>£${o.amount.toFixed(2)}</td><td><b>£${o.amount.toFixed(2)}</b></td></tr>`};
  });
  let paygRowsHtml=paygDayTotal>0?[{sortKey:'',html:`<tr><td>—</td><td>Shop</td><td>—</td><td>Pay As You Go sessions (all customers)</td><td>£${paygForPurchasesTotal.cash.toFixed(2)}</td>${singlePot?`<td>—</td><td>£${paygDayTotal.toFixed(2)}</td>`:`<td>£${paygDayTotal.toFixed(2)}</td><td>—</td>`}<td>—</td><td><b>£${paygDayTotal.toFixed(2)}</b></td></tr>`}]:[];
  let allRowsHtml=[...shopRowsHtml,...onlineRowsHtml,...paygRowsHtml].sort((a,b)=>b.sortKey.localeCompare(a.sortKey)).map(r=>r.html).join('');

  table.innerHTML='<tr><th>Time</th><th>Channel</th><th>Customer</th><th>Items</th><th>Cash</th><th>Revibe Treatments</th><th>Revibe Glow Studio</th><th>Online Sales</th><th>Grand Total</th></tr>'+
    (allRowsHtml||`<tr><td colspan='9' class='muted' style='text-align:center;padding:24px'>No purchases recorded for this day.</td></tr>`);
  if(singlePot){
    // One business from 1 Dec: drop the separate Treatments column and call the remaining one "Sales".
    table.querySelectorAll('tr').forEach(tr=>{
      if(tr.children.length===9){tr.removeChild(tr.children[5]);if(tr.children[5]&&tr.children[5].tagName==='TH')tr.children[5].textContent='Sales'}
      else if(tr.children.length===1&&tr.children[0].colSpan===9)tr.children[0].colSpan=8;
    });
  }
}
// For each session on the given day, the number of days since that customer's previous session in the system
// (null = no previous session). Only sessions linked to a customer account can be matched.
function previousSessionDaysForDay(key){
  let out=new Map(),all=data.bedSessions||[];
  let stamp=x=>(x.date||'')+' '+(x.time||'')+' '+(x.createdAt||'');
  let dayNum=k=>{let [y,m,d]=k.split('-').map(Number);return Math.round(Date.UTC(y,m-1,d)/86400000)};
  let byCust=new Map();
  all.forEach(x=>{if(x.customerId&&x.date){if(!byCust.has(x.customerId))byCust.set(x.customerId,[]);byCust.get(x.customerId).push(x)}});
  all.filter(x=>x.date===key&&x.customerId).forEach(x=>{
    let prev=null;
    (byCust.get(x.customerId)||[]).forEach(o=>{
      if(o.id===x.id||stamp(o)>=stamp(x))return;
      if(!prev||stamp(o)>stamp(prev))prev=o;
    });
    out.set(x.id,prev?dayNum(x.date)-dayNum(prev.date):null);
  });
  return out;
}
function daysSinceLastLabel(n){
  if(n===undefined||n===null)return `<span class='muted'>No Previous</span>`;
  return n===0?'Same day':`${n} day${n===1?'':'s'}`;
}
function renderDailySessionsPage(key){
  if(!key)key=localDateKey();

  renderDailySessionsPurchases(key);

  let rows=bedSessionHistoryRows()
    .filter(x=>x.date===key)
    .sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')));

  let canDelete=hasRolePermission('daily_session_tracker','delete');
  let totalMinutes=rows.reduce((sum,x)=>sum+(+x.length||0),0);
  let totalCash=rows.reduce((sum,x)=>sum+(+x.cashMinutes||0),0);
  let totalCard=rows.reduce((sum,x)=>sum+(+x.cardMinutes||0),0);
  let totalAccount=rows.reduce((sum,x)=>sum+(+x.accountMinutes||0),0);
  let totalFree=rows.reduce((sum,x)=>sum+(+x.freeMinutes||0),0);
  let totalStaff=rows.reduce((sum,x)=>sum+(+x.staffMinutes||0),0);
  let totalRerun=rows.reduce((sum,x)=>sum+(+x.rerunMinutes||0),0);
  let totalSubscriber=rows.reduce((sum,x)=>sum+(+x.subscriberMinutes||0),0);
  let totalBooked=rows.reduce((sum,x)=>sum+(+x.bookedMinutes||0),0);
  let subscriberEl=document.getElementById('dailySessionsSubscriberValue');
  if(subscriberEl)subscriberEl.textContent=totalSubscriber;
  let totalSignUps=rows.filter(x=>x.newSignup==='Yes').length;
  let totalBlockBookings=rows.filter(x=>x.block==='Yes').length;

  let label=document.getElementById('dailySessionsDateLabel');
  if(label)label.textContent=formatBedSessionsDate(key);

  setRevenueTargetTiles(key,'dailySessionsRevenueTargetValue','dailySessionsRevenueActualValue','dailySessionsRevenueActualTile');
  let sessionsCountEl=document.getElementById('dailySessionsCountValue');
  if(sessionsCountEl)sessionsCountEl.textContent=performanceSessions((data.bedSessions||[]).filter(x=>x.date===key)).length;

  let purchasesForDay=(data.customerPurchases||[]).filter(p=>p.date===key);
  let paygForDay=paygSessionTotalsForDay(key);
  let onlineForDay=onlineSalesForDate(key).reduce((s,o)=>s+o.amount,0);
  let cashFromPurchases=purchasesForDay.reduce((s,p)=>s+p.glowStudioCashAmount+p.treatmentsCashAmount,0)+paygForDay.cash;
  let treatmentsCardFromPurchases=purchasesForDay.reduce((s,p)=>s+p.treatmentsCardAmount,0)+(isSinglePot(key)?0:paygForDay.card);
  let bedCardFromPurchases=purchasesForDay.reduce((s,p)=>s+p.glowStudioCardAmount,0)+(isSinglePot(key)?paygForDay.card:0);
  setPotTileVisible('dailySessionsTreatmentsCardValue',!isSinglePot(key));setPotLabel('dailySessionsBedCardValue',isSinglePot(key)?'Total Card':'Total Sunbed Card');
  let cashEl=document.getElementById('dailySessionsCashValue');
  if(cashEl)cashEl.textContent=`£${cashFromPurchases.toFixed(2)}`;
  let treatmentsCardEl=document.getElementById('dailySessionsTreatmentsCardValue');
  if(treatmentsCardEl)treatmentsCardEl.textContent=`£${treatmentsCardFromPurchases.toFixed(2)}`;
  let bedCardEl=document.getElementById('dailySessionsBedCardValue');
  if(bedCardEl)bedCardEl.textContent=`£${bedCardFromPurchases.toFixed(2)}`;
  let onlineSalesEl=document.getElementById('dailySessionsOnlineSalesValue');
  if(onlineSalesEl)onlineSalesEl.textContent=`£${onlineForDay.toFixed(2)}`;

  let picker=document.getElementById('dailySessionsDatePicker');
  if(picker&&picker.value!==key)picker.value=key;

  let head=document.getElementById('dailySessionsHead');
  if(head)head.innerHTML=
    `<tr><th>Time</th><th>Customer</th><th>Days Since Last Session</th><th>Session Length</th><th>Cash</th><th>Card</th><th>Account</th><th>Subscriber</th><th>Booked</th><th>Free</th><th>Staff</th><th>Rerun Minutes</th><th class='totalMinsCol'>Total Mins</th><th>Session Type</th><th>New Sign Up</th><th>Block Booking</th>${canDelete?"<th class='dailySessionsDeleteCol'></th>":''}</tr>`;

  let cols=canDelete?17:16;
  let prevByCustomer=previousSessionDaysForDay(key);
  let body=document.getElementById('dailySessionsRows');
  if(body)body.innerHTML=rows.length
    ? rows.map(x=>{
        let customer=x.customerId?data.customers.find(c=>c.id===x.customerId):null;
        return `<tr class='clinicRow' onclick="openDailySessionEdit('${escapeHtml(x.id)}')">
        <td>${escapeHtml(x.time||'')}</td>
        <td>${customer?`<a href='javascript:void(0)' onclick="event.stopPropagation();openCustomer('${customer.id}')" style='color:var(--pink);text-decoration:underline'>${escapeHtml(customer.firstName+' '+customer.lastName)}</a>`:'—'}</td>
        <td>${x.customerId?daysSinceLastLabel(prevByCustomer.get(x.id)):'—'}</td>
        <td>${escapeHtml(x.length)} min</td>
        <td>${x.cashMinutes} min</td>
        <td>${x.cardMinutes} min</td>
        <td>${x.accountMinutes} min</td>
        <td>${x.subscriberMinutes} min</td>
        <td>${x.bookedMinutes} min</td>
        <td>${x.freeMinutes} min</td>
        <td>${x.staffMinutes} min</td>
        <td>${x.rerunMinutes} min</td>
        <td class='totalMinsCol'>${x.length} min</td>
        <td>${escapeHtml(x.type||'')}</td>
        <td>${escapeHtml(x.newSignup||'')}</td>
        <td>${escapeHtml(x.block||'')}</td>
        ${canDelete?`<td class='dailySessionsDeleteCol' onclick='event.stopPropagation()'><button type='button' class='dailySessionsDelete' onclick="deleteDailySession('${escapeHtml(x.id)}')">Delete</button></td>`:''}
      </tr>`;
      }).join('')
    : `<tr><td colspan='${cols}' class='muted' style='text-align:center;padding:28px'>No sessions recorded for this date.</td></tr>`;

  let foot=document.getElementById('dailySessionsTotals');
  if(foot)foot.innerHTML=rows.length
    ? `<tr>
        <td style='text-align:right'>Total</td>
        <td></td>
        <td></td>
        <td>${totalMinutes} min</td>
        <td>${totalCash} min</td>
        <td>${totalCard} min</td>
        <td>${totalAccount} min</td>
        <td>${totalSubscriber} min</td>
        <td>${totalBooked} min</td>
        <td>${totalFree} min</td>
        <td>${totalStaff} min</td>
        <td>${totalRerun} min</td>
        <td class='totalMinsCol'>${totalMinutes} min</td>
        <td></td>
        <td>${totalSignUps}</td>
        <td>${totalBlockBookings}</td>
        ${canDelete?'<td></td>':''}
      </tr>`
    : '';
}
async function deleteDailySession(id){
  let row=(data.bedSessions||[]).find(x=>String(x.id)===String(id));
  if(!row)return alert('The session could not be found.');

  let key=document.getElementById('dailySessionsDatePicker')?.value||row.date||localDateKey();

  if(!confirm(`Delete the ${row.length}-minute session logged at ${row.time||'this time'} on ${formatBedSessionsDate(row.date||key)}?\n\nThis cannot be undone.`))return;

  let result=await deleteBedSessionFromHistory(id);
  if(!result?.ok)return alert('Could not delete the session: '+(result?.error||'Unknown error.'));

  renderDailySessionsPage(key);
}
function printDailySessions(){
  document.body.classList.add('dailySessionsPrinting');
  window.print();
  setTimeout(()=>document.body.classList.remove('dailySessionsPrinting'),300);
}
function closeBedSessionsModal(){
  document.getElementById('bedSessionsModal').classList.remove('show');
}
function renderBedSessionsModal(key){
  if(!key)key=localDateKey();
  let rows=bedSessionHistoryRows()
    .filter(x=>x.date===key)
    .sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')));
  let canDelete=hasRolePermission('daily_session_tracker','delete');
  let totalMinutes=rows.reduce((sum,x)=>sum+(+x.length||0),0);

  document.getElementById('bedSessionsDateLabel').textContent=formatBedSessionsDate(key);
  {let el=document.getElementById('bedSessionsCountValue');if(el)el.textContent=performanceSessions((data.bedSessions||[]).filter(x=>x.date===key)).length}

  let picker=document.getElementById('bedSessionsDatePicker');
  if(picker&&picker.value!==key)picker.value=key;

  document.getElementById('bedSessionsHead').innerHTML=
    `<tr><th>Time</th><th>Session Length</th><th>Payment Type</th><th>Session Type</th><th>New Sign Up</th><th>Block Booking</th>${canDelete?"<th class='bedSessionsDeleteCol'></th>":''}</tr>`;

  let cols=canDelete?7:6;
  document.getElementById('bedSessionsRows').innerHTML=rows.length
    ? rows.map(x=>`<tr>
        <td>${escapeHtml(x.time||'')}</td>
        <td>${escapeHtml(x.length)} min</td>
        <td>${escapeHtml(x.payment||'')}</td>
        <td>${escapeHtml(x.type||'')}</td>
        <td>${escapeHtml(x.newSignup||'')}</td>
        <td>${escapeHtml(x.block||'')}</td>
        ${canDelete?`<td class='bedSessionsDeleteCol'><button type='button' class='bedSessionsDelete' onclick="deleteBedSessionFromModal('${escapeHtml(x.id)}')">Delete</button></td>`:''}
      </tr>`).join('')
    : `<tr><td colspan='${cols}' class='muted' style='text-align:center;padding:24px'>No sessions recorded for this date.</td></tr>`;

  document.getElementById('bedSessionsTotals').innerHTML=rows.length
    ? `<tr><td style='text-align:right'>Total</td><td>${totalMinutes} min</td><td colspan='${canDelete?5:4}'></td></tr>`
    : '';
}
async function deleteBedSessionFromModal(id){
  let row=(data.bedSessions||[]).find(x=>String(x.id)===String(id));
  if(!row)return alert('The session could not be found.');

  let date=row.date||document.getElementById('bedSessionsDatePicker').value;
  if(!confirm(`Delete the ${row.length}-minute session logged at ${row.time||'this time'} on ${formatBedSessionsDate(date)}?\n\nThis cannot be undone.`))return;

  let result=await deleteBedSessionFromHistory(id);
  if(!result?.ok)return alert('Could not delete the session: '+(result?.error||'Unknown error.'));

  renderBedSessionsModal(document.getElementById('bedSessionsDatePicker').value||date);
}
function printBedSessions(){
  document.body.classList.add('bedSessionsPrinting');
  window.print();
  setTimeout(()=>document.body.classList.remove('bedSessionsPrinting'),300);
}
function toggleBlockBookingQuestion(){let signup=document.getElementById('sessionSignup').checked,row=document.getElementById('blockBookingRow'),block=document.getElementById('sessionBlockBooking');row.style.display=signup?'flex':'none';if(!signup)block.checked=false}
function toggleEditBlockBookingQuestion(){let signup=document.getElementById('editSessionSignup').checked,row=document.getElementById('editBlockBookingRow'),block=document.getElementById('editSessionBlockBooking');row.style.display=signup?'flex':'none';if(!signup)block.checked=false}
function closeSessionLoggedConfirmation(){
  let modal=document.getElementById('sessionLoggedModal');if(modal)modal.classList.remove('show');
  let success=document.getElementById('sessionSuccess');if(success)success.classList.remove('show');
}
function showSessionLoggedConfirmation(date){
  const btn=document.querySelector('#bedtracker .recordbtn');
  if(!btn)return;

  // Create a fresh confirmation every time so no modal/class/CSS state can suppress it.
  let success=document.getElementById('sessionSuccess');
  if(!success){
    success=document.createElement('div');
    success.id='sessionSuccess';
    btn.parentNode.insertBefore(success,btn);
  }else if(success.nextElementSibling!==btn){
    btn.parentNode.insertBefore(success,btn);
  }

  success.textContent='✓ Session logged successfully for '+formatSunbedDisplayDate(date)+'.';
  success.style.cssText='display:block!important;width:100%;margin:2px 0 8px;padding:12px 14px;background:#173323;border:1px solid #2bd576;color:#9af0ba;border-radius:8px;font-weight:800;text-align:center;box-sizing:border-box;';

  const original=btn.dataset.defaultText||'Record Session';
  btn.dataset.defaultText=original;
  btn.textContent='✓ Session Logged';
  btn.disabled=true;

  clearTimeout(window.revibeSessionSuccessTimer);
  window.revibeSessionSuccessTimer=setTimeout(()=>{
    success.style.display='none';
    btn.textContent=btn.dataset.defaultText||'Record Session';
    btn.disabled=false;
  },2000);
}
let purchaseSelection={treatments:[],glowStudio:[]};
let purchasePartnerApply=true;
function purchaseDiscount(){let d=customerPartnerDiscount(document.getElementById('purchaseCustomerId')?.value||null);return d&&purchasePartnerApply?d:null}
function togglePurchasePartner(on){purchasePartnerApply=!!on;renderPurchaseLists()}
function openBlockMinutesPurchase(){openPurchaseCategory('Block Minutes')}
function openTangiblesPurchase(){openPurchaseCategory('Tangible')}
function openGiftVouchersPurchase(){openPurchaseCategory('Gift Voucher')}
function openRltProgrammePurchase(){openPurchaseCategory('RLT Programme')}
function openPaygMinutesPurchase(){openPurchaseCategory('PAYG Minutes')}
function openPurchaseCategory(type){
  let products=(data.tanningProducts||[]).filter(p=>p.type===type&&p.active!==false).sort((a,b)=>(a.minutes||0)-(b.minutes||0)||a.title.localeCompare(b.title));
  document.getElementById('purchaseProductModalTitle').textContent=type;
  document.getElementById('purchaseProductList').innerHTML=products.length
    ? products.map(p=>`<div class='purchaseProductRow' onclick="addProductToPurchase('${p.id}')"><div><div class='title'>${escapeHtml(p.title)}</div>${p.minutes?`<div class='sub'>${p.minutes} minutes</div>`:''}</div><div class='price'>£${(+p.price||0).toFixed(2)}</div></div>`).join('')
    : `<div class='muted' style='text-align:center;padding:20px'>No ${escapeHtml(type)} products are set up yet.</div>`;
  document.getElementById('purchaseProductModal').classList.add('show');
}
function closePurchaseProductModal(){document.getElementById('purchaseProductModal').classList.remove('show')}
function addProductToPurchase(id){
  let p=(data.tanningProducts||[]).find(x=>x.id===id);if(!p)return;
  let entry={productId:p.id,title:p.title,price:+p.price||0,listPrice:+p.price||0,productType:p.type,cardMachine:p.cardMachine||'Sunbed Card',minutes:+p.minutes||0,grantsUnlimitedPass:!!p.grantsUnlimitedPass,unlimitedPassDays:p.unlimitedPassDays||7};
  if(entry.cardMachine==='Treatment Card')purchaseSelection.treatments.push(entry);
  else purchaseSelection.glowStudio.push(entry);
  renderPurchaseLists();
  closePurchaseProductModal();
}
function removePurchaseItem(list,index){
  purchaseSelection[list].splice(index,1);
  renderPurchaseLists();
}
function hidePurchaseCustomerResultsDelayed(){
  setTimeout(()=>{document.getElementById('purchaseCustomerResults').style.display='none'},150);
}
function searchPurchaseCustomer(){
  let q=document.getElementById('purchaseCustomerSearch').value.trim().toLowerCase();
  let results=document.getElementById('purchaseCustomerResults');
  if(!q){results.style.display='none';results.innerHTML='';return}
  let matches=(data.customers||[]).filter(c=>c.active!==false&&`${c.firstName} ${c.lastName}`.toLowerCase().includes(q)).slice(0,8);
  results.innerHTML=matches.length
    ? matches.map(c=>`<div class='customerSearchResultRow' onmousedown="event.preventDefault();selectPurchaseCustomer('${c.id}')"><b>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}</b><div class='sub'>${escapeHtml(c.accountNumber)}</div></div>`).join('')
    : `<div class='customerSearchResultRow muted'>No matching customers.</div>`;
  results.style.display='block';
}
function selectPurchaseCustomer(id){
  let c=(data.customers||[]).find(x=>x.id===id);if(!c)return;
  document.getElementById('purchaseCustomerId').value=id;purchasePartnerApply=true;
  document.getElementById('purchaseCustomerSearch').style.display='none';
  document.getElementById('purchaseCustomerResults').style.display='none';
  document.getElementById('purchaseCustomerResults').innerHTML='';
  let selectedDiv=document.getElementById('purchaseCustomerSelected');
  selectedDiv.innerHTML=`<span>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)} (${escapeHtml(c.accountNumber)})</span><button type='button' onclick='clearPurchaseCustomer()'>✕</button>`;
  selectedDiv.style.display='flex';
  renderPurchaseLists();
}
function clearPurchaseCustomer(){
  document.getElementById('purchaseCustomerId').value='';
  document.getElementById('purchaseCustomerSearch').value='';
  document.getElementById('purchaseCustomerSearch').style.display='block';
  document.getElementById('purchaseCustomerSelected').style.display='none';
  purchasePartnerApply=true;renderPurchaseLists();
}
function renderPurchaseLists(){
  {let disc=purchaseDiscount(),all=[...purchaseSelection.treatments,...purchaseSelection.glowStudio];renderBasketTotals('purchase',purchaseSelection.treatments,purchaseSelection.glowStudio,disc,['purchaseTotalTreatments','purchaseTotalGlowStudio'],['purchasePayableTreatments','purchasePayableGlowStudio']);let box=document.getElementById('purchasePartnerBox');if(box)box.innerHTML=partnerBoxHtml(customerPartnerDiscount(document.getElementById('purchaseCustomerId')?.value||null),purchasePartnerApply,'togglePurchasePartner',partnerBasketSaving(all))}
  let treatmentsList=document.getElementById('purchaseListTreatments'),glowStudioList=document.getElementById('purchaseListGlowStudio');
  if(!treatmentsList||!glowStudioList)return;
  let renderRow=(item,list,index)=>`<div class='purchaseItemRow'><div class='title'>${escapeHtml(item.title)}</div><div class='right'><div class='price'>${partnerRowPriceHtml(item)}</div><button type='button' class='purchaseItemRemove' onclick="removePurchaseItem('${list}',${index})">✕</button></div></div>`;
  treatmentsList.innerHTML=purchaseSelection.treatments.length
    ? purchaseSelection.treatments.map((item,i)=>renderRow(item,'treatments',i)).join('')
    : `<div class='purchaseListEmpty'>No items added yet.</div>`;
  glowStudioList.innerHTML=purchaseSelection.glowStudio.length
    ? purchaseSelection.glowStudio.map((item,i)=>renderRow(item,'glowStudio',i)).join('')
    : `<div class='purchaseListEmpty'>No items added yet.</div>`;
  let treatmentsTotal=purchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=purchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0);
  let grandTotalEl=document.getElementById('purchaseGrandTotalPayable');
  if(grandTotalEl)grandTotalEl.textContent=`£${(treatmentsTotal+glowStudioTotal).toFixed(2)}`;
}
function openProcessPurchasesModal(){
  let err=document.getElementById('confirmPurchaseError');err.style.display='none';
  let allItems=[...purchaseSelection.treatments,...purchaseSelection.glowStudio];
  if(!allItems.length){err.textContent='Please add at least one item before processing.';err.style.display='block';return}
  {let me=manualValidate('purchase');if(me){err.textContent=me;err.style.display='block';return}}
  let treatmentsTotal=purchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=purchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0);
  document.getElementById('ppGlowStudioDue').textContent=`£${glowStudioTotal.toFixed(2)}`;
  document.getElementById('ppTreatmentsDue').textContent=`£${treatmentsTotal.toFixed(2)}`;
  document.getElementById('ppGlowStudioCard').value='';
  document.getElementById('ppGlowStudioCash').value='';
  document.getElementById('ppTreatmentsCard').value='';
  document.getElementById('ppTreatmentsCash').value='';
  document.getElementById('ppGlowStudioCheck').textContent='';
  document.getElementById('ppTreatmentsCheck').textContent='';
  document.getElementById('ppAmountBeingPaid').textContent='£0.00';
  document.getElementById('processPurchasesError').style.display='none';
  document.getElementById('processPurchasesModal').classList.add('show');
}
function closeProcessPurchasesModal(){document.getElementById('processPurchasesModal').classList.remove('show')}
function pence(n){return Math.round((+n||0)*100)}
function halfMatchesDue(cardId,cashId,dueEl){
  let card=pence(document.getElementById(cardId).value),cash=pence(document.getElementById(cashId).value),
      due=pence(dueEl.textContent.replace('£',''));
  return card+cash===due;
}
function updateProcessPurchasesCheck(){
  let glowCard=+document.getElementById('ppGlowStudioCard').value||0,glowCash=+document.getElementById('ppGlowStudioCash').value||0,
      treatCard=+document.getElementById('ppTreatmentsCard').value||0,treatCash=+document.getElementById('ppTreatmentsCash').value||0;
  let glowDue=pence(document.getElementById('ppGlowStudioDue').textContent.replace('£','')),
      treatDue=pence(document.getElementById('ppTreatmentsDue').textContent.replace('£',''));
  let glowEntered=pence(glowCard)+pence(glowCash),treatEntered=pence(treatCard)+pence(treatCash);
  let glowCheck=document.getElementById('ppGlowStudioCheck'),treatCheck=document.getElementById('ppTreatmentsCheck');
  glowCheck.className='processPurchasesCheck '+(glowEntered===glowDue?'ok':'bad');
  glowCheck.textContent=glowEntered===glowDue?'✓ Matches amount due':`Card + Cash must equal the amount due — ${glowEntered<glowDue?`Another £${((glowDue-glowEntered)/100).toFixed(2)} needed`:`£${((glowEntered-glowDue)/100).toFixed(2)} too much`}`;
  treatCheck.className='processPurchasesCheck '+(treatEntered===treatDue?'ok':'bad');
  treatCheck.textContent=treatEntered===treatDue?'✓ Matches amount due':`Card + Cash must equal the amount due — ${treatEntered<treatDue?`Another £${((treatDue-treatEntered)/100).toFixed(2)} needed`:`£${((treatEntered-treatDue)/100).toFixed(2)} too much`}`;
  document.getElementById('ppAmountBeingPaid').textContent=`£${((glowCard+glowCash+treatCard+treatCash)).toFixed(2)}`;
}
async function confirmPurchases(){
  let confirmBtn=document.querySelector('.confirmPurchaseBtn');
  if(confirmBtn&&confirmBtn.disabled)return;
  let err=document.getElementById('processPurchasesError');err.style.display='none';
  // Nothing left in the basket means this purchase has already been saved - never record a second, empty one.
  if(!purchaseSelection.treatments.length&&!purchaseSelection.glowStudio.length){closeProcessPurchasesModal();return}
  let glowOk=halfMatchesDue('ppGlowStudioCard','ppGlowStudioCash',document.getElementById('ppGlowStudioDue')),
      treatOk=halfMatchesDue('ppTreatmentsCard','ppTreatmentsCash',document.getElementById('ppTreatmentsDue'));
  if(!glowOk||!treatOk){err.textContent='Card + Cash must equal the amount due in both halves before confirming.';err.style.display='block';return}
  if(confirmBtn){confirmBtn.disabled=true;confirmBtn.textContent='Confirming...'}
  let glowStudioCard=+document.getElementById('ppGlowStudioCard').value||0,
      glowStudioCash=+document.getElementById('ppGlowStudioCash').value||0,
      treatmentsCard=+document.getElementById('ppTreatmentsCard').value||0,
      treatmentsCash=+document.getElementById('ppTreatmentsCash').value||0,
      customerId=document.getElementById('purchaseCustomerId').value||null;
  let allItems=[...purchaseSelection.treatments,...purchaseSelection.glowStudio];
  let treatmentsTotal=purchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=purchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0),
      grandTotal=treatmentsTotal+glowStudioTotal;
  try{
    let {data:purchase,error}=await sb.from('customer_purchases').insert({
      purchase_date:localDateKey(),treatments_total:treatmentsTotal,glow_studio_total:glowStudioTotal,grand_total:grandTotal,
      glow_studio_card_amount:glowStudioCard,glow_studio_cash_amount:glowStudioCash,
      treatments_card_amount:treatmentsCard,treatments_cash_amount:treatmentsCash,customer_id:customerId,
      ...purchaseDiscountFields('purchase',purchaseSelection.treatments,purchaseSelection.glowStudio,purchaseDiscount())
    }).select().single();
    if(error)throw error;
    let itemRows=allItems.map(item=>({
      purchase_id:purchase.id,tanning_product_id:item.productId,product_title:item.title,
      product_type:item.productType,card_machine:item.cardMachine,price:item.price,list_price:item.listPrice!=null?item.listPrice:item.price
    }));
    let {error:itemsError}=await sb.from('customer_purchase_items').insert(itemRows);
    if(itemsError)throw itemsError;
    let tangibleItems=allItems.filter(item=>item.productType==='Tangible');
    for(let item of tangibleItems){
      let {error:stockError}=await sb.rpc('decrement_product_stock',{p_product_id:item.productId,p_quantity:1});
      if(stockError)throw stockError;
    }
    if(customerId){
      let blockMinuteItems=allItems.filter(item=>item.productType==='Block Minutes'&&item.minutes>0);
      for(let item of blockMinuteItems){
        let {error:minutesError}=await sb.rpc('add_minutes_to_customer_account',{
          p_customer:customerId,p_minutes:item.minutes,p_transaction_type:'Block Purchase',
          p_title:item.title,p_notes:null,p_total_value:item.price
        });
        if(minutesError)throw minutesError;
      }
    }
    let {error:takingsError}=await sb.rpc('add_to_daily_takings',{
      p_date:localDateKey(),p_cash:glowStudioCash+treatmentsCash,p_treatments_card:treatmentsCard,p_bed_card:glowStudioCard
    });
    if(takingsError)throw takingsError;
    let passAlerts=[];
    let passItems=customerId?allItems.filter(item=>item.grantsUnlimitedPass):[];
    for(let item of passItems){
      let {data:passResult,error:passError}=await sb.rpc('grant_weekly_pass',{p_customer:customerId,p_days:item.unlimitedPassDays||7});
      if(passError){
        passAlerts.push(passError.message&&passError.message.includes('ALREADY_SUBSCRIBER')?`${item.title} was sold, but this customer already has an active membership or pass, so it was NOT activated. Please check their account.`:`${item.title} was sold but could not be activated (${passError.message}). Please activate it on their account.`);
      }else{
        let expiresAt=new Date((Array.isArray(passResult)?passResult[0]:passResult).expires_at);
        passAlerts.push(`${item.title} activated. Pass will expire on ${expiresAt.toLocaleString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}.`);
      }
    }
    if(customerId)sendPurchaseText(customerId,[...allItems.filter(item=>item.productType==='Block Minutes'&&item.minutes>0&&!item.grantsUnlimitedPass),...passItems].map(item=>item.title));
    purchaseSelection={treatments:[],glowStudio:[]};
    manualReset('purchase');
    ['ppGlowStudioCard','ppGlowStudioCash','ppTreatmentsCard','ppTreatmentsCash'].forEach(id=>document.getElementById(id).value='');
    document.getElementById('ppGlowStudioDue').textContent='£0.00';document.getElementById('ppTreatmentsDue').textContent='£0.00';
    clearPurchaseCustomer();
    closeProcessPurchasesModal();
    renderPurchaseLists();
    await loadLiveData();renderAll();renderDailyTakings();
    alert(['Purchase confirmed.',...passAlerts].join('\n\n'));
  }catch(e){err.textContent=e.message||'Could not confirm this purchase.';err.style.display='block'}
  finally{if(confirmBtn){confirmBtn.disabled=false;confirmBtn.textContent='Confirm Purchases'}}
}
function hideSessionCustomerResultsDelayed(){
  setTimeout(()=>{document.getElementById('sessionCustomerResults').style.display='none'},150);
}
function searchSessionCustomer(){
  let q=document.getElementById('sessionCustomerSearch').value.trim().toLowerCase();
  let results=document.getElementById('sessionCustomerResults');
  if(!q){results.style.display='none';results.innerHTML='';return}
  let matches=(data.customers||[]).filter(c=>c.active!==false&&`${c.firstName} ${c.lastName}`.toLowerCase().includes(q)).slice(0,8);
  results.innerHTML=matches.length
    ? matches.map(c=>`<div class='customerSearchResultRow' onmousedown="event.preventDefault();selectSessionCustomer('${c.id}')"><b>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}</b><div class='sub'>${escapeHtml(c.accountNumber)}</div></div>`).join('')
    : `<div class='customerSearchResultRow muted'>No matching customers.</div>`;
  results.style.display='block';
}
function subscriberStatusBadgeHtml(c){
  let status=c.subscriptionStatus||'No';
  if(status==='Subscriber'){
    return `<div style='margin-top:6px;padding:7px 10px;border-radius:8px;background:rgba(43,213,118,.15);border:1px solid rgba(43,213,118,.4);color:var(--green);font-weight:800'>SUBSCRIBER SESSION — NO CHARGE</div>`;
  }
  if(status==='Subscriber - Failed Payment'){
    return `<div style='margin-top:6px;padding:7px 10px;border-radius:8px;background:rgba(242,184,75,.15);border:1px solid rgba(242,184,75,.5);color:var(--amber);font-weight:800'>SUBSCRIBER — PAYMENT FAILED. Please discuss with the customer.</div>`;
  }
  if(status==='No - Failed Payment Grace Period Expired'){
    return `<div style='margin-top:6px;padding:7px 10px;border-radius:8px;background:rgba(255,49,49,.12);border:1px solid rgba(255,49,49,.4);color:#ff3131;font-weight:800'>MEMBERSHIP EXPIRED — payment was never recovered.</div>`;
  }
  return '';
}
function applyTodaysBookingAutofill(customerId,prefix){
  prefix=prefix||'session';
  // Always start from a clean slate before anything below runs - otherwise a
  // previous customer's auto-filled (or manually entered) Subscriber Mins
  // Used/Booked minutes can silently survive a customer switch and get
  // counted into this customer's session without anyone seeing it happen.
  document.getElementById(prefix+'SubscriberMinutes').value='';
  document.getElementById(prefix+'BookedMinutes').value='';
  document.getElementById(prefix+'BookedMinutes').readOnly=false;
  document.getElementById(prefix+'FulfillsBookingId').value='';
  let bookedRow=document.getElementById(prefix+'BookedRow');
  if(bookedRow)bookedRow.style.display='none';
  document.getElementById(prefix+'BookedHint').style.display='none';
  // Walk In sessions are, by definition, never tied to a booking - even if
  // this customer happens to also have one sitting on the system for later
  // today, Walk In should completely ignore it rather than auto-detect it.
  if(prefix==='wizSession'&&wizMode==='existing'){
    wizUpdateSessionLengthTotal();
    return;
  }
  let today=localDateKey();
  let booking=(data.sunbedBookings||[]).find(b=>b.customerId===customerId&&b.date===today&&b.status==='Booked'&&!b.fulfilledBySessionId);
  let hint=document.getElementById(prefix+'BookedHint');
  let c=(data.customers||[]).find(x=>x.id===customerId);
  let isSubscriber=c&&c.subscriptionStatus==='Subscriber';
  if(booking){
    document.getElementById(prefix+'FulfillsBookingId').value=booking.id;
    if(isSubscriber){
      // Nothing was deducted from their balance at booking time (their
      // membership covers it), so this counts as subscriber minutes, not
      // booked/pre-paid minutes - and there's nothing to protect from
      // double-entry here, so the Booked field/row stays hidden.
      document.getElementById(prefix+'SubscriberMinutes').value=booking.length;
      if(bookedRow)bookedRow.style.display='none';
    }else{
      document.getElementById(prefix+'BookedMinutes').value=booking.length;
      document.getElementById(prefix+'BookedMinutes').readOnly=true;
      if(bookedRow)bookedRow.style.display='';
    }
    hint.textContent=`Auto-filled from their ${booking.time} online booking (${booking.bed}).`;
    hint.style.display='block';
    if(booking.sessionType==='Red Light Therapy'){document.getElementById(prefix+'Rlt').checked=true;document.getElementById(prefix+'Hybrid').checked=false}
    else if(booking.sessionType){document.getElementById(prefix+'Hybrid').checked=true;document.getElementById(prefix+'Rlt').checked=false}
  }
  // No booking found: the clean-slate reset at the top of this function
  // already leaves everything blank/hidden, so there's nothing more to do.
  // Setting these fields' values directly above never fires their oninput
  // handlers, so the Total field would otherwise stay stuck at whatever it
  // showed before the autofill - this recalculates it explicitly instead.
  if(prefix==='wizSession')wizUpdateSessionLengthTotal();
  else updateSessionLengthTotal();
}
function selectSessionCustomer(id){
  let c=(data.customers||[]).find(x=>x.id===id);if(!c)return;
  document.getElementById('sessionCustomerId').value=id;sessionPartnerApply=true;
  document.getElementById('sessionCustomerSearch').style.display='none';
  document.getElementById('sessionCustomerResults').style.display='none';
  document.getElementById('sessionCustomerResults').innerHTML='';
  let selectedDiv=document.getElementById('sessionCustomerSelected');
  selectedDiv.innerHTML=`<span>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)} (${escapeHtml(c.accountNumber)})</span><button type='button' onclick='clearSessionCustomer()'>✕</button>`;
  selectedDiv.style.display='flex';
  let uvAllowed=!!c.uvAllowed;
  let uvHtml=uvAllowed?`<span style='color:var(--green);font-weight:800'>UV Allowed: Yes</span>`:`<span style='color:#ff3131;font-weight:800'>UV Allowed: No</span>`;
  let warningHtml=uvAllowed?'':`<div style='color:#ff3131;font-weight:900;margin-top:4px'>UV IS SET TO NOT ALLOWED FOR THIS CUSTOMER</div>`;
  document.getElementById('sessionCustomerBalance').innerHTML=`<div>${c.minutesLeft} minutes left on account.</div><div>Bed Use: ${escapeHtml(c.bedUse||'Hybrid')}</div><div>Preferred Bed: ${escapeHtml(c.preferredBed||'Any Bed')}</div><div>${uvHtml}</div>${warningHtml}${subscriberStatusBadgeHtml(c)}`;
  applyTodaysBookingAutofill(id);
  updateSessionLengthTotal();
  checkSevenDayStreakWarning(id);
}
function clearSessionCustomer(){
  sessionPartnerApply=true;
  document.getElementById('sessionCustomerId').value='';
  document.getElementById('sessionCustomerSearch').value='';
  document.getElementById('sessionCustomerSearch').style.display='block';
  document.getElementById('sessionCustomerSelected').style.display='none';
  document.getElementById('sessionCustomerBalance').textContent='Select a customer to see account minutes, or leave blank.';
  document.getElementById('sessionFulfillsBookingId').value='';
  document.getElementById('sessionBookedHint').style.display='none';
  document.getElementById('sessionBookedRow').style.display='none';
  document.getElementById('sessionBookedMinutes').readOnly=false;
  // Clear any value auto-filled or typed in for the previous customer - it
  // must never silently carry over and get counted into this next one.
  document.getElementById('sessionBookedMinutes').value='';
  document.getElementById('sessionSubscriberMinutes').value='';
  updateSessionLengthTotal();
}
let sessionPartnerApply=true;
function toggleSessionPartner(on){sessionPartnerApply=!!on;updateSessionLengthTotal()}
function paygSessionTotalsForDay(key){
  let sessions=(data.bedSessions||[]).filter(s=>s.date===key&&((+s.cashMinutes||0)+(+s.cardMinutes||0))>0);
  let cash=0,card=0;
  sessions.forEach(s=>{
    let charge=paygChargeDetails(+s.cashMinutes||0,+s.cardMinutes||0,+s.partnerDiscountPercent||0);
    if(!charge)return;
    cash+=charge.cashAmount||0;
    card+=charge.cardAmount||0;
  });
  return {cash,card};
}
// A 1 Week Pass sold in-shop leaves a customer_purchase_items row (via the
// wizard's normal purchase-cart checkout) tagged with the pass's own
// tanning_product_id; one sold through the portal's Stripe checkout instead
// leaves a customer_transactions row (written by the webhook, since that
// checkout never touches customer_purchases/customer_purchase_items at all).
// Between the two, every pass sold is counted exactly once, whichever way it
// was bought.
function weeklyPassesSoldOnDate(dateKey){
  let passProductIds=new Set((data.tanningProducts||[]).filter(p=>p.grantsUnlimitedPass).map(p=>p.id));
  let shopPurchaseIds=new Set((data.customerPurchases||[]).filter(p=>p.date===dateKey).map(p=>p.id));
  let shopCount=(data.customerPurchaseItems||[]).filter(i=>shopPurchaseIds.has(i.purchaseId)&&passProductIds.has(i.tanningProductId)).length;
  let onlineCount=(data.customerTransactions||[]).filter(t=>t.product==='1 Week Pass (Online Purchase)'&&t.createdAt&&localDateKey(new Date(t.createdAt))===dateKey).length;
  return shopCount+onlineCount;
}
// The Monthly Unlimited membership is a recurring Stripe subscription, always
// started through the portal's own checkout - subscription_events is the
// single record of that regardless of which device/flow the customer used.
function monthlyUnlimitedSoldOnDate(dateKey){
  return (data.subscriptionEvents||[]).filter(e=>e.eventType==='subscription_started'&&e.occurredAt&&localDateKey(new Date(e.occurredAt))===dateKey).length;
}
// Counts bookings CREATED on this date, for a session on any date - not
// bookings whose appointment falls on this date.
function bookingsMadeOnDate(dateKey){
  return (data.sunbedBookings||[]).filter(b=>b.createdAt&&localDateKey(new Date(b.createdAt))===dateKey).length;
}
function portalRegistrationsOnDate(dateKey){
  return (data.customers||[]).filter(c=>c.portalAccountCreatedAt&&localDateKey(new Date(c.portalAccountCreatedAt))===dateKey).length;
}
function paygChargeDetails(cashMin,cardMin,partnerPercent=0){
  let totalMin=cashMin+cardMin;
  if(totalMin<=0)return null;
  let product=(data.tanningProducts||[]).find(p=>p.type==='PAYG Minutes'&&p.active!==false&&p.minutes===totalMin);
  if(!product)return {totalMessage:`No PAYG price is configured for ${totalMin} minutes — check Tanning/RLT Products.`,cashAmount:null,cardAmount:null};
  let totalPence=pence(partnerPercent>0?partnerDiscountedPrice(product.price,partnerPercent):product.price);
  let cardPence=cardMin>0?Math.round(totalPence*cardMin/totalMin):0;
  let cashPence=totalPence-cardPence;
  return {
    totalMessage:`Total charge for these Pay as you Go minutes is £${(totalPence/100).toFixed(2)}${partnerPercent>0?` (price includes ${partnerPercentText(partnerPercent)} partner discount)`:''}`,
    cashAmount:cashMin>0?cashPence/100:null,
    cardAmount:cardMin>0?cardPence/100:null
  };
}
let lastSkinTypeWarningKey=null;
function checkSkinTypeSessionWarning(customerId,totalLength){
  let c=customerId?data.customers.find(x=>x.id===customerId):null;
  if(!c||!c.skinType){lastSkinTypeWarningKey=null;return}
  let threshold=c.skinType===1?6:c.skinType===2?8:c.skinType===3?10:null;
  if(threshold===null||totalLength<=threshold){lastSkinTypeWarningKey=null;return}
  let key=`${customerId}-${totalLength}`;
  if(lastSkinTypeWarningKey===key)return;
  lastSkinTypeWarningKey=key;
  document.getElementById('skinTypeWarningModal').classList.add('show');
}
// Subscribers (Monthly Unlimited and 1 Week Pass) can only have one session per
// calendar day - the same rule the booking system enforces. Returns a
// plain-English message if the customer already has a session recorded on that
// day, otherwise null. Looks at sessions already recorded on the tracker.
function subscriberAlreadyHadSessionMessage(customerId,dateKey){
  let c=customerId?(data.customers||[]).find(x=>x.id===customerId):null;
  if(!c||c.subscriptionStatus!=='Subscriber')return null;
  let key=dateKey||localDateKey();
  let existing=(data.bedSessions||[]).filter(x=>x.customerId===customerId&&x.date===key)
    .sort((a,b)=>String(b.time||'').localeCompare(String(a.time||'')))[0];
  if(!existing)return null;
  let [y,m,d]=key.split('-').map(Number);
  let tomorrow=new Date(y,m-1,d+1).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  let when=key===localDateKey()?'today':'on that day';
  return `${c.firstName} ${c.lastName} is a subscriber and can only have one session per day. They already had a session ${when}${existing.time?' at '+existing.time:''}, so they can have another from ${tomorrow}.`;
}
// Number of days in a row this customer has had a session, counting today (whether today's session is
// already logged or is about to be). Any recorded session counts, whatever it was paid with.
function customerConsecutiveSessionDays(customerId){
  let dates=new Set((data.bedSessions||[]).filter(x=>x.customerId===customerId).map(x=>x.date));
  let d=parseLocalDateKey(localDateKey()),run=1;
  while(true){
    d.setDate(d.getDate()-1);
    if(!dates.has(iso(d)))break;
    run++;
  }
  return run;
}
// Big red warning for more than 7 days in a row. Staff can still carry on; shown every day it applies.
function checkSevenDayStreakWarning(customerId){
  if(!customerId)return;
  let days=customerConsecutiveSessionDays(customerId);
  if(days<=7)return;
  let c=(data.customers||[]).find(x=>x.id===customerId);
  document.getElementById('sevenDayName').textContent=c?`${c.firstName||''} ${c.lastName||''}`.trim():'';
  document.getElementById('sevenDayHeadline').textContent=`THIS IS SERIOUS NOW. THIS USER HAS NOW HAD A SESSION ${days} DAYS IN A ROW. LEGALLY WE SHOULD NOT BE ALLOWING THIS.`;
  document.getElementById('sevenDayWarningModal').classList.add('show');
}
function checkExistingCustomerUsageWarning(customerId){
  if(!customerId)return;
  let sessions=(data.bedSessions||[]).filter(x=>x.customerId===customerId);
  let sessionDates=new Set(sessions.map(x=>x.date));
  let today=localDateKey();
  let usedToday=sessionDates.has(today);

  let streakOfFour=true;
  for(let i=1;i<=4;i++){
    let d=parseLocalDateKey(today);
    d.setDate(d.getDate()-i);
    if(!sessionDates.has(iso(d))){streakOfFour=false;break}
  }

  if(usedToday||streakOfFour){
    document.getElementById('usageFrequencyWarningModal').classList.add('show');
  }
}
function updateSessionLengthTotal(){
  let cash=+document.getElementById('sessionCashMinutes').value||0,
      card=+document.getElementById('sessionCardMinutes').value||0,
      account=+document.getElementById('sessionAccountMinutes').value||0,
      free=+document.getElementById('sessionFreeMinutes').value||0,
      staff=+document.getElementById('sessionStaffMinutes').value||0,
      rerun=+document.getElementById('sessionRerunMinutes').value||0,
      subscriber=+document.getElementById('sessionSubscriberMinutes').value||0,
      booked=+document.getElementById('sessionBookedMinutes').value||0;
  document.getElementById('sessionLength').value=cash+card+account+free+staff+rerun+subscriber+booked;
  document.getElementById('staffMemberNameRow').style.display=staff>0?'block':'none';
  document.getElementById('rerunReasonRow').style.display=rerun>0?'block':'none';
  let sessCust=document.getElementById('sessionCustomerId').value||null,sessPct=paygPartnerPercent(sessCust,sessionPartnerApply,cash,card);
  {let box=document.getElementById('sessionPartnerBox');if(box)box.innerHTML=paygPartnerBoxHtml(sessCust,sessionPartnerApply,cash,card,'toggleSessionPartner')}
  let paygDetails=paygChargeDetails(cash,card,sessPct);
  let paygRow=document.getElementById('paygChargeRow');
  paygRow.style.display=paygDetails?'block':'none';
  if(paygDetails)paygRow.textContent=paygDetails.totalMessage;
  let cashAmountEl=document.getElementById('sessionCashPaygAmount');
  cashAmountEl.style.display=paygDetails&&paygDetails.cashAmount!==null?'block':'none';
  if(paygDetails&&paygDetails.cashAmount!==null)cashAmountEl.textContent=`£${paygDetails.cashAmount.toFixed(2)}`;
  let cardAmountEl=document.getElementById('sessionCardPaygAmount');
  cardAmountEl.style.display=paygDetails&&paygDetails.cardAmount!==null?'block':'none';
  if(paygDetails&&paygDetails.cardAmount!==null)cardAmountEl.textContent=`£${paygDetails.cardAmount.toFixed(2)}`;
  let insufficientLine=document.getElementById('sessionAccountInsufficientLine'),
      selectedCustomerId=document.getElementById('sessionCustomerId').value,
      selectedCustomer=selectedCustomerId?data.customers.find(x=>x.id===selectedCustomerId):null;
  let showInsufficient=selectedCustomer&&account>selectedCustomer.minutesLeft;
  insufficientLine.style.display=showInsufficient?'block':'none';
  if(showInsufficient)insufficientLine.textContent='Customer does not have enough mins on account, either purchase more or enter additional mins into Cash or Card pay as you go fields.';
  checkSkinTypeSessionWarning(selectedCustomerId,cash+card+account+free+staff+rerun);
}
function updateEditSessionLengthTotal(){
  let cash=+document.getElementById('editSessionCashMinutes').value||0,
      card=+document.getElementById('editSessionCardMinutes').value||0,
      account=+document.getElementById('editSessionAccountMinutes').value||0,
      free=+document.getElementById('editSessionFreeMinutes').value||0,
      staff=+document.getElementById('editSessionStaffMinutes').value||0,
      rerun=+document.getElementById('editSessionRerunMinutes').value||0;
  document.getElementById('editSessionLength').value=cash+card+account+free+staff+rerun;
  document.getElementById('editStaffMemberNameRow').style.display=staff>0?'block':'none';
  document.getElementById('editRerunReasonRow').style.display=rerun>0?'block':'none';
  let editSess=(data.bedSessions||[]).find(s=>String(s.id)===String(editingDailySessionId)),editPct=editSess?+editSess.partnerDiscountPercent||0:0;
  let editPaygDetails=paygChargeDetails(cash,card,editPct);
  let editPaygRow=document.getElementById('editPaygChargeRow');
  editPaygRow.style.display=editPaygDetails?'block':'none';
  if(editPaygDetails)editPaygRow.textContent=editPaygDetails.totalMessage;
  let editCashAmountEl=document.getElementById('editSessionCashPaygAmount');
  editCashAmountEl.style.display=editPaygDetails&&editPaygDetails.cashAmount!==null?'block':'none';
  if(editPaygDetails&&editPaygDetails.cashAmount!==null)editCashAmountEl.textContent=`£${editPaygDetails.cashAmount.toFixed(2)}`;
  let editCardAmountEl=document.getElementById('editSessionCardPaygAmount');
  editCardAmountEl.style.display=editPaygDetails&&editPaygDetails.cardAmount!==null?'block':'none';
  if(editPaygDetails&&editPaygDetails.cardAmount!==null)editCardAmountEl.textContent=`£${editPaygDetails.cardAmount.toFixed(2)}`;
}
let editingDailySessionId=null;
function openDailySessionEdit(id){
  let x=(data.bedSessions||[]).find(s=>String(s.id)===String(id));if(!x)return;
  editingDailySessionId=id;
  document.getElementById('editSessionDate').value=x.date;
  document.getElementById('editSessionDateDisplay').value=formatSunbedDisplayDate(x.date);
  document.getElementById('editSessionCashMinutes').value=x.cashMinutes||0;
  document.getElementById('editSessionCardMinutes').value=x.cardMinutes||0;
  document.getElementById('editSessionAccountMinutes').value=x.accountMinutes||0;
  document.getElementById('editSessionFreeMinutes').value=x.freeMinutes||0;
  document.getElementById('editSessionStaffMinutes').value=x.staffMinutes||0;
  document.getElementById('editSessionStaffMemberName').value=x.staffMemberName||'';
  document.getElementById('editSessionRerunMinutes').value=x.rerunMinutes||0;
  document.getElementById('editSessionRerunReason').value=x.rerunReason||'';
  updateEditSessionLengthTotal();
  let newSignup=x.newSignup===true||x.newSignup==='Yes';
  document.getElementById('editSessionSignup').checked=newSignup;
  document.getElementById('editBlockBookingRow').style.display=newSignup?'flex':'none';
  document.getElementById('editSessionBlockBooking').checked=x.purchasedBlockBooking===true||x.purchasedBlockBooking==='Yes';
  let type=normalizeSessionType(x);
  document.getElementById('editSessionRlt').checked=type==='Red Light Therapy';
  document.getElementById('editSessionHybrid').checked=type==='Hybrid';
  document.getElementById('editSessionError').style.display='none';
  document.getElementById('editSessionModal').classList.add('show');
}
function closeDailySessionEdit(){document.getElementById('editSessionModal').classList.remove('show');editingDailySessionId=null}
async function saveDailySessionEdit(){
  if(!editingDailySessionId)return;
  let date=document.getElementById('editSessionDate').value,
      cashMin=+document.getElementById('editSessionCashMinutes').value||0,
      cardMin=+document.getElementById('editSessionCardMinutes').value||0,
      accountMin=+document.getElementById('editSessionAccountMinutes').value||0,
      freeMin=+document.getElementById('editSessionFreeMinutes').value||0,
      staffMin=+document.getElementById('editSessionStaffMinutes').value||0,
      staffMemberName=document.getElementById('editSessionStaffMemberName').value.trim(),
      rerunMin=+document.getElementById('editSessionRerunMinutes').value||0,
      rerunReason=document.getElementById('editSessionRerunReason').value,
      length=cashMin+cardMin+accountMin+freeMin+staffMin+rerunMin,
      newSignup=document.getElementById('editSessionSignup').checked,
      purchasedBlock=document.getElementById('editSessionBlockBooking').checked,
      rlt=document.getElementById('editSessionRlt').checked,
      hybrid=document.getElementById('editSessionHybrid').checked,
      err=document.getElementById('editSessionError');
  err.style.display='none';
  if(!Number.isInteger(length)||length<1){err.textContent='Please enter minutes for at least one payment type.';err.style.display='block';return}
  if(!rlt&&!hybrid){err.textContent='Please select Red Light Therapy or Hybrid.';err.style.display='block';return}
  if(staffMin>0&&!staffMemberName){err.textContent='Please enter the Staff Member Name.';err.style.display='block';return}
  if(rerunMin>0&&!rerunReason){err.textContent='Please select a Rerun Reason.';err.style.display='block';return}
  try{
    let {error}=await sb.from('bed_sessions').update({
      session_date:date,session_length_minutes:length,cash_minutes:cashMin,card_minutes:cardMin,on_account_minutes:accountMin,
      free_minutes:freeMin,staff_minutes:staffMin,staff_member_name:staffMin>0?staffMemberName:null,
      rerun_minutes:rerunMin,rerun_reason:rerunMin>0?rerunReason:null,
      new_sign_up:newSignup,purchased_block_booking:purchasedBlock,session_type:rlt?'Red Light Therapy':'Hybrid',
      payg_minutes:cashMin+cardMin
    }).eq('id',editingDailySessionId);
    if(error)throw error;
    let key=document.getElementById('dailySessionsDatePicker')?.value||date;
    closeDailySessionEdit();
    await loadLiveData();renderAll();renderDailySessionsPage(key);
  }catch(e){err.textContent=e.message||'Could not save changes.';err.style.display='block'}
}
async function deleteDailySessionFromEdit(){
  if(!editingDailySessionId)return;
  let row=(data.bedSessions||[]).find(x=>String(x.id)===String(editingDailySessionId));
  if(!row)return alert('The session could not be found.');
  if(!confirm(`Delete the ${row.length}-minute session logged at ${row.time||'this time'} on ${formatBedSessionsDate(row.date)}?\n\nThis cannot be undone.`))return;
  let result=await deleteBedSessionFromHistory(editingDailySessionId);
  if(!result?.ok)return alert('Could not delete the session: '+(result?.error||'Unknown error.'));
  let key=document.getElementById('dailySessionsDatePicker')?.value||row.date||localDateKey();
  closeDailySessionEdit();
  renderDailySessionsPage(key);
}
function resetBedSessionForm(){
  let today=localDateKey();
  document.getElementById('sessionDate').value=today;
  document.getElementById('sessionDateDisplay').value=formatSunbedDisplayDate(today);
  document.getElementById('sessionCashMinutes').value='';
  document.getElementById('sessionCardMinutes').value='';
  document.getElementById('sessionAccountMinutes').value='';
  document.getElementById('sessionFreeMinutes').value='';
  document.getElementById('sessionStaffMinutes').value='';
  document.getElementById('sessionStaffMemberName').value='';
  document.getElementById('staffMemberNameRow').style.display='none';
  document.getElementById('sessionRerunMinutes').value='';
  document.getElementById('sessionRerunReason').value='';
  document.getElementById('rerunReasonRow').style.display='none';
  document.getElementById('sessionLength').value='';
  document.getElementById('sessionPayment').value='Account Minutes';
  document.getElementById('sessionSignup').checked=false;
  document.getElementById('sessionBlockBooking').checked=false;
  document.getElementById('blockBookingRow').style.display='none';
  document.getElementById('sessionRlt').checked=false;
  document.getElementById('sessionHybrid').checked=false;
  clearSessionCustomer();
  pendingPaygSplit=null;
}
function findRecentDuplicateSession(customerId,date,cash,card,account,free,staff,rerun,sessionType,newSignup,purchasedBlock){
  let cutoff=Date.now()-2*60*1000;
  return (data.bedSessions||[]).find(x=>
    (x.customerId||null)===(customerId||null)&&
    x.date===date&&
    (+x.cashMinutes||0)===cash&&(+x.cardMinutes||0)===card&&(+x.accountMinutes||0)===account&&
    (+x.freeMinutes||0)===free&&(+x.staffMinutes||0)===staff&&(+x.rerunMinutes||0)===rerun&&
    x.sessionType===sessionType&&
    (x.newSignup===true||x.newSignup==='Yes')===newSignup&&
    (x.purchasedBlockBooking===true||x.purchasedBlockBooking==='Yes')===purchasedBlock&&
    x.createdAt&&new Date(x.createdAt).getTime()>=cutoff
  );
}
async function recordBedSession(){
  if(!(await requireStaffSignIn()))return;
 let date=document.getElementById('sessionDate').value||localDateKey(),customerId=document.getElementById('sessionCustomerId').value||null,c=data.customers.find(x=>x.id===customerId),
     cashMin=+document.getElementById('sessionCashMinutes').value||0,
     cardMin=+document.getElementById('sessionCardMinutes').value||0,
     accountMin=+document.getElementById('sessionAccountMinutes').value||0,
     freeMin=+document.getElementById('sessionFreeMinutes').value||0,
     staffMin=+document.getElementById('sessionStaffMinutes').value||0,
     staffMemberName=document.getElementById('sessionStaffMemberName').value.trim(),
     rerunMin=+document.getElementById('sessionRerunMinutes').value||0,
     rerunReason=document.getElementById('sessionRerunReason').value,
     subscriberMin=+document.getElementById('sessionSubscriberMinutes').value||0,
     bookedMin=+document.getElementById('sessionBookedMinutes').value||0,
     fulfilsBookingId=document.getElementById('sessionFulfillsBookingId').value||null,
     length=cashMin+cardMin+accountMin+freeMin+staffMin+rerunMin+subscriberMin+bookedMin,
     payment=document.getElementById('sessionPayment').value,newSignup=document.getElementById('sessionSignup').checked,purchasedBlock=document.getElementById('sessionBlockBooking').checked,rlt=document.getElementById('sessionRlt').checked,hybrid=document.getElementById('sessionHybrid').checked;
 if(!Number.isInteger(length)||length<1)return alert('Please enter minutes for at least one payment type.');if(!rlt&&!hybrid)return alert('Please select Red Light Therapy or Hybrid.');
 if(staffMin>0&&!staffMemberName)return alert('Please enter the Staff Member Name.');
 if(rerunMin>0&&!rerunReason)return alert('Please select a Rerun Reason.');
 let sessionTypeValue=rlt?'Red Light Therapy':'Hybrid';
 {let alreadyToday=subscriberAlreadyHadSessionMessage(customerId,date);if(alreadyToday)return alert(alreadyToday);}
 if(findRecentDuplicateSession(customerId,date,cashMin,cardMin,accountMin,freeMin,staffMin,rerunMin,sessionTypeValue,newSignup,purchasedBlock)){
   if(!confirm('This exact session has just been recorded, for the same user and amount of minutes. Do you want to proceed?'))return;
 }
 if(!c){
   let payload={session_date:date,session_time:new Date().toTimeString().slice(0,8),session_length_minutes:length,cash_minutes:cashMin,card_minutes:cardMin,on_account_minutes:accountMin,free_minutes:freeMin,staff_minutes:staffMin,staff_member_name:staffMin>0?staffMemberName:null,rerun_minutes:rerunMin,rerun_reason:rerunMin>0?rerunReason:null,payment_type:payment,new_sign_up:newSignup,purchased_block_booking:purchasedBlock,session_type:rlt?'Red Light Therapy':'Hybrid',account_minutes_used:0,payg_minutes:cashMin+cardMin,subscriber_minutes:subscriberMin,booked_minutes:bookedMin};
   let {error}=await sb.from('bed_sessions').insert(payload);
   if(error)return alert(error.message);

   // Confirm immediately after Supabase has created the record.
   // Do not make the user wait for the full REVIBE refresh.
   resetBedSessionForm();
   showSessionLoggedConfirmation(date);

   try{
     await loadLiveData();
     renderBedTracker();
     // renderBedTracker may rebuild the panel, so surface confirmation again
     // on the refreshed DOM for the remainder of the 2-second confirmation.
     showSessionLoggedConfirmation(date);
   }catch(refreshError){
     console.error('Session saved but REVIBE refresh failed:',refreshError);
   }
   return
 }
 let age=ageFromDob(c.dob);if(hybrid&&age<18)return alert('CUSTOMER IS BELOW 18 AND IS NOT ALLOWED TO USE UV.');if(hybrid&&age<25&&!c.idChecked)alert('Customer has not had ID checked and is under 25. This is not a blocker, just a note to user. Close to continue');if(hybrid&&!c.uvAllowed)return alert('This Customer can not use UV. Please check their Customer record to see why.');
 if(accountMin>c.minutesLeft){document.getElementById('insufficientMessage').textContent=`Customer has ${c.minutesLeft} minutes left but this session requires ${accountMin} minutes from account.`;document.getElementById('insufficientMinutesModal').classList.add('show');return}
 let recPct=paygPartnerPercent(customerId,sessionPartnerApply,cashMin,cardMin);
 let {data:bal,error}=await sb.rpc(recPct>0?'record_customer_bed_session_v3':'record_customer_bed_session_v2',{...(recPct>0?{p_partner_discount_percent:recPct}:{}),p_customer:customerId,p_session_date:date,p_cash_minutes:cashMin,p_card_minutes:cardMin,p_account_minutes:accountMin,p_free_minutes:freeMin,p_staff_minutes:staffMin,p_staff_member_name:staffMin>0?staffMemberName:null,p_rerun_minutes:rerunMin,p_rerun_reason:rerunMin>0?rerunReason:null,p_new_sign_up:newSignup,p_purchased_block_booking:purchasedBlock,p_session_type:sessionTypeValue,p_subscriber_minutes:subscriberMin,p_booked_minutes:bookedMin,p_fulfils_booking_id:fulfilsBookingId});
 if(error)return alert(error.message);

 resetBedSessionForm();
 showSessionLoggedConfirmation(date);

 try{
   await loadLiveData();
   renderBedTracker();
   renderCustomers();
   showSessionLoggedConfirmation(date);
 }catch(refreshError){
   console.error('Session saved but REVIBE refresh failed:',refreshError);
 }
}
