'use strict';
const $ = id => document.getElementById(id);
const storage = { get(k, fallback) { try { return JSON.parse(localStorage.getItem('pocket.' + k)) ?? fallback; } catch { return fallback; } }, set(k,v) { try { localStorage.setItem('pocket.' + k, JSON.stringify(v)); return true; } catch { return false; } }, remove(k) { try { localStorage.removeItem('pocket.' + k); } catch {} } };
const cleanMessages = items => Array.isArray(items) ? items.filter(m=>m && ['user','assistant'].includes(m.role) && typeof m.content==='string') : [];
let chats=storage.get('chats',[]);
if(!Array.isArray(chats))chats=[];
chats=chats.filter(c=>c && typeof c.id==='string' && Array.isArray(c.messages)).map(c=>({...c,messages:cleanMessages(c.messages)}));
const makeChat = (items=[]) => ({id:crypto.randomUUID(),title:items.find(m=>m.role==='user')?.content.slice(0,48)||'Новый чат',messages:items});
if(!chats.length)chats=[makeChat(cleanMessages(storage.get('messages',[])))];
let currentId=storage.get('activeChat',chats[0].id);
if(!chats.some(c=>c.id===currentId))currentId=chats[0].id;
const currentChat=()=>chats.find(c=>c.id===currentId);
let messages=currentChat().messages;
let apiKey = storage.get('key', ''), model = storage.get('model', 'openrouter/free'), controller = null, mode = 'chat';
const isFree = m => m === 'openrouter/free' || /^[\w./:-]+:free$/.test(m);
if (!isFree(model)) model = 'openrouter/free';
function notice(text) { $('notice').textContent = text; }
function bubble(m) { const node=document.createElement('article');node.className='message '+m.role;node.setAttribute('aria-label',m.role==='user'?'Ты':'Pocket AI');if(m.image){renderContent(node,m.content);const img=document.createElement('img');img.className='generated-image';img.alt=m.content;img.src=safeImage(m.image);img.onerror=()=>{img.alt='Изображение больше недоступно. Создай его заново.';};node.append(img);}else if(m.role==='user')node.textContent=m.content;else renderContent(node,m.content);$('messages').append(node);return node; }
function render() { $('messages').replaceChildren();messages.forEach(bubble);$('welcome').hidden=messages.length>0;$('chat-title').textContent=currentChat().title;renderChats(); }
function renderChats(){
  for(const id of ['chat-list','mobile-chat-list']){
    $(id).replaceChildren();
    for(const chat of [...chats].reverse()){
      const button=document.createElement('button');button.className='chat-item'+(chat.id===currentId?' selected':'');button.textContent=chat.title;button.setAttribute('aria-current',chat.id===currentId?'page':'false');button.disabled=Boolean(controller);button.onclick=()=>{currentId=chat.id;messages=chat.messages;persist();render();notice('');$('prompt').value='';$('history-dialog').close();};$(id).append(button);
    }
  }
}
function newChat(){if(controller)return;const chat=makeChat();chats.push(chat);currentId=chat.id;messages=chat.messages;$('prompt').value='';persist();render();notice('');$('history-dialog').close();$('prompt').focus();}
function setBusy(busy){$('send').hidden=busy;$('stop').hidden=!busy;for(const id of ['new','mobile-new','drawer-new','chat-mode','image-mode'])$(id).disabled=busy;renderChats();}
$('history').onclick=()=>$('history-dialog').showModal();$('history-close').onclick=()=>$('history-dialog').close();$('mobile-new').onclick=newChat;$('drawer-new').onclick=newChat;
$('image-idea').onclick=()=>{setMode('image');$('prompt').value='A white cat astronaut floating above the Earth, soft cinematic light';$('prompt').focus();};

