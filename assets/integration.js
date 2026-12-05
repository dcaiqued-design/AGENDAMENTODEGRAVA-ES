/* Integração de mesma origem: nunca acessa o agente a partir do site hospedado. */
(() => {
if(!window.ingestLocal)return;
let online=false, health={}, sources=[], bindings=[], history=[], pending=false, refreshing, firstRead=true;
const pilotSlots=[0,1];
records=[];recording=[false,false,false,false];
const label={scheduled:'Agendada',running:'Em gravação',completed:'Concluída',failed:'Falha',interrupted:'Interrompida',missed:'Perdida',canceled:'Cancelada',recording:'Processo de gravação ativo'};
const safe=escapeHTML;
const source=i=>pilotSlots.includes(i)?sources.find(s=>s.id===bindings.find(b=>b.slot===i)?.source_id):undefined;
const ongoing=()=>history.filter(r=>r.status==='recording');
const active=i=>ongoing().find(r=>r.source_id===source(i)?.id);
async function api(path,data){
 const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(35000)});
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Agente local não encontrado. Inicie INICIAR_INGEST.bat.');
 const body=await r.json();if(!r.ok)throw Error(body.error||'Falha no agente');return body;
}
const duration=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
 .map(value=>String(value).padStart(2,'0')).join(':');
const fileSize=bytes=>bytes==null?'—':bytes>=1024**2?(bytes/1024**2).toFixed(1)+' MB':Math.ceil(bytes/1024)+' KB';
function clock(r){return r.status==='recording'
 ? '<time data-started="'+safe(r.started_at)+'">'+duration(r.duration_seconds)+'</time>'
 : duration(r.duration_seconds);}
