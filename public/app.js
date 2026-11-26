import { suits, value, newWorkout, advance } from './game.js';
import { cardFace } from './cards.js';
const $ = id => document.getElementById(id);
let account = null, workout, busy = false, register = false, page = 'workout';
const guestKey = 'deck-of-pain-guest-v1';
function guest() { try { const saved = JSON.parse(localStorage.getItem(guestKey)); if (saved?.deck?.length === 52 && saved.totals?.length === 4 && Number.isInteger(saved.revision) && saved.completed >= 0 && saved.drawn <= 52 && saved.completed <= saved.drawn && saved.drawn - saved.completed <= 1) return saved; } catch {} return newWorkout(); }
function saveGuest() { try { localStorage.setItem(guestKey,JSON.stringify(workout)); } catch { $('notice').textContent = 'Device storage is unavailable. Keep this tab open to preserve your guest workout.'; } }
async function api(path, data) { const response = await fetch('/api/' + path, data === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}); const result = await response.json(); if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'),{status:response.status}); return result; }
function render(animate=false) {
  const pending = workout.drawn > workout.completed;
  const card = workout.deck[workout.drawn - 1];
  const total = workout.totals.reduce((a,b)=>a+b,0);
  $('completed').textContent=workout.completed; $('left').textContent=52-workout.drawn; $('deck-count').textContent=52-workout.drawn; $('reps').textContent=total; $('cards-progress').value=workout.completed;
  $('deck').disabled=busy||pending||workout.drawn===52;
  $('action').disabled=busy||workout.completed===52;
  $('reset').disabled=busy;
  $('status').textContent=workout.completed===52?'Deck complete!':pending?`Card ${workout.drawn} of 52`:'Ready to draw';
  $('action').textContent=busy?'Saving…':pending?'Mark exercise complete ✓':workout.completed===52?'All 380 reps complete ✓':'Draw a card';
  $('hint').textContent=pending?'Finish your reps, then mark this exercise complete.':workout.completed===52?'You did it. Take a breath — you earned it.':workout.completed?'Nice work. Draw when you’re ready.':'Tap the deck to reveal your first exercise.';
  $('exercise-name').textContent=pending?suits[card.suit].exercise:workout.completed===52?'Deck conquered!':workout.completed?'Ready for the next?':'Ready to train?';
  $('exercise-reps').textContent=pending?value(card):'—'; $('exercise-icon').textContent=pending?suits[card.suit].symbol:'♠';
  const reveal=$('revealed'); reveal.className='card '+(card?'face'+(card.suit%2?' red':''):'empty')+(animate?' flip':'');
  if(card) {
    reveal.innerHTML=cardFace(card);
    reveal.setAttribute('aria-label',`${card.rank} of ${suits[card.suit].name}`);
  } else { reveal.innerHTML='<span>?</span><small>Your next move</small>'; reveal.setAttribute('aria-label','No card drawn'); }
  $('suit-stats').innerHTML=suits.map((s,i)=>`<div class="stat ${i%2?'red':''}"><span class="suit-icon">${s.symbol}</span><div><strong>${s.exercise}</strong><small>${s.name}</small></div><div class="stat-total"><strong>${workout.totals[i]}</strong><small>reps</small></div></div>`).join('');
  $('save-note').textContent=account?`Signed in as ${account.username} · progress saved to your account`:'Guest workout · saved on this device';
}
async function act(action) {
  if(busy)return;
  if(action==='reset' && workout.drawn && !confirm(account?'Start a fresh deck? Completed reps will remain in your history.':'Start a fresh deck? This replaces your guest workout.'))return;
  busy=true; $('notice').textContent=''; render();
  try {
    if(account) workout=(await api('workout',{action,id:workout.id,revision:workout.revision})).workout;
    else { workout=action==='reset'?newWorkout():advance(workout,action); saveGuest(); }
  } catch(e) {
    $('notice').textContent=e.message;
    if(e.status===409) { try { const result=await api('me'); if(result.user)workout=result.workout; }catch{} }
    if(e.status===401) { account=null; workout=guest(); await showPage('account'); }
  } finally {busy=false;render(action==='draw');}
}
$('deck').onclick=()=>act('draw'); $('action').onclick=()=>act(workout.drawn>workout.completed?'complete':'draw'); $('reset').onclick=()=>act('reset');
async function showPage(next) {
  page=next; $('workout-page').hidden=next!=='workout'; $('account-page').hidden=next!=='account';
  $('workout-tab').classList.toggle('active',next==='workout'); $('account-tab').classList.toggle('active',next==='account');
  history.replaceState(null,'',next==='account'?'/account':'/');
  $('auth-panel').hidden=!!account; $('account-data').hidden=!account; $('logout').hidden=!account;
  $('account-subtitle').textContent=account?`${account.username}, every rep adds up.`:'Make every workout count.';
  if(next==='account'&&account) { $('history').textContent='Loading your workouts…'; try {const data=await api('history');renderHistory(data.entries);}catch(e){$('history').textContent=e.message;} }
}
$('workout-tab').onclick=()=>showPage('workout'); $('account-tab').onclick=()=>showPage('account');
$('auth-toggle').onclick=()=>{register=!register;$('auth-title').textContent=register?'Start your story':'Welcome back';$('auth-submit').textContent=register?'Create account':'Sign in';$('auth-toggle').textContent=register?'Already have an account? Sign in':'New here? Create an account';$('auth-form').elements.password.autocomplete=register?'new-password':'current-password';$('auth-error').textContent='';};
$('auth-form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;$('auth-submit').disabled=true;$('auth-error').textContent='';const form=new FormData(e.target);try{const result=await api(register?'register':'login',{username:form.get('username'),password:form.get('password'),remember:form.has('remember')});account=result.user;workout=result.workout;e.target.reset();render();await showPage('workout');}catch(e){$('auth-error').textContent=e.message;}finally{busy=false;$('auth-submit').disabled=false;render();}};
$('logout').onclick=async()=>{try{await api('logout',{});account=null;workout=guest();render();await showPage('account');}catch(e){$('notice').textContent=e.message;}};
function localDay(date){const d=new Date(date);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function renderHistory(entries) {
  const reps=entries.reduce((sum,e)=>sum+e.totals.reduce((a,b)=>a+b,0),0);
  const decks=entries.filter(e=>e.completed===52).length;
  $('lifetime').innerHTML=[['TOTAL REPS',reps,'Every completed rep'],['WORKOUTS',entries.length,'Full and partial decks'],['FULL DECKS',decks,'52 cards completed']].map(([name,note,sub])=>`<div><span class="label">${name}</span><strong>${note}</strong><small>${sub}</small></div>`).join('');
  const days=Array.from({length:14},(_,i)=>{const d=new Date();d.setDate(d.getDate()-13+i);return{date:localDay(d),label:d.toLocaleDateString(undefined,{month:'short',day:'numeric'}),total:0};});
  entries.forEach(e=>{const day=days.find(d=>d.date===localDay(e.started));if(day)day.total+=e.totals.reduce((a,b)=>a+b,0);});
  const max=Math.max(100,...days.map(d=>d.total));
  $('chart').innerHTML=`<svg class="chart" viewBox="0 0 700 220" role="img" aria-label="Completed reps by workout start date over the last fourteen days"><line x1="42" y1="174" x2="690" y2="174"/><line x1="42" y1="24" x2="690" y2="24"/><text x="0" y="28">${max}</text><text x="20" y="178">0</text>${days.map((d,i)=>{const h=d.total/max*150;return `<rect x="${50+i*46}" y="${174-h}" width="27" height="${h}" rx="4"><title>${d.label}: ${d.total} reps</title></rect>${i%3===0||i===13?`<text class="axis" x="${64+i*46}" y="201" text-anchor="middle">${d.label}</text>`:''}`;}).join('')}</svg><p class="muted fine">Reps grouped by the date each workout started.</p>`;
  $('history').innerHTML=entries.length?entries.map(e=>`<article class="history-row"><span class="suit-icon">${e.completed===52?'✓':'♠'}</span><div><strong>${new Date(e.started).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</strong><small>${e.completed} / 52 cards · ${e.completed===52?'Full deck':'Partial deck'}</small><small>${suits.map((s,i)=>`${s.symbol} ${e.totals[i]}`).join(' &nbsp; ')}</small></div><div><strong>${e.totals.reduce((a,b)=>a+b,0)} reps</strong><small>${new Date(e.started).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</small></div></article>`).join(''):'<p class="empty-history">Your story starts with one card.<br>Complete an exercise to see your first workout here.</p>';
}
workout=guest();busy=true;render();
try {const result=await api('me');if(result.user){account=result.user;workout=result.workout;}}catch{$('notice').textContent='Account connection unavailable. You can train as a guest.';}
busy=false;render();await showPage(location.pathname==='/account'?'account':'workout');
window.addEventListener('storage',e=>{if(e.key===guestKey&&!account&&!busy){workout=guest();render();}});
