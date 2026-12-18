'use strict';
(() => {
  const $=id=>document.getElementById(id),chat=window.PocketChat;
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const synth=window.speechSynthesis;
  let recognition=null,recognizing=false,session=false,discard=false,draft='',finalText='',target='dictation',failed=false;
  let speechToken=0,activeButton=null,speechTimer=null,utterance=null;
  const status=text=>{$('voice-status').textContent=text;};
  function buttonState(){ $('mic').classList.toggle('recording',recognizing);$('voice-mic').classList.toggle('recording',recognizing);$('mic').setAttribute('aria-label',recognizing?'Завершить диктовку':'Продиктовать сообщение');$('voice-mic').setAttribute('aria-label',recognizing?'Закончить вопрос':'Сказать вопрос');$('voice-dialog').classList.toggle('listening',recognizing); }
  function stopSpeech(){speechToken++;clearTimeout(speechTimer);if(synth)synth.cancel();utterance=null;if(activeButton){activeButton.querySelector('span').textContent='Слушать';activeButton.setAttribute('aria-label','Озвучить ответ');activeButton=null;}$('voice-dialog').classList.remove('speaking');}
  function stop(){discard=true;recognition?.abort();stopSpeech();status('Нажми микрофон для следующего вопроса');}
  function plainText(text){const node=document.createElement('div');renderContent(node,text);node.querySelectorAll('pre,.katex-mathml').forEach(n=>n.remove());return node.textContent.replace(/\s+/g,' ').trim();}
  function speak(text,button=null){
    if(activeButton===button && button){stopSpeech();status('Озвучка остановлена');return;}
    stopSpeech();if(!synth||!window.SpeechSynthesisUtterance){chat.notice('Озвучка недоступна в этом браузере. Попробуй Safari.');return;}
    discard=true;recognition?.abort();
    const words=plainText(text);if(!words)return;
    const chunks=words.match(/.{1,220}(?:\s|$)|.{1,220}/g)||[words],token=speechToken;
    const selected=chat.storage.get('voice','');const voices=synth.getVoices();const voice=voices.find(v=>v.voiceURI===selected)||voices.find(v=>v.lang.toLowerCase().startsWith('ru'));
    activeButton=button;if(button){button.querySelector('span').textContent='Остановить';button.setAttribute('aria-label','Остановить озвучку');}
    function next(){
      if(token!==speechToken)return;
      const piece=chunks.shift();if(!piece){stopSpeech();status('Твоя очередь. Нажми микрофон.');return;}
      utterance=new SpeechSynthesisUtterance(piece);utterance.lang=voice?.lang||'ru-RU';if(voice)utterance.voice=voice;utterance.rate=1;
      utterance.onstart=()=>{clearTimeout(speechTimer);status('Говорю…');$('voice-dialog').classList.add('speaking');};
      utterance.onend=()=>{if(token===speechToken)next();};
      utterance.onerror=()=>{if(token!==speechToken)return;stopSpeech();status('Нажми «Слушать последний ответ», чтобы включить звук.');chat.notice('Браузер остановил озвучку. Нажми «Слушать» под ответом.');};
      speechTimer=setTimeout(()=>{if(token===speechToken){stopSpeech();status('Нажми «Слушать последний ответ», чтобы включить звук.');}},8000);
      try{synth.speak(utterance);}catch{stopSpeech();status('Не удалось включить озвучку. Попробуй Safari.');}
    }next();
  }
  function populateVoices(){if(!synth)return;const previous=chat.storage.get('voice','');const voices=synth.getVoices().sort((a,b)=>Number(b.lang.startsWith('ru'))-Number(a.lang.startsWith('ru')));$('voice-select').replaceChildren(new Option('Голос устройства',''),...voices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)));if(voices.some(v=>v.voiceURI===previous))$('voice-select').value=previous;}
  function listen(kind){
    if(chat.busy()){status('Сначала дождись ответа или останови его.');return;}
    if(recognizing){recognition.stop();return;}
    if(!Recognition){const message='Диктовка браузера недоступна. Используй микрофон на клавиатуре iPhone и отправь текст.';status(message);chat.notice(message);return;}
    if(!window.isSecureContext){chat.notice('Для микрофона открой приложение по HTTPS.');return;}
    if(kind==='conversation'&&!chat.hasKey()){session=false;$('voice-dialog').close();chat.settings();chat.notice('Добавь ключ OpenRouter для голосового разговора.');return;}
    stopSpeech();target=kind;discard=false;failed=false;draft=$('prompt').value;finalText='';recognition=new Recognition();recognition.lang='ru-RU';recognition.continuous=false;recognition.interimResults=true;
    recognition.onstart=()=>{recognizing=true;buttonState();status('Слушаю…');chat.notice('Микрофон включён. Нажми ещё раз, чтобы закончить.');};
    recognition.onresult=event=>{let interim='';finalText='';for(let i=0;i<event.results.length;i++){if(event.results[i].isFinal)finalText+=event.results[i][0].transcript+' ';else interim+=event.results[i][0].transcript;}const transcript=(finalText+interim).trim();$('voice-transcript').textContent=transcript;if(target==='dictation'){$('prompt').value=[draft,transcript].filter(Boolean).join(' ');$('prompt').dispatchEvent(new Event('input'));}};
    recognition.onerror=event=>{failed=true;const errors={'not-allowed':'Разреши доступ к микрофону в Safari.','service-not-allowed':'Сервис диктовки недоступен. Используй микрофон клавиатуры iPhone.','audio-capture':'Микрофон недоступен. Проверь разрешения.','network':'Ошибка сервиса распознавания. Проверь интернет.','no-speech':'Речь не распознана. Попробуй ещё раз.','aborted':'Диктовка остановлена.'};const text=errors[event.error]||'Не удалось распознать речь. Попробуй диктовку клавиатуры.';if(!discard){status(text);chat.notice(text);}};
    recognition.onend=()=>{recognizing=false;buttonState();if(discard||failed)return;const text=finalText.trim();if(target==='conversation'&&text){$('prompt').value=text;status('Обдумываю ответ…');chat.send();}else {status(text?'Текст готов. Можно отправить.':'Нажми микрофон и попробуй ещё раз.');chat.notice(text?'Диктовка готова. Проверь текст и отправь.':'Речь не распознана.');}};
    try{recognizing=true;buttonState();recognition.start();}catch{recognizing=false;buttonState();status('Не удалось начать запись. Попробуй Safari.');chat.notice('Микрофон не запустился. Попробуй Safari или диктовку клавиатуры.');}
  }
  function open(){session=true;$('voice-transcript').textContent='';status(Recognition?'Нажми микрофон и задай вопрос':'Используй диктовку клавиатуры. Озвучка ответов доступна.');$('voice-dialog').showModal();}
  $('mic').onclick=()=>listen('dictation');$('voice-mic').onclick=()=>listen('conversation');$('voice-start').onclick=open;$('voice-open').onclick=open;
  function close(){session=false;stop();chat.stop();$('voice-dialog').close();}
  $('voice-close').onclick=close;$('voice-dialog').addEventListener('cancel',e=>{e.preventDefault();close();});$('voice-stop').onclick=()=>{stop();chat.stop();};
  $('voice-select').onchange=()=>chat.storage.set('voice',$('voice-select').value);$('auto-speak').checked=chat.storage.get('autoSpeak',false);$('auto-speak').onchange=()=>chat.storage.set('autoSpeak',$('auto-speak').checked);
  populateVoices();synth?.addEventListener('voiceschanged',populateVoices);
  let latestReply='';
  const replay=document.createElement('button');replay.className='secondary replay';replay.textContent='Слушать последний ответ';replay.hidden=true;replay.onclick=()=>speak(latestReply);$('voice-dialog').insertBefore(replay,$('voice-dialog').lastElementChild);
  window.PocketVoice={speak,stop,beforeSend(){discard=true;recognition?.abort();stopSpeech();if(session)status('Обдумываю ответ…');},afterReply(text){if(!text){if(session)status('Ответ не получен. Закрой окно и посмотри сообщение об ошибке.');return;}latestReply=text;replay.hidden=false;if(session||chat.storage.get('autoSpeak',false))speak(text);}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',stop);
})();