function updateClocks(){
 for(const timer of document.querySelectorAll('[data-started]')){
  timer.textContent=duration(Math.max(0,Math.floor((Date.now()-Date.parse(timer.dataset.started))/1000)));
 }
}
function status(){
 document.querySelector('.side-pill').textContent=online?'Agente local conectado · '+(health.ffmpeg?'FFmpeg disponível':'FFmpeg ausente'):'Agente local indisponível';
 document.querySelector('.mode-description').textContent=online?'Operação local · REC e STOP controlam o FFmpeg.':'Operação local · aguardando conexão com o agente.';
 const canRecord=online&&health.ffmpeg&&pilotSlots.some(i=>source(i)&&!active(i));
 const canStop=online&&ongoing().length>0;
 for(const button of document.querySelectorAll('[onclick="chooseRecord()"],[onclick="recordAll()"]'))button.disabled=pending||!canRecord;
 for(const button of document.querySelectorAll('[onclick="stopAll()"]'))button.disabled=pending||!canStop;
 document.querySelector('[data-filter="all"]').textContent='Todos ('+pilotSlots.length+')';
 document.querySelector('[data-filter="alert"]').textContent='Com alerta ('+pilotSlots.filter(slot=>channelAlert[slot]).length+')';
 document.querySelector('[data-filter="idle"]').textContent='Captura inativa ('+pilotSlots.filter(slot=>!recording[slot]).length+')';
 const stats=document.querySelectorAll('.stats .stat');
 stats[0].querySelector('.stat-number').textContent=online?pilotSlots.filter(source).length:'—';
 stats[3].querySelector('.stat-number').textContent=online&&health.disk_free_bytes!=null?(health.disk_free_bytes/1024**3).toFixed(1)+' GB':'—';
 $('stat-rec').textContent=online?history.filter(r=>r.status==='recording').length:'—';
 $('stat-agenda').textContent=online?records.filter(r=>r.status==='scheduled').length:'—';
 $('local-history-count').textContent=online?history.length:'—';
 $('local-error-count').textContent=online?history.filter(r=>['failed','interrupted'].includes(r.status)).length:'—';
 $('schedule-form').querySelector('button[type="submit"]').disabled=pending||!online||!pilotSlots.some(source);
 const input=$('input-device');
 for (const option of input.options) {
  const signal = source(Number(option.value.slice(-1)) - 1);
  option.disabled = !signal;
  option.textContent = signal ? option.value + ' · ' + signal.name : option.value + ' · sem fonte';
 }
 for (const button of document.querySelectorAll('[data-config-slot]')) {
  const slot = Number(button.dataset.configSlot);
  button.disabled = !online || pending;
  button.textContent = 'Canal ' + (slot + 1) + ' · ' + (source(slot)?.name || 'Vincular fonte');
 }
 if(!input.selectedOptions[0]||input.selectedOptions[0].disabled){
  input.selectedIndex=Array.from(input.options).findIndex(option=>!option.disabled);
 }
}
channelCard=function(i){
 const s=source(i),r=active(i),pilot=pilotSlots.includes(i);
 const previous=s&&history.find(entry=>entry.source_id===s.id&&entry.status!=='recording');
 const state=!pilot?'Canal não comissionado':!online?'Agente offline':!s?'Entrada não vinculada':r?'Sessão de captura ativa':!health.ffmpeg?'Codificador indisponível':'Captura inativa';
 const previousState={completed:'Arquivo finalizado',failed:'Erro de captura',interrupted:'Captura interrompida'};
 const result=previous ? previousState[previous.status] || previous.status : 'Sem registro';
 return `<article class="channel local-channel"><div class="channel-head">
  <strong>Canal ${i+1} · ${safe(s?.name||NAMES[i].split(' – ')[1])}</strong><span class="signal">${safe(s ? s.protocol.toUpperCase() : '—')}</span>
 </div><div class="channel-viewport"><span>Monitor de vídeo indisponível</span></div>
 <div class="channel-meter channel-telemetry">
  <div><small>Captura</small><span class="rec-state ${r&&online?'recording':''}"><span class="rec-dot"></span>${state}</span></div>
  <div><small>Protocolo de entrada</small><strong>${safe(s?.protocol?.toUpperCase()||"—")}</strong></div><div><small>Monitor</small><strong>${s?.preview_path?"WebRTC":"—"}</strong></div><div><small>Vídeo / FPS</small><strong>Não medido</strong></div><div><small>Áudio / captura</small><strong>${s?"AAC · 128 kbps (saída)":"—"}</strong></div><div><small>Tamanho do arquivo</small><strong>${r?fileSize(r.file_size_bytes):"—"}</strong></div><div><small>Tempo de sessão</small><strong class="capture-clock">${r&&online?clock(r):'—'}</strong></div>
  <div><small>Última sessão</small><strong class="${['failed','interrupted'].includes(previous?.status)?'capture-error':''}" title="${safe(previous?.error||'')}">${safe(result)}</strong></div>
 </div><div class="channel-controls"><small>${pilot?(s?.preview_path?'Monitor WebRTC':'Monitor WebRTC não configurado'):'Canal fora do piloto'}</small>
  <div class="channel-btns">${pilot?`<button class="mini-control" data-capture="${i}" data-recording="${Boolean(r)}" ${!online||pending||!s||(!r&&!health.ffmpeg)?'disabled':''} onclick="toggleRecord(${i})" aria-label="${r?'Parar':'Gravar'} canal ${i+1}">${r?'■ STOP':'● REC'}</button>
  <button class="mini-control" onclick="channelDetails(${i})" aria-label="Configurar canal ${i+1}" ${!online?'disabled':''}>⚙</button>`:''}</div>
 </div></article>`;
};
showNotice=()=>openModal('Integração local','O monitor WebRTC exibe as fontes locais compatíveis. O estado de captura acompanha o processo FFmpeg. Confira o arquivo finalizado para validar a gravação.');
async function action(fn){if(!online||pending)return;pending=true;render();try{await fn();}catch(e){toast(e.message);}finally{await refresh();pending=false;render();}}
toggleRecord=i=>action(async()=>{const s=source(i),r=active(i);if(!s)throw Error('Configure uma fonte primeiro.');const result=await api(r?'recordings/'+r.id+'/stop':'recordings/start',r?{}:{source_id:s.id,title:s.name});toast(!r?'FFmpeg iniciado.':result.status==='completed'?'Gravação finalizada.':'Gravação encerrada com falha. Confira o histórico.');});
recordAll=()=>action(async()=>{const errors=[];for(const i of pilotSlots){const s=source(i);if(s&&!active(i)){try{await api('recordings/start',{source_id:s.id,title:s.name});}catch(e){errors.push('Canal '+(i+1)+': '+e.message);}}}toast(errors.length?errors.join(' · '):'Comandos enviados às fontes configuradas.');});
const stopSession=id=>api('recordings/'+id+'/stop',{});
window.stopRecording=id=>action(async()=>{
 const result=await stopSession(id);
 toast(result.status==='completed'?'Gravação finalizada.':'A gravação terminou com falha.');
});
stopAll=()=>action(async()=>{
 const sessions=ongoing();
 const outcomes=await Promise.allSettled(sessions.map(session=>stopSession(session.id)));
 const failures=outcomes.filter(result=>result.status==='rejected'||result.value.status!=='completed').length;
 toast(failures ? failures+' sessão(ões) com falha ao finalizar.' : 'Gravações finalizadas.');
});
chooseRecord=()=>{if(!online)return toast('Inicie o agente local.');openModal('Gravação no computador local',pilotSlots.filter(i=>source(i)&&!active(i)).map(i=>`<button class="btn" onclick="closeModal();toggleRecord(${i})">Canal ${i+1}: ${safe(source(i)?.name||'Sem fonte')}</button>`).join(''),true);};
const monitorAudio={};
channelDetails=i=>{
 if(!pilotSlots.includes(i)||!online)return;
 const options=list=>list.map(s=>`<option value="${safe(s.id)}">${safe(s.name)} · ${safe(s.protocol.toUpperCase())}</option>`).join('');
 const ids=JSON.parse(localStorage.getItem('recent-source-ids')||'[]');
 const recent=ids.map(id=>sources.find(s=>s.id===id)).filter(Boolean);
 openModal('Configurações · Canal '+(i+1),`<form id="bind-form"><label>Fonte cadastrada<select name="existing"><option value="">Escolha uma fonte</option>${options(sources)}</select></label><button class="btn primary">Usar fonte cadastrada</button></form><details ${sources.length?'':'open'}><summary>Cadastrar nova fonte</summary><form id="new-source"><label>Nome<input name="name" required maxlength="100"></label><label>Protocolo<select name="protocol"><option>rtmp</option><option>rtmps</option><option>srt</option></select></label><label>Endereços recentes<select name="recent"><option value="">Digitar URL</option>${options(recent)}</select></label><button type="button" class="btn small" id="clear-recent">Limpar histórico</button><label>URL<input name="url" type="password" autocomplete="off" required></label><button class="btn primary">Cadastrar e usar</button></form></details><p id="bind-error" role="alert"></p>`,true);
 const saved=$('bind-form'),form=$('new-source');
 const technical=document.createElement('div');technical.className='channel-settings-sections';
 const fixedField=(name,value)=>'<label>'+name+'<input readonly value="'+safe(value)+'"></label>';
 const group=(name,fields)=>'<details open><summary>'+name+'</summary><div class="technical-fields">'+fields.join('')+'</div></details>';
 technical.innerHTML=group('Áudio',[fixedField('Medição','Pico · dBFS'),fixedField('Canais monitorados','CH 1 / CH 2'),fixedField('Codec de gravação','AAC'),fixedField('Bitrate de gravação','128 kbps')])+group('Vídeo',[fixedField('Resolução','Igual à origem'),fixedField('Quadros por segundo','Igual à origem'),fixedField('Codec','Cópia da origem')])+group('Recepção',[fixedField('Timeout de leitura','8 segundos'),fixedField('Protocolos aceitos','RTMP / RTMPS / SRT')])+group('Visualização',[fixedField('Monitor','WebRTC'),fixedField('Proporção','16:9'),'<label>Exibir medidores<select id="monitor-audio-choice"><option value="yes">Sim</option><option value="no">Não</option></select></label>'])+group('Transmissão',[fixedField('Saída','Não implementada')])+group('Gravação',[fixedField('Formato','MP4'),fixedField('Processamento','FFmpeg')]);
 const audioChoice=technical.querySelector('#monitor-audio-choice');audioChoice.value=monitorAudio[i]===false?'no':'yes';audioChoice.onchange=()=>{monitorAudio[i]=audioChoice.value==='yes';renderLocalSignalCards();};
 form.closest('details').after(technical);
 saved.existing.value=source(i)?.id||'';
 const info=document.createElement('label');info.textContent='URL cadastrada';const address=document.createElement('input');address.readOnly=true;info.append(address);saved.existing.after(info); const showSource=()=>{const item=sources.find(s=>s.id===saved.existing.value);address.value=item?.display_url||(item?.preview_path?'rtmp://127.0.0.1:1935/'+item.preview_path:'');address.placeholder='Selecione uma fonte';};saved.existing.onchange=showSource;showSource();
 const nameInput=form.elements.namedItem('name');const names=document.createElement('datalist');names.id='known-source-names';for(const item of sources){const o=document.createElement('option');o.value=item.name;names.append(o);}nameInput.after(names);nameInput.setAttribute('list',names.id);nameInput.addEventListener('change',()=>{const matches=sources.filter(item=>item.name.toLowerCase()===nameInput.value.trim().toLowerCase());if(matches.length===1){saved.existing.value=matches[0].id;showSource();if(!Array.from(form.recent.options).some(o=>o.value===matches[0].id)){form.recent.add(new Option(matches[0].name,matches[0].id));}form.recent.value=matches[0].id;form.recent.onchange();}});
 form.recent.onchange=()=>{const item=sources.find(s=>s.id===form.recent.value);form.url.readOnly=!!item;form.url.type=item?'text':'password';form.url.value=item?(item.display_url||'Endereço protegido'):'';if(item)form.protocol.value=item.protocol;};
 $('clear-recent').onclick=()=>{ids.length=0;localStorage.removeItem('recent-source-ids');form.recent.length=1;form.recent.onchange();};
 saved.onsubmit=form.onsubmit=async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{
   const id=e.target===saved?saved.existing.value:(await api('sources',{name:form.elements.namedItem('name').value,protocol:form.protocol.value,url:form.url.value,reuse_source_id:form.recent.value})).id;
   if(!id)throw Error('Selecione uma fonte.');
   await api('channels',{slot:i,source_id:id});
   localStorage.setItem('recent-source-ids',JSON.stringify([id,...ids.filter(v=>v!==id)].slice(0,30)));
   closeModal();await refresh();
  }catch(err){$('bind-error').textContent=err.message;}finally{button.disabled=false;}
 };
};
schedEvents=()=>records.map((r,index)=>({...r,index,demo:false}));
renderRecords=()=>{$('records').innerHTML=records.map((r,i)=>`<tr><td>${safe(r.program)}</td><td>${safe(r.date)}</td><td>${safe(r.start)}–${safe(r.end)}${r.endDate===nextLocalDate(r.date)?' · dia seguinte':r.endDate!==r.date?' · fim em '+safe(r.endDate):''}</td><td>${safe(r.source_name)}</td><td>MP4</td><td>${safe(label[r.status]||r.status)}</td><td><button class="btn small" onclick="details(${i})">Detalhes</button>${r.status==='scheduled'?`<button class="btn small" onclick="removeRecord(${i})">Cancelar</button>`:''}</td></tr>`).join('')||'<tr><td colspan="7">Nenhum agendamento no agente.</td></tr>';$('stat-agenda').textContent=records.filter(r=>r.status==='scheduled').length;$('reports-count').textContent=records.length;};
details=i=>{const r=records[i];if(r)openModal(r.program,`${r.source_name}\n${new Date(r.begins_at).toLocaleString('pt-BR')} até ${new Date(r.ends_at).toLocaleString('pt-BR')}${r.endDate===nextLocalDate(r.date)?' (dia seguinte)':''}\n${label[r.status]||r.status}\nSalvo no agente local.`);};
removeRecord=i=>action(async()=>{const r=records[i];if(r&&confirm('Cancelar '+r.program+'?')){await api('jobs/'+r.id+'/cancel',{});toast('Agendamento cancelado.');}});
const table=(columns,rows,empty)=>`<div class="table-wrap"><table class="data-table">
 <thead><tr>${columns.map(name=>`<th scope="col">${name}</th>`).join('')}</tr></thead>
 <tbody>${rows||`<tr><td colspan="${columns.length}">${empty}</td></tr>`}</tbody></table></div>`;
