'use strict';
const $ = id => document.getElementById(id);
const storage = { get(k, fallback) { try { return JSON.parse(localStorage.getItem('pocket.' + k)) ?? fallback; } catch { return fallback; } }, set(k,v) { try { localStorage.setItem('pocket.' + k, JSON.stringify(v)); return true; } catch { return false; } }, remove(k) { try { localStorage.removeItem('pocket.' + k); } catch {} } };
let messages = storage.get('messages', []);
if (!Array.isArray(messages)) messages = [];
messages = messages.filter(m => m && ['user','assistant'].includes(m.role) && typeof m.content === 'string').slice(-60);
let apiKey = storage.get('key', ''), model = storage.get('model', 'openrouter/free'), controller = null;
const isFree = m => m === 'openrouter/free' || /^[\w./:-]+:free$/.test(m);
if (!isFree(model)) model = 'openrouter/free';
function notice(text) { $('notice').textContent = text; }
function renderContent(node, text) {
  node.replaceChildren();
  // Text nodes keep API output inert, including HTML. Render fenced code separately.
  text.split(/```[^\n]*\n([\s\S]*?)```/g).forEach((part,i) => {
    if (i % 2) { const pre=document.createElement('pre'), code=document.createElement('code'); code.textContent=part;pre.append(code);node.append(pre); }
    else node.append(document.createTextNode(part));
  });
}
function bubble(m) { const node=document.createElement('article');node.className='message '+m.role;node.setAttribute('aria-label',m.role==='user'?'Ты':'Pocket AI');renderContent(node,m.content);$('messages').append(node);return node; }
function render() { $('messages').replaceChildren();messages.forEach(bubble);$('welcome').hidden=messages.length>0; }
function persist() { if (!storage.set('messages',messages.slice(-60))) notice('Не удалось сохранить историю: хранилище браузера недоступно или заполнено.'); }
function connection() { $('connection').textContent=apiKey?'OpenRouter · ключ добавлен':'Подключи OpenRouter'; }
function settings() { $('key').value=apiKey;$('model').value=model;$('remember').checked=Boolean(storage.get('key',''));$('config-error').textContent='';$('config').showModal(); }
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
  e.preventDefault();if(controller)return;const text=$('prompt').value.trim();if(!text)return;if(!apiKey){settings();return;}if(!navigator.onLine){notice('Нет интернета. История доступна, для ответа ИИ нужно подключение.');return;}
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
