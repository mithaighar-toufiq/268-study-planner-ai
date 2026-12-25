'use strict';
/* 268 Study Planner AI - local rule-based scheduler, not a cloud LLM.
   Weight = priority x (0.6 + 0.2 x difficulty) x (1 + 7 / (daysUntilExam + 1)).
   Each day is split into 30-minute blocks by largest remainder, so daily
   and total hours always equal the available capacity exactly. */
var STORAGE_KEY = 'tousi268_planner_v1';
var DAY_MS = 86400000;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function parseDate(iso){
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||''));
  if (!m) return null;
  var ms = Date.UTC(+m[1], +m[2]-1, +m[3]);
  var d = new Date(ms);
  if (d.getUTCFullYear()!==+m[1] || d.getUTCMonth()!==+m[2]-1 || d.getUTCDate()!==+m[3]) return null;
  return ms;
}
function fmtDate(ms){ return new Date(ms).toISOString().slice(0,10); }
function todayISO(){ var d=new Date(); return fmtDate(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); }
function addDaysISO(iso, n){ return fmtDate(parseDate(iso) + n*DAY_MS); }
function prettyDate(iso){
  var ms = parseDate(iso); if (ms===null) return iso;
  var days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var d=new Date(ms);
  return days[d.getUTCDay()]+' '+d.getUTCDate()+' '+months[d.getUTCMonth()]+' '+d.getUTCFullYear();
}
function weightFor(subject, daysUntilExam){
  return subject.priority * (0.6 + 0.2*subject.difficulty) * (1 + 7/(daysUntilExam+1));
}

function generateSchedule(subjects, hoursPerDay, startISO){
  if (!Array.isArray(subjects) || !subjects.length) throw new Error('Add at least one subject first.');
  var start = parseDate(startISO);
  if (start===null) throw new Error('Pick a valid start date.');
  var hpd = Number(hoursPerDay);
  if (!isFinite(hpd) || hpd<0.5 || hpd>16 || Math.round(hpd*2)!==hpd*2)
    throw new Error('Study hours per day must be between 0.5 and 16, in half-hour steps.');
  var seen={};
  subjects.forEach(function(s){
    if (!s.name || !String(s.name).trim()) throw new Error('Every subject needs a name.');
    var key=String(s.name).trim().toLowerCase();
    if (seen[key]) throw new Error('Duplicate subject name: '+s.name+'.');
    seen[key]=true;
    if (!(s.difficulty>=1 && s.difficulty<=5)) throw new Error('Difficulty for '+s.name+' must be 1 to 5.');
    if (!(s.priority>=1 && s.priority<=5)) throw new Error('Priority for '+s.name+' must be 1 to 5.');
    var exam=parseDate(s.examDate);
    if (exam===null) throw new Error('Pick a valid exam date for '+s.name+'.');
    if (exam<=start) throw new Error('Exam date for '+s.name+' must be after the start date.');
  });
  var latestExam = Math.max.apply(null, subjects.map(function(s){return parseDate(s.examDate);}));
  var numDays = Math.round((latestExam-start)/DAY_MS);
  if (numDays>180) throw new Error('That plan spans '+numDays+' days. Keep the latest exam within 180 days of the start date.');
  var blocksPerDay = Math.round(hpd*2);
  var days=[], perSubject={};
  subjects.forEach(function(s){ perSubject[s.id]=0; });
  for (var i=0;i<numDays;i++){
    var dayMs=start+i*DAY_MS, dateISO=fmtDate(dayMs);
    var eligible=subjects.filter(function(s){ return parseDate(s.examDate)>dayMs; }).map(function(s){
      var daysUntil=Math.round((parseDate(s.examDate)-dayMs)/DAY_MS);
      return { subject:s, daysUntilExam:daysUntil, weight:weightFor(s,daysUntil) };
    });
    /* eligible is never empty: the subject with the latest exam is
       eligible on every study day by construction. */
    var totalWeight=eligible.reduce(function(sum,e){return sum+e.weight;},0);
    eligible.forEach(function(e){
      e.rawBlocks=blocksPerDay*e.weight/totalWeight;
      e.blocks=Math.floor(e.rawBlocks);
      e.remainder=e.rawBlocks-e.blocks;
    });
    var assigned=eligible.reduce(function(sum,e){return sum+e.blocks;},0);
    var order=eligible.slice().sort(function(a,b){
      if (b.remainder!==a.remainder) return b.remainder-a.remainder;
      if (b.weight!==a.weight) return b.weight-a.weight;
      return String(a.subject.name).localeCompare(String(b.subject.name));
    });
    for (var r=0;r<blocksPerDay-assigned;r++) order[r%order.length].blocks+=1;
    var sessions=eligible.filter(function(e){return e.blocks>0;})
      .sort(function(a,b){return b.blocks-a.blocks;})
      .map(function(e){
        var hours=e.blocks/2;
        perSubject[e.subject.id]+=hours;
        return { subjectId:e.subject.id, subjectName:e.subject.name, hours:hours,
                 weight:Math.round(e.weight*100)/100, daysUntilExam:e.daysUntilExam };
      });
    days.push({ date:dateISO, sessions:sessions,
                totalHours:sessions.reduce(function(sum,s){return sum+s.hours;},0) });
  }
  var totalHours=days.reduce(function(sum,d){return sum+d.totalHours;},0);
  return { days:days, numDays:numDays, hoursPerDay:hpd, startDate:startISO,
           totalHours:totalHours, capacityHours:numDays*hpd, perSubject:perSubject };
}

