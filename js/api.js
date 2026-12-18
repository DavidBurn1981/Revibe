async function loadAllRows(table,select,orders){
  // Supabase hands back at most 1000 rows per request. Read in pages so that no list
  // can silently lose rows as the business grows. 'id' is added last so paging is stable.
  const pageSize=1000;
  let allRows=[],from=0;
  while(true){
    let q=sb.from(table).select(select);
    (orders||[]).forEach(o=>{q=q.order(o[0],{ascending:o[1]!==false})});
    q=q.order('id',{ascending:true}).range(from,from+pageSize-1);
    let {data:rows,error}=await q;
    if(error)return {data:null,error};
    rows=rows||[];
    allRows=allRows.concat(rows);
    if(rows.length<pageSize)break;
    from+=pageSize;
  }
  return {data:allRows,error:null};
}
function loadAllCustomerTransactions(){return loadAllRows('customer_transactions','*',[['created_at',true]])}
async function loadAllBedSessions(){
  const pageSize=1000;
  let allRows=[];
  let from=0;

  while(true){
    let {data:rows,error}=await sb
      .from('bed_sessions')
      .select('*')
      .order('session_date',{ascending:true})
      .order('session_time',{ascending:true})
      .order('id',{ascending:true})
      .range(from,from+pageSize-1);

    if(error)return {data:null,error};

    rows=rows||[];
    allRows.push(...rows);

    if(rows.length<pageSize)break;
    from+=pageSize;
  }

  return {data:allRows,error:null};
}
// If this browser has quietly lost its staff sign-in (e.g. it expired), the shop would carry on as an anonymous
// visitor: saves could go through but the screen could not refresh. Stop and ask for a fresh sign-in instead.
async function requireStaffSignIn(){
  let {data:{session}}=await sb.auth.getSession();
  if(session)return true;
  alert('Your REVIBE sign-in has expired, so the page will now reload and ask you to sign in again. If you were just recording something, check it did not save before re-entering it.');
  location.reload();
  return false;
}
async function loadLiveData(){
  if(!(await requireStaffSignIn()))throw new Error('Signed out');
  let [products,treatments,treatmentGroupings,renters,renterProducts,clinics,bookings,beds,sunbeds,sessions,staffMembers,staffShifts,monthlyTargets,monthlyReviewCounts,holidayRequests,dailyTakings,orders,financeOutgoings,customers,tanningProducts,customerTransactions,hours,hist,businessPlannerActions,staffRotas,apartmentCleaningTasks,customerPurchases,customerPurchaseItems,apartments,apartmentBookings,subscriptionEvents,subscriptionProductConfig]=await Promise.all([
    loadAllRows('products','*',[['name',true]]),
    loadAllRows('treatments','*',[['name',true]]),
    loadAllRows('treatment_groupings','*',[['display_order',true]]),
    loadAllRows('renters','*',[['name',true]]),
    loadAllRows('renter_products','*',[]),
    loadAllRows('clinic_days','*',[['clinic_date',true]]),
    loadAllRows('treatment_bookings','*',[['booking_date',true]]),
    loadAllRows('beds','*',[['bed_number',true]]),
    loadAllRows('sunbed_bookings','*',[['booking_date',true]]),
    loadAllBedSessions(),
    loadAllRows('staff_members','*',[['name',true]]),
    loadAllRows('staff_shifts','*',[['shift_date',true]]),
    loadAllRows('monthly_targets','*',[['target_month',true]]),
    loadAllRows('monthly_review_counts','*',[['review_year',true],['review_month',true]]),
    loadAllRows('holiday_requests','*',[['start_date',true]]),
    loadAllRows('daily_takings','*',[['takings_date',true]]),
    loadAllRows('orders','*',[['order_date',true]]),
    loadAllRows('finance_outgoings','*',[['finance_year',true],['finance_month',true]]),
    loadAllRows('customers','*',[['last_name',true]]),
    loadAllRows('tanning_rlt_products','*',[['title',true]]),
    loadAllCustomerTransactions(),
    loadAllRows('opening_hours','*',[['day_of_week',true]]),
    loadAllRows('opening_hours_history','*',[['effective_from',true]]),
    loadAllRows('business_planner_actions','*',[['action_date',true]]),
    loadAllRows('staff_rotas','*',[['week_start_date',false]]),
    loadAllRows('apartment_cleaning_tasks','*',[['task_date',true]]),
    loadAllRows('customer_purchases','*',[['purchase_date',false]]),
    loadAllRows('customer_purchase_items','*',[]),
    loadAllRows('apartments','id,name,last_synced_at,last_sync_error',[['name',true]]),
    loadAllRows('apartment_bookings','*',[['check_in',true]]),
    loadAllRows('subscription_events','*',[['occurred_at',false]]),
    loadAllRows('subscription_product_config','*',[])
  ]);
  let err=[products,treatments,treatmentGroupings,renters,renterProducts,clinics,bookings,beds,sunbeds,sessions,staffMembers,staffShifts,monthlyTargets,monthlyReviewCounts,holidayRequests,dailyTakings,orders,financeOutgoings,customers,tanningProducts,customerTransactions,hours,hist,businessPlannerActions,staffRotas,apartmentCleaningTasks,customerPurchases,customerPurchaseItems,apartments,apartmentBookings,subscriptionEvents,subscriptionProductConfig].find(x=>x.error)?.error;
  if(err)throw err;
  {let pd=await loadAllRows('partner_discounts','*',[['name',true]]);if(pd.error)throw pd.error;data.partnerDiscounts=pd.data.map(x=>({id:x.id,name:x.name,percent:+x.discount_percent||0,active:x.active!==false,contactName:x.contact_name||'',contactPhone:x.contact_phone||'',contactEmail:x.contact_email||'',address:x.partner_address||''}))}
  data.products=products.data.map(x=>({id:x.id,name:x.name,active:x.active}));
  data.treatmentGroupings=treatmentGroupings.data.map(x=>({id:x.id,productId:x.product_id,name:x.name,displayOrder:+x.display_order||0}));
  data.businessPlannerActions=businessPlannerActions.data.map(x=>({id:x.id,date:x.action_date,description:x.description,ownerStaffId:x.owner_staff_id}));
  data.staffRotas=staffRotas.data.map(x=>({id:x.id,weekStart:x.week_start_date}));
  data.apartmentCleaningTasks=apartmentCleaningTasks.data.map(x=>({id:x.id,date:x.task_date,apartment:x.apartment||'',apartmentId:x.apartment_id||null,note:x.note,isComplete:!!x.is_complete}));
  data.apartments=apartments.data.map(x=>({id:x.id,name:x.name,lastSyncedAt:x.last_synced_at,lastSyncError:x.last_sync_error}));
  data.apartmentBookings=apartmentBookings.data.map(x=>({id:x.id,apartmentId:x.apartment_id,checkIn:x.check_in,checkOut:x.check_out,summary:x.summary||'Reserved'}));
  data.customerPurchaseItems=customerPurchaseItems.data.map(x=>({id:x.id,purchaseId:x.purchase_id,tanningProductId:x.tanning_product_id,title:x.product_title,productType:x.product_type,cardMachine:x.card_machine,price:+x.price||0}));
  data.customerPurchases=customerPurchases.data.map(x=>({id:x.id,date:x.purchase_date,treatmentsTotal:+x.treatments_total||0,glowStudioTotal:+x.glow_studio_total||0,grandTotal:+x.grand_total||0,createdAt:x.created_at,glowStudioCardAmount:+x.glow_studio_card_amount||0,glowStudioCashAmount:+x.glow_studio_cash_amount||0,treatmentsCardAmount:+x.treatments_card_amount||0,treatmentsCashAmount:+x.treatments_cash_amount||0,customerId:x.customer_id||null,partnerDiscountName:x.partner_discount_name||null,partnerDiscountPercent:+x.partner_discount_percent||0,partnerDiscountAmount:+x.partner_discount_amount||0,treatmentsDiscountPercent:+x.treatments_discount_percent||0,treatmentsDiscountAmount:+x.treatments_discount_amount||0,treatmentsDiscountNote:x.treatments_discount_note||'',glowStudioDiscountPercent:+x.glow_studio_discount_percent||0,glowStudioDiscountAmount:+x.glow_studio_discount_amount||0,glowStudioDiscountNote:x.glow_studio_discount_note||''}));
  data.treatments=treatments.data.map(x=>({id:x.id,productId:x.product_id,product:data.products.find(p=>p.id===x.product_id)?.name||'',name:x.name,duration:x.duration_minutes,buffer:x.buffer_minutes,price:+x.price,active:x.active,groupingId:x.grouping_id}));
  data.renters=renters.data.map(x=>{
    let links=renterProducts.data.filter(y=>y.renter_id===x.id),
        productIds=links.map(y=>y.product_id).filter(Boolean),
        productNames=productIds.map(id=>data.products.find(p=>p.id===id)?.name).filter(Boolean),
        firstId=productIds[0]||null,
        firstName=productNames[0]||'';
    return {id:x.id,name:x.name,phone:x.phone,email:x.email,active:x.active,productIds,productNames,productId:firstId,product:firstName,instagramUrl:x.instagram_url,facebookUrl:x.facebook_url,tiktokUrl:x.tiktok_url,websiteUrl:x.website_url,introParagraph:x.intro_paragraph};
  });
  data.clinicDays=clinics.data.map(x=>({id:x.id,date:x.clinic_date,renterId:x.renter_id,productId:x.product_id,product:data.products.find(p=>p.id===x.product_id)?.name||'',start:(x.start_time||'').slice(0,5),end:(x.end_time||'').slice(0,5),discountPercent:+x.provided_discount_percent||0,rentalCharge:+x.rental_charge||0}));
  data.appointments=bookings.data.map(x=>({id:x.id,clinicDayId:x.clinic_day_id,durationMinutes:+x.duration_minutes||0,date:x.booking_date,time:(x.start_time||'').slice(0,5),treatmentId:x.treatment_id,customerName:x.customer_name,customerPhone:x.customer_phone,price:+x.price,clinicDiscountPercent:+x.clinic_discount_percent,amountPayable:+x.amount_payable,notes:x.notes,clinicianNotes:x.clinician_notes,status:x.status,createdAt:x.created_at}));
  data.beds=beds.data.map(x=>({id:x.id,name:x.name,number:x.bed_number,type:x.bed_type,active:x.active}));
  data.sunbedBookings=sunbeds.data.map(x=>{let b=data.beds.find(y=>y.id===x.bed_id);return {id:x.id,name:x.customer_name,phone:x.customer_phone,date:x.booking_date,time:(x.start_time||'').slice(0,5),length:x.session_length_minutes,totalMinutes:x.session_length_minutes+x.turnaround_minutes,bed:b?.name||'',bedType:b?.type||'',sessionType:x.session_type,status:x.status,customerId:x.customer_id||null,minutesDeducted:x.minutes_deducted,bufferBeforeMinutes:+x.buffer_before_minutes||0,cancelledAt:x.cancelled_at,minutesRefunded:!!x.minutes_refunded,fulfilledBySessionId:x.fulfilled_by_session_id||null,createdAt:x.created_at}});
  data.bedSessions=sessions.data.map(x=>({id:x.id,date:x.session_date,time:(x.session_time||'').slice(0,5),length:x.session_length_minutes,payment:x.payment_type,newSignup:x.new_sign_up,purchasedBlockBooking:x.purchased_block_booking,sessionType:x.session_type,createdAt:x.created_at,cashMinutes:+x.cash_minutes||0,cardMinutes:+x.card_minutes||0,accountMinutes:+x.on_account_minutes||0,freeMinutes:+x.free_minutes||0,staffMinutes:+x.staff_minutes||0,staffMemberName:x.staff_member_name||'',rerunMinutes:+x.rerun_minutes||0,rerunReason:x.rerun_reason||'',subscriberMinutes:+x.subscriber_minutes||0,bookedMinutes:+x.booked_minutes||0,customerId:x.customer_id||null,partnerDiscountPercent:+x.partner_discount_percent||0}));data.staffMembers=staffMembers.data.map(x=>({id:x.id,name:x.name,address:x.address||'',phone:x.phone_number||'',dateOfJoining:x.date_of_joining,holidayEntitlement:+x.holiday_entitlement_this_year||0,holidaysRemaining:+x.holidays_remaining||0,colour:x.rota_colour||'#18d7e8',active:x.active}));data.staffShifts=staffShifts.data.map(x=>({id:x.id,staffId:x.staff_member_id,date:x.shift_date,start:(x.start_time||'').slice(0,5),end:(x.end_time||'').slice(0,5),hours:+x.shift_hours||0}));data.monthlyTargets=monthlyTargets.data.map(x=>({
    id:x.id,
    month:x.target_month,
    monthNumber:+x.target_month_number || new Date(x.target_month+'T00:00:00').getMonth()+1,
    year:+x.target_year || new Date(x.target_month+'T00:00:00').getFullYear(),
    target:+x.mins_per_bed_per_hour_target||0,
    signupTarget:+x.new_sign_ups_target||0,
    rltSessionsTarget:+x.rlt_only_sessions_target||0,
    totalMinutesTarget:+x.total_minutes_target||0,
    newReviewsTarget:+x.new_reviews_target||0,rltCaseStudiesTarget:+x.rlt_case_studies_target||0,bonus1Kpi:+x.bonus_1_kpi||0,bonus1Amount:+x.bonus_1_amount||0,bonus2Kpi:+x.bonus_2_kpi||0,bonus2Amount:+x.bonus_2_amount||0,bonus3Kpi:+x.bonus_3_kpi||0,bonus3Amount:+x.bonus_3_amount||0,revenueTarget:+x.revenue_target||0
  }));
  data.monthlyReviewCounts=monthlyReviewCounts.data.map(x=>({id:x.id,month:+x.review_month,year:+x.review_year,facebook:+x.facebook_reviews||0,google:+x.google_reviews||0}));
  data.holidayRequests=holidayRequests.data.map(x=>({
    id:x.id,staffId:x.staff_member_id,startDate:x.start_date,endDate:x.end_date,daysTotal:+x.days_total||0,status:x.status,
    approvedById:x.approved_by_staff_member_id,approvedDate:x.approved_date
  }));
  data.dailyTakings=dailyTakings.data.map(x=>({id:x.id,date:x.takings_date,cash:+x.cash_taken||0,treatmentsCard:+x.treatments_card_taken||0,bedCard:+x.bed_card_taken||0,fridgeReading:x.fridge_reading===null||x.fridge_reading===undefined?'':+x.fridge_reading,googleReviews:x.google_reviews===null||x.google_reviews===undefined?'':+x.google_reviews,facebookReviews:x.facebook_reviews===null||x.facebook_reviews===undefined?'':+x.facebook_reviews,endOfDayNotes:x.end_of_day_notes||''}));
  data.orders=orders.data.map(x=>({id:x.id,description:x.description,date:x.order_date,supplier:x.supplier||'',amount:+x.amount||0,card:x.card_used,staffId:x.ordered_by_staff_member_id}));
  data.financeOutgoings=financeOutgoings.data.map(x=>({id:x.id,month:+x.finance_month,year:+x.finance_year,wages:x.wages==null?null:+x.wages,rent:+x.rent,bedHire:+x.bed_hire,insurance:+x.insurance}));
  data.customers=customers.data.map(x=>({id:x.id,accountNumber:x.account_number,agreedSms:x.agreed_sms!==false,agreedEmail:x.agreed_email!==false,firstName:x.first_name,lastName:x.last_name,name:`${x.first_name} ${x.last_name}`,dob:x.date_of_birth,phone:x.phone_number||'',email:x.email||'',address:x.address||'',uv:x.intends_uv_or_injectables,idChecked:x.id_checked,idCheckedDate:x.id_checked_date,minutesLeft:+x.minutes_left||0,active:x.active,uvAllowed:x.uv_allowed,verifiedBy:x.verified_by||[],skinType:x.skin_type||null,generalHealthNotes:x.general_health_notes||'',bedUse:x.bed_use||'Hybrid',preferredBed:x.preferred_bed||'Any Bed',waiverSignedPresent:!!x.waiver_signed_present,newWaiverSigned:!!x.new_waiver_signed,bedDemoProvided:!!x.bed_demo_provided,createdAt:x.created_at,authUserId:x.auth_user_id||null,subscriptionStatus:x.subscription_status||'No',stripeSubscriptionId:x.stripe_subscription_id||null,portalLastLogin:x.portal_last_login||null,subscriptionType:x.subscription_type||null,subscriptionExpiresAt:x.subscription_expires_at||null,subscriptionCancelling:x.subscription_cancel_at_period_end===true,subscriptionPeriodEnd:x.subscription_current_period_end||null,portalAccountCreatedAt:x.portal_account_created_at||null,applyPartnerDiscount:!!x.apply_partner_discount,partnerDiscountId:x.partner_discount_id||null}));
  data.subscriptionEvents=(subscriptionEvents.data||[]).map(x=>({id:x.id,customerId:x.customer_id,eventType:x.event_type,occurredAt:x.occurred_at,details:x.details||null}));
  data.subscriptionProductConfig=(subscriptionProductConfig.data||[]).map(x=>({id:x.id,title:x.title,pricePence:+x.price_pence||0,active:x.active}));
  data.tanningProducts=tanningProducts.data.map(x=>({id:x.id,type:x.product_type,title:x.title,description:x.description||'',minutes:x.minute_amount==null?null:+x.minute_amount,price:+x.price||0,stock:x.current_stock_level==null?null:+x.current_stock_level,active:x.active,cardMachine:x.card_machine||'Sunbed Card',grantsUnlimitedPass:!!x.grants_unlimited_pass,unlimitedPassDays:x.unlimited_pass_days==null?null:+x.unlimited_pass_days}));
  data.customerTransactions=customerTransactions.data.map(x=>({id:x.id,customerId:x.customer_id,type:x.transaction_type,product:x.product_title_snapshot||'',value:+x.total_value||0,minutes:+x.minutes_change||0,balance:+x.balance_after||0,createdAt:x.created_at,notes:x.notes||'',reasonCategory:x.reason_category||''}));

  let mapped={};hours.data.forEach(x=>{let js=x.day_of_week===7?0:x.day_of_week;mapped[js]={open:(x.opening_time||'').slice(0,5),close:(x.closing_time||'').slice(0,5)}});data.openingHours=mapped;
  data.openingHoursHistory=(hist.data||[]).map(x=>({
    day:x.day_of_week===7?0:x.day_of_week,
    open:(x.opening_time||'').slice(0,5),
    close:(x.closing_time||'').slice(0,5),
    effectiveFrom:x.effective_from,
    effectiveTo:x.effective_to
  }));
  addUnsavedPaygToTakings();
}
// Pay As You Go money only reaches the saved daily takings when someone presses Save at the end of the day.
// Any day from 28 Nov 2026 that has NOT been saved that way (no Google/Facebook review counts, which the Save
// button insists on) is topped up here, in memory only, with that day's PAYG so every total, month view and
// target figure counts it. Nothing is written to the database; a proper end-of-day Save replaces these figures.
const PAYG_AUTO_FROM='2026-11-28';
function addUnsavedPaygToTakings(){
  try{
    let days=[...new Set((data.bedSessions||[]).filter(s=>s.date>=PAYG_AUTO_FROM&&((+s.cashMinutes||0)+(+s.cardMinutes||0))>0).map(s=>s.date))];
    days.forEach(key=>{
      let row=(data.dailyTakings||[]).find(x=>x.date===key);
      if(row&&row.googleReviews!==''&&row.googleReviews!==null&&row.googleReviews!==undefined)return; // already saved at end of day
      let payg=paygSessionTotalsForDay(key);
      if(!(payg.cash>0||payg.card>0))return;
      if(!row){row={id:null,date:key,cash:0,treatmentsCard:0,bedCard:0,fridgeReading:'',googleReviews:'',facebookReviews:'',endOfDayNotes:''};data.dailyTakings.push(row)}
      row.cash=Math.round((row.cash+payg.cash)*100)/100;
      if(isSinglePot(key))row.bedCard=Math.round((row.bedCard+payg.card)*100)/100;else row.treatmentsCard=Math.round((row.treatmentsCard+payg.card)*100)/100;
      row.paygAutoAdded=true;
    });
  }catch(e){console.error('Could not add Pay As You Go to the daily takings view:',e)}
}
async function loginRevibe(){
  let email=document.getElementById('loginEmail').value.trim(),password=document.getElementById('loginPassword').value,box=document.getElementById('loginError');
  box.style.display='none';let {error}=await sb.auth.signInWithPassword({email,password});
  if(error){box.textContent=error.message;box.style.display='block';return;}await bootRevibe();
}
async function logoutRevibe(){await sb.auth.signOut();location.reload()}
async function runRevibeAuthDebug(showPanel=true){
  let out=document.getElementById('debugOutput');
  try{
    let {data:{session}}=await sb.auth.getSession();
    let sessionSummary=session?{
      access_token_present:!!session.access_token,
      user_id:session.user?.id||null,
      user_email:session.user?.email||null,
      expires_at:session.expires_at||null
    }:{session:null};

    let rpc=await sb.rpc('revibe_auth_debug');
    let result={
      browser_session:sessionSummary,
      rpc_data:rpc.data,
      rpc_error:rpc.error?{
        message:rpc.error.message,
        details:rpc.error.details,
        hint:rpc.error.hint,
        code:rpc.error.code
      }:null
    };
    out.textContent=JSON.stringify(result,null,2);
    if(showPanel)document.getElementById('debugPanel').style.display='block';
    return result;
  }catch(e){
    out.textContent=JSON.stringify({exception:e.message||String(e)},null,2);
    if(showPanel)document.getElementById('debugPanel').style.display='block';
    return null;
  }
}
async function bootRevibe(){
  let {data:{session}}=await sb.auth.getSession();
  if(!session){document.body.classList.remove('loading');document.querySelector('.app').style.display='none';document.getElementById('loginGate').style.display='flex';return;}
  currentUser=session.user;
  let {data:profile,error}=await sb.from('profiles').select('*').eq('id',currentUser.id).single();
  if(error||!profile||!profile.active){await sb.auth.signOut();return alert('Your Revibe account is not active.');}
  currentProfile=profile;
  if(profile.must_change_password){
    document.getElementById('loginGate').style.display='none';
    document.querySelector('.app').style.display='none';
    document.getElementById('forcedPasswordGate').style.display='flex';
    document.body.classList.remove('loading');
    return;
  }
  try{await loadLiveData();await loadRolePermissions();if(['admin','shop_manager'].includes(profile.role))await loadRevibeUsers()}catch(e){return alert('Could not load Revibe data: '+e.message)}
  document.getElementById('loginGate').style.display='none';document.querySelector('.app').style.display='grid';document.body.classList.remove('loading');
  let ub=document.getElementById('userBar');ub.style.display='block';ub.innerHTML=`${escapeHtml(profile.full_name||currentUser.email)} · ${escapeHtml(profile.role)} &nbsp; <button onclick='logoutRevibe()'>Sign out</button>`;
  installPermissionGuards();renderAll();
  let dailyPicker=document.getElementById('dailySessionsDatePicker');
  if(dailyPicker&&!dailyPicker.value)dailyPicker.value=localDateKey();
  applyPermissionBasedNavigation();applyPermissionBasedActions();
  // After a refresh, go back to the page that was open (if this user is still allowed to see it).
  try{
    let saved=localStorage.getItem('revibe_last_page_'+currentUser.id);
    let btn=saved&&document.querySelector(`#nav button[data-page="${saved}"]`);
    if(btn&&btn.style.display!=='none'&&document.getElementById(saved)&&!document.getElementById(saved).classList.contains('active'))goToPage(saved);
  }catch(_e){}
  // Keep the app quietly up to date in the background - staff otherwise have no
  // way of knowing about things that happened elsewhere, like a customer booking
  // a bed through the portal on their own phone, without manually refreshing.
  setInterval(async()=>{try{await loadLiveData();renderAll()}catch(e){console.error('Background refresh failed:',e)}},3*60*1000);
}
