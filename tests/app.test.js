import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newWorkout, advance, value } from '../public/game.js';
let processHandle, origin, cookie;
const directory=mkdtempSync(join(tmpdir(),'deck-test-'));
before(async()=>{
  processHandle=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',NODE_ENV:'test',DB_PATH:join(directory,'test.db')},stdio:['ignore','pipe','pipe']});
  origin=await new Promise((resolve,reject)=>{processHandle.stdout.on('data',d=>{const match=d.toString().match(/http:\/\/localhost:(\d+)/);if(match)resolve(`http://127.0.0.1:${match[1]}`);});processHandle.once('error',reject);processHandle.once('exit',code=>reject(new Error(`Server exited ${code}`)));});
});
after(async()=>{await new Promise(resolve=>{processHandle.once('exit',resolve);processHandle.kill();});rmSync(directory,{recursive:true,force:true});});
async function call(path,data,session=cookie,extra={}) {const res=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(session?{Cookie:session}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})});return{status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')};}
test('a deck has 52 unique cards and exactly 380 reps, 95 per exercise',()=>{const state=newWorkout();assert.equal(new Set(state.deck.map(c=>c.suit+c.rank)).size,52);assert.equal(state.deck.reduce((n,c)=>n+value(c),0),380);for(let i=0;i<52;i++){advance(state,'draw');advance(state,'complete');}assert.deepEqual(state.totals,[95,95,95,95]);assert.ok(state.finished);assert.throws(()=>advance(state,'draw'));});
test('cannot skip a pending card or complete one twice',()=>{const state=newWorkout();assert.throws(()=>advance(state,'complete'));advance(state,'draw');assert.throws(()=>advance(state,'draw'));advance(state,'complete');assert.throws(()=>advance(state,'complete'));});
test('account lifecycle, authoritative reps, isolation, history, cookie expiry and logout',async()=>{
  assert.equal((await call('history',undefined,null)).status,401);
  const registration=await call('register',{username:'Athlete',password:'a-secure-password',remember:true});
  assert.equal(registration.status,200);assert.match(registration.cookie,/Max-Age=2592000/);assert.match(registration.cookie,/HttpOnly/);cookie=registration.cookie.split(';')[0];
  let state=registration.data.workout;assert.equal(state.deck.length,0);
  assert.equal((await call('register',{username:'athlete',password:'another-password'})).status,409);
  const update=async action=>call('workout',{action,id:state.id,revision:state.revision});
  const drawn=await update('draw');state=drawn.data.workout;assert.equal(state.deck.length,1);assert.equal(state.totals.reduce((a,b)=>a+b),0);
  const previous=structuredClone(state);state=(await update('complete')).data.workout;
  assert.equal(state.totals.reduce((a,b)=>a+b),value(state.deck[0]));
  assert.equal((await call('workout',{action:'complete',id:previous.id,revision:previous.revision})).status,409);
  assert.equal((await call('me')).data.workout.completed,1);
  state=(await update('reset')).data.workout;assert.equal(state.completed,0);
  const history=await call('history');assert.equal(history.data.entries.length,1);assert.equal(history.data.entries[0].completed,1);
  const second=await call('register',{username:'OtherAthlete',password:'another-password',remember:false},null);assert.doesNotMatch(second.cookie,/Max-Age/);
  assert.equal((await call('history',undefined,second.cookie.split(';')[0])).data.entries.length,0);
  assert.equal((await call('workout',{action:'draw',id:state.id,revision:state.revision},cookie,{Origin:'https://evil.example'})).status,403);
  assert.equal((await call('login',{username:'Athlete',password:'wrong-password'},null)).status,401);
  assert.equal((await call('logout',{})).status,200);assert.equal((await call('me')).data.user,null);
  const login=await call('login',{username:'athlete',password:'a-secure-password',remember:true},null);assert.equal(login.status,200);assert.equal(login.data.workout.id,state.id);
});
test('static app and health endpoints are served with security headers',async()=>{const res=await fetch(origin);assert.equal(res.status,200);assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(await res.text(),/DECK OF PAIN/);assert.equal((await call('health')).status,200);assert.equal((await fetch(origin+'/server.js')).status,404);});
