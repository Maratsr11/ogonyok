const $ = selector => document.querySelector(selector);
const icons = {
  telegram:'<path d="m3 10 18-7-3 17-6-5-3 3v-5l8-7-10 6z"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="m6 6 12 12M18 6 6 18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  trend:'<path d="m3 17 6-7 4 4 8-9m-6 0h6v6"/>',
  snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M7 19l1-4-4-1m16-4-4-1 1-4"/>',
  pen:'<path d="m14 5 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14z"/>',
  shield:'<path d="M12 2 4 5v6c0 6 4 9 8 11 4-2 8-5 8-11V5z"/><path d="m8 12 3 3 5-6"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',down:'<path d="m6 9 6 6 6-6"/>',
  external:'<path d="M13 4h7v7m0-7L10 14m-1-9H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  heart:'<path d="M20.5 4.9a5.2 5.2 0 0 0-7.4 0L12 6l-1.1-1.1a5.2 5.2 0 0 0-7.4 7.4L12 21l8.5-8.7a5.2 5.2 0 0 0 0-7.4Z"/>',
  paw:'<ellipse cx="5" cy="10" rx="1.7" ry="2.3"/><ellipse cx="10" cy="6" rx="1.7" ry="2.3"/><ellipse cx="15.5" cy="6.8" rx="1.7" ry="2.3"/><ellipse cx="19.5" cy="11.5" rx="1.7" ry="2.3"/><path d="M7 15c2-1 2-5 5-5s4 4 6 6c2 4-2 5-5 3-2-1-4 2-6 0-2-1-2-3 0-4Z"/>',
  spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  link:'<path d="m10 14 4-4m-5-2 2-2a5 5 0 0 1 7 7l-2 2m-1 1-2 2a5 5 0 0 1-7-7l2-2"/>'
};
const ico = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(node=>node.outerHTML=ico(node.dataset.icon));
const themes=['Животные','Творчество','Нужна помощь','Добрые дела','Другое'];
const themeIcons=['paw','spark','heart','sun','link'];
const escape = value => String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let state={user:null,own:null,posts:[]}, sort='new', theme='Все', limit=4, timer;
const modal=$('#modal'), target=$('#modal-body');
modal.setAttribute('aria-labelledby','modal-title');
const statusNames={approved:'В ленте',removed:'Удалена модератором'};
function notify(message) {
  const box=$('#toast'); box.textContent=message; box.hidden=false;
  clearTimeout(timer); timer=setTimeout(()=>box.hidden=true,4500);
}
async function api(url,method='GET',data) {
  const response=await fetch(url,{method,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if (!response.ok) throw new Error(result.error||'Не удалось выполнить запрос.');
  return result;
}
async function refresh(){state=await api('/api/state'); render();}
function age(value) {
  const min=Math.max(0,Math.floor((Date.now()-value)/60000));
  if (min<1) return 'только что';
  if (min<60) return min+' мин назад';
  if (min<1440) return Math.floor(min/60)+' ч назад';
  return new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
}
function link(post) {
  const domain=new URL(post.url).hostname.replace(/^www\./,'');
  return '<a class="link" href="'+escape(post.url)+'" target="_blank" rel="noopener noreferrer nofollow ugc" title="'+escape(post.url)+'"><span>'+escape(domain)+'</span>'+ico('external')+'</a>';
}
function tag(category) {
  const i=Math.max(0,themes.indexOf(category));
  return '<span class="tag c'+i+'">'+ico(themeIcons[i])+escape(category)+'</span>';
}
function card(p) {
  return `<article class="story"><div class="story-meta">${tag(p.category)}<span class="time">${p.sample?'Пример · ':''}${ico('clock')}${age(p.published)}</span></div>
    <h3 class="story-title">${escape(p.title)}</h3><p class="description">${escape(p.description)}</p>
    <div class="story-bottom"><div class="author"><span class="avatar" aria-hidden="true">${escape(p.author[0].toUpperCase())}</span>${escape(p.author)}</div>
    <div class="story-actions">${link(p)}<button class="likes" data-like="${p.id}" aria-pressed="${!!p.liked}" aria-label="${p.liked?'Снять поддержку':'Поддержать историю'} (${p.likes})">${ico('heart')}${p.likes}</button></div></div></article>`;
}
function render() {
  let posts=state.posts.filter(p=>theme==='Все'||p.category===theme);
  if(sort==='top') posts.sort((a,b)=>b.likes-a.likes||b.published-a.published||b.id-a.id);
  $('#account-btn span').textContent=state.user ? 'Моя история' : 'Войти через Telegram';
  $('#mod-btn').hidden=!state.user?.moderator;
  $('#count').textContent=posts.length;
  for (const id of ['top','new']) {
    $('#'+id).classList.toggle('selected',sort===id);
    $('#'+id).setAttribute('aria-pressed',String(sort===id));
  }
  $('#stories').innerHTML=posts.slice(0,limit).map(card).join('') || '<div class="empty">'+(theme==='Все'?'Здесь появятся первые истории участников.':'В этой теме пока нет историй.')+'</div>';
  $('#more').hidden=posts.length<=limit;
  $('#theme-list').innerHTML=['Все',...themes].map(t=>`<button class="theme ${t===theme?'active':''}" aria-pressed="${t===theme}" data-theme="${t}">${t}</button>`).join('');
}
function dialog(title,html) {
  $('#modal-title').textContent=title; target.innerHTML=html;
  if (!modal.open) modal.showModal();
  modal.scrollTop=0;
}
$('#close').onclick=()=>modal.close();
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}});
function rules() {
  dialog('Об «Огоньке»',`<p class="copy">Здесь собираются просьбы читателей. Блогер выбирает истории из ленты для своего Telegram-канала. Сердечко помогает истории подняться в топ.</p>
    <h3>Правила сообщества</h3><ul class="rules"><li>Публикуйте одну ссылку со своего аккаунта. Опишите, кому и какая помощь нужна.</li><li>После входа через Telegram история сразу появляется в ленте. В разделе «Моя история» видны поддержки и место в топе.</li><li>Запрещены мошенничество, незаконные материалы, спам, травля и публикация чужих личных данных без согласия.</li><li>Модератор может удалить публикацию за нарушение правил. Статус истории и комментарий будут видны автору.</li></ul>
    <button class="primary" id="understood">Понятно</button>`);
  $('#understood').onclick=()=>modal.close();
}
function bindForm(form,action) {
  form.onsubmit=async e=>{
    e.preventDefault(); const submit=form.querySelector('button[type="submit"]'), error=form.querySelector('.error');
    submit.disabled=true;error.textContent='';
    try {await action(Object.fromEntries(new FormData(form)));} catch(err){error.textContent=err.message;}
    finally {submit.disabled=false;}
  };
}
let telegramSdk;
function loadTelegram() {
  if (window.Telegram?.Login) return Promise.resolve();
  if (!telegramSdk) telegramSdk = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://oauth.telegram.org/js/telegram-login.js?6';
    script.onload = () => resolve();
    script.onerror = () => {
      telegramSdk = null; script.remove(); reject(new Error('Не удалось загрузить Telegram. Попробуйте ещё раз.'));
    };
    document.head.append(script);
  });
  return telegramSdk;
}
async function auth(after=account) {
  dialog('Вход через Telegram', `<p class="copy">Подтвердите вход в Telegram, чтобы опубликовать одну историю со ссылкой и следить за поддержкой читателей.</p>
    <div class="error" role="status" id="auth-feedback"></div>
    <button class="telegram-button" id="telegram-login" disabled>${ico('telegram')} Продолжить в Telegram</button>`);
  const button = $('#telegram-login'), feedback = $('#auth-feedback');
  if (!state.telegramEnabled) {
    feedback.textContent = 'Владелец сайта ещё не подключил Telegram. Вход будет доступен после настройки.';
    return;
  }
  async function prepare() {
    button.disabled = true;
    try {
      const [challenge] = await Promise.all([api('/api/telegram/challenge','POST'),loadTelegram()]);
      if (!button.isConnected) return;
      button.disabled = false;
      button.onclick = () => {
        feedback.textContent = '';
        window.Telegram.Login.auth({client_id:challenge.clientId,nonce:challenge.nonce,lang:'ru',scope:['profile']},async result => {
          if (!modal.open || !button.isConnected) return;
          if (!result?.id_token) {
            feedback.textContent = 'Вход не завершён. Можно попробовать ещё раз.';
            return prepare();
          }
          button.disabled = true;
          try {
            await api('/api/telegram/login','POST',{id_token:result.id_token});
            await refresh(); modal.close(); await after();
          } catch (error) {
            feedback.textContent = error.message; await prepare();
          }
        });
      };
    } catch (error) {
      feedback.textContent = error.message;
      button.textContent = 'Повторить'; button.disabled = false; button.onclick = prepare;
    }
  }
  await prepare();
}
function edit() {
  const p=state.own||{};
  dialog(p.id?'Редактировать историю':'Рассказать историю',`<p class="copy">${p.id?'Изменения сразу появятся в ленте. Собранные поддержки сохранятся.':'Добавьте одну ссылку и расскажите, какая помощь вам нужна. История сразу появится в ленте.'}</p>
    <form class="modal-form"><label>Заголовок<input name="title" maxlength="100" required placeholder="О чём ваша история?" value="${escape(p.title)}"></label>
    <label>Описание<textarea name="description" maxlength="1000" required placeholder="Расскажите о своей просьбе…">${escape(p.description)}</textarea></label>
    <label>Ссылка<input type="url" required name="url" maxlength="2048" placeholder="https://" value="${escape(p.url)}"></label>
    <label>Тема<select name="category">${themes.map(t=>`<option ${t===(p.category||'Другое')?'selected':''}>${t}</option>`).join('')}</select></label>
    <div class="error" role="alert"></div><button type="submit" class="primary">${p.id?'Сохранить изменения':'Опубликовать'} ${ico('arrow')}</button></form>`);
  bindForm(target.querySelector('form'),async data=>{
    await api('/api/story','PUT',{...data,revision:p.revision||0});await refresh();account();
    notify(p.id?'Изменения сохранены':'Ваша история опубликована');
  });
}
function account() {
  if(!state.user)return auth();
  const p=state.own;
  const removed = p?.status === 'removed';
  dialog('Моя история',`<p class="copy">Telegram · <strong>${escape(state.user.name)}</strong><br><small>ID ${escape(state.user.telegram_id)}</small></p>
  ${p?`<span class="state ${removed?'rejected':'approved'}">${statusNames[p.status]}</span><h3 class="own-title">${escape(p.title)}</h3>
    <div class="story-progress" aria-label="Статистика истории">
      <div>${ico('heart')}<strong>${p.likes}</strong><span>Поддержек</span></div>
      <div>${ico('trend')}<strong>${p.rank?'№ '+p.rank:'—'}</strong><span>Место в топе</span></div>
    </div><button id="refresh-stats" class="stats-refresh">Обновить статистику</button>
    <p class="copy">${escape(p.description)}</p>${link(p)}
    ${p.reason?'<p class="copy"><strong>Комментарий модератора</strong><br>'+escape(p.reason)+'</p>':''}`:'<p class="copy">У вас пока нет истории. После публикации здесь появятся число поддержек и место в топе.</p>'}
  <div class="modal-actions">${removed?'':'<button class="primary" id="edit">'+(p?'Редактировать':'Рассказать историю')+'</button>'}<button class="outline" id="logout">Выйти</button></div>`);
  if ($('#edit')) $('#edit').onclick=edit;
  if ($('#refresh-stats')) $('#refresh-stats').onclick=async () => {
    const button=$('#refresh-stats'); button.disabled=true;
    try {await refresh(); if (modal.open && button.isConnected) account();}
    catch(error){notify(error.message);}finally{button.disabled=false;}
  };
  $('#logout').onclick=async()=>{try{await api('/api/logout','POST');await refresh();modal.close();notify('Вы вышли из аккаунта');}catch(e){notify(e.message);}};
}
async function story() {
  await refresh();
  if(!state.user)return auth(()=>state.own?account():edit());
  if(state.own)account();else edit();
}
async function vote(id) {
  if(!state.user) return auth(()=>vote(id));
  const p=state.posts.find(post=>post.id===id);
  if(!p) return;
  await api('/api/likes/'+id,p.liked?'DELETE':'PUT');await refresh();
}
async function moderation() {
  const items=await api('/api/moderation');
  dialog('Модерация',`<p class="copy">Опубликованные истории · ${items.length}</p>
  ${items.map(p=>`<article class="review">${tag(p.category)}<h3>${escape(p.title)}</h3><p class="copy">Автор · ${escape(p.author)}</p>
    <p class="description">${escape(p.description)}</p>${link(p)}
    <label>Комментарий автору <textarea maxlength="500" placeholder="По желанию"></textarea></label><div class="error" role="alert"></div>
    <div class="modal-actions"><button class="outline" data-remove="${p.id}" data-revision="${p.revision}">Удалить из ленты</button></div>
    </article>`).join('')||'<p class="copy">Опубликованных историй пока нет.</p>'}`);
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(!b)return;
  try {
    if(b.dataset.action==='rules')return rules();
    if(b.dataset.action==='account'){await refresh();return account();}
    if(b.dataset.action==='story')return await story();
    if(b.dataset.action==='moderate')return await moderation();
    if(b.dataset.remove) {
      const row=b.closest('.review');
      if(!confirm('Удалить эту историю из ленты? Автор увидит статус удаления в своём кабинете.'))return;
      b.disabled=true;
      try {
        await api('/api/moderation/'+b.dataset.remove,'DELETE',{reason:row.querySelector('textarea').value,revision:Number(b.dataset.revision)});
        await refresh(); await moderation();
      } catch(err){row.querySelector('.error').textContent=err.message;}finally{b.disabled=false;}
      return;
    }
    if(b.dataset.like){b.disabled=true;try{await vote(Number(b.dataset.like));}finally{b.disabled=false;}return;}
    if(b.dataset.theme){theme=b.dataset.theme;limit=4;render();$('#feed').scrollIntoView();return;}
    if(['new','top'].includes(b.id)){sort=b.id;limit=4;render();}
    if(b.id==='more'){limit+=4;render();}
    if(b.id==='retry')await refresh();
  } catch(err){notify(err.message);}
});
window.addEventListener('focus',()=>{if(!modal.open)refresh().catch(()=>{});});
refresh().catch(()=>{$('#stories').innerHTML='<div class="empty">Не удалось загрузить ленту. <button id="retry" class="text-btn">Повторить</button></div>';});