const download=r=>r.downloadable?`<a class="btn small" href="/api/recordings/${encodeURIComponent(r.id)}/file" download>Baixar MP4</a>`:'—';
const nextLocalDate=date=>{
 const next=new Date(date+'T12:00:00');
 next.setDate(next.getDate()+1);
 return localDate(next);
};
const recordingRow=r=>`<tr><td><b>${safe(r.title)}</b><small>${safe(r.source_name)}</small></td>
 <td>${safe(new Date(r.started_at).toLocaleString('pt-BR'))}</td><td>${clock(r)}</td>
 <td>${safe(label[r.status]||r.status)}<small>${safe(r.error||r.media_warning||'')}</small></td><td>${r.status==='recording'?`<button class="btn small" ${pending?'disabled':''} onclick="stopRecording('${safe(r.id)}')">Parar</button>`:download(r)}</td></tr>`;
renderRecent=()=>{
 const headers=['Gravação','Início','Tempo decorrido','Estado','Ações'];
 const empty=online?'Nenhuma gravação no agente.':'Agente local indisponível.';
 const running=history.filter(r=>r.status==='recording'),finished=history.filter(r=>r.status!=='recording');
 $('all-recordings').innerHTML=(running.length?'<h3>Gravando agora</h3>'+table(headers,running.map(recordingRow).join(''),empty):'')+'<h3>Sessões encerradas</h3>'+table(headers,finished.map(recordingRow).join(''),empty);
 const files=history.filter(r=>r.file_size_bytes>0).map(r=>`<tr>
  <td><b>${safe(r.file_name)}</b><small>${safe(r.title)}</small></td><td>${fileSize(r.file_size_bytes)}</td>
  <td>${safe(label[r.status]||r.status)}</td><td>${download(r)}</td></tr>`).join('');
 $('page-files').querySelector('article').innerHTML=table(['Arquivo','Tamanho','Estado','Download'],files,online?'Nenhum arquivo encontrado na pasta de gravações.':empty);
};
const endDateField=document.createElement('div');
endDateField.className='field quarter';
endDateField.innerHTML='<label for="record-end-date">Data de término</label><input id="record-end-date" type="date"><small>Se ficar em branco, vale a data de início.</small>';
$('end').closest('.field').after(endDateField);
window.submitLocalSchedule=()=>action(async()=>{const i=Number($('input-device').value.match(/[1-4]/)?.[0])-1,s=source(i);if(!s)throw Error('Configure a fonte desse canal pelo botão ⚙.');const start=new Date($('date').value+'T'+$('start').value),end=new Date(($('record-end-date').value||$('date').value)+'T'+$('end').value);if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start)throw Error('Confira a data e os horários.');await api('jobs',{program:$('program').value,source_id:s.id,calendar_event_id:selectedEvent||null,begins_at:start.toISOString(),ends_at:end.toISOString(),pre_seconds:Number($('pre').value)*60,post_seconds:Number($('post').value)*60});selectedEvent='';$('record-end-date').value='';selectedDate=$('date').value;view('list');toast('Agendamento salvo no agente. Mantenha o computador e o serviço ligados.');});
// Opções futuras podem ser exploradas, sem promessa de execução pelo agente.
const fixed={repeat:'Não repetir',codec:'Copiar sem reencodar',format:'MP4',resolution:'Igual à origem',fps:'Igual à origem',bitrate:'Automático',audio:'AAC estéreo',channels:'Estéreo 2.0',profile:'Padrão Ingest',backup:'Nenhuma',split:'Não dividir',secondary:'Desativada',retention:'Manter até exclusão manual',notify:'Desativadas'};
for(const [id,value] of Object.entries(fixed)){const node=$(id);node.value=value;node.title='Em desenvolvimento: esta escolha não será aplicada pelo agente.';const note=document.createElement('small');node.disabled=true;note.textContent='Em desenvolvimento · não aplicado';node.parentElement.append(note);}
for(const id of ['signal-name','signal-url','feed','loss','multisignal','destination','filename','emails','requester','notes','category','priority']){$(id).disabled=true;$(id).title='Em desenvolvimento: não aplicado. Fontes reais são configuradas nos canais.';const note=document.createElement('small');note.textContent='Em desenvolvimento · não aplicado';$(id).parentElement.append(note);}
$('input-device').replaceChildren(...pilotSlots.map(i=>new Option('Canal '+(i+1),'Canal '+(i+1))));
document.querySelectorAll('#signal-chips button').forEach(b=>{b.disabled=true;b.title='A gravação usa o protocolo da fonte vinculada.';});
document.querySelector('#schedule-form .foot small').textContent='Agendamento real no agente · MP4, vídeo copiado e áudio AAC 128 kb/s; sem conversão de resolução ou frame rate.';
const descriptions={
 operation:'Acompanhe e controle os dois canais do piloto.',
 signals:'Vincule fontes RTMP, RTMPS ou SRT aos canais 1 e 2.',
 list:'Consulte os agendamentos salvos no agente local.',
 recordings:'Acompanhe o estado e o tempo decorrido das sessões.',
 settings:'Configuração do agente neste computador.',
 reports:'Indicadores do banco de dados local.',
};
for(const [id,description] of Object.entries(descriptions))$('page-'+id).querySelector('.page-head p').textContent=description;
const settings = $('page-settings');
const shortcut = settings.querySelector('button[onclick*="signals"]');
const sourceControls = shortcut.parentElement;
shortcut.remove();
for (const slot of pilotSlots) {
 const button = document.createElement('button');
 button.type = 'button';
 button.className = 'btn';
 button.dataset.configSlot = slot;
 button.onclick = () => channelDetails(slot);
 sourceControls.append(button);
}
settings.querySelector('.card h2:last-of-type').textContent = 'Atualizações no Windows';
settings.querySelectorAll('.status-row').forEach(row => row.remove());
settings.querySelector('.note-text').textContent = 'Na primeira vez, execute ATUALIZAR_E_ABRIR_INGEST.bat. Depois, use o atalho Ingest Control na área de trabalho. Finalize as gravações e feche o agente antes de atualizar.';
$('page-recordings').querySelector('button').textContent='● Gravar agora';
$('page-recordings').querySelector('.box-head').textContent='Histórico do agente';
$('page-reports').querySelectorAll('.status-tile')[1].innerHTML='<span class="note-text">GRAVAÇÕES NO AGENTE</span><div class="value" id="local-history-count">—</div>';
$('page-reports').querySelectorAll('.status-tile')[2].innerHTML='<span class="note-text">FALHAS REGISTRADAS</span><div class="value" id="local-error-count">—</div>';
$('page-reports').querySelector('.badge').textContent='Banco do agente';
function refresh(){
 if(refreshing)return refreshing;
 refreshing=(async()=>{
  try{
   const result=await api('dashboard');
   const stable=items=>items.map(({duration_seconds,...rest})=>rest);
   const changed=!online||JSON.stringify([health,sources,bindings,stable(history)])!==
    JSON.stringify([result.health,result.sources,result.channels,stable(result.recordings)]);
   const jobsChanged=JSON.stringify(records.map(({id,status})=>({id,status})))!==
    JSON.stringify(result.jobs.map(({id,status})=>({id,status})));
   ({health,sources,channels:bindings,recordings:history}=result);
   records=result.jobs.map(v=>{
    const d=new Date(v.begins_at),e=new Date(v.ends_at);
    return {...v,date:localDate(d),endDate:localDate(e),start:d.toTimeString().slice(0,5),end:e.toTimeString().slice(0,5),
     channel:pilotSlots.find(i=>source(i)?.id===v.source_id)??-1};
   });
   online=true;
   recording=NAMES.map((_,i)=>!!active(i));
   channelAlert=NAMES.map((_,i)=>{const last=history.find(r=>r.source_id===source(i)?.id);return ['failed','interrupted'].includes(last?.status);});
   if(changed||jobsChanged)render();
  }catch(e){
   if(online||firstRead){
    online=false;
    audioLevels={};
    health={};sources=[];bindings=[];history=[];records=[];
    recording=NAMES.map(()=>false);channelAlert=NAMES.map(()=>false);
    render();
   }
  }finally{firstRead=false;refreshing=null;}
 })();
 return refreshing;
}
const signalGrid = $('signals-channels');
signalGrid.closest('.card').querySelector('.badge').remove();
$('operation-channels').closest('.card').querySelector('.badge')?.remove();
const signalCards = [];
const dashboardCards = [];
const operationCards = [];
const monitorPages = ['dashboard','operation','signals'];
let audioLevels = {};
let audioPending = false;
function updateAudioRails() {
 for (const rail of document.querySelectorAll('.audio-rail')) {
  const levels = audioLevels[source(Number(rail.dataset.slot))?.id] || [];
  rail.querySelectorAll('meter').forEach((meter,index)=>{
   const level = levels[index];
   meter.value = Number.isFinite(level) ? level : -60;
   meter.nextElementSibling.textContent = Number.isFinite(level) ? (level <= -60 ? '≤−60' : level.toFixed(0)) : '—';
  });
 }
}
async function refreshAudio() {
 if (audioPending || !online || !monitorPages.includes(currentPage) || !pilotSlots.some(slot=>source(slot)?.preview_path)) return;
 audioPending = true;
 try { audioLevels = await api('audio-levels'); }
 catch (_) { audioLevels = {}; }
 finally { audioPending = false; updateAudioRails(); }
}
let previewAvailable;
let previewCheckPending = false;
async function checkPreviewService() {
 if (previewCheckPending || !online || !monitorPages.includes(currentPage) || !pilotSlots.some(slot=>source(slot)?.preview_path)) return;
 previewCheckPending = true;
 let available = false;
 try {
  await fetch('http://127.0.0.1:8889/', {mode:'no-cors', cache:'no-store', signal:AbortSignal.timeout(2000)});
  available = true;
 } catch (_) {
  // Keep the status panel visible when the browser cannot reach MediaMTX.
 }
 previewCheckPending = false;
 if (previewAvailable !== available) {
  previewAvailable = available;
  render();
 }
}
$('dashboard-channels').classList.add('pilot-monitor');
const emptyDashboardChannels = document.createElement('p');
emptyDashboardChannels.className = 'empty';
emptyDashboardChannels.textContent = 'Nenhum canal corresponde ao filtro.';
$('dashboard-channels').replaceChildren(emptyDashboardChannels);
signalGrid.replaceChildren();
$('operation-channels').replaceChildren();

