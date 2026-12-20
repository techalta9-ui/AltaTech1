(() => {
  const el = id => document.getElementById(id);
  const login = el('signIn');
  const form = el('recovery');
  let state = '', cooldown = 0, pending = false;
  const copy = {
    title:['პაროლის აღდგენა','Reset password'],
    help:['ჩაწერე ანგარიშის ელფოსტა. ახალ პაროლს წერილში მიღებული ბმულით დააყენებ.','Enter your account email. Use the link in the email to choose a new password.'],
    email:['ელფოსტა','Email'],
    send:['ბმულის გაგზავნა','Send reset link'],
    back:['შესვლაზე დაბრუნება','Back to sign in'],
    forgot:['დაგავიწყდა პაროლი?','Forgot password?'],
    sent:['თუ ეს ელფოსტა რეგისტრირებულია, აღდგენის ბმულს მიიღებ. შეამოწმე სპამის საქაღალდეც.','If this email is registered, you’ll receive a reset link. Check your spam folder too.'],
    sending:['იგზავნება…','Sending…'],
    failed:['მოთხოვნა ვერ გაიგზავნა. შეამოწმე კავშირი და სცადე თავიდან.','Could not submit the request. Check your connection and retry.'],
    limit:['ძალიან ბევრი მცდელობაა. მოგვიანებით სცადე.','Too many requests. Try again later.']
  };
  function paint(){
    const text = key => copy[key][document.documentElement.lang==='en'?1:0];
    for(const node of document.querySelectorAll('[data-recovery]'))node.textContent=text(node.dataset.recovery);
    el('recoveryStatus').textContent=state?text(state):'';
    el('recoveryStatus').className=state==='failed'||state==='limit'?'problem':'';
    el('sendReset').disabled=pending||Date.now()<cooldown;
    el('resetEmail').disabled=pending;
    el('resetBack').disabled=pending;
  }
  function view(){
    if(!el('workspace').hidden)return;
    const active=location.hash==='#reset';
    if(active){
      el('pass').value='';
      el('authMsg').textContent='';
      el('resetEmail').value=el('email').value;
    } else if(!form.hidden) el('email').value=el('resetEmail').value;
    login.hidden=active;
    form.hidden=!active;
    paint();
    if(active)el('resetEmail').focus();
  }
  el('resetBack').onclick=()=>{
    history.replaceState(null,'',location.pathname+location.search);
    view();
    el('pass').focus();
  };
  el('resetEmail').oninput=()=>{state='';paint();};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(pending||Date.now()<cooldown||form.hidden)return;
    const email=el('resetEmail').value.trim();
    pending=true;state='sending';paint();
    try{
      const config=await hostingConfig;
      if(!config?.apiKey)throw Error('config');
      const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key='+encodeURIComponent(config.apiKey),{
        method:'POST',headers:{'Content-Type':'application/json','X-Firebase-Locale':document.documentElement.lang==='en'?'en':'ka'},
        body:JSON.stringify({requestType:'PASSWORD_RESET',email}),
        signal:AbortSignal.timeout(20000)
      });
      const code=r.ok?'':(await r.json()).error?.message||'';
      if(r.ok||code==='EMAIL_NOT_FOUND')state='sent';
      else if(r.status===429||/TOO_MANY|QUOTA/.test(code))state='limit';
      else state='failed';
      if(state!=='failed'){cooldown=Date.now()+30000;setTimeout(paint,30100);}
    }catch{state='failed';}
    finally{pending=false;paint();}
  };
  document.addEventListener('languagechanged',paint);
  window.addEventListener('hashchange',view);
  view();
})();