function persist() { currentChat().messages=messages;currentChat().title=messages.find(m=>m.role==='user')?.content.slice(0,48)||'Новый чат';if(!storage.set('chats',chats))notice('Не удалось сохранить историю: хранилище заполнено.');storage.set('activeChat',currentId);$('chat-title').textContent=currentChat().title; }
function connection() { $('connection').textContent=apiKey?'OpenRouter · ключ добавлен':'Подключи OpenRouter'; }
function setMode(next) { mode=next;for(const kind of ['chat','image']){$(kind+'-mode').classList.toggle('active',mode===kind);$(kind+'-mode').setAttribute('aria-pressed',String(mode===kind));}$('image-options').hidden=mode!=='image';$('prompt').placeholder=mode==='image'?'Опиши изображение, лучше на английском…':'Напиши свою мысль…';$('mode-note').textContent=mode==='image'?'Бесплатно · очередь':'Бесплатные модели';$('provider-note').textContent=mode==='image'?'Описание будет отправлено AI Horde и волонтёрскому серверу':'Pocket AI · Проверяй важную информацию';if(mode==='image')loadHordeModels(); }
function imageBubble(prompt,url) { const node=document.createElement('article');node.className='message image';node.setAttribute('aria-label','Созданное изображение');node.append(document.createTextNode(prompt));if(url){const img=document.createElement('img');img.className='generated-image';img.src=url;img.alt=prompt;node.append(img);}return node; }
function safeImage(value){if(typeof value!=='string')return '';if(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))return value;try{const url=new URL(value);return url.protocol==='https:'?url.href:'';}catch{return '';}}
function delay(ms,signal){return new Promise((resolve,reject)=>{if(signal.aborted)return reject(new DOMException('Stopped','AbortError'));const abort=()=>{clearTimeout(timer);reject(new DOMException('Stopped','AbortError'));};const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);signal.addEventListener('abort',abort,{once:true});});}
async function generateImage(prompt) {
  const signal=controller.signal;let jobId,finished=false;
  async function request(path,options={}){const r=await fetch('https://aihorde.net/api/v2/'+path,{...options,signal});const data=await r.json();if(!r.ok)throw new Error(data.message||'AI Horde: ошибка '+r.status);return data;}
  try{
    const selected=$('horde-model').value;
    const job=await request('generate/async',{method:'POST',headers:{'Content-Type':'application/json','apikey':'0000000000','Client-Agent':'PocketAI:3:local'},body:JSON.stringify({prompt,params:{width:512,height:512,steps:20,n:1},nsfw:false,censor_nsfw:true,r2:true,shared:false,models:selected?[selected]:[]})});
    if(!job.id)throw new Error('AI Horde не выдал ID запроса.');jobId=job.id;
    for(let i=0;i<120;i++){
      await delay(5000,signal);const state=await request('generate/check/'+encodeURIComponent(jobId));
      if(state.faulted)throw new Error('AI Horde: ошибка генерации. Попробуй другую модель.');
      if(state.done){const result=await request('generate/status/'+encodeURIComponent(jobId));finished=true;const item=result.generations?.[0];if(item?.censored)throw new Error('Изображение скрыто фильтром сервиса. Измени описание.');const src=safeImage(item?.img);if(!src)throw new Error('Сервис не вернул изображение.');return src;}
      notice('AI Horde · '+(state.processing?'Рисует…':'Очередь: '+(state.queue_position??'…'))+(state.wait_time?' · примерно '+Math.ceil(state.wait_time/60)+' мин.':''));
    }
    throw new Error('Ожидание превысило 10 минут. Попробуй другую модель.');
  }finally{if(jobId&&!finished)fetch('https://aihorde.net/api/v2/generate/status/'+encodeURIComponent(jobId),{method:'DELETE',headers:{apikey:'0000000000'},signal:AbortSignal.timeout(10000)}).catch(()=>{});}
}
$('chat-mode').onclick=()=>setMode('chat');$('image-mode').onclick=()=>setMode('image');
let loadingModels=false;
async function loadHordeModels() { if(loadingModels)return;loadingModels=true;const select=$('horde-model'),saved=select.value||storage.get('hordeModel','');try{const response=await fetch('https://aihorde.net/api/v2/status/models?type=image',{signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error();const models=await response.json();const available=models.filter(m=>m.name&&m.count>0 && (!m.type||m.type==='image')).sort((a,b)=>b.count-a.count);select.replaceChildren(new Option('Любая доступная модель',''),...available.map(m=>new Option(m.name+' · серверов: '+m.count,m.name)));if(available.some(m=>m.name===saved))select.value=saved;notice(available.length?'':'Сейчас нет активных моделей. Попробуй обновить список позже.');}catch{notice('Список моделей недоступен. Можно попробовать автоматический выбор.');}finally{loadingModels=false;} }
$('horde-model').onchange=()=>storage.set('hordeModel',$('horde-model').value);$('refresh-models').onclick=loadHordeModels;
function settings() { $('key').value=apiKey;$('model').value=model;$('remember').checked=Boolean(storage.get('key',''));$('config-error').textContent='';$('config').showModal(); }
$('settings').onclick=settings;$('close').onclick=()=>$('config').close();
$('config-form').onsubmit=e=>{e.preventDefault();const next=$('model').value.trim(),key=$('key').value.trim();if(!isFree(next)){$('config-error').textContent='Укажи openrouter/free или ID с окончанием :free.';return;}apiKey=key;model=next;storage.set('model',model);storage.remove('key');if($('remember').checked && key && !storage.set('key',key)){$('config-error').textContent='Ключ действует в этой сессии, но сохранить его не удалось.';connection();return;}connection();$('config').close();notice(key?'Ключ добавлен. Отправь сообщение для проверки подключения.':'Добавь ключ, чтобы отправлять сообщения.');};
$('forget').onclick=()=>{apiKey='';storage.remove('key');$('key').value='';$('remember').checked=false;connection();};
$('new').onclick=newChat;
document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus();});
$('prompt').oninput=()=>{$('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,140)+'px';};
$('stop').onclick=()=>controller?.abort();
async function consumeSSE(response,onContent) {
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',doneSignal=false;
  function line(raw){if(!raw.startsWith('data:'))return;const payload=raw.slice(5).trim();if(!payload)return;if(payload==='[DONE]'){doneSignal=true;return;}const data=JSON.parse(payload);if(data.error)throw new Error(data.error.message||'Ошибка провайдера');const content=data.choices?.[0]?.delta?.content;if(typeof content==='string')onContent(content);}
  try { while(!doneSignal){const {value,done}=await reader.read();buffer+=decoder.decode(value,{stream:!done});const lines=buffer.split(/\r?\n/);buffer=lines.pop();for(const l of lines)line(l);if(done){if(buffer)line(buffer);break;}} } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
}
$('composer').onsubmit=async e=>{
  e.preventDefault();if(controller)return;const text=$('prompt').value.trim();if(!text)return;if(!navigator.onLine){notice('Нет интернета. История доступна, для ответа ИИ нужно подключение.');return;}
  if(mode==='image'){
    const user={role:'user',content:text,imageRequest:true};messages.push(user);$('welcome').hidden=true;bubble(user);$('prompt').value='';persist();controller=new AbortController();setBusy(true);notice('Отправляю запрос в AI Horde…');const timeout=setTimeout(()=>controller?.abort(),610000);
    try{const url=await generateImage(text);const reply={role:'assistant',content:text,image:url};messages.push(reply);bubble(reply);notice('Готово. Удерживай изображение, чтобы сохранить его.');$('feed').scrollTop=$('feed').scrollHeight;}
    catch(error){messages.pop();render();$('prompt').value=text;notice(error.name==='AbortError'?'Генерация остановлена.':error.message);}
    finally{clearTimeout(timeout);persist();controller=null;setBusy(false);}return;
  }
  if(!apiKey){settings();return;}
  const user={role:'user',content:text};messages.push(user);$('welcome').hidden=true;bubble(user);$('prompt').value='';$('prompt').style.height='auto';persist();
  const requestMessages=[{role:'system',content:'Отвечай на языке пользователя. Используй Markdown. Формулы оформляй в $$...$$ на отдельных строках, короткие формулы в $...$. Не заключай формулы в блоки кода.'},...messages.filter(m=>!m.image&&!m.imageRequest).slice(-40)].map(({role,content})=>({role,content}));const reply={role:'assistant',content:''};const node=bubble(reply);node.textContent='Думаю…';controller=new AbortController();let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller?.abort();},120000);setBusy(true);notice('');
  try {
    const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+apiKey},body:JSON.stringify({model,messages:requestMessages,stream:true,max_tokens:2048}),signal:controller.signal});
    if(!response.ok){const errors={401:'Неверный API-ключ. Проверь настройки.',402:'Проверь доступность бесплатной модели и настройки аккаунта.',429:'Лимит бесплатных запросов исчерпан. Попробуй позже.',403:'Доступ запрещён. Проверь настройки приватности и доступ к модели в OpenRouter.'};throw new Error(errors[response.status]||'OpenRouter вернул ошибку '+response.status+'. Попробуй позже.');}
    await consumeSSE(response,chunk=>{const feed=$('feed');const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<180;reply.content+=chunk;renderContent(node,reply.content);if(nearBottom)feed.scrollTop=feed.scrollHeight;});
    if(!reply.content)throw new Error('Модель не вернула текст. Попробуй другую бесплатную модель.');
  } catch(error) {notice(error.name==='AbortError'?(timedOut?'Ответ не пришёл за 2 минуты. Попробуй ещё раз.':'Ответ остановлен.'):(error instanceof TypeError?'Не удалось подключиться. Проверь интернет, VPN и доступность OpenRouter.':error.message));if(!reply.content){node.remove();messages.pop();$('prompt').value=text;}}
  finally {clearTimeout(timeout);if(reply.content)messages.push(reply);persist();controller=null;setBusy(false);}
};
render();connection();persist();
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data==='UPDATE_READY')notice('Обновление готово. Закрой приложение и открой снова.');});
if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>notice('Офлайн-кэш недоступен. Чат продолжает работать с интернетом.'));
window.addEventListener('offline',()=>notice('Нет интернета. Сохранённая переписка доступна.'));
window.addEventListener('online',()=>notice('Подключение восстановлено.'));