window.renderLocalSignalCards = function () {
 for(const [grid,cards,page] of [[signalGrid,signalCards,'signals'],[$('dashboard-channels'),dashboardCards,'dashboard'],[$('operation-channels'),operationCards,'operation']]){
 for (const [slot] of NAMES.entries()) {
  const template = document.createElement('template');
  template.innerHTML = channelCard(slot);
  const nextCard = template.content.firstElementChild;
  let card = cards[slot];
  if (!card) {
   card = nextCard;
   cards[slot] = card;
   grid.append(card);
  } else {
   for (const selector of ['.channel-head', '.channel-meter', '.channel-controls']) {
    const current = card.querySelector(selector);
    const next = nextCard.querySelector(selector);
    if (!current.isEqualNode(next)) current.replaceWith(next);
   }
  }

  const signal = source(slot);
  const path = signal?.preview_path;
  const viewport = card.querySelector('.channel-viewport');
  const player = viewport.querySelector('.channel-preview');
  const visible=page==='signals'||page==='operation'||pilotSlots.includes(slot)&&(filter==='all'||filter==='rec'&&recording[slot]||filter==='idle'&&!recording[slot]||filter==='alert'&&channelAlert[slot]);
  card.style.display=visible?'':'none';
  const compatible = ['live/test', 'live/teste', 'live/stream'].includes(path);
  const rail = card.querySelector('.audio-rail');
  if (!rail) {
   const meters = document.createElement('div');
   meters.className = 'audio-rail';
   meters.dataset.slot = slot;
   meters.innerHTML = '<small>dBFS</small>' + ['1','2'].map(number=>`<div><span>CH ${number}</span><meter min="-60" max="0" low="-24" high="-6" optimum="-12" value="-60" aria-label="Pico de áudio do canal ${number}"></meter><span>—</span></div>`).join('');
   viewport.after(meters);
  }
  viewport.classList.remove('with-audio');
  const audioRail=card.querySelector('.audio-rail');if(audioRail)audioRail.hidden=monitorAudio[slot]===false;
  const showPreview = visible && currentPage === page && online && compatible && previewAvailable === true;
  viewport.firstElementChild.textContent = !compatible ? 'Monitor de vídeo não configurado' : previewAvailable === false ? 'Servidor WebRTC inacessível' : 'Conectando ao monitor de vídeo…';
  viewport.firstElementChild.hidden = showPreview;
  if (!showPreview || (player && player.dataset.path !== path)) player?.remove();
  card.classList.toggle('has-preview', showPreview);
  if (!showPreview) continue;
  const title = 'Preview ao vivo — Canal ' + (slot + 1) + ' · ' + signal.name;
  if (player?.dataset.path === path) {
   player.title = title;
   continue;
  }
  const frame = document.createElement('iframe');
  frame.className = 'channel-preview';
  frame.dataset.path = path;
  frame.title = title;
  frame.src = 'http://127.0.0.1:8889/' + path + '?muted=true';
  frame.allow = 'autoplay; fullscreen';
  frame.allowFullscreen = true;
  viewport.append(frame);
 }
 }
};
let selectedEvent='',token='',expires=0;
const calendar='c_18847iu0dupakig6grob3boj1cf22@resource.calendar.google.com';
const calendarBox=document.createElement('section');
calendarBox.className='card';
calendarBox.innerHTML='<h2>Reservas do Estúdio SP</h2><button class="btn" id="load-reservations">Consultar próximos eventos</button><select aria-label="Reserva do Google" id="google-reservation"><option value="">Selecione uma reserva</option></select><details><summary>Criar evento e convidar equipe</summary><form id="invite-form"><label>Programa<input name="title" required></label><label>Início<input type="datetime-local" name="begin" required></label><label>Término<input type="datetime-local" name="end" required></label><label>E-mails dos convidados<input type="email" multiple name="guests" placeholder="Separe os e-mails por vírgula"></label><button class="btn primary">Criar evento e enviar convites</button></form></details><p id="calendar-status" role="status"></p>';
$('studio-title').closest('.secthead').after(calendarBox);
const config=document.createElement('label');
config.textContent='Google Agenda · ID do cliente OAuth para Web';
const client=document.createElement('input');
client.value=localStorage.getItem('google-calendar-client')||'';
client.onchange=()=>{localStorage.setItem('google-calendar-client',client.value.trim());token='';};
config.append(client);settings.querySelector('.card').append(config);
let sdk,events=[];
async function authorize(){
 if(token&&Date.now()<expires)return;
 if(!client.value.trim())throw Error('Em Configurações, informe o ID do cliente OAuth da emissora.');
 if(!window.google?.accounts?.oauth2){
  if(!sdk)sdk=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.onload=resolve;script.onerror=()=>{sdk=null;reject(Error('Falha ao conectar ao Google.'));};document.head.append(script);});
  await sdk;
 }
 const auth=await new Promise((resolve,reject)=>google.accounts.oauth2.initTokenClient({client_id:client.value.trim(),scope:'https://www.googleapis.com/auth/calendar.events',callback:r=>r.error?reject(Error(r.error)):resolve(r),error_callback:()=>reject(Error('Autorização interrompida.'))}).requestAccessToken());
 token=auth.access_token;expires=Date.now()+(auth.expires_in-60)*1000;
}
async function calendarRequest(query,body){
 const res=await fetch('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendar)+'/events?'+query,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 if(!res.ok){if(res.status===401)token='';throw Error('Google Agenda ('+res.status+'). Confira o acesso ao calendário do estúdio.');}
 return res.json();
}
const picker=$('google-reservation'),message=$('calendar-status');
function fillReservation(event){
 selectedEvent='';
 if(!event)return;
 const a=new Date(event.start.dateTime),b=new Date(event.end.dateTime);
 if (!event.start.dateTime || !event.end.dateTime) {message.textContent='Selecione uma reserva com horário de início e fim.';return;}
 selectedEvent=event.id;
 $('program').value=event.summary||'Reserva do estúdio';$('date').value=localDate(a);$('start').value=a.toTimeString().slice(0,5);$('end').value=b.toTimeString().slice(0,5);$('record-end-date').value=localDate(b)===localDate(a)?'':localDate(b);
 message.textContent='Reserva selecionada. Confira o canal e confirme no formulário de gravação.';$('input-device').focus();
}
picker.onchange=()=>fillReservation(events.find(v=>v.id===picker.value));
$('load-reservations').onclick=async e=>{
 const button=e.currentTarget;button.disabled=true;
 try{await authorize();const q=new URLSearchParams({timeMin:new Date().toISOString(),timeMax:new Date(Date.now()+30*86400000).toISOString(),singleEvents:'true',orderBy:'startTime'});const list=[];let page;
 do{page=await calendarRequest(q);list.push(...(page.items||[]));if(page.nextPageToken)q.set('pageToken',page.nextPageToken);}while(page.nextPageToken);
 events=list.filter(v=>v.start?.dateTime&&v.end?.dateTime);selectedEvent='';picker.replaceChildren(new Option('Selecione uma reserva',''),...events.map(v=>new Option(new Date(v.start.dateTime).toLocaleString('pt-BR')+' · '+(v.summary||'Reservado'),v.id)));message.textContent=events.length+' reservas nos próximos 30 dias.';
 }catch(err){message.textContent=err.message;}finally{button.disabled=false;}
};
$('invite-form').onsubmit=async e=>{
 e.preventDefault();const form=e.target,button=e.submitter;button.disabled=true;
 try{const data=new FormData(form),start=new Date(data.get('begin')),end=new Date(data.get('end'));if(end<=start)throw Error('Confira o término do evento.');
 await authorize();const created=await calendarRequest('sendUpdates=all',{summary:data.get('title'),start:{dateTime:start.toISOString()},end:{dateTime:end.toISOString()},attendees:String(data.get('guests')).split(',').map(v=>v.trim()).filter(Boolean).map(email=>({email}))});
 events.push(created);picker.add(new Option(created.summary,created.id));picker.value=created.id;form.reset();fillReservation(created);
 }catch(err){message.textContent=err.message;}finally{button.disabled=false;}
};
const insightMarkup = new WeakMap();
function updateInsight(panel, markup) {
 if (insightMarkup.get(panel) === markup) return;
 insightMarkup.set(panel, markup);
 panel.innerHTML = markup;
}
let attentionPage=0;
window.changeAttention=delta=>{attentionPage=(attentionPage+delta+4)%4;renderDashboardInsights();};
let overviewTab='';
window.toggleOverview=tab=>{overviewTab=overviewTab===tab?'':tab;renderOverview();};
window.closeOverview=()=>{overviewTab='';renderOverview();};
function renderOverview(){
 const panel=$('overview-detail'),rows=$('overview-rows'),disk=$('disk-dashboard');if(!panel)return;
 panel.hidden=!overviewTab;disk.hidden=overviewTab!=='overview-storage';rows.hidden=overviewTab==='overview-storage';
 for(const button of document.querySelectorAll('.overview-summary .stat'))button.setAttribute('aria-expanded',String(button.classList.contains(overviewTab||'none')));
 if(!overviewTab)return;
 $('overview-detail-title').textContent=({'overview-sources':'Sinais vinculados','overview-recordings':'Gravando agora','overview-agenda':'Fila de gravações','overview-storage':'Armazenamento'})[overviewTab];
 if(overviewTab==='overview-storage'){renderDisk();return;}
 if(!online){rows.textContent='Agente local indisponível.';return;}
 const bar=(name,detail,pct)=>'<div class="overview-chart-row"><div><strong>'+safe(name)+'</strong><small>'+safe(detail)+'</small></div><div class="overview-track"><span style="width:'+Math.max(0,Math.min(100,pct))+'%"></span></div></div>';
 let content='';
 if(overviewTab==='overview-sources')content=pilotSlots.filter(source).map(i=>bar(source(i).name,'Canal '+(i+1)+' · '+source(i).protocol.toUpperCase()+' · Vinculado',100)).join('');
 if(overviewTab==='overview-recordings'){const list=ongoing(),max=Math.max(1,...list.map(r=>r.duration_seconds||0));content=list.map(r=>bar(r.source_name||r.title,'Tempo: '+duration(r.duration_seconds||0)+' · Tamanho: '+fileSize(r.file_size_bytes)+' · '+r.title,(r.duration_seconds||0)/max*100)).join('');}
 if(overviewTab==='overview-agenda'){const list=records.filter(r=>r.status==='scheduled').sort((a,b)=>Date.parse(a.begins_at)-Date.parse(b.begins_at));const span=r=>Math.max(0,Date.parse(r.ends_at)-Date.parse(r.begins_at));const max=Math.max(1,...list.map(span));content=list.map(r=>bar(r.program,r.source_name+' · '+new Date(r.begins_at).toLocaleString('pt-BR')+' · '+duration(Math.floor(span(r)/1000)),span(r)/max*100)).join('');}
 updateInsight(rows,content||'<p>Nenhum item nesta categoria.</p>');
}
function renderDisk(){
 const target=$('disk-dashboard'); if(!target)return;
 const total=health.disk_total_bytes,used=health.disk_used_bytes,rec=health.recording_bytes,free=health.disk_free_bytes;
 const known=online&&Number.isFinite(total)&&total>0;
 const pct=n=>known&&Number.isFinite(n)?Math.min(100,Math.max(0,n/total*100)):0;
 const gb=n=>known&&Number.isFinite(n)?(n/1024**3).toFixed(1)+' GB':'—';
 target.innerHTML='<div class="disk-rings" role="img" aria-label="Ocupação do volume de gravação"><div style="--p:'+pct(used)+'%;--ring:#67c5ff"><div style="--p:'+pct(rec)+'%;--ring:#b9a6ff"><div style="--p:'+pct(free)+'%;--ring:#91e6cf"><strong>'+gb(free)+'</strong><small>Livre</small></div></div></div></div><div class="disk-legend"><strong>Volume de gravação</strong>'+[['Capacidade total',total],['Ocupado no disco',used],['Pasta de gravações',rec],['Disponível',free]].map(([name,value])=>'<div><span>'+name+'</span><b>'+gb(value)+'</b></div>').join('')+'</div>';
}
function renderDashboardInsights() {
 const attention = $('dashboard-attention');
 const queue = $('dashboard-queue');
 renderOverview();
 $('attention-page').textContent=(attentionPage+1)+' / 4';
 if (!online) {
  for (const panel of [attention, queue]) updateInsight(panel, '<p class="insight-empty">Aguardando o agente local.</p>');
  return;
 }
 const issues = [];
 if (!health.ffmpeg) issues.push(`<button class="attention-action" onclick="view('settings')">FFmpeg indisponível <span>Configurações ›</span></button>`);
 for (const slot of pilotSlots) {
  if (!source(slot)) issues.push(`<button class="attention-action" onclick="view('signals');channelDetails(${slot})">Canal ${slot + 1} sem fonte <span>Vincular ›</span></button>`);
  else if (channelAlert[slot]) issues.push(`<button class="attention-action" onclick="view('recordings')">Canal ${slot + 1} · falha na última gravação <span>Ver histórico ›</span></button>`);
 }
 const todayRecords=history.filter(r=>localDate(new Date(r.started_at))===localDate(new Date()));
 const completed=todayRecords.filter(r=>r.status==='completed');
 const metrics=items=>'<div class="attention-metrics">'+items.map(([name,value])=>'<p>'+safe(name)+' <b>'+safe(String(value))+'</b></p>').join('')+'</div>';
 const pages=[
 issues.join('') || '<p class="attention-clear">Nenhuma pendência detectada.</p>',
 metrics([['Concluídas hoje',completed.length],['Falhas hoje',todayRecords.filter(r=>['failed','interrupted'].includes(r.status)).length],['Em gravação',ongoing().length],['Tempo concluído',duration(completed.reduce((n,r)=>n+(r.duration_seconds||0),0))],['Volume concluído',fileSize(completed.reduce((n,r)=>n+(r.file_size_bytes||0),0))],['Agendamentos de hoje',records.filter(r=>r.date===localDate(new Date())).length]]),
 metrics(pilotSlots.map(i=>['Canal '+(i+1),source(i)?.name||'Sem fonte']).concat([['Fontes cadastradas',sources.length],['Canais vinculados',pilotSlots.filter(source).length]])),
 metrics([['Arquivos no histórico',history.filter(r=>r.file_size_bytes>0).length],['Último arquivo',history.find(r=>r.status==='completed')?.file_name||'—'],['Última falha',history.find(r=>['failed','interrupted'].includes(r.status))?.source_name||'—']])
 ];
 updateInsight(attention,'<h3 class="attention-subtitle">'+['Alertas e pendências','Resumo de hoje','Mapa de fontes','Arquivos e ocorrências'][attentionPage]+'</h3>'+pages[attentionPage]);

 const scheduled = records.map((job,index) => ({job,index}))
  .filter(({job}) => job.status === 'scheduled')
  .sort((a,b) => Date.parse(a.job.begins_at) - Date.parse(b.job.begins_at));
 const dateLabel = new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short'});
 const hourLabel = new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
 const today = localDate(new Date());
 updateInsight(queue, scheduled.length ? scheduled.slice(0,4).map(({job,index}) => {
  const startsAt = new Date(job.begins_at);
  const day = job.date === today ? 'Hoje' : dateLabel.format(startsAt);
  return `<button class="dashboard-job" type="button" onclick="view('list');details(${index})">
   <time class="job-date" datetime="${safe(job.begins_at)}"><strong>${safe(hourLabel.format(startsAt))}</strong><small>${safe(day)}</small></time>
   <span class="job-title"><strong>${safe(job.program)}</strong><small>${safe(job.source_name)}</small></span><span aria-hidden="true">›</span></button>`;
 }).join('') : `<p class="insight-empty">Nenhuma gravação programada.</p><button class="btn" onclick="view('agenda')">Programar gravação</button>`);
}
const oldRender=render;render=()=>{
 const button=document.activeElement;
 const key=button?.dataset.capture;
 const page=button?.closest('.page');
 oldRender();status();
 emptyDashboardChannels.hidden = dashboardCards.some(card=>card.style.display!=='none');
 renderDashboardInsights();updateClocks();updateAudioRails();void checkPreviewService();
 if(key!==undefined)page?.querySelector('[data-capture="'+key+'"]')?.focus({preventScroll:true});
};
restoreView();refresh();setInterval(refresh,2500);setInterval(checkPreviewService,5000);setInterval(refreshAudio,1000);setInterval(updateClocks,1000);
})();
