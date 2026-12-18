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
let apiKey = storage.get('key', ''), model = storage.get('model', 'openrouter/free'), controller = null, suppressVoice = false;
const isFree = m => m === 'openrouter/free' || /^[\w./:-]+:free$/.test(m);
if (!isFree(model)) model = 'openrouter/free';
function notice(text) { $('notice').textContent = text; }
function bubble(m) { const node=document.createElement('article');node.className='message '+m.role;node.setAttribute('aria-label',m.role==='user'?'Ты':'Pocket AI');if(m.image){node.textContent='Изображение из предыдущей версии: '+m.content;}else if(m.role==='user')node.textContent=m.content;else renderContent(node,m.content);if(m.role==='assistant'&&m.content&&!m.image)addReadButton(node,m.content);$('messages').append(node);return node; }
function render() { $('messages').replaceChildren();messages.forEach(bubble);$('welcome').hidden=messages.length>0;$('chat-title').textContent=currentChat().title;renderChats(); }
function renderChats(){
  for(const id of ['chat-list','mobile-chat-list']){
    $(id).replaceChildren();
    for(const chat of [...chats].reverse()){
      const button=document.createElement('button');button.className='chat-item'+(chat.id===currentId?' selected':'');button.textContent=chat.title;button.setAttribute('aria-current',chat.id===currentId?'page':'false');button.disabled=Boolean(controller);button.onclick=()=>{window.PocketVoice?.stop();currentId=chat.id;messages=chat.messages;persist();render();notice('');$('prompt').value='';$('history-dialog').close();};$(id).append(button);
    }
  }
}
function newChat(){if(controller)return;window.PocketVoice?.stop();const chat=makeChat();chats.push(chat);currentId=chat.id;messages=chat.messages;$('prompt').value='';persist();render();notice('');$('history-dialog').close();$('prompt').focus();}
function setBusy(busy){$('send').hidden=busy;$('stop').hidden=!busy;for(const id of ['new','mobile-new','drawer-new','mic','voice-start'])$(id).disabled=busy;renderChats();}
$('history').onclick=()=>$('history-dialog').showModal();$('history-close').onclick=()=>$('history-dialog').close();$('mobile-new').onclick=newChat;$('drawer-new').onclick=newChat;

