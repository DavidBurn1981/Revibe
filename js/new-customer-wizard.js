// ==================== NEW CUSTOMER WIZARD ====================
let wizCustomerId=null;
let wizSelectedSkinType=null;
let wizUvAllowedManuallySet=false;
let wizPurchaseSelection={treatments:[],glowStudio:[]};
let wizPartnerApply=true;
let wizSessionPartnerApply=true;
function wizToggleSessionPartner(on){wizSessionPartnerApply=!!on;wizUpdateSessionLengthTotal()}
function wizDiscount(){let d=customerPartnerDiscount(wizCustomerId);return d&&wizPartnerApply?d:null}
function wizTogglePartner(on){wizPartnerApply=!!on;wizRenderPurchaseLists()}
let wizBoughtBlockMinutes=false;
let wizCurrentPurchaseCategory=null;
let wizSessionBackTarget='purchaseAsk';
let wizCreatedAccountNumber='';
let wizPortalDone=false,wizPortalBusy=false;
const WIZ_DEFAULT_TEMP_PASSWORD='12345678';

let wizMode='new';
let wizNoSessionMode=false;
function wizIsExistingFlow(){return wizMode==='existing'||wizMode==='existing-booking'}
function wizGetStepOrder(){
  if(wizMode==='new'&&wizNoSessionMode)return ['personal','id','skin','portal'];
  return wizIsExistingFlow()
    ? ['selectCustomer','purchaseAsk','purchase','payment','sessionType','sessionMinutes']
    : ['personal','id','skin','portal','purchaseAsk','purchase','payment','sessionType','sessionMinutes'];
}
function wizGetChevronGroups(){
  if(wizMode==='new'&&wizNoSessionMode)return [{label:'Setup Customer',keys:['personal','id','skin','portal']}];
  return wizIsExistingFlow()
    ? [{label:'Select Customer',keys:['selectCustomer']},{label:'Any Purchases',keys:['purchaseAsk','purchase','payment']},{label:'Session',keys:['sessionType','sessionMinutes']}]
    : [{label:'Setup Customer',keys:['personal','id','skin','portal']},{label:'Any Purchases',keys:['purchaseAsk','purchase','payment']},{label:'Session',keys:['sessionType','sessionMinutes']}];
}
const WIZ_STEP_LABELS={personal:'Personal Info',id:'ID Checks',skin:'Skin Assessment',portal:'Portal Set Up',selectCustomer:'Select Customer',purchaseAsk:'Purchase?',purchase:'Purchase',payment:'Payment',sessionType:'Session Type',sessionMinutes:'Session Minutes'};
const WIZ_STEP_PHASE_CLASS={personal:'phase-account',id:'phase-account',skin:'phase-account',portal:'phase-account',selectCustomer:'phase-account',purchaseAsk:'phase-purchase',purchase:'phase-purchase',payment:'phase-purchase',sessionType:'phase-session',sessionMinutes:'phase-session'};
function wizRenderChevrons(currentKey){
  let stepOrder=wizGetStepOrder(),currentIndex=stepOrder.indexOf(currentKey),groups=wizGetChevronGroups();
  let labelsHtml=groups.map(g=>`<div class='wizardChevronGroupLabel' style='flex-grow:${g.keys.length}'>${g.label}</div>`).join('');
  let chevronsHtml=stepOrder.map((key,i)=>
    `<div class='wizardChevron ${WIZ_STEP_PHASE_CLASS[key]} ${i===currentIndex?'active':i<currentIndex?'done':''}'>${i+1}. ${WIZ_STEP_LABELS[key]}</div>`
  ).join('');
  document.getElementById('wizardChevrons').innerHTML=`<div class='wizardChevronLabels'>${labelsHtml}</div><div class='wizardChevronRow'>${chevronsHtml}</div>`;
}