function storageGet(){ try{ var raw=localStorage.getItem(STORAGE_KEY); return raw?JSON.parse(raw):null; }catch(e){ return null; } }
function storageSet(v){ try{ localStorage.setItem(STORAGE_KEY,JSON.stringify(v)); return true; }catch(e){ return false; } }
function byId(id){ return document.getElementById(id); }

function seedState(){
  var today=todayISO();
  return {
    subjects:[
      { id:'s1', name:'Mathematics', difficulty:5, priority:5, examDate:addDaysISO(today,7) },
      { id:'s2', name:'Physics', difficulty:4, priority:4, examDate:addDaysISO(today,10) },
      { id:'s3', name:'English', difficulty:2, priority:3, examDate:addDaysISO(today,14) }
    ],
    startDate:today, hoursPerDay:4, schedule:null, done:{}
  };
}
var state = storageGet();
if (!state || !Array.isArray(state.subjects)) state = seedState();
if (!state.done || typeof state.done!=='object') state.done={};

function persist(){ storageSet(state); }
function doneKey(date, subjectId){ return date+'|'+subjectId; }
function progress(){
  if (!state.schedule) return { doneHours:0, totalHours:0, doneSessions:0, totalSessions:0, percent:0 };
  var doneHours=0,totalSessions=0,doneSessions=0;
  state.schedule.days.forEach(function(day){
    day.sessions.forEach(function(s){
      totalSessions+=1;
      if (state.done[doneKey(day.date,s.subjectId)]){ doneSessions+=1; doneHours+=s.hours; }
    });
  });
  var total=state.schedule.totalHours;
  return { doneHours:doneHours, totalHours:total, doneSessions:doneSessions,
           totalSessions:totalSessions, percent: total?Math.round(doneHours/total*100):0 };
}

function renderSubjects(){
  var planned = state.schedule ? state.schedule.perSubject : {};
  byId('subjectBody').innerHTML = state.subjects.length ? state.subjects.map(function(s){
    return '<tr><td>'+esc(s.name)+'</td><td>'+s.difficulty+' / 5</td><td>'+s.priority+' / 5</td><td>'+
      esc(prettyDate(s.examDate))+'</td><td>'+(planned[s.id]!=null?planned[s.id]+' h':'not planned')+
      '</td><td><button type="button" data-remove="'+esc(s.id)+'">Remove</button></td></tr>';
  }).join('') : '<tr><td colspan="6">No subjects yet. Add your first subject above.</td></tr>';
  Array.prototype.forEach.call(byId('subjectBody').querySelectorAll('[data-remove]'), function(btn){
    btn.addEventListener('click', function(){
      state.subjects=state.subjects.filter(function(s){return s.id!==btn.getAttribute('data-remove');});
      regenerate(false); renderAll();
    });
  });
}