function persist() { currentChat().messages=messages;currentChat().title=messages.find(m=>m.role==='user')?.content.slice(0,48)||'Новый чат';if(!storage.set('chats',chats))notice('Не удалось сохранить историю: хранилище заполнено.');storage.set('activeChat',currentId);$('chat-title').textContent=currentChat().title; }
function connection() { $('connection').textContent=apiKey?'OpenRouter · ключ добавлен':'Подключи OpenRouter'; }
function settings() { $('key').value=apiKey;$('model').value=model;$('remember').checked=Boolean(storage.get('key',''));$('config-error').textContent='';$('config').showModal(); }
$('settings').onclick=settings;$('close').onclick=()=>$('config').close();
$('config-form').onsubmit=e=>{e.preventDefault();const next=$('model').value.trim(),key=$('key').value.trim();if(!isFree(next)){$('config-error').textContent='Укажи openrouter/free или ID с окончанием :free.';return;}apiKey=key;model=next;storage.set('model',model);storage.remove('key');if($('remember').checked && key && !storage.set('key',key)){$('config-error').textContent='Ключ действует в этой сессии, но сохранить его не удалось.';connection();return;}connection();$('config').close();notice(key?'Ключ добавлен. Отправь сообщение для проверки подключения.':'Добавь ключ, чтобы отправлять сообщения.');};
$('forget').onclick=()=>{apiKey='';storage.remove('key');$('key').value='';$('remember').checked=false;connection();};
$('new').onclick=newChat;
document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus();});
$('prompt').oninput=()=>{$('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,140)+'px';};
$('stop').onclick=()=>{suppressVoice=true;controller?.abort();window.PocketVoice?.stop();};
async function consumeSSE(response,onContent) {
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',doneSignal=false;
  function line(raw){if(!raw.startsWith('data:'))return;const payload=raw.slice(5).trim();if(!payload)return;if(payload==='[DONE]'){doneSignal=true;return;}const data=JSON.parse(payload);if(data.error)throw new Error(data.error.message||'Ошибка провайдера');const content=data.choices?.[0]?.delta?.content;if(typeof content==='string')onContent(content);}
  try { while(!doneSignal){const {value,done}=await reader.read();buffer+=decoder.decode(value,{stream:!done});const lines=buffer.split(/\r?\n/);buffer=lines.pop();for(const l of lines)line(l);if(done){if(buffer)line(buffer);break;}} } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
}
$('composer').onsubmit=async e=>{
  e.preventDefault();if(controller)return;const text=$('prompt').value.trim();if(!text)return;if(!navigator.onLine){notice('Нет интернета. История доступна, для ответа ИИ нужно подключение.');return;}
  if(!apiKey){settings();return;}
  suppressVoice=false;window.PocketVoice?.beforeSend();
  const user={role:'user',content:text};messages.push(user);$('welcome').hidden=true;bubble(user);$('prompt').value='';$('prompt').style.height='auto';persist();
  const requestMessages=[{role:'system',content:'Отвечай на языке пользователя. Используй Markdown. Формулы оформляй в $$...$$ на отдельных строках, короткие формулы в $...$. Не заключай формулы в блоки кода.'},...messages.filter(m=>!m.image&&!m.imageRequest).slice(-40)].map(({role,content})=>({role,content}));const reply={role:'assistant',content:''};const node=bubble(reply);node.textContent='Думаю…';controller=new AbortController();let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller?.abort();},120000);setBusy(true);notice('');
  try {
    const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+apiKey},body:JSON.stringify({model,messages:requestMessages,stream:true,max_tokens:2048}),signal:controller.signal});
    if(!response.ok){const errors={401:'Неверный API-ключ. Проверь настройки.',402:'Проверь доступность бесплатной модели и настройки аккаунта.',429:'Лимит бесплатных запросов исчерпан. Попробуй позже.',403:'Доступ запрещён. Проверь настройки приватности и доступ к модели в OpenRouter.'};throw new Error(errors[response.status]||'OpenRouter вернул ошибку '+response.status+'. Попробуй позже.');}
    await consumeSSE(response,chunk=>{const feed=$('feed');const nearBottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<180;reply.content+=chunk;renderContent(node,reply.content);if(nearBottom)feed.scrollTop=feed.scrollHeight;});
    if(!reply.content)throw new Error('Модель не вернула текст. Попробуй другую бесплатную модель.');
  } catch(error) {notice(error.name==='AbortError'?(timedOut?'Ответ не пришёл за 2 минуты. Попробуй ещё раз.':'Ответ остановлен.'):(error instanceof TypeError?'Не удалось подключиться. Проверь интернет, VPN и доступность OpenRouter.':error.message));if(!reply.content){node.remove();messages.pop();$('prompt').value=text;}}
  finally {clearTimeout(timeout);if(reply.content){messages.push(reply);addReadButton(node,reply.content);}persist();controller=null;setBusy(false);if(!suppressVoice)window.PocketVoice?.afterReply(reply.content);}
};
function addReadButton(node,text){const button=document.createElement('button');button.type='button';button.className='read-button';button.setAttribute('aria-label','Озвучить ответ');button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 5-6 4H2v6h3l6 4zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></svg><span>Слушать</span>';button.onclick=()=>window.PocketVoice?.speak(text,button);node.append(button);}
window.PocketChat={busy:()=>Boolean(controller),hasKey:()=>Boolean(apiKey),stop:()=>{suppressVoice=true;controller?.abort();},notice,storage,send:()=> $('composer').requestSubmit(),settings};
render();connection();persist();
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data==='UPDATE_READY')notice('Обновление готово. Закрой приложение и открой снова.');});
if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>notice('Офлайн-кэш недоступен. Чат продолжает работать с интернетом.'));
window.addEventListener('offline',()=>notice('Нет интернета. Сохранённая переписка доступна.'));
window.addEventListener('online',()=>notice('Подключение восстановлено.'));
// Keep the composer above the iPhone software keyboard.
function fitKeyboard(){const viewport=window.visualViewport;if(viewport&&viewport.scale===1)document.documentElement.style.setProperty('--app-height',viewport.height+'px');}
window.visualViewport?.addEventListener('resize',fitKeyboard);fitKeyboard();
$('prompt').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&window.matchMedia('(pointer:fine)').matches){event.preventDefault();$('composer').requestSubmit();}});