function openNewCustomerWizard(){
  wizMode='new';
  wizNoSessionMode=false;
  document.getElementById('wizModalTitle').textContent='Process New Customer';
  wizCustomerId=null;
  wizUvAllowedManuallySet=false;
  wizSelectedSkinType=null;
  wizPurchaseSelection={treatments:[],glowStudio:[]};manualReset('wiz');
  wizBoughtBlockMinutes=false;
  wizSessionBackTarget='purchaseAsk';
  ['wizFirst','wizLast','wizPhone','wizEmail','wizAddress','wizDob','wizIdDate','wizHealthNotes'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('wizBedUse').value='Hybrid';
  document.getElementById('wizBedUse2').value='Hybrid';
  document.getElementById('wizPreferredBed').value='Any Bed';
  document.getElementById('wizWaiverSigned').value='false';
  document.getElementById('wizNewWaiverSigned').value='false';
  wizResetPartnerFields();
  document.getElementById('wizIdChecked').value='false';
  document.getElementById('wizUvAllowed').value='false';
  wizUpdateUvAllowedColour();
  document.querySelectorAll('.wizVerifiedByCheck').forEach(el=>el.checked=false);
  document.getElementById('wizVerifiedByRow').style.display='none';
  document.querySelectorAll('#wizSkin .skinTypeBtn').forEach(b=>b.classList.remove('selected'));
  document.getElementById('wizPersonalError').style.display='none';
  document.getElementById('wizSkinError').style.display='none';
  document.getElementById('wizPurchaseError').style.display='none';
  document.getElementById('wizPaymentError').style.display='none';
  document.getElementById('wizSessionError').style.display='none';
  document.getElementById('wizSessionTypeError').style.display='none';
  document.getElementById('wizSessionRlt').checked=false;
  document.getElementById('wizSessionHybrid').checked=false;
  ['wizSessionCashMinutes','wizSessionCardMinutes','wizSessionAccountMinutes','wizSessionFreeMinutes','wizSessionStaffMinutes','wizSessionRerunMinutes','wizSessionStaffMemberName','wizSessionSubscriberMinutes','wizSessionBookedMinutes'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('wizSessionBookedMinutes').readOnly=false;
  document.getElementById('wizSessionBookedRow').style.display='none';
  document.getElementById('wizSessionBookedHint').style.display='none';
  document.getElementById('wizSessionFulfillsBookingId').value='';
  wizRenderPurchaseLists();
  wizGoTo('personal');
  document.getElementById('newCustomerWizardModal').classList.add('show');
}
function openNewCustomerWizardNoSession(){
  openNewCustomerWizard();
  wizNoSessionMode=true;
  document.getElementById('wizModalTitle').textContent='Create New Customer';
  wizGoTo('personal');
}
function openExistingCustomerWizard(){
  wizMode='existing';
  document.getElementById('wizModalTitle').textContent='Process Existing Customer (Walk In)';
  wizCustomerId=null;
  wizPurchaseSelection={treatments:[],glowStudio:[]};manualReset('wiz');
  wizBoughtBlockMinutes=false;
  wizSessionBackTarget='purchaseAsk';
  document.getElementById('wizAccountCreatedSub').textContent='';
  document.getElementById('wizSelectCustomerSearch').value='';
  document.getElementById('wizSelectCustomerSearch').style.display='block';
  document.getElementById('wizSelectedCustomerId').value='';
  document.getElementById('wizSelectCustomerSelected').style.display='none';
  document.getElementById('wizSelectCustomerBalance').innerHTML='Select a customer to see their account details.';
  document.getElementById('wizSelectCustomerError').style.display='none';
  document.getElementById('wizPurchaseError').style.display='none';
  document.getElementById('wizPaymentError').style.display='none';
  document.getElementById('wizSessionError').style.display='none';
  document.getElementById('wizSessionTypeError').style.display='none';
  document.getElementById('wizSessionRlt').checked=false;
  document.getElementById('wizSessionHybrid').checked=false;
  ['wizSessionCashMinutes','wizSessionCardMinutes','wizSessionAccountMinutes','wizSessionFreeMinutes','wizSessionStaffMinutes','wizSessionRerunMinutes','wizSessionStaffMemberName','wizSessionSubscriberMinutes','wizSessionBookedMinutes'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('wizSessionBookedMinutes').readOnly=false;
  document.getElementById('wizSessionBookedRow').style.display='none';
  document.getElementById('wizSessionBookedHint').style.display='none';
  document.getElementById('wizSessionFulfillsBookingId').value='';
  wizRenderPurchaseLists();
  wizGoTo('selectCustomer');
  document.getElementById('newCustomerWizardModal').classList.add('show');
}
// Exact copy of the Walk In flow above, as a separate entry point ready for
// the booking-specific differences to be layered on afterwards. wizMode is
// set to 'existing-booking' (not 'existing') so those future changes can
// target this flow specifically without touching Walk In at all.
function openExistingCustomerWizardBooking(){
  wizMode='existing-booking';
  document.getElementById('wizModalTitle').textContent='Process Existing Customer (Booking)';
  wizCustomerId=null;
  wizPurchaseSelection={treatments:[],glowStudio:[]};manualReset('wiz');
  wizBoughtBlockMinutes=false;
  wizSessionBackTarget='purchaseAsk';
  document.getElementById('wizAccountCreatedSub').textContent='';
  document.getElementById('wizSelectCustomerSearch').value='';
  document.getElementById('wizSelectCustomerSearch').style.display='block';
  document.getElementById('wizSelectedCustomerId').value='';
  document.getElementById('wizSelectCustomerSelected').style.display='none';
  document.getElementById('wizSelectCustomerBalance').innerHTML='Select a customer to see their account details.';
  document.getElementById('wizSelectCustomerError').style.display='none';
  document.getElementById('wizPurchaseError').style.display='none';
  document.getElementById('wizPaymentError').style.display='none';
  document.getElementById('wizSessionError').style.display='none';
  document.getElementById('wizSessionTypeError').style.display='none';
  document.getElementById('wizSessionRlt').checked=false;
  document.getElementById('wizSessionHybrid').checked=false;
  ['wizSessionCashMinutes','wizSessionCardMinutes','wizSessionAccountMinutes','wizSessionFreeMinutes','wizSessionStaffMinutes','wizSessionRerunMinutes','wizSessionStaffMemberName','wizSessionSubscriberMinutes','wizSessionBookedMinutes'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('wizSessionBookedMinutes').readOnly=false;
  document.getElementById('wizSessionBookedRow').style.display='none';
  document.getElementById('wizSessionBookedHint').style.display='none';
  document.getElementById('wizSessionFulfillsBookingId').value='';
  wizRenderPurchaseLists();
  wizGoTo('selectCustomer');
  document.getElementById('newCustomerWizardModal').classList.add('show');
}
function exitNewCustomerWizard(){
  let onCompleteScreen=document.getElementById('wizComplete').style.display!=='none';
  if(!onCompleteScreen){
    if(!confirm(wizCustomerId
      ? 'Exit this journey? The customer account already created will be kept, but anything not yet confirmed on the current step will be lost.'
      : 'Exit this journey? Nothing has been saved yet.'))return;
  }
  document.getElementById('newCustomerWizardModal').classList.remove('show');
}
const WIZ_STEP_IDS={personal:'wizPersonal',id:'wizId',skin:'wizSkin',portal:'wizPortal',selectCustomer:'wizSelectCustomer',purchaseAsk:'wizPurchaseAsk',purchase:'wizPurchase',payment:'wizPayment',sessionType:'wizSessionType',sessionMinutes:'wizSessionMinutes',complete:'wizComplete'};
function wizGoTo(stepKey){
  Object.values(WIZ_STEP_IDS).forEach(id=>{document.getElementById(id).style.display='none'});
  document.getElementById(WIZ_STEP_IDS[stepKey]).style.display='block';
  wizRenderChevrons(stepKey);
  if(stepKey==='portal')wizPortalInit();
  if(stepKey==='purchaseAsk')document.getElementById('wizAccountCreatedBanner').style.display=wizMode==='new'?'block':'none';
  if(stepKey==='sessionType')wizSessionBackTarget=wizCustomerId&&wizPurchaseSelection.treatments.length+wizPurchaseSelection.glowStudio.length>0?'payment':'purchaseAsk';
  if(stepKey==='purchase'){wizPartnerApply=true;wizRenderPurchaseLists()}
  if(stepKey==='sessionMinutes'){wizSessionPartnerApply=true;wizRenderSessionCustomerBalance();wizUpdateSessionMinutesFieldVisibility();}
}
function wizUpdateSessionMinutesFieldVisibility(){
  let accountWrap=document.getElementById('wizSessionAccountMinutesWrap'),subscriberWrap=document.getElementById('wizSessionSubscriberMinutesWrap');
  if(!accountWrap||!subscriberWrap)return;
  if(wizMode!=='existing'){accountWrap.style.display='block';subscriberWrap.style.display='block';return}
  let c=data.customers.find(x=>x.id===wizCustomerId),isSubscriber=c&&c.subscriptionStatus==='Subscriber';
  accountWrap.style.display=isSubscriber?'none':'block';
  subscriberWrap.style.display=isSubscriber?'block':'none';
}
function wizRenderSessionCustomerBalance(){
  wizRenderCustomerBalanceInto('wizSessionCustomerBalance',wizMode==='new'||wizMode==='existing-booking'||wizMode==='existing');
}
function wizRenderCustomerBalanceInto(elId,reduced){
  let c=data.customers.find(x=>x.id===wizCustomerId),el=document.getElementById(elId);
  if(!c){el.innerHTML='';return}
  let uvAllowed=!!c.uvAllowed;
  let uvHtml=uvAllowed?`<span style='color:var(--green);font-weight:800'>UV Allowed: Yes</span>`:`<span style='color:#ff3131;font-weight:800'>UV Allowed: No</span>`;
  let warningHtml=uvAllowed?'':`<div style='color:#ff3131;font-weight:900;margin-top:4px'>UV IS SET TO NOT ALLOWED FOR THIS CUSTOMER</div>`;
  el.innerHTML=reduced
    ? `<div>${c.minutesLeft} minutes left on account.</div>${warningHtml}${subscriberStatusBadgeHtml(c)}`
    : `<div>${c.minutesLeft} minutes left on account.</div><div>Bed Use: ${escapeHtml(c.bedUse||'Hybrid')}</div><div>Preferred Bed: ${escapeHtml(c.preferredBed||'Any Bed')}</div><div>${uvHtml}</div>${warningHtml}${subscriberStatusBadgeHtml(c)}`;
}
function wizHideSelectCustomerResultsDelayed(){
  setTimeout(()=>{document.getElementById('wizSelectCustomerResults').style.display='none'},150);
}
function wizSearchSelectCustomer(){
  let q=document.getElementById('wizSelectCustomerSearch').value.trim().toLowerCase();
  let results=document.getElementById('wizSelectCustomerResults');
  if(!q){results.style.display='none';results.innerHTML='';return}
  let matches=(data.customers||[]).filter(c=>c.active!==false&&`${c.firstName} ${c.lastName}`.toLowerCase().includes(q)).slice(0,8);
  results.innerHTML=matches.length
    ? matches.map(c=>`<div class='customerSearchResultRow' onmousedown="event.preventDefault();wizPickSelectCustomer('${c.id}')"><b>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)}</b><div class='sub'>${escapeHtml(c.accountNumber)}</div></div>`).join('')
    : `<div class='customerSearchResultRow muted'>No matching customers.</div>`;
  results.style.display='block';
}
// Big red pop-up when an existing customer's last session was 21 or more days ago.
const LAPSED_CUSTOMER_DAYS=21;
function showLapsedCustomerPopup(id){
  let c=(data.customers||[]).find(x=>x.id===id);if(!c)return;
  let last=null;
  (data.bedSessions||[]).forEach(x=>{if(x.customerId===id&&x.date&&(!last||x.date>last))last=x.date});
  if(!last)return;
  let dn=k=>{let [y,m,d]=k.split('-').map(Number);return Math.round(Date.UTC(y,m-1,d)/86400000)};
  let days=dn(localDateKey())-dn(last);
  if(days<LAPSED_CUSTOMER_DAYS)return;
  document.getElementById('lapsedCustomerName').textContent=`${c.firstName} ${c.lastName}`;
  document.getElementById('lapsedCustomerDetail').textContent=`Last session: ${new Date(last+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})} (${days} days ago)`;
  document.getElementById('lapsedCustomerModal').classList.add('show');
}
function wizPickSelectCustomer(id){
  let c=(data.customers||[]).find(x=>x.id===id);if(!c)return;
  wizCustomerId=id;
  document.getElementById('wizSelectedCustomerId').value=id;
  document.getElementById('wizSelectCustomerSearch').style.display='none';
  document.getElementById('wizSelectCustomerResults').style.display='none';
  document.getElementById('wizSelectCustomerResults').innerHTML='';
  let selectedDiv=document.getElementById('wizSelectCustomerSelected');
  selectedDiv.innerHTML=`<span>${escapeHtml(c.firstName)} ${escapeHtml(c.lastName)} (${escapeHtml(c.accountNumber)})</span><button type='button' onclick='wizClearSelectCustomer()'>✕</button>`;
  selectedDiv.style.display='flex';
  wizRenderCustomerBalanceInto('wizSelectCustomerBalance');
  document.getElementById('wizSelectCustomerError').style.display='none';
  if(!c.waiverSignedPresent)alert('Customer does not have a waiver in place yet. Please ask them to do it before continuing');
  checkExistingCustomerUsageWarning(id);
  checkSevenDayStreakWarning(id);
  showLapsedCustomerPopup(id);
  {let alreadyToday=subscriberAlreadyHadSessionMessage(id,localDateKey());if(alreadyToday)alert(alreadyToday);}
  if(wizMode==='existing-booking')wizCheckBookingForCustomer(id);
  else applyTodaysBookingAutofill(id,'wizSession');
}
let wizPendingBookingConfirm=null;
function wizCheckBookingForCustomer(customerId){
  let today=localDateKey();
  let booking=(data.sunbedBookings||[]).find(b=>b.customerId===customerId&&b.date===today&&b.status==='Booked'&&!b.fulfilledBySessionId);
  document.getElementById('wizSessionFulfillsBookingId').value='';
  document.getElementById('wizSessionBookedMinutes').readOnly=false;
  document.getElementById('wizSessionBookedRow').style.display='none';
  document.getElementById('wizSessionBookedHint').style.display='none';
  if(!booking){
    wizPendingBookingConfirm=null;
    alert('Customer has no booking for today, use walk in flow');
    return;
  }
  wizPendingBookingConfirm=booking;
  document.getElementById('wizConfirmBookingText').textContent=`This customer has a booking today at ${booking.time} on ${booking.bed} (${booking.sessionType}, ${booking.length} minutes). Is this the booking you're processing?`;
  document.getElementById('wizConfirmBookingModal').classList.add('show');
}
function wizConfirmBookingYes(){
  let booking=wizPendingBookingConfirm;if(!booking)return;
  document.getElementById('wizConfirmBookingModal').classList.remove('show');
  let c=(data.customers||[]).find(x=>x.id===wizCustomerId);
  let isSubscriber=c&&c.subscriptionStatus==='Subscriber';
  document.getElementById('wizSessionFulfillsBookingId').value=booking.id;
  let bookedRow=document.getElementById('wizSessionBookedRow');
  if(isSubscriber){
    document.getElementById('wizSessionSubscriberMinutes').value=booking.length;
    if(bookedRow)bookedRow.style.display='none';
  }else{
    document.getElementById('wizSessionBookedMinutes').value=booking.length;
    document.getElementById('wizSessionBookedMinutes').readOnly=true;
    if(bookedRow)bookedRow.style.display='';
  }
  let hint=document.getElementById('wizSessionBookedHint');
  hint.textContent=`Auto-filled from their ${booking.time} online booking (${booking.bed}).`;
  hint.style.display='block';
  if(booking.sessionType==='Red Light Therapy'){document.getElementById('wizSessionRlt').checked=true;document.getElementById('wizSessionHybrid').checked=false}
  else if(booking.sessionType){document.getElementById('wizSessionHybrid').checked=true;document.getElementById('wizSessionRlt').checked=false}
  wizUpdateSessionLengthTotal();
  wizPendingBookingConfirm=null;
}
function wizConfirmBookingNo(){
  document.getElementById('wizConfirmBookingModal').classList.remove('show');
  wizPendingBookingConfirm=null;
}
function wizClearSelectCustomer(){
  wizCustomerId=null;
  document.getElementById('wizSelectedCustomerId').value='';
  document.getElementById('wizSelectCustomerSearch').value='';
  document.getElementById('wizSelectCustomerSearch').style.display='block';
  document.getElementById('wizSelectCustomerSelected').style.display='none';
  document.getElementById('wizSelectCustomerBalance').innerHTML='Select a customer to see their account details.';
  document.getElementById('wizSessionFulfillsBookingId').value='';
  document.getElementById('wizSessionBookedHint').style.display='none';
  document.getElementById('wizSessionBookedRow').style.display='none';
  document.getElementById('wizSessionBookedMinutes').readOnly=false;
  // Clear any value auto-filled or typed in for the previous customer - it
  // must never silently carry over and get counted into this next one.
  document.getElementById('wizSessionBookedMinutes').value='';
  document.getElementById('wizSessionSubscriberMinutes').value='';
}
function wizSelectCustomerNext(){
  let err=document.getElementById('wizSelectCustomerError');err.style.display='none';
  if(!wizCustomerId){err.textContent='Please select a customer before continuing.';err.style.display='block';return}
  wizGoTo('purchaseAsk');
}
function wizGoToBeforeSession(){wizGoTo(wizSessionBackTarget)}

// --- Partner discount fields (Personal Info step) ---
function wizResetPartnerFields(){
  document.getElementById('wizApplyPartner').value='false';
  let sel=document.getElementById('wizPartnerId');
  sel.innerHTML=`<option value=''>Select partner...</option>`+(data.partnerDiscounts||[]).filter(p=>p.active).map(p=>`<option value='${p.id}'>${escapeHtml(p.name)} (${partnerPercentText(p.percent)})</option>`).join('');
  sel.value='';
  wizTogglePartnerField();
}
function wizTogglePartnerField(){document.getElementById('wizPartnerFieldWrap').style.display=document.getElementById('wizApplyPartner').value==='true'?'block':'none'}

// --- Personal Info ---
function wizStep1Next(){
  let first=document.getElementById('wizFirst').value.trim(),last=document.getElementById('wizLast').value.trim(),
      phone=document.getElementById('wizPhone').value.trim(),address=document.getElementById('wizAddress').value.trim(),
      email=document.getElementById('wizEmail').value.trim(),waiverSigned=document.getElementById('wizWaiverSigned').value==='true',
      err=document.getElementById('wizPersonalError');
  err.style.display='none';
  if(!first||!last){err.textContent='First name and last name are required.';err.style.display='block';return}
  if(!phone){err.textContent='Phone number is required.';err.style.display='block';return}
  if(!address){err.textContent='Address is required.';err.style.display='block';return}
  if(!waiverSigned){err.textContent='Waiver Signed and Present must be set to Yes before continuing.';err.style.display='block';return}
  if(document.getElementById('wizApplyPartner').value==='true'&&!document.getElementById('wizPartnerId').value){err.textContent='Please choose which Partner Discount applies, or set "Apply Partner Discount" to No.';err.style.display='block';return}
  if(!email){
    if(!confirm('Are you sure the customer will not provide an email address? You can continue without one.'))return;
  }
  wizGoTo('id');
}

// --- ID Checks ---
function wizUpdateUvAllowedColour(){
  let el=document.getElementById('wizUvAllowed');
  el.classList.toggle('uvYes',el.value==='true');
  el.classList.toggle('uvNo',el.value==='false');
}
function wizHandleDobChange(){
  let idChecked=document.getElementById('wizIdChecked').value==='true';
  document.getElementById('wizVerifiedByRow').style.display=idChecked?'block':'none';
  if(idChecked){
    if(!document.getElementById('wizIdDate').value)document.getElementById('wizIdDate').value=localDateKey();
  }else{
    document.getElementById('wizIdDate').value='';
  }
  let dob=document.getElementById('wizDob').value,age=ageFromDob(dob);
  if(idChecked&&age!==null&&age>=18&&!wizUvAllowedManuallySet)document.getElementById('wizUvAllowed').value='true';
  wizUpdateUvAllowedColour();
}
function wizCheckAgeWarnings(){
  let dob=document.getElementById('wizDob').value,age=ageFromDob(dob);
  if(!dob||age===null)return;
  if(age<18){
    document.getElementById('wizUvAllowed').value='false';
    wizUpdateUvAllowedColour();
    alert('This customer is under 18 and cannot have their account set to UV Allowed: Yes.');
  }else if(age<25){
    alert('Challenge 25, ask for ID');
  }
}

// --- Skin Assessment ---
function wizSyncBedUse(value){
  document.getElementById('wizBedUse').value=value;
  document.getElementById('wizBedUse2').value=value;
}
function wizGuardUvAllowedChange(){
  wizUvAllowedManuallySet=true;
  let dob=document.getElementById('wizDob').value,age=ageFromDob(dob);
  if(document.getElementById('wizUvAllowed').value==='true'&&age!==null&&age<18){
    document.getElementById('wizUvAllowed').value='false';
    alert('This customer is under 18 and their account can never be set to UV Allowed: Yes.');
  }
  wizUpdateUvAllowedColour();
}
function wizStep2Next(){
  wizGoTo('skin');
}
function wizSelectSkinType(type){
  wizSelectedSkinType=type;
  document.querySelectorAll('#wizSkin .skinTypeBtn').forEach(b=>b.classList.toggle('selected',+b.dataset.type===type));
}

// --- Create Account ---
async function wizCreateAccount(){
  let first=document.getElementById('wizFirst').value.trim(),last=document.getElementById('wizLast').value.trim(),
      dob=document.getElementById('wizDob').value,phone=document.getElementById('wizPhone').value.trim(),
      email=document.getElementById('wizEmail').value.trim(),address=document.getElementById('wizAddress').value.trim(),
      bedUse=document.getElementById('wizBedUse').value,preferredBed=document.getElementById('wizPreferredBed').value,
      waiverSigned=document.getElementById('wizWaiverSigned').value==='true',newWaiverSigned=document.getElementById('wizNewWaiverSigned').value==='true',
      idChecked=document.getElementById('wizIdChecked').value==='true',idCheckedDate=document.getElementById('wizIdDate').value||null,
      uvAllowed=document.getElementById('wizUvAllowed').value==='true',
      verifiedBy=idChecked?[...document.querySelectorAll('.wizVerifiedByCheck:checked')].map(el=>el.value):[],
      healthNotes=document.getElementById('wizHealthNotes').value.trim(),
      age=ageFromDob(dob),err=document.getElementById('wizSkinError');
  err.style.display='none';
  if(!first||!last){document.getElementById('wizPersonalError').textContent='First name and last name are required before creating the account.';document.getElementById('wizPersonalError').style.display='block';wizGoTo('personal');return}
  if(!dob){document.getElementById('wizIdError').textContent='Date of Birth is required before creating the account.';document.getElementById('wizIdError').style.display='block';wizGoTo('id');return}
  if(!wizSelectedSkinType){err.textContent='Please select a skin type before creating the account.';err.style.display='block';return}
  if(age<18){alert('CUSTOMER IS BELOW 18 AND CAN NOT BE A CUSTOMER.');return}
  let duplicate=(data.customers||[]).find(c=>c.dob===dob&&c.firstName.trim().toLowerCase()===first.toLowerCase()&&c.lastName.trim().toLowerCase()===last.toLowerCase());
  if(duplicate){showDuplicateCustomerModal(duplicate);return}
  let btn=document.getElementById('wizCreateAccountBtn');btn.disabled=true;btn.textContent='Creating...';
  try{
    let payload={first_name:first,last_name:last,date_of_birth:dob,phone_number:phone||null,email:email||null,address:address||null,
      intends_uv_or_injectables:true,id_checked:idChecked,id_checked_date:idCheckedDate,uv_allowed:uvAllowed,waiver_signed_present:waiverSigned,new_waiver_signed:newWaiverSigned,
      bed_use:bedUse,preferred_bed:preferredBed,bed_demo_provided:false,verified_by:verifiedBy,skin_type:wizSelectedSkinType,general_health_notes:healthNotes||null,
      apply_partner_discount:document.getElementById('wizApplyPartner').value==='true'&&!!document.getElementById('wizPartnerId').value,
      partner_discount_id:document.getElementById('wizApplyPartner').value==='true'?(document.getElementById('wizPartnerId').value||null):null};
    let {data:row,error}=await sb.from('customers').insert(payload).select().single();
    if(error){
      if(error.code==='23505'){
        await loadLiveData();
        let existing=(data.customers||[]).find(c=>c.dob===dob&&c.firstName.trim().toLowerCase()===first.toLowerCase()&&c.lastName.trim().toLowerCase()===last.toLowerCase());
        if(existing){showDuplicateCustomerModal(existing);return}
      }
      throw error;
    }
    wizCustomerId=row.id;
    await loadLiveData();renderCustomers();
    wizCreatedAccountNumber=row.account_number||'';
    document.getElementById('wizAccountCreatedSub').textContent=`${first} ${last}'s account has been created successfully (Account ${row.account_number||''}).`;
    wizGoTo('portal');
  }catch(e){err.textContent=e.message||'Could not create this account.';err.style.display='block'}
  finally{btn.disabled=false;btn.textContent='Create Account →'}
}

// --- Portal Set Up (new customers) ---
function wizPortalInit(){
  let c=(data.customers||[]).find(x=>x.id===wizCustomerId);
  wizPortalBusy=false;
  wizPortalDone=!!(c&&c.authUserId);
  document.getElementById('wizPortalAccountMsg').textContent=document.getElementById('wizAccountCreatedSub').textContent;
  document.getElementById('wizPortalEmail').value=(c&&c.email)||'';
  document.getElementById('wizPortalPassword').value=WIZ_DEFAULT_TEMP_PASSWORD;
  document.getElementById('wizPortalError').style.display='none';
  wizPortalRender();
}
function wizPortalRender(){
  document.getElementById('wizPortalDoneBox').style.display=wizPortalDone?'block':'none';
  let btn=document.getElementById('wizPortalSetupBtn');
  btn.disabled=wizPortalDone||wizPortalBusy;
  btn.textContent=wizPortalDone?'Portal Account Set Up ✓':wizPortalBusy?'Setting up...':'Setup Portal Account';
  document.getElementById('wizPortalEmail').readOnly=wizPortalDone;
  document.getElementById('wizPortalPassword').readOnly=wizPortalDone;
  document.getElementById('wizPortalNextBtn').textContent=wizNoSessionMode?'Finish ✓':'Next: Purchase →';
}
async function wizPortalSetup(){
  if(wizPortalDone||wizPortalBusy||!wizCustomerId)return;
  let err=document.getElementById('wizPortalError');err.style.display='none';
  let email=document.getElementById('wizPortalEmail').value.trim(),pw=document.getElementById('wizPortalPassword').value;
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){err.textContent='Please enter a valid email address for the customer.';err.style.display='block';return}
  if(!pw||pw.length<8){err.textContent='The temporary password must be at least 8 characters.';err.style.display='block';return}
  wizPortalBusy=true;wizPortalRender();
  try{
    let {data:result,error}=await sb.functions.invoke('wizard-portal-setup',{body:{customer_id:wizCustomerId,email,password:pw}});
    if(error){
      let info=null;try{if(error.context&&typeof error.context.json==='function')info=await error.context.json()}catch(_){}
      throw new Error((info&&info.error)||error.message||'Could not set up the portal account.');
    }
    if(result&&result.error)throw new Error(result.error);
    wizPortalDone=true;
    try{await loadLiveData();renderCustomers()}catch(e){console.error(e)}
  }catch(e){
    err.textContent=e.message||'Could not set up the portal account.';err.style.display='block';
  }finally{
    wizPortalBusy=false;wizPortalRender();
  }
}
function wizPortalNext(){
  if(wizPortalBusy)return;
  if(!wizPortalDone&&!confirm('The portal account has not been set up yet. Continue without it?'))return;
  if(wizNoSessionMode){
    let c=(data.customers||[]).find(x=>x.id===wizCustomerId);
    alert(`${c?c.firstName+' '+c.lastName+"'s":'The'} account has been created successfully (Account ${wizCreatedAccountNumber}). No session or purchase has been recorded.`);
    document.getElementById('newCustomerWizardModal').classList.remove('show');
    return;
  }
  wizGoTo('purchaseAsk');
}

// --- Purchase ---
function wizOpenBlockMinutesPurchase(){wizOpenPurchaseCategory('Block Minutes')}
function wizOpenTangiblesPurchase(){wizOpenPurchaseCategory('Tangible')}
function wizOpenGiftVouchersPurchase(){wizOpenPurchaseCategory('Gift Voucher')}
function wizOpenRltProgrammePurchase(){wizOpenPurchaseCategory('RLT Programme')}
function wizOpenPurchaseCategory(type){
  wizCurrentPurchaseCategory=type;
  let products=(data.tanningProducts||[]).filter(p=>p.type===type&&p.active!==false).sort((a,b)=>(a.minutes||0)-(b.minutes||0)||a.title.localeCompare(b.title));
  document.getElementById('purchaseProductModalTitle').textContent=type;
  document.getElementById('purchaseProductList').innerHTML=products.length
    ? products.map(p=>`<div class='purchaseProductRow' onclick="wizAddProductToPurchase('${p.id}')"><div><div class='title'>${escapeHtml(p.title)}</div>${p.minutes?`<div class='sub'>${p.minutes} minutes</div>`:''}</div><div class='price'>£${(+p.price||0).toFixed(2)}</div></div>`).join('')
    : `<div class='muted' style='text-align:center;padding:20px'>No ${escapeHtml(type)} products are set up yet.</div>`;
  document.getElementById('purchaseProductModal').classList.add('show');
}
function wizAddProductToPurchase(id){
  let p=(data.tanningProducts||[]).find(x=>x.id===id);if(!p)return;
  let targetListPreCheck=p.cardMachine==='Treatment Card'?wizPurchaseSelection.treatments:wizPurchaseSelection.glowStudio;
  if(p.grantsUnlimitedPass&&targetListPreCheck.some(item=>item.productId===p.id)){
    alert('Only one 1 Week Pass can be purchased at a time.');
    return;
  }
  if(p.grantsUnlimitedPass){
    let c=(data.customers||[]).find(x=>x.id===wizCustomerId);
    if(c&&c.subscriptionStatus==='Subscriber'){
      alert('This product can not be purchased until your current 7 day pass has expired');
      return;
    }
    alert(`Please ensure the customer understands that they can:\n\n- Only use the beds once per day\n- Book a maximum of 15 minutes per session for the duration of the pass\n\nYou can continue processing the purchase once they understand this.`);
  }
  let entry={productId:p.id,title:p.title,price:+p.price||0,listPrice:+p.price||0,productType:p.type,cardMachine:p.cardMachine||'Sunbed Card',minutes:+p.minutes||0,grantsUnlimitedPass:!!p.grantsUnlimitedPass,unlimitedPassDays:p.unlimitedPassDays||null};
  let targetList=entry.cardMachine==='Treatment Card'?wizPurchaseSelection.treatments:wizPurchaseSelection.glowStudio;
  let alreadyInCart=targetList.some(item=>item.productId===entry.productId);
  if(alreadyInCart&&!confirm(`"${p.title}" is already in the cart. Add it again?`))return;
  targetList.push(entry);
  wizRenderPurchaseLists();
  closePurchaseProductModal();
}
function wizRemovePurchaseItem(list,index){
  wizPurchaseSelection[list].splice(index,1);
  wizRenderPurchaseLists();
}
function wizRenderPurchaseLists(){
  {let disc=wizDiscount(),all=[...wizPurchaseSelection.treatments,...wizPurchaseSelection.glowStudio];renderBasketTotals('wiz',wizPurchaseSelection.treatments,wizPurchaseSelection.glowStudio,disc,['wizPurchaseTotalTreatments','wizPurchaseTotalGlowStudio'],['wizPayableTreatments','wizPayableGlowStudio']);let box=document.getElementById('wizPartnerBox');if(box)box.innerHTML=partnerBoxHtml(customerPartnerDiscount(wizCustomerId),wizPartnerApply,'wizTogglePartner',partnerBasketSaving(all))}
  let treatmentsList=document.getElementById('wizPurchaseListTreatments'),glowStudioList=document.getElementById('wizPurchaseListGlowStudio');
  if(!treatmentsList||!glowStudioList)return;
  let renderRow=(item,list,index)=>`<div class='purchaseItemRow'><div class='title'>${escapeHtml(item.title)}</div><div class='right'><div class='price'>${partnerRowPriceHtml(item)}</div><button type='button' class='purchaseItemRemove' onclick="wizRemovePurchaseItem('${list}',${index})">✕</button></div></div>`;
  treatmentsList.innerHTML=wizPurchaseSelection.treatments.length
    ? wizPurchaseSelection.treatments.map((item,i)=>renderRow(item,'treatments',i)).join('')
    : `<div class='purchaseListEmpty'>No items added yet.</div>`;
  glowStudioList.innerHTML=wizPurchaseSelection.glowStudio.length
    ? wizPurchaseSelection.glowStudio.map((item,i)=>renderRow(item,'glowStudio',i)).join('')
    : `<div class='purchaseListEmpty'>No items added yet.</div>`;
  let treatmentsTotal=wizPurchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=wizPurchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0);
}

// --- Payment ---
function wizGoToPayment(){
  let err=document.getElementById('wizPurchaseError');err.style.display='none';
  let allItems=[...wizPurchaseSelection.treatments,...wizPurchaseSelection.glowStudio];
  if(!allItems.length){err.textContent='Please add at least one item before processing.';err.style.display='block';return}
  {let me=manualValidate('wiz');if(me){err.textContent=me;err.style.display='block';return}}
  let treatmentsTotal=wizPurchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=wizPurchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0);
  document.getElementById('wizPpGlowStudioDue').textContent=`£${glowStudioTotal.toFixed(2)}`;
  document.getElementById('wizPpTreatmentsDue').textContent=`£${treatmentsTotal.toFixed(2)}`;
  ['wizPpGlowStudioCard','wizPpGlowStudioCash','wizPpTreatmentsCard','wizPpTreatmentsCash'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('wizPpGlowStudioCheck').textContent='';
  document.getElementById('wizPpTreatmentsCheck').textContent='';
  document.getElementById('wizAmountBeingPaid').textContent='£0.00';
  document.getElementById('wizChangeCalculator').style.display='none';
  document.getElementById('wizChangeCashGiven').value='';
  document.getElementById('wizChangeDue').textContent='£0.00';
  document.getElementById('wizChangeDue').style.color='';
  document.getElementById('wizPaymentError').style.display='none';
  wizGoTo('payment');
}
function wizHalfMatchesDue(cardId,cashId,dueEl){
  let card=pence(document.getElementById(cardId).value),cash=pence(document.getElementById(cashId).value),
      due=pence(dueEl.textContent.replace('£',''));
  return card+cash===due;
}
function wizUpdatePaymentSplitStatus(){
  let glowCard=+document.getElementById('wizPpGlowStudioCard').value||0,glowCash=+document.getElementById('wizPpGlowStudioCash').value||0,
      treatCard=+document.getElementById('wizPpTreatmentsCard').value||0,treatCash=+document.getElementById('wizPpTreatmentsCash').value||0;
  let glowDue=pence(document.getElementById('wizPpGlowStudioDue').textContent.replace('£','')),
      treatDue=pence(document.getElementById('wizPpTreatmentsDue').textContent.replace('£',''));
  let glowEntered=pence(glowCard)+pence(glowCash),treatEntered=pence(treatCard)+pence(treatCash);
  let glowCheck=document.getElementById('wizPpGlowStudioCheck'),treatCheck=document.getElementById('wizPpTreatmentsCheck');
  glowCheck.className='processPurchasesCheck '+(glowEntered===glowDue?'ok':'bad');
  glowCheck.textContent=glowEntered===glowDue?'✓ Matches amount due':`Card + Cash must equal the amount due — ${glowEntered<glowDue?`Another £${((glowDue-glowEntered)/100).toFixed(2)} needed`:`£${((glowEntered-glowDue)/100).toFixed(2)} too much`}`;
  treatCheck.className='processPurchasesCheck '+(treatEntered===treatDue?'ok':'bad');
  treatCheck.textContent=treatEntered===treatDue?'✓ Matches amount due':`Card + Cash must equal the amount due — ${treatEntered<treatDue?`Another £${((treatDue-treatEntered)/100).toFixed(2)} needed`:`£${((treatEntered-treatDue)/100).toFixed(2)} too much`}`;
  document.getElementById('wizAmountBeingPaid').textContent=`£${(glowCard+glowCash+treatCard+treatCash).toFixed(2)}`;
  let totalCashDue=glowCash+treatCash;
  let calcEl=document.getElementById('wizChangeCalculator');
  calcEl.style.display=totalCashDue>0?'block':'none';
  document.getElementById('wizChangeCashDue').textContent=`£${totalCashDue.toFixed(2)}`;
  if(totalCashDue<=0)document.getElementById('wizChangeCashGiven').value='';
  wizUpdateChangeCalculator();
}
function wizUpdateChangeCalculator(){
  let glowCash=+document.getElementById('wizPpGlowStudioCash').value||0,treatCash=+document.getElementById('wizPpTreatmentsCash').value||0,
      totalCashDue=glowCash+treatCash,
      cashGiven=+document.getElementById('wizChangeCashGiven').value||0,
      changeEl=document.getElementById('wizChangeDue');
  if(cashGiven<=0){changeEl.textContent='£0.00';changeEl.style.color='';return}
  let change=pence(cashGiven)-pence(totalCashDue);
  if(change<0){
    changeEl.textContent=`Not enough cash given — needs another £${(-change/100).toFixed(2)}`;
    changeEl.style.color='#ff6b6b';
  }else{
    changeEl.textContent=`£${(change/100).toFixed(2)}`;
    changeEl.style.color='';
  }
}
async function wizConfirmPurchases(){
  let confirmBtn=document.querySelector('.wizConfirmPurchaseBtn');
  if(confirmBtn&&confirmBtn.disabled)return;
  let err=document.getElementById('wizPaymentError');err.style.display='none';
  // Nothing left in the basket means this purchase has already been saved - never record a second, empty one.
  if(!wizPurchaseSelection.treatments.length&&!wizPurchaseSelection.glowStudio.length){wizGoTo('sessionType');return}
  let glowOk=wizHalfMatchesDue('wizPpGlowStudioCard','wizPpGlowStudioCash',document.getElementById('wizPpGlowStudioDue')),
      treatOk=wizHalfMatchesDue('wizPpTreatmentsCard','wizPpTreatmentsCash',document.getElementById('wizPpTreatmentsDue'));
  if(!glowOk||!treatOk){err.textContent='Card + Cash must equal the amount due in both halves before confirming.';err.style.display='block';return}
  if(confirmBtn){confirmBtn.disabled=true;confirmBtn.textContent='Confirming...'}
  let glowStudioCard=+document.getElementById('wizPpGlowStudioCard').value||0,
      glowStudioCash=+document.getElementById('wizPpGlowStudioCash').value||0,
      treatmentsCard=+document.getElementById('wizPpTreatmentsCard').value||0,
      treatmentsCash=+document.getElementById('wizPpTreatmentsCash').value||0;
  let allItems=[...wizPurchaseSelection.treatments,...wizPurchaseSelection.glowStudio];
  let treatmentsTotal=wizPurchaseSelection.treatments.reduce((s,i)=>s+i.price,0),
      glowStudioTotal=wizPurchaseSelection.glowStudio.reduce((s,i)=>s+i.price,0),
      grandTotal=treatmentsTotal+glowStudioTotal;
  try{
    let {data:purchase,error}=await sb.from('customer_purchases').insert({
      purchase_date:localDateKey(),treatments_total:treatmentsTotal,glow_studio_total:glowStudioTotal,grand_total:grandTotal,
      glow_studio_card_amount:glowStudioCard,glow_studio_cash_amount:glowStudioCash,
      treatments_card_amount:treatmentsCard,treatments_cash_amount:treatmentsCash,customer_id:wizCustomerId,
      ...purchaseDiscountFields('wiz',wizPurchaseSelection.treatments,wizPurchaseSelection.glowStudio,wizDiscount())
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
    let blockMinuteItems=allItems.filter(item=>item.productType==='Block Minutes'&&item.minutes>0);
    if(blockMinuteItems.length)wizBoughtBlockMinutes=true;
    for(let item of blockMinuteItems){
      let {error:minutesError}=await sb.rpc('add_minutes_to_customer_account',{
        p_customer:wizCustomerId,p_minutes:item.minutes,p_transaction_type:'Block Purchase',
        p_title:item.title,p_notes:null,p_total_value:item.price
      });
      if(minutesError)throw minutesError;
    }
    let {error:takingsError}=await sb.rpc('add_to_daily_takings',{
      p_date:localDateKey(),p_cash:glowStudioCash+treatmentsCash,p_treatments_card:treatmentsCard,p_bed_card:glowStudioCard
    });
    if(takingsError)throw takingsError;
    wizPurchaseSelection={treatments:[],glowStudio:[]};manualReset('wiz');
    wizRenderPurchaseLists();
    ['wizPpGlowStudioCard','wizPpGlowStudioCash','wizPpTreatmentsCard','wizPpTreatmentsCash'].forEach(id=>document.getElementById(id).value='');
    document.getElementById('wizPpGlowStudioDue').textContent='£0.00';document.getElementById('wizPpTreatmentsDue').textContent='£0.00';
    let passItems=allItems.filter(item=>item.grantsUnlimitedPass);
    for(let item of passItems){
      let {data:passResult,error:passError}=await sb.rpc('grant_weekly_pass',{p_customer:wizCustomerId,p_days:item.unlimitedPassDays||7});
      if(passError)throw passError;
      let expiresAt=new Date((Array.isArray(passResult)?passResult[0]:passResult).expires_at);
      let expiresLabel=expiresAt.toLocaleString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
      alert(`${item.title} activated. Pass will expire on ${expiresLabel}.`);
    }
    sendPurchaseText(wizCustomerId,[...blockMinuteItems,...passItems].map(item=>item.title));
    await loadLiveData();renderAll();renderDailyTakings();
    wizGoTo('sessionType');
  }catch(e){err.textContent=e.message||'Could not confirm this purchase.';err.style.display='block'}
  finally{if(confirmBtn){confirmBtn.disabled=false;confirmBtn.textContent='Confirm Purchases →'}}
}

// --- Session Type ---
function wizExclusiveSessionType(which){
  let r=document.getElementById('wizSessionRlt'),h=document.getElementById('wizSessionHybrid');
  if(which==='rlt'&&r.checked){
    h.checked=false;
    alert('Ensure bed is set to RLT Only for Customer');
  }
  if(which==='hybrid'&&h.checked){
    r.checked=false;
    let c=data.customers.find(x=>x.id===wizCustomerId);
    if(c&&!c.uvAllowed)alert('Customer UV Allowed set to No on Customer Account');
  }
}
function wizSessionTypeNext(){
  let err=document.getElementById('wizSessionTypeError');err.style.display='none';
  if(!document.getElementById('wizSessionRlt').checked&&!document.getElementById('wizSessionHybrid').checked){
    err.textContent='Please select either Red Light Therapy or Hybrid before continuing.';err.style.display='block';return
  }
  wizGoTo('sessionMinutes');
}

// --- Session Minutes ---
function wizClampSubscriberMinutes(){
  let input=document.getElementById('wizSessionSubscriberMinutes');
  if(+input.value>15){
    input.value=15;
    alert('Subscriber sessions are capped at a maximum of 15 minutes.');
  }
  wizUpdateSessionLengthTotal();
}
function wizUpdateSessionLengthTotal(){
  let cash=+document.getElementById('wizSessionCashMinutes').value||0,
      card=+document.getElementById('wizSessionCardMinutes').value||0,
      account=+document.getElementById('wizSessionAccountMinutes').value||0,
      free=+document.getElementById('wizSessionFreeMinutes').value||0,
      staff=+document.getElementById('wizSessionStaffMinutes').value||0,
      rerun=+document.getElementById('wizSessionRerunMinutes').value||0,
      subscriber=+document.getElementById('wizSessionSubscriberMinutes').value||0,
      booked=+document.getElementById('wizSessionBookedMinutes').value||0;
  document.getElementById('wizSessionLength').value=cash+card+account+free+staff+rerun+subscriber+booked;
  document.getElementById('wizStaffMemberNameRow').style.display=staff>0?'block':'none';
  document.getElementById('wizRerunReasonRow').style.display=rerun>0?'block':'none';
  let staffPriceEl=document.getElementById('wizStaffPriceHint');
  if(staff>0){
    let staffPricing=paygChargeDetails(0,staff);
    if(staffPricing&&staffPricing.cardAmount!==null){
      staffPriceEl.textContent=`Normal price £${staffPricing.cardAmount.toFixed(2)} — Staff price (50%): £${(staffPricing.cardAmount/2).toFixed(2)}`;
      staffPriceEl.style.display='block';
    }else{
      staffPriceEl.textContent=`No price is configured for ${staff} minutes.`;
      staffPriceEl.style.display='block';
    }
  }else{
    staffPriceEl.style.display='none';
  }
  let wizPct=paygPartnerPercent(wizCustomerId,wizSessionPartnerApply,cash,card);
  {let box=document.getElementById('wizSessionPartnerBox');if(box)box.innerHTML=paygPartnerBoxHtml(wizCustomerId,wizSessionPartnerApply,cash,card,'wizToggleSessionPartner')}
  let paygRow=document.getElementById('wizPaygChargeRow'),paygDetails=paygChargeDetails(cash,card,wizPct);
  paygRow.style.display=paygDetails?'block':'none';
  if(paygDetails)paygRow.textContent=paygDetails.totalMessage;
  let cashAmountEl=document.getElementById('wizSessionCashPaygAmount');
  cashAmountEl.style.display=paygDetails&&paygDetails.cashAmount!==null?'block':'none';
  if(paygDetails&&paygDetails.cashAmount!==null)cashAmountEl.textContent=`£${paygDetails.cashAmount.toFixed(2)}`;
  let cardAmountEl=document.getElementById('wizSessionCardPaygAmount');
  cardAmountEl.style.display=paygDetails&&paygDetails.cardAmount!==null?'block':'none';
  if(paygDetails&&paygDetails.cardAmount!==null)cardAmountEl.textContent=`£${paygDetails.cardAmount.toFixed(2)}`;
  let insufficientLine=document.getElementById('wizSessionAccountInsufficientLine'),
      c=wizCustomerId?data.customers.find(x=>x.id===wizCustomerId):null;
  let showInsufficient=c&&account>c.minutesLeft;
  insufficientLine.style.display=showInsufficient?'block':'none';
  if(showInsufficient)insufficientLine.textContent='Customer does not have enough mins on account, either purchase more or enter additional mins into Cash or Card pay as you go fields.';
  if(document.getElementById('wizSessionHybrid').checked)checkSkinTypeSessionWarning(wizCustomerId,cash+card+account+free+staff+rerun+subscriber+booked);
}
async function wizRecordSession(){
  let c=data.customers.find(x=>x.id===wizCustomerId);
  let date=localDateKey(),
      cashMin=+document.getElementById('wizSessionCashMinutes').value||0,
      cardMin=+document.getElementById('wizSessionCardMinutes').value||0,
      accountMin=+document.getElementById('wizSessionAccountMinutes').value||0,
      freeMin=+document.getElementById('wizSessionFreeMinutes').value||0,
      staffMin=+document.getElementById('wizSessionStaffMinutes').value||0,
      staffMemberName=document.getElementById('wizSessionStaffMemberName').value.trim(),
      rerunMin=+document.getElementById('wizSessionRerunMinutes').value||0,
      rerunReason=document.getElementById('wizSessionRerunReason').value,
      subscriberMin=+document.getElementById('wizSessionSubscriberMinutes').value||0,
      bookedMin=+document.getElementById('wizSessionBookedMinutes').value||0,
      fulfilsBookingId=document.getElementById('wizSessionFulfillsBookingId').value||null,
      length=cashMin+cardMin+accountMin+freeMin+staffMin+rerunMin+subscriberMin+bookedMin,
      rlt=document.getElementById('wizSessionRlt').checked,hybrid=document.getElementById('wizSessionHybrid').checked,
      err=document.getElementById('wizSessionError');
  err.style.display='none';
  if(!Number.isInteger(length)||length<1){err.textContent='Please enter minutes for at least one payment type.';err.style.display='block';return}
  if(!rlt&&!hybrid){err.textContent='Please select Red Light Therapy or Hybrid.';err.style.display='block';return}
  if(staffMin>0&&!staffMemberName){err.textContent='Please enter the Staff Member Name.';err.style.display='block';return}
  if(rerunMin>0&&!rerunReason){err.textContent='Please select a Rerun Reason.';err.style.display='block';return}
  let sessionTypeValue=rlt?'Red Light Therapy':'Hybrid';
  {let alreadyToday=subscriberAlreadyHadSessionMessage(wizCustomerId,date);if(alreadyToday){err.textContent=alreadyToday;err.style.display='block';return}}
  if(findRecentDuplicateSession(wizCustomerId,date,cashMin,cardMin,accountMin,freeMin,staffMin,rerunMin,sessionTypeValue,wizMode==='new',wizBoughtBlockMinutes)){
    if(!confirm('This exact session has just been recorded, for the same user and amount of minutes. Do you want to proceed?'))return;
  }
  let age=ageFromDob(c.dob);
  if(hybrid&&age<18)return alert('CUSTOMER IS BELOW 18 AND IS NOT ALLOWED TO USE UV.');
  if(hybrid&&age<25&&!c.idChecked)alert('Customer has not had ID checked and is under 25. This is not a blocker, just a note to user. Close to continue');
  if(hybrid&&!c.uvAllowed)return alert('Customer UV Allowed set to No on Customer Account');
  if(accountMin>c.minutesLeft){err.textContent=`Customer has ${c.minutesLeft} minutes left but this session requires ${accountMin} minutes from account.`;err.style.display='block';return}
  try{
    let wizRecPct=paygPartnerPercent(wizCustomerId,wizSessionPartnerApply,cashMin,cardMin);
    let {error}=await sb.rpc(wizRecPct>0?'record_customer_bed_session_v3':'record_customer_bed_session_v2',{...(wizRecPct>0?{p_partner_discount_percent:wizRecPct}:{}),p_customer:wizCustomerId,p_session_date:date,p_cash_minutes:cashMin,p_card_minutes:cardMin,p_account_minutes:accountMin,p_free_minutes:freeMin,p_staff_minutes:staffMin,p_staff_member_name:staffMin>0?staffMemberName:null,p_rerun_minutes:rerunMin,p_rerun_reason:rerunMin>0?rerunReason:null,p_new_sign_up:wizMode==='new',p_purchased_block_booking:wizBoughtBlockMinutes,p_session_type:sessionTypeValue,p_subscriber_minutes:subscriberMin,p_booked_minutes:bookedMin,p_fulfils_booking_id:fulfilsBookingId});
    if(error)throw error;
    await loadLiveData();renderAll();
    wizGoTo('complete');
  }catch(e){err.textContent=e.message||'Could not record this session.';err.style.display='block'}
}