function renderSchedule(){
  var p=progress();
  if (!state.schedule){
    byId('stats').innerHTML='';
    byId('progressFill').style.width='0%';
    byId('progressText').textContent='No schedule yet. Add subjects and press Generate schedule.';
    byId('scheduleList').innerHTML='';
    return;
  }
  var sc=state.schedule;
  byId('stats').innerHTML=
    '<div class="stat"><b>'+sc.numDays+'</b><span>Study days</span></div>'+
    '<div class="stat"><b>'+sc.totalHours+' h</b><span>Total planned (capacity '+sc.capacityHours+' h)</span></div>'+
    '<div class="stat"><b>'+p.doneHours+' h</b><span>Hours completed</span></div>'+
    '<div class="stat"><b>'+p.percent+'%</b><span>Progress by hours</span></div>'+
    '<div class="stat"><b>'+p.doneSessions+' / '+p.totalSessions+'</b><span>Sessions done</span></div>';
  byId('progressFill').style.width=p.percent+'%';
  byId('progressText').textContent=p.doneHours+' of '+p.totalHours+' planned hours done ('+p.percent+'%). Tick a session when you finish it.';
  byId('scheduleList').innerHTML=sc.days.map(function(day){
    return '<div class="day"><h3>'+esc(prettyDate(day.date))+' - '+day.totalHours+' h</h3>'+
      day.sessions.map(function(s){
        var key=doneKey(day.date,s.subjectId), done=!!state.done[key];
        return '<div class="session'+(done?' done':'')+'"><label>'+
          '<input type="checkbox" data-done="'+esc(key)+'"'+(done?' checked':'')+'> '+
          esc(s.subjectName)+' <span class="muted">(exam in '+s.daysUntilExam+' day'+(s.daysUntilExam===1?'':'s')+', weight '+s.weight+')</span></label>'+
          '<span class="hours">'+s.hours+' h</span></div>';
      }).join('')+'</div>';
  }).join('');
  Array.prototype.forEach.call(byId('scheduleList').querySelectorAll('[data-done]'), function(box){
    box.addEventListener('change', function(){
      var key=box.getAttribute('data-done');
      if (box.checked) state.done[key]=true; else delete state.done[key];
      persist(); renderSchedule();
    });
  });
}
function renderAll(){ renderSubjects(); renderSchedule(); }

function regenerate(showError){
  try{
    state.schedule=generateSchedule(state.subjects, state.hoursPerDay, state.startDate);
    byId('planError').textContent='';
    /* drop done flags that no longer exist in the new plan */
    var valid={};
    state.schedule.days.forEach(function(day){ day.sessions.forEach(function(s){ valid[doneKey(day.date,s.subjectId)]=true; }); });
    Object.keys(state.done).forEach(function(k){ if(!valid[k]) delete state.done[k]; });
    persist(); return true;
  }catch(e){
    state.schedule=null; persist();
    if (showError) byId('planError').textContent=e.message;
    return false;
  }
}

function init(){
  byId('startDate').value=state.startDate||todayISO();
  byId('hoursPerDay').value=state.hoursPerDay||4;
  byId('subExam').value=addDaysISO(todayISO(),7);
  if (!state.schedule) regenerate(false);
  renderAll();

  byId('btnAddSubject').addEventListener('click', function(){
    var name=byId('subName').value.trim();
    var exam=byId('subExam').value;
    var start=byId('startDate').value||todayISO();
    if (!name){ byId('subjectError').textContent='Enter a subject name.'; return; }
    if (state.subjects.some(function(s){return s.name.toLowerCase()===name.toLowerCase();})){
      byId('subjectError').textContent='That subject is already in the list.'; return;
    }
    if (parseDate(exam)===null){ byId('subjectError').textContent='Pick a valid exam date.'; return; }
    if (parseDate(start)!==null && parseDate(exam)<=parseDate(start)){
      byId('subjectError').textContent='Exam date must be after the start date ('+start+').'; return;
    }
    byId('subjectError').textContent='';
    state.subjects.push({ id:'s'+Date.now(), name:name,
      difficulty:parseInt(byId('subDifficulty').value,10),
      priority:parseInt(byId('subPriority').value,10), examDate:exam });
    byId('subName').value='';
    state.startDate=start;
    regenerate(true); renderAll();
  });

  byId('btnGenerate').addEventListener('click', function(){
    state.startDate=byId('startDate').value;
    state.hoursPerDay=Number(byId('hoursPerDay').value);
    if (regenerate(true)) renderAll(); else renderAll();
  });

  byId('btnResetDemo').addEventListener('click', function(){
    state=seedState(); regenerate(false);
    byId('startDate').value=state.startDate;
    byId('hoursPerDay').value=state.hoursPerDay;
    byId('subjectError').textContent=''; byId('planError').textContent='';
    renderAll();
  });
}
if (typeof document!=='undefined') document.addEventListener('DOMContentLoaded', init);
if (typeof window!=='undefined') window.App268={generateSchedule:generateSchedule,weightFor:weightFor,parseDate:parseDate};
