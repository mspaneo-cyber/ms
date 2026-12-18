'use strict';
const $ = id => document.getElementById(id);
const storage = { get(k, fallback) { try { return JSON.parse(localStorage.getItem('pocket.' + k)) ?? fallback; } catch { return fallback; } }, set(k,v) { try { localStorage.setItem('pocket.' + k, JSON.stringify(v)); return true; } catch { return false; } }, remove(k) { try { localStorage.removeItem('pocket.' + k); } catch {} } };
let messages = storage.get('messages', []);
if (!Array.isArray(messages)) messages = [];
messages = messages.filter(m => m && ['user','assistant'].includes(m.role) && typeof m.content === 'string').slice(-60);
let apiKey = storage.get('key', ''), model = storage.get('model', 'openrouter/free'), controller = null, mode = 'chat';
const isFree = m => m === 'openrouter/free' || /^[\w./:-]+:free$/.test(m);
if (!isFree(model)) model = 'openrouter/free';
function notice(text) { $('notice').textContent = text; }
function renderContent(node, text) {
  const escape = value => value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const markdown = value => escape(value).replace(/```[^\n]*\n([\s\S]*?)```/g, '<pre><code>$1</code></pre>').replace(/^### (.+)$/gm,'<h4>$1</h4>').replace(/^## (.+)$/gm,'<h3>$1</h3>').replace(/^# (.+)$/gm,'<h2>$1</h2>').replace(/^---+$/gm,'<hr>').replace(/^[-*] (.+)$/gm,'<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>').replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\\\\/g,'').replace(/\n{2,}/g,'<br><br>').replace(/\n/g,'<br>');
  node.innerHTML = markdown(text);
}
function bubble(m) { const node=document.createElement('article');node.className='message '+m.role;node.setAttribute('aria-label',m.role==='user'?'Ты':'Pocket AI');renderContent(node,m.content);$('messages').append(node);return node; }
function render() { $('messages').replaceChildren();messages.forEach(bubble);$('welcome').hidden=messages.length>0; }
function persist() { if (!storage.set('messages',messages.slice(-60))) notice('Не удалось сохранить историю: хранилище браузера недоступно или заполнено.'); }
function connection() { $('connection').textContent=apiKey?'OpenRouter · ключ добавлен':'Подключи OpenRouter'; }
function setMode(next) { mode=next; $('chat-mode').classList.toggle('active',mode==='chat'); $('image-mode').classList.toggle('active',mode==='image'); $('prompt').placeholder=mode==='image'?'Опиши изображение…':'Спроси что-нибудь…'; $('provider-note').textContent=mode==='image'?'AI Horde · бесплатно, очередь волонтёров':'OpenRouter · бесплатные модели'; }
function imageBubble(prompt,url) { const node=document.createElement('article');node.className='message image';node.setAttribute('aria-label','Созданное изображение');node.append(document.createTextNode(prompt));if(url){const img=document.createElement('img');img.className='generated-image';img.src=url;img.alt=prompt;node.append(img);}return node; }
async function generateImage(prompt) {
  const selectedModel=$('horde-model')?.value || storage.get('hordeModel','SDXL 1.0');
  const response=await fetch('https://aihorde.net/api/v2/generate/async',{method:'POST',headers:{'Content-Type':'application/json','apikey':'0000000000'},body:JSON.stringify({prompt,params:{width:768,height:768,steps:20,n:1},nsfw:false,models:[selectedModel],client_agent:'pocket-ai:1.0'})});
  if(!response.ok)throw new Error('AI Horde не принял запрос ('+response.status+'). Попробуй ещё раз.');
  const job=await response.json();if(!job.id)throw new Error('AI Horde не выдал ID запроса.');
  for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,5000));const status=await fetch('https://aihorde.net/api/v2/generate/status/'+encodeURIComponent(job.id));if(!status.ok)continue;const data=await status.json();if(data.faulted)throw new Error('Генерация завершилась ошибкой.');if(data.done&&data.generations?.[0]?.img)return data.generations[0].img;notice('AI Horde: очередь '+Math.round((data.queue_position||0))+' · готовность '+Math.round((data.finished||0)*100)+'%');}
  throw new Error('Очередь AI Horde слишком долго не отвечает. Попробуй позже.');
}
$('chat-mode').onclick=()=>setMode('chat');$('image-mode').onclick=()=>setMode('image');
async function loadHordeModels() { const select=$('horde-model');if(!select)return;try{const response=await fetch('https://aihorde.net/api/v2/status/models');if(!response.ok)throw new Error();const models=await response.json();const available=models.filter(m=>m.name&&m.count>0).sort((a,b)=>(b.count||0)-(a.count||0));select.replaceChildren(...available.map(m=>{const option=document.createElement('option');option.value=m.name;option.textContent=m.name+' · '+m.count+' workers';return option;}));const saved=storage.get('hordeModel','SDXL 1.0');if(available.some(m=>m.name===saved))select.value=saved;select.onchange=()=>storage.set('hordeModel',select.value);}catch{select.replaceChildren(new Option('SDXL 1.0 · список недоступен','SDXL 1.0'));} }
function settings() { $('key').value=apiKey;$('model').value=model;$('remember').checked=Boolean(storage.get('key',''));$('config-error').textContent='';if(!$('horde-model'))$('config-form').insertAdjacentHTML('beforeend','<label>Модель для картинок<select id="horde-model"><option value="SDXL 1.0">Загрузка моделей…</option></select></label><p class="hint">Выбери доступную модель AI Horde. Очередь зависит от волонтёрских серверов.</p>');loadHordeModels();$('config').showModal(); }
$('settings').onclick=settings;$('close').onclick=()=>$('config').close();
$('config-form').onsubmit=e=>{e.preventDefault();const next=$('model').value.trim(),key=$('key').value.trim();if(!isFree(next)){$('config-error').textContent='Укажи openrouter/free или ID с окончанием :free.';return;}apiKey=key;model=next;storage.set('model',model);storage.remove('key');if($('remember').checked && key && !storage.set('key',key)){$('config-error').textContent='Ключ действует в этой сессии, но сохранить его не удалось.';connection();return;}connection();$('config').close();notice(key?'Ключ добавлен. Отправь сообщение для проверки подключения.':'Добавь ключ, чтобы отправлять сообщения.');};
$('forget').onclick=()=>{apiKey='';storage.remove('key');$('key').value='';$('remember').checked=false;connection();};
$('new').onclick=()=>{if(controller)return;if(messages.length && !confirm('Удалить историю этого чата с устройства?'))return;messages=[];persist();render();notice('');};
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
  if(mode==='image'){const user={role:'user',content:'Создай изображение: '+text};messages.push(user);$('welcome').hidden=true;bubble(user);$('prompt').value='';$('prompt').style.height='auto';persist();controller=new AbortController();$('send').hidden=true;$('stop').hidden=false;notice('Отправляю запрос в AI Horde…');try{const url=await generateImage(text);const node=imageBubble(text,url);$('messages').append(node);messages.push({role:'assistant',content:'[Изображение создано] '+url});persist();$('feed').scrollTop=$('feed').scrollHeight;}catch(error){notice(error.name==='AbortError'?'Генерация остановлена.':error.message);messages.pop();persist();$('prompt').value=text;}finally{controller=null;$('send').hidden=false;$('stop').hidden=true;}return;}
  if(!apiKey){settings();return;}
  const user={role:'user',content:text};messages.push(user);$('welcome').hidden=true;bubble(user);$('prompt').value='';$('prompt').style.height='auto';persist();
  const requestMessages=messages.slice(-40).map(({role,content})=>({role,content}));const reply={role:'assistant',content:''};const node=bubble(reply);node.textContent='Думаю…';controller=new AbortController();let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller?.abort();},120000);$('send').hidden=true;$('stop').hidden=false;notice('');
  try {
    const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+apiKey},body:JSON.stringify({model,messages:requestMessages,stream:true,max_tokens:2048}),signal:controller.signal});
    if(!response.ok){const errors={401:'Неверный API-ключ. Проверь настройки.',402:'Проверь доступность бесплатной модели и настройки аккаунта.',429:'Лимит бесплатных запросов исчерпан. Попробуй позже.',403:'Доступ запрещён. Проверь настройки приватности и доступ к модели в OpenRouter.'};throw new Error(errors[response.status]||'OpenRouter вернул ошибку '+response.status+'. Попробуй позже.');}
    await consumeSSE(response,chunk=>{const feed=$('feed');const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<180;reply.content+=chunk;renderContent(node,reply.content);if(nearBottom)feed.scrollTop=feed.scrollHeight;});
    if(!reply.content)throw new Error('Модель не вернула текст. Попробуй другую бесплатную модель.');
  } catch(error) {notice(error.name==='AbortError'?(timedOut?'Ответ не пришёл за 2 минуты. Попробуй ещё раз.':'Ответ остановлен.'):(error instanceof TypeError?'Не удалось подключиться. Проверь интернет, VPN и доступность OpenRouter.':error.message));if(!reply.content){node.remove();messages.pop();$('prompt').value=text;}}
  finally {clearTimeout(timeout);if(reply.content)messages.push(reply);persist();controller=null;$('send').hidden=false;$('stop').hidden=true;}
};
render();connection();
if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>notice('Офлайн-кэш недоступен. Чат продолжает работать с интернетом.'));
window.addEventListener('offline',()=>notice('Нет интернета. Сохранённая переписка доступна.'));
window.addEventListener('online',()=>notice('Подключение восстановлено.'));
