const $=q=>document.querySelector(q),main=$('main'),modal=$('dialog')
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const pages=['Каталог','Заказы','Управление'],statuses=['Новый','В производстве','Готов к отправке','В пути','Доставлен','Отменён']
const sites=new Set()
let activeOnly=false,limit=48
let state,page=0,category='',query='',cart=JSON.parse(localStorage.cart||'{}'),key=false,timer,busy=false
function toast(msg){
 $('#toast').textContent=msg
 clearTimeout(timer)
 timer=setTimeout(()=>$('#toast').textContent='',4500)
}
const onPages=typeof location!=='undefined'&&location.origin==='https://91stfactory.github.io'
const backend='https://kvmbrurbgroqchdctbuh.supabase.co/functions/v1/factory'
async function apiFetch(path,options={}){
 if(!onPages)return fetch('/'+path,options)
 const headers={...options.headers}
 if(sessionStorage.factorySession)headers.Authorization='Bearer '+sessionStorage.factorySession
 try{
  const response=await fetch(backend+'/'+path+'?forceFunctionRegion=ap-northeast-1',{...options,headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(120000)})
  return response
 }catch{
  throw Error('Нет связи с сервером')
 }
}
const packVersion='b54ae1ab5ade6812b369'
let baseItems,packFailed=false
async function openPack(key){
 const file=await fetch('/game-'+packVersion+'.bin',{cache:'force-cache'})
 if(!file.ok)throw Error('catalog')
 const bytes=new Uint8Array(await file.arrayBuffer())
 const aes=await crypto.subtle.importKey('raw',Uint8Array.from(atob(key),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt'])
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},aes,bytes.slice(12))
 const decoded=await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 baseItems=decoded.items
 return decoded.book
}
function restoreState({changes,itemCount,...rest}){
 return {...rest,items:Array.from({length:itemCount},(_,i)=>changes[i]??structuredClone(baseItems[i]))}
}
async function request(path,body){
 if(onPages&&path==='auth')body={...body,bootstrap:true,book:true}
 if(onPages&&!packFailed&&typeof DecompressionStream!=='undefined'&&typeof structuredClone==='function'&&
    ['auth','sync','order','manage'].includes(path)&&(body?.book||baseItems))body={...body,pack:packVersion}
 const r=await apiFetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const result=await r.json().catch(()=>{throw Error('Нет связи с сервером')})
 if(!r.ok){
  if(r.status===401){delete sessionStorage.factorySession;account={status:'guest'};gate()}
  throw Error(result.error||'Нет связи с сервером')
 }
 if(onPages&&path==='auth'){
  const token=r.headers.get('X-Factory-Session')
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('Нет связи с сервером')
  sessionStorage.factorySession=token
 }
 if(path==='logout')delete sessionStorage.factorySession
 if(result.packKey){
  try{result.book=await openPack(result.packKey)}
  catch{packFailed=true;return request('sync',{book:true})}
  delete result.packKey
 }
 if(result.state?.changes)result.state=restoreState(result.state)
 return result.changes?restoreState(result):result
}
function privateShot(path,label,alt,cls=''){
 const locationAttrs=onPages?'data-shot="'+esc(path)+'"':'href="'+esc(path)+'"'
 return `<a target="_blank" rel="noopener" class="${cls}" ${locationAttrs} title="${esc(alt)}">${label}<img loading="lazy" ${onPages?'':'src="'+esc(path)+'"'} alt="${esc(alt)}"></a>`
}
if(onPages){
 const urls=new Map()
 const visible=new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue
   const link=entry.target
   visible.unobserve(link)
   apiFetch(link.dataset.shot.slice(1)).then(async response=>{
    if(!response.ok||response.headers.get('content-type')!=='image/jpeg')throw Error()
    const blob=await response.blob()
    if(!link.isConnected)return
    const src=URL.createObjectURL(blob)
    urls.set(link,src)
    link.href=src
    link.querySelector('img').src=src
   }).catch(()=>{link.title=tr('Нет связи с сервером')})
  }
 })
 new MutationObserver(records=>{
  for(const [link,url] of urls)if(!link.isConnected){URL.revokeObjectURL(url);urls.delete(link)}
  for(const record of records){
   for(const node of record.removedNodes)node.querySelectorAll?.('a[data-shot]').forEach(a=>visible.unobserve(a))
   for(const node of record.addedNodes)node.querySelectorAll?.('a[data-shot]').forEach(a=>visible.observe(a))
  }
 }).observe(main,{childList:true,subtree:true})
}
function go(i){page=i;render();scrollTo(0,0)}
const available=i=>researched(state.items[i])!==false&&state.items[i].sites.some(n=>state.active.includes(n))
const picture=i=>'<img loading="lazy" alt="" src="/'+(state.items[i]?.icon?'icons/'+state.items[i].icon:18)+'.png">'
const norm=v=>v.toLowerCase().replaceAll('ё','е')
const essentials='Первая необходимость'
const mini=name=>name?`<img class="mini" src="/icons/${esc(name)}.png" alt="">`:''
const plant=i=>mini(state.factoryIcons?.[i]||'MapIconFactory')
let subgroup=''
const groups={
 'Первая необходимость':[
  ['Медицина и рубашки',/^(SoldierSupplies|Bandages|FirstAidKit|BloodPlasma|TraumaKit)/],
  ['Материалы и топливо',/^(Cloth|MaintenanceSupplies|Diesel|SandbagMaterials)/],
  ['Защита и инструменты',/^(GasMask|Radio|Shovel|WorkWrench)/]
 ],
 'Стрелковое оружие':[
  ['Патроны',/Ammo/],['Винтовки',/^(Rifle|Sniper)/],['Штурмовые винтовки',/^Assault/],
  ['Пистолеты и револьверы',/^(Pistol|Revolver)/],['Пистолеты-пулемёты',/^SMG/],
  ['Пулемёты',/^MG/],['Дробовики',/^Shotgun/],['Гранаты',/Grenade|GreenAsh/]
 ],
 'Тяжёлое оружие':[
  ['Миномёты и мины',/^Mortar/],['Боеприпасы',/Ammo/],
  ['Противотанковые ружья',/^ATRifle/],['Гранатомёты',/RPG|GrenadeLauncher/i],
  ['Гранаты',/Grenade|StickyBomb/],['Станковое оружие',/^(ISG|MG)/],['Огнемёты',/^Flame/]
 ],
 'Тяжёлые боеприпасы':[
  ['Авиационные',/^(Aircraft|Bomber|DiveBomber)/],['Морские',/DepthCharge|Torpedo|Water/],
  ['Зенитные',/^(Light)?AAAmmo/],['Артиллерийские',/Artillery/],
  ['Ракеты',/Rocket|BattleTankAAAmmo/],['Танковые и противотанковые',/Tank|^AT/],['Зажигательные',/^Flame/]
 ],
 'Снаряжение':[
  ['Инструменты',/^(Shovel|SledgeHammer|WorkWrench|WaterBucket)/],
  ['Связь и разведка',/^(Radio|ListeningKit|Binoculars)/],
  ['Защита',/^GasMask/],['Авиационное снаряжение',/^(AirSiren|Pilot|Paratrooper|Windsock)/],
  ['Строительство',/Materials$/],['Мины и заряды',/Mine|Explosive|Satchel/],
  ['Холодное оружие',/Bayonet|Sword|Mace/],['Оснащение',/Tripod|GrenadeAdapter|FlameBackpack/],['Флаги',/^Banner/]
 ],
 'Медицина':[
  ['Рубашки',/^SoldierSupplies/],['Первая помощь',/^(Bandages|FirstAidKit)/],['Реанимация',/^(BloodPlasma|TraumaKit)/]
 ],
 'Ресурсы':[
  ['Сырьё',/^(Coal|Metal|Sulfur|Components|FacilityComponents|FacilityCoal)/],
  ['Топливо и жидкости',/^(Diesel|Petrol|Water|Oil|FacilityOil)/],
  ['Материалы',/^(Cloth|Wood|GroundMaterials|Concrete|PipeMaterials|MaintenanceSupplies|FacilityMaterials[123]$)/],
  ['Сборочные материалы',/^FacilityMaterials[4-8]$/],['Сплавы и редкие материалы',/^(AluminumA|CopperA|IronA|FacilityMaterials(9|1[012])$)/],
  ['Порох',/Explosive/],['Авиадетали',/^AircraftPart/]
 ],
 'Униформа':[
  ['Медицинская',/Medic/],['Боевая',/^(Armour|Ammo|Grenade)/],['Специалисты',/^(Engineer|Officer|Scout)/],
  ['Экипажи и десант',/^(Tank|Pilot|Naval|Paratrooper)/],['По погоде',/^(Snow|Rain)/]
 ],
 'Транспорт':[
  ['Грузовики и автобусы',/Truck|^Bus/],['Прицепы',/^Trailer/],
  ['Лёгкий транспорт',/^(ScoutVehicle|Motorcycle)/],['Спецтехника',/Crane|Construction|Harvester|Ambulance/],
  ['Бронеавтомобили',/^ArmoredCar/],['Полугусеничные',/^HalfTrack/i],
  ['Танкетки и лёгкие танки',/^(Tankette|ScoutTank|LightTank)/],
  ['Средние танки',/^MediumTank/],['Тяжёлые и особые танки',/^(BattleTank|SuperTank|DestroyerTank|MortarTank)/],
  ['Полевые орудия',/Field/],['Поезда и вагоны',/Train/],['Авиация',/^Aircraft/],
  ['Лодки и катера',/Boat|^Barge/i],['Десантные суда',/^Landing/],
  ['Грузовые суда',/Freighter|LargeShip(Resource|Storage|Liquid)/],['Подлодки',/Submarine/],['Крупные корабли',/^LargeShip/]
 ],
 'Перевозимые сооружения':[
  ['Контейнеры и поддоны',/Container|MaterialPlatform/],['Строительное оборудование',/ConstructionEquipment|ConcreteMixer/],
  ['Установки',/^Emplaced/],['Детали укреплений',/^Fort/],['Корабельные детали',/^ShipPart/],['Ракетные детали',/^RocketPart/]
 ]
}
function groupOf(x,parent=x.category){
 return groups[parent]?.find(([,pattern])=>pattern.test(x.code||''))?.[0]||'Другое'
}
function subgroups(parent){
 if(!parent)return []
 const counts=new Map()
 for(const x of state.items){
  if(x.hidden||!(parent===essentials?x.essential:x.category===parent))continue
  const key=groupOf(x,parent)
  counts.set(key,(counts.get(key)||0)+1)
 }
 return [...(groups[parent]||[]).map(([name])=>name),'Другое'].filter(name=>counts.has(name)).map(name=>[name,counts.get(name)])
}
function sublist(parent){
 const list=subgroups(parent)
 if(list.length<2)return ''
 return '<div class="subgroups">'+[['Все',null],...list].map(([name,count],i)=>
  `<button aria-pressed="${subgroup===(i?name:'')}" onclick="chooseSubgroup(${i})"><span>${esc(name)}</span>${i?'<small>'+count+'</small>':''}</button>`
 ).join('')+'</div>'
}
function chooseSubgroup(index){
 subgroup=subgroups(category)[index-1]?.[0]||''
 limit=48
 grid()
 $('.layout').scrollIntoView({block:'start'})
}

function matches(x,q){if(!q.trim())return true;return norm([x.name,x.code,x.category,groupOf(x),tr(x.name),tr(x.category),tr(groupOf(x)),x.code==='SoldierSupplies'?'рубашки рубашек shirts ss':''].join(' ')).includes(norm(q.trim()))}
function locations(x){
 if(!x.sites.length)return '<span>Нет данных о производстве</span>'
 const sorted=[...x.sites].sort((a,b)=>Number(state.active.includes(b))-Number(state.active.includes(a)))
 return '<div class="locations">'+sorted.map(n=>{
  const active=state.active.includes(n)
  return `<span class="${active?'yes':'no'} ${sites.has(n)?'matched':''}" title="${active?'Доступно':'Нет производства'}">${plant(n)}${esc(state.factories[n])}</span>`
 }).join('')+'</div>'
}
let book,resources=new Map(),choices=JSON.parse(localStorage.methods||'{}')
const amount=n=>n.toLocaleString(locale,{maximumFractionDigits:4})
const unit=c=>book?.liquids[c]?' л':' шт.'
const methodsFor=i=>book?.recipes[state.items[i].code]||[]
function methodIndex(i,saved=choices){
 const list=methodsFor(i)
 if(list[saved[i]])return saved[i]
 if(saved===choices&&recipeFilter(filters)){
  const preferred=list.findIndex(r=>matchRecipe(state.items[i],r,selectedFilters()))
  if(preferred>=0)return preferred
 }
 const siteId=r=>state.factories.indexOf(book.plants[r.site])
 const preferred=list.findIndex(r=>sites.has(siteId(r))&&(!activeOnly||state.active.includes(siteId(r))))
 if(preferred>=0)return preferred
 return Math.max(0,list.findIndex(r=>state.active.includes(siteId(r))))
}
function calculate(code,n,r){
 const batches=Math.ceil(n*(book.liquids[code]||1)/r.batch)
 const multiply=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,v*batches]))
 return {batches,inputs:multiply(r.inputs),output:batches*r.batch,rare:batches*r.rare,also:multiply(r.also)}
}
function ingredients(inputs,compact=false){
 return Object.entries(inputs).map(([code,n])=>{
  const x=resources.get(code)
  const name=esc(x?.name||code)
  return `<span class="material" title="${name}">${mini(x?.icon)}${compact?'':'<span>'+name+'</span>'}<b>${amount(n)}${book.liquids[code]?' л':''}</b></span>`
 }).join('')
}
function crateSize(r){return r?.crate?r.batch/r.crate:1}
function chosenRecipe(i){return methodsFor(i)[methodIndex(i)]}
function packLabel(r,n){
 if(!r?.crate||(n!=null&&n%crateSize(r)!==0))return ''
 const size=crateSize(r)
 return '<span class="pack">'+(n||size)/size+' ящ. × '+size+' шт.</span>'
}
function normalizePack(i){
 const size=crateSize(chosenRecipe(i))
 if(!cart[i]||cart[i]%size===0)return
 cart[i]=Math.min(Math.floor(9999/size),Math.ceil(cart[i]/size))*size
 toast('Округлено до целого ящика')
}
function recipeButton(i){
 const r=methodsFor(i)[methodIndex(i)]
 if(!r)return '<p class="hint">Рецепт не указан</p>'
 const code=state.items[i].code
 const cost=calculate(code,cart[i]||1,r)
 return `<button class="cost" onclick="showRecipe(${i})">${packLabel(r,cart[i])}<span class="costTitle">Ресурсы на ${amount(cost.output)}${unit(code)} <b>›</b></span>
 <span class="materials">${ingredients(cost.inputs,true)||'Добыча без сырья'}</span>
 ${book.liquids[code]?'<span>1 канистра · '+book.liquids[code]+' л</span>':''}</button>`
}
function rareInfo(value){
 if(!value)return ''
 return `<div class="rare">Если изготовить все компоненты${ingredients({RareMetal:value})}<p>Это эквивалент по всей цепочке. Он уже входит в стоимость компонентов.</p></div>`
}
function methodName(r){
 return esc(book.plants[r.site])+(r.site==='BPMassProduction'?' · базовая норма без скидки':'')
}
function showRecipe(i){
 const x=state.items[i],list=methodsFor(i),current=methodIndex(i)
 modal.innerHTML=`<button class="close" aria-label="Закрыть" onclick="modal.close()">×</button><h2>${picture(i)}${esc(x.name)}</h2>
 <p>Расчёт на ${cart[i]||crateSize(list[current])} ${book.liquids[x.code]?'кан.':'шт.'} · полными партиями</p>
 ${list.map((r,j)=>{
  const cost=calculate(x.code,cart[i]||crateSize(list[current]),r)
  const site=state.factories.indexOf(book.plants[r.site])
  return `<section class="recipe ${current===j?'chosen':''}"><strong>${plant(site)} ${methodName(r)}</strong>
  <p>${cost.batches} × ${amount(r.batch)}${unit(x.code)} → ${amount(cost.output)}${unit(x.code)}${r.crate?' · ящиков: '+r.crate*cost.batches:''}</p>
  ${ingredients(cost.inputs)||'<p>Добыча без расхода сырья</p>'}
  ${Object.keys(cost.also).length?'<p>Попутно производится</p>'+ingredients(cost.also):''}
  ${rareInfo(cost.rare)}
  ${list.length>1?`<button onclick="useMethod(${i},${j})">${j===current?'Выбрано':'Выбрать для расчёта'}</button>`:''}</section>`
 }).join('')}
 <p class="hint">Без затрат на электричество и доставку. Для массового производства показана базовая стоимость без скидок и ограничений на размер очереди.</p>`
 modal.showModal()
}
function useMethod(i,j){
 choices[i]=j
 normalizePack(i)
 localStorage.cart=JSON.stringify(cart)
 localStorage.methods=JSON.stringify(choices)
 modal.close()
 grid();basket()
}
function orderMethods(c){
 return Object.fromEntries(Object.keys(c).filter(i=>methodsFor(i).length).map(i=>[i,methodIndex(i)]))
}
function summaryCost(c,saved,price=quote(state,book,c,saved)){
 const total={}
 let rare=0
 const rows=Object.entries(c).map(([i,n])=>{
  const x=state.items[i],r=methodsFor(i)[methodIndex(i,saved)]
  if(!r)return '<p>'+esc(x.name)+' · рецепт не указан</p>'
  const cost=calculate(x.code,n,r)
  for(const [code,v] of Object.entries(cost.inputs))total[code]=(total[code]||0)+v
  rare+=cost.rare
  return `<section class="recipe"><strong>${esc(x.name)} × ${n}</strong>${packLabel(methodsFor(i)[saved[i]],n)}<p>${methodName(r)} · ${cost.batches} × ${amount(r.batch)}${unit(x.code)}</p>${ingredients(cost.inputs)||'Добыча без сырья'}</section>`
 }).join('')
 return `<h2>Ресурсы на заказ</h2>${ingredients(total)}${rareInfo(rare)}${bill(price)}<p class="hint">Прямые затраты на полные партии. Без скидок, электричества и зачёта побочной продукции.</p>${rows}`
}
function showCosts(index){
 const order=state.orders[index]
 modal.innerHTML='<button class="close" aria-label="Закрыть" onclick="modal.close()">×</button>'+summaryCost(order?.cart||cart,order?order.methods||{}:orderMethods(cart),order?order.pricing||null:undefined)
 modal.showModal()
}

function canDispatch(){return key||account?.role==='operator'}
function isTrial(){return ['new','pending','expired'].includes(account?.status)}
function trialBanner(){
 const pending=account.status==='pending'
 return `<div class="guestNotice"><strong>${state.trialUsed?'Пробный заказ использован':'Доступен один заказ без проверки'}</strong>
 <span>${pending?'Заявка на проверке':'Для следующих заказов потребуется одобрение.'}</span>
 <button onclick="gate()">${pending?'Статус заявки':'Подтвердить аккаунт'}</button></div>`
}
function isGuest(){return account?.status==='guest'}
async function previewCatalog(){
 page=0;key=false;players=[];account={status:'guest'}
 $('nav').innerHTML=exitButton()
 main.innerHTML='<p>Загрузка каталога…</p>'
 try{
  const data=await (await fetch('/guest-v1.json')).json()
  if(!isGuest()||$('.gate')?.isConnected)return
  state=data.state;book=data.book;render()
 }catch{gate()}
}
function render(){
 if(isGuest())page=0
 if(page===2&&!key)page=0
 draft=null;loadLists()
 resources=new Map(state.items.map(x=>[x.code,x]))
 const rocket=state.items.find(x=>x.code==='BattleTankAAAmmo')
 if(rocket?.category==='Транспорт')rocket.category='Тяжёлые боеприпасы'
 for(const i of Object.keys(cart))if(!state.items[i]||state.items[i].hidden)delete cart[i]
 for(const i of Object.keys(cart))normalizePack(i)
 localStorage.cart=JSON.stringify(cart)
 $('nav').innerHTML=pages.slice(0,isGuest()?1:key?3:2).map((n,i)=>`<button class="${i===page?'on':''}" onclick="go(${i})">${n}</button>`).join('')+exitButton()
 const title=['Каталог снабжения','Очередь заказов','Управление заводами'][page]
 const notice=isTrial()?trialBanner():isGuest()?'<div class="guestNotice"><strong>Авторизуйтесь, чтобы делать заказы</strong><span>После регистрации доступен один заказ без проверки.</span><button onclick="gate()">Войти</button></div>':''
 main.innerHTML=`${notice}${page?'<h1>'+title+'</h1>':''}<div id="body"></div>`
 if(page===1)return orders()
 if(page===2)return manage()
 $('#body').innerHTML=`${factoryPanel()}<div class="layout">
 <ul id="categoryList" aria-label="Категории"></ul>
 <div class="products">
 <div class="tools"><input type="search" aria-label="Поиск" placeholder="Поиск предметов…" value="${esc(query)}" oninput="query=this.value;limit=48;grid()"><button id="factoryButton" aria-controls="factoryPanel" aria-expanded="false" onclick="togglePanel()"></button></div>
 <div id="selectedSites"></div>
 <div class="results"><h1><span id="current"></span> <em id="count"></em></h1><div class="views" role="group" aria-label="Вид каталога"><button id="listView" onclick="catalogView('list')">☰ Список</button><button id="tileView" onclick="catalogView('tiles')">▦ Витрина</button><button id="arsenalView" onclick="catalogView('arsenal')">⇄ Арсенал</button></div><button id="reset"  onclick="resetFilters()">Сбросить</button></div>
 <div id="subcategories"></div><div class="stockPane"><div id="grid"></div><button id="more" onclick="limit+=48;grid()">Показать ещё</button></div><section id="inspection" hidden></section></div><aside id="basket"></aside></div>`
 grid();basket()
}
function categories(){
 const list=new Set(state.items.filter(x=>!x.hidden).map(x=>x.category))
 const ordered=Object.keys(state.filters||{}).filter(c=>list.delete(c))
 return ['',essentials,...ordered,...list]
}
function chooseCategory(index){
 category=categories()[index];subgroup=''
 limit=48
 grid()
 $('.layout').scrollIntoView({block:'start'})
}
function resetFilters(){filters={};sites.clear();activeOnly=false;category=subgroup=query='';limit=48;render()}
let inspected=null,draggedItem=null
function catalogView(mode){
 localStorage[storageKey('view')]=mode
 grid()
}
function grid(){
 const mode=localStorage[storageKey('view')]||'list'
 const arsenal=mode==='arsenal'
 $('.layout').className=arsenal?'layout arsenal':mode==='tiles'?'layout tiles':'layout'
 $('#grid').className=mode==='tiles'?'':mode
 for(const name of ['list','tiles','arsenal']){
  $('#'+(name==='tiles'?'tile':name)+'View').setAttribute('aria-pressed',String(mode===name))
 }
 $('#inspection').hidden=!arsenal
 const target=$('aside')
 target.ondragover=arsenal?e=>{if(draggedItem!==null)e.preventDefault()}:null
 target.ondrop=arsenal?e=>{
  if(draggedItem===null)return
  e.preventDefault()
  takeItem(draggedItem)
  endDrag()
 }:null
 if(!categories().includes(category))category=''
 if(subgroup&&!subgroups(category).some(([name])=>name===subgroup))subgroup=''
 const counts=new Map()
 for(const x of state.items){
  if(x.hidden)continue
  for(const key of ['',x.category,...(x.essential?[essentials]:[])])counts.set(key,(counts.get(key)||0)+1)
 }
 $('#categoryList').innerHTML=categories().map((c,i)=>`<li><button aria-pressed="${category===c}" onclick="chooseCategory(${i})">${mini(state.filters?.[c||'Все предметы'])}<span>${esc(c||'Все предметы')}</span><small>${counts.get(c)||0}</small></button></li>`).join('')
 const subs=$('#subcategories')
 subs.innerHTML=sublist(category)
 $('#current').textContent=subgroup||category||'Все предметы'
 $('#reset').hidden=!(category||sites.size||activeOnly||query)
 showSites()
 const ids=filterIds(selectedFilters())
 $('#more').hidden=ids.length<=limit
 $('#count').textContent=ids.length
 if(arsenal){
  const shown=ids.slice(0,limit)
  $('#grid').innerHTML=shown.map(arsenalRow).join('')||'<p>Ничего не найдено</p>'
  inspectItem(shown.includes(inspected)?inspected:shown[0]??null)
  return
 }
 if(mode==='tiles'){
  const grouped=new Map()
  for(const id of ids){
   const x=state.items[id],group=category?groupOf(x,category):x.category
   if(!grouped.has(group))grouped.set(group,[])
   grouped.get(group).push(id)
  }
  const order=category?subgroups(category).map(([name])=>name):categories()
  const sections=[...grouped].sort(([a],[b])=>order.indexOf(a)-order.indexOf(b))
  const perSection=Math.max(4,Math.ceil(limit/Math.max(1,sections.length)))
  $('#more').hidden=!sections.some(([,rows])=>rows.length>perSection)
  $('#grid').innerHTML=sections.map(([name,rows])=>{
   const index=order.indexOf(name)
   const heading=category&&index>=0&&!subgroup
    ?`<button onclick="chooseSubgroup(${index+1})">${esc(name)} ›</button>`
    :index>0&&!category
    ?`<button onclick="chooseCategory(${index})">${mini(state.filters?.[name])}${esc(name)} ›</button>`
    :esc(name||category)
   return `<h2 class="tileHeading">${heading}<em>${rows.length}</em></h2>`+rows.slice(0,perSection).map(itemCard).join('')
  }).join('')||'<p>Ничего не найдено</p>'
  return
 }
 $('#grid').innerHTML=ids.slice(0,limit).map(itemCard).join('')||'<p>Ничего не найдено</p>'
}
function itemCard(i){
 const x=state.items[i],ok=available(i)
 return `<article class="${ok?'':'off'} ${cart[i]?'selected':''}"><div class="art">${picture(i)}<button class="star" aria-label="Избранное" aria-pressed="${favorites.includes(i)}" onclick="favorite(${i})">${favorites.includes(i)?'★':'☆'}</button></div><div class="itemName"><b>${esc(x.name)}</b>${itemFlags(x)}</div>${locations(x)}${recipeButton(i)}${cart[i]?step(i):`<button class="add" onclick="change(${i},1)">${chosenRecipe(i)?.crate?'＋ 1 ящ.':'＋ Добавить'}</button>`}</article>`
}
function step(i){const r=chosenRecipe(i),size=crateSize(r);return `<div class="step"><button aria-label="Уменьшить" onclick="change(${i},-1)">−</button><input type="number" aria-label="Количество${r?.crate?' · ящ.':''}" min="0" max="${Math.floor(9999/size)}" value="${cart[i]/size}" onchange="change(${i},0,+this.value)"><button aria-label="Увеличить" onclick="change(${i},1)">+</button></div>`}
function change(i,d,v){
 if(!cart[i]&&methodsFor(i).length)choices[i]=methodIndex(i)
 const size=crateSize(chosenRecipe(i))
 const packs=v??((cart[i]||0)/size+d)
 cart[i]=size*Math.max(0,Math.min(Math.floor(9999/size),Math.floor(packs)))
 if(!cart[i]){delete cart[i];delete choices[i]}
 localStorage.methods=JSON.stringify(choices)
 localStorage.cart=JSON.stringify(cart)
 if($('#grid').className==='arsenal'){
  const counter=$('#owned'+i)
  if(counter)counter.textContent=ownedLabel(i)
  inspectItem(inspected)
 }else grid()
 basket()
}
function basket(){
 const ids=Object.keys(cart)
 $('aside').innerHTML=`${ids.length?'<button class="jump" onclick="document.querySelector(\'aside\').scrollIntoView()">К заказу ↓</button>':''}<h2>Ваш заказ <em>${ids.length}</em></h2>${ids.length?ids.map(i=>`<div class="line">${picture(i)}<div>${esc(state.items[i].name)}${packLabel(chosenRecipe(i),cart[i])}${step(i)}</div><button aria-label="Удалить" onclick="change(${i},0,0)">×</button></div>`).join(''):`<center>${picture(-1)}<p>Добавьте предметы из каталога</p></center>`}
 <p>${ids.length?'Всего единиц · '+Object.values(cart).reduce((a,b)=>a+b):''}</p>${ids.length?bill(quote(state,book,cart,orderMethods(cart))):''}${ids.length?'<button class="estimate" onclick="showCosts()">Ресурсы на заказ</button>':''}<button class="primary" ${ids.length?'':'disabled'} onclick="checkout()">${isTrial()&&state.trialUsed?(account.status==='pending'?'Заявка на проверке':'Подтвердить аккаунт'):'Оформить заказ'}</button>
 <footer>Серые предметы тоже можно заказать.</footer>`
}
function popup(title,html,action,submit){
 modal.innerHTML=`<form><button type="button" class="close" onclick="if(!busy)modal.close()">×</button><h2>${title}</h2>${html}<button class="primary">${action}</button></form>`
 modal.oncancel=e=>{if(busy)e.preventDefault()}
 modal.showModal()
 bind($('dialog form'),submit)
}
function bind(form,submit){
 form.onsubmit=async e=>{
 e.preventDefault()
 if(busy)return
 busy=true
 try{await submit(new FormData(form));modal.close();render()}
 catch(err){const p=document.createElement('p');p.textContent=err.message;form.append(p)}
 finally{busy=false}
 }
}
async function prepareShot(file,pin,maxBytes=8*1024*1024){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Выберите PNG, JPEG или WebP.')
 if(file.size>15*1024*1024)throw Error('Размер файла превышает 15 МБ.')
 const image=await createImageBitmap(file).catch(()=>{throw Error('Не удалось открыть скриншот.')})
 const canvas=document.createElement('canvas')
 try{
  for(const edge of [4096,2560,1600]){
   const scale=Math.min(1,edge/Math.max(image.width,image.height))
   canvas.width=Math.max(1,Math.round(image.width*scale))
   canvas.height=Math.max(1,Math.round(image.height*scale))
   const ctx=canvas.getContext('2d',{alpha:false})
   ctx.drawImage(image,0,0,canvas.width,canvas.height)
   if(pin)markMap(ctx,pin)
   for(const quality of [.91,.82,.72]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
    if(blob?.type==='image/jpeg'&&blob.size<=maxBytes){
     return await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(blob)
     })
    }
   }
  }
 }finally{image.close();canvas.width=canvas.height=0}
 throw Error('Слишком большое изображение. Уменьшите разрешение.')
}
function pasteChoices(first,second){
 return `<div class="pasteChoices" role="group" aria-label="Ctrl+V">
 <span>Ctrl+V →</span><button type="button" aria-pressed="true">${first}</button><button type="button" aria-pressed="false">${second}</button></div>`
}
function pasteTarget(form){
 const buttons=Array.from(form.querySelectorAll('.pasteChoices button'))
 function select(index){
  buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
  form.pasteIndex=index
 }
 buttons.forEach((button,i)=>button.onclick=()=>select(i))
 select(0)
 return select
}
function attachScreens(form,shots,onUpdate){
 const select=pasteTarget(form)
 const file=form.querySelector('#file'),zone=form.querySelector('.drop'),error=form.querySelector('.uploadInfo')
 const list=form.querySelector('.shots'),submit=form.querySelector('.primary')
 submit.disabled=true
 let preparing=false
 function preview(){
  submit.disabled=preparing||!shots.length
  list.replaceChildren()
  shots.forEach((url,i)=>{
   const box=document.createElement('div'),image=document.createElement('img'),remove=document.createElement('button')
   if(!i)box.className='deliveryMap'
   image.src=url
   image.alt='Скриншот '+(i+1)
   remove.type='button'
   remove.textContent='×'
   remove.setAttribute('aria-label','Убрать скриншот '+(i+1))
   remove.onclick=()=>{
    if(busy||preparing)return
    if(i===0){delete shots[0];select(0)}
    else{shots.splice(i,1);select(1)}
    error.textContent=''
    if(onUpdate)delete error.dataset.error
    preview()
   }
   box.append(image,remove)
   list.append(box)
  })
  onUpdate?.(preparing)
 }
 async function add(files){
  if(preparing||busy||zone.closest?.('[hidden]'))return
  if(!files.length)return
  const mapFirst=form.pasteIndex===0
  if(Math.max(0,shots.length-1)+files.length-Number(mapFirst)>7){
   error.textContent=tr('Можно прикрепить до 8 скриншотов.');return
  }
  if(mapFirst&&shots[0]&&!confirm(tr('Заменить карту и поставить флажок заново?')))return
  preparing=true
  onUpdate?.(true)
  if(onUpdate)delete error.dataset.error
  submit.disabled=file.disabled=true
  error.textContent=tr('Подготовка скриншотов…')
  let addedMap=false
  try{
   for(const f of files){
    const url=await prepareShot(f)
    if(mapFirst&&!addedMap){shots[0]=url;addedMap=true}
    else shots[Math.max(1,shots.length)]=url
    preview()
   }
   error.textContent=''
  }catch(e){error.textContent=e.message;if(onUpdate)error.dataset.error='1'}
  finally{
   preparing=false;file.disabled=false;submit.disabled=!shots[0]
   select(shots[0]?1:0)
   onUpdate?.(false,addedMap&&form.isConnected&&modal.open)
  }
 }
 file.onchange=()=>{add([...file.files]);file.value=''}
 form.pasteShots=e=>{
  const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'))
  if(files.length&&!zone.closest?.('[hidden]')){e.preventDefault();add(files)}
 }
 form.ondragover=e=>{e.preventDefault();zone.classList.add('over')}
 form.ondragleave=()=>zone.classList.remove('over')
 form.ondrop=e=>{e.preventDefault();zone.classList.remove('over');add([...e.dataTransfer.files])}
}
function bindPin(panel,pin,waiting,onPin,openNow){
 const map=panel.querySelector('.deliveryMap img')
 if(!map)return
 function paint(){
  if(pin)flagOverlay(map.parentElement,pin)
 }
 map.onload=paint
 if(map.complete)paint()
 map.onclick=()=>{
  if(busy||waiting)return
  openMapEditor(map.src,pin,value=>{
   pin=value
   paint()
   onPin(pin)
  })
 }
 if(openNow)map.onclick()
}
async function markedScreens(shots,pin){
 const blob=await (await fetch(shots[0])).blob()
 const marked=await prepareShot(blob,pin)
 const all=[marked,...shots.slice(1)]
 const budget=16*1024*1024
 if(all.reduce((sum,url)=>sum+url.length*.75,0)>budget){
  for(let i=0;i<all.length;i++){
   if(all[i].length*.75<=budget/all.length)continue
   const image=await (await fetch(all[i])).blob()
   all[i]=await prepareShot(image,null,Math.floor(budget/all.length))
  }
 }
 return all.map(url=>url.split(',')[1])
}
function customerCanEdit(o){
 return Number.isInteger(account?.id)&&o.playerId===account.id&&o.status===0&&!o.owner&&!o.taken&&!o.reports?.length
}
function customerActions(o){
 if(!customerCanEdit(o))return ''
 return `<div class="customerActions"><button onclick="editOwnOrder(${o.id})">Редактировать заказ</button><button class="removeOrder" onclick="cancelOwnOrder(${o.id})">Отменить заказ</button></div>`
}
function editOwnOrder(id){
 const o=state.orders.find(x=>x.id===id)
 if(o&&customerCanEdit(o))checkout(o)
}
function cancelOwnOrder(id){
 const o=state.orders.find(x=>x.id===id)
 if(!o||!customerCanEdit(o))return
 popup('Отменить заказ №'+id+'?',`<p translate="no">${esc(o.to)}</p>${lines(o.cart,o.methods)}`,'Подтвердить отмену',async()=>{
  await save('cancelOrder',{id,editVersion:o.editVersion||0})
  queueTab=3;openOrders.add(id);toast('Заказ отменён')
 })
}
function discussion(o){
 const messages=(o.comments||[]).map(c=>`<article><b translate="no">${esc(c.author)}</b> <small>${{manager:'Управляющий',operator:'Исполнитель',player:'Заказчик'}[c.role]} · ${new Date(c.time).toLocaleString(locale)}</small><p translate="no">${esc(c.text)}</p></article>`).join('')
 if(!messages&&o.status>=4)return ''
 return `<section class="discussion"><strong>Обсуждение · ${o.comments?.length||0}</strong>${messages}${o.status<4?`<button onclick="writeComment(${o.id})">Добавить комментарий</button>`:''}</section>`
}
function writeComment(id){
 const order=state.orders.find(o=>o.id===id)
 if(!order||order.status>=4)return
 popup('Заказ №'+id,`<label>Комментарий<textarea name="text" required maxlength="500" rows="4" autofocus></textarea></label>`,'Отправить',async f=>{
  const text=f.get('text').trim()
  if(!text)throw Error('Введите комментарий.')
  await save('comment',{id,text})
  openOrders.add(id)
 })
}
function editContents(form,order,items,methods){
 const list=form.querySelector('.editList'),picker=form.querySelector('.addItem'),price=form.querySelector('.editPrice')
 function total(){
  const ids=Object.keys(items)
  const same=ids.length===Object.keys(order.cart).length&&ids.every(i=>items[i]===order.cart[i]&&methods[i]===order.methods?.[i])
  price.innerHTML=ids.length?bill(same?order.pricing:quote(state,book,items,methods)):'<p>Добавьте предметы из каталога</p>'
 }
 function draw(){
  list.innerHTML=Object.entries(items).map(([i,n])=>{
   const size=crateSize(methodsFor(i)[methods[i]??0])
   return `<div class="editLine">${picture(i)}<span>${esc(state.items[i].name)}${size>1?' · × '+size:''}</span><input type="number" aria-label="Количество" required min="${size}" step="${size}" max="9999" value="${n}" data-item="${i}"><button type="button" aria-label="Удалить" data-remove="${i}">×</button></div>`
  }).join('')
  picker.innerHTML='<option value="">＋ '+tr('Добавить')+'</option>'+state.items.map((item,i)=>({item,i})).filter(({item,i})=>!item.hidden&&!(i in items)).sort((a,b)=>alphabet(a.item.name,b.item.name)).map(({item,i})=>`<option value="${i}">${esc(item.name)}</option>`).join('')
  total()
 }
 list.oninput=e=>{
  const i=e.target.dataset.item
  if(i!==undefined){items[i]=e.target.valueAsNumber;total()}
 }
 list.onclick=e=>{
  const i=e.target.dataset.remove
  if(i!==undefined){delete items[i];delete methods[i];draw()}
 }
 picker.onchange=()=>{
  const i=picker.value
  if(!i)return
  if(methodsFor(i).length)methods[i]=methodIndex(i)
  items[i]=crateSize(methodsFor(i)[methods[i]])
  draw()
 }
 draw()
}
function checkout(order){
 if(isGuest()||(!order&&isTrial()&&state.trialUsed))return gate()
 let pin=null,first,processing=false
 const items=order?{...order.cart}:cart
 const shots=[],methods=order?{...order.methods}:orderMethods(cart)
 const action=order?'Сохранить':'Заказать'
 popup(order?'Заказ №'+order.id:'Доставка на фронт',`${order?'<div class="editList"></div><select class="addItem" aria-label="Добавить"></select><div class="editPrice"></div>':'<div class="summary">'+lines(items)+'</div>'+bill(quote(state,book,items,methods))}
 ${Object.keys(items).some(i=>!available(i))?'<p>Для части заказа нет завода или технологии. Возможна задержка.</p>':''}
 ${isTrial()&&!order?'<p class="trialTag">Пробный заказ · отмена не возвращает попытку.</p>':''}
 <label>Игровой ник<input required name="nick" maxlength="40" value="${esc(key?localStorage.nick||'':account.nick)}" ${key?'':'readonly'}></label>
 <label>Куда доставить<input required name="to" maxlength="100" value="${esc(order?.to||'')}" placeholder="Регион, база, квадрат"></label>
 <label>Комментарий к заказу<textarea name="note" maxlength="300">${esc(order?.note||'')}</textarea></label>
 ${order?'<label class="replaceShots"><input type="checkbox" name="replace"> Заменить карту и скриншоты</label>':''}
 <section class="handover destination" ${order?'hidden':''}>
 <p class="mapRequired">1. Добавьте карту и нажмите на точку доставки. *</p>
 <p class="mapRequired">2. Приложите отдельный снимок точки или склада. *</p>
 ${pasteChoices('Карта','Место хранения')}
 <label class="drop"><input id="file" type="file" multiple accept="image/png,image/jpeg,image/webp">
 <b>＋ Добавить скриншоты</b><span>Перетащите сюда или вставьте через Ctrl+V</span></label>
 <p class="hint">До 8 файлов по 15 МБ · PNG, JPEG, WebP<br>Доступны вам, исполнителям и управляющим.</p>
 <div class="shots"></div><div class="uploadInfo" role="status"></div></section>`,action,async f=>{
 const button=$('dialog .primary')
 if(!Object.keys(items).length)throw Error('Добавьте предметы из каталога')
 const replace=!order||f.has('replace')
 if(replace&&(!pin||shots.length<2||shots[0]===shots[1]))throw Error('Нужны карта и отдельный снимок точки или склада.')
 if(button.disabled)throw Error('Дождитесь подготовки изображений.')
 button.disabled=true
 button.textContent='Отправка…'
 try{
  const data={...Object.fromEntries(f),cart:items,methods,pricing:quote(state,book,items,methods)}
  if(replace)Object.assign(data,{pin,screens:await markedScreens(shots,pin)})
  if(order){
   await save('editOrder',{...data,id:order.id,editVersion:order.editVersion||0})
   openOrders.add(order.id);toast('Заказ обновлён')
   return
  }
  state=await request('order',data)
 }finally{button.disabled=false;button.textContent=tr(action)}
 localStorage.nick=f.get('nick');cart={};choices={};delete localStorage.methods;delete localStorage.cart;page=1;toast('Заказ №'+state.orders[0].id+' принят');scrollTo(0,0)
 })
 const form=$('dialog form'),panel=form.querySelector('.destination')
 const info=form.querySelector('.uploadInfo'),button=form.querySelector('.primary')
 function update(){
  button.disabled=processing||(!panel.hidden&&(!pin||shots.length<2||shots[0]===shots[1]))
  if(!processing&&!info.dataset.error)info.textContent=tr(!shots[0]?'Добавьте карту':!pin?'Отметьте точку доставки на карте.':shots.length<2||shots[0]===shots[1]?'Нужны карта и отдельный снимок точки или склада.':'')
 }
 if(order){
  editContents(form,order,items,methods)
  form.elements.replace.onchange=e=>{panel.hidden=!e.target.checked;update()}
 }
 attachScreens(form,shots,(waiting,openNow)=>{
  processing=waiting
  if(openNow||first!==shots[0]){first=shots[0];pin=null}
  bindPin(panel,pin,waiting,value=>{pin=value;update()},openNow)
  update()
 })
 update()
}
function lines(c,methods=orderMethods(c)){
 return Object.entries(c).map(([i,v])=>`<div class="orderItem">${picture(i)}<span>${esc(state.items[i].name)}${packLabel(methodsFor(i)[methods?.[i]],v)}</span><b>× ${v}</b></div>`).join('')
}
function gallery(o){
 if(!o.screens?.length)return ''
 return '<div class="shots">'+o.screens.map((url,i)=>privateShot(url,'','Открыть скриншот '+(i+1),o.deliveryMap&&!i?'deliveryMap':'')).join('')+'</div>'
}

let queueTab=0
const openOrders=new Set()
function queueRow(o,i){
 const items=Object.entries(o.cart)
 const preview=items.slice(0,2).map(([id,n])=>
  `<span class="cargo">${picture(id)}<span>${esc(state.items[id].name)}</span><b>× ${n}</b></span>`).join('')
 const date=new Date(o.time)
 return `<section class="queueRow">
  <details ${openOrders.has(o.id)?'open':''} ontoggle="if(this.isConnected)openOrders[this.open?'add':'delete'](${o.id})">
   <summary class="queueGrid">
    <span class="ticket">№ ${o.id}<time title="${date.toLocaleString(locale)}">${date.toLocaleDateString(locale,{day:'2-digit',month:'2-digit'})} · ${date.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',hour12:false})}</time></span>
    <span class="route"><b translate="no">${esc(o.nick)}</b>${o.trial?'<small class="trialTag" title="Заказ оформлен до проверки аккаунта">Пробный заказ</small>':''}<span translate="no">→ ${esc(o.to)}</span></span>
    <span class="cargoList">${preview}${items.length>2?'<b>+'+(items.length-2)+'</b>':''}</span>
    <span class="badge phase${o.status}">${statuses[o.status]}</span>
    <span class="assignee">${o.owner?`<span translate="no">${esc(o.owner)}</span>`:'Не назначен'}</span>
   </summary>
   <div class="queueDetail">
    <div><small>Предметы</small>${lines(o.cart,o.methods||{})}</div>
    <div><small>Куда доставить</small><p translate="no">${esc(o.to)}</p>${o.note?`<small>Комментарий</small><p translate="no">${esc(o.note)}</p>`:''}${gallery(o)}</div>
    <div>${bill(o.pricing)}<button class="estimate" onclick="showCosts(${i})">Ресурсы на заказ</button>${canDispatch()&&o.status<4?`<button class="primary" onclick="editStatus(${i},true)">Сдать заказ</button>`:''}</div>
    ${customerActions(o)}
    ${deliveryReports(o)}
    ${discussion(o)}
    ${key?`<div class="removeRow"><button class="removeOrder" onclick="deleteOrder(${o.id})">Удалить заказ</button></div>`:''}
   </div>
  </details>
  ${canDispatch()?`<button class="queueEdit" onclick="editStatus(${i})">Изменить</button>`:''}
 </section>`
}
function orders(){
 const tabs=['Все','Активные','Доставленные','Отменённые']
 const rows=state.orders.map((o,i)=>({o,i,tab:o.status<4?1:o.status-2}))
 const shown=rows.filter(row=>!queueTab||row.tab===queueTab)
 const filters=tabs.map((label,j)=>`<button aria-pressed="${queueTab===j}" onclick="queueTab=${j};orders()">${label} <b>${j?rows.filter(row=>row.tab===j).length:rows.length}</b></button>`).join('')
 $('#body').innerHTML=`<div class="queueTabs">${filters}</div>
 <div class="queueTable ${canDispatch()?'canEdit':''}">
 ${shown.length?`<div class="queueGrid queueHead"><span>Заказ</span><span>Заказчик</span><span>Предметы</span><span>Статус</span><span>Ответственный</span></div>
 ${shown.map(({o,i})=>queueRow(o,i)).join('')}`:'<p class="queueEmpty">Заказов пока нет</p>'}
 </div>`
}
async function save(action,data={}){
 state=await request('manage',{action,revision:state.revision,...data})
}
function deleteOrder(id){
 if(!key||busy)return
 const order=state.orders.find(o=>o.id===id)
 if(!order)return
 popup('Удалить заказ №'+id+'?',`<p translate="no">${esc(order.nick)} → ${esc(order.to)}</p>
 <p>Заказ, все скриншоты и отчёты о доставке будут удалены без возможности восстановления.</p>
 <label>Для подтверждения введите номер заказа<input name="confirmation" inputmode="numeric" pattern="${id}" required autocomplete="off"></label>`,'Удалить навсегда',async f=>{
  if(f.get('confirmation')!==String(id))throw Error('Проверьте номер заказа.')
  await save('deleteOrder',{id})
  openOrders.delete(id)
  toast('Заказ удалён')
 })
}
function deliveryReports(o){
 return (o.reports||[]).map(r=>`<section class="receipt">
 <div><strong>Подтверждение доставки</strong>
 <p translate="no">${esc(r.owner)} · ${new Date(r.time).toLocaleString(locale)}</p>
 ${r.note?'<p translate="no">'+esc(r.note)+'</p>':''}</div>
 <div><small>Точка разгрузки</small>${privateShot(r.screens[0],'','Точка разгрузки','receiptMap')}</div>
 <div><small>Место хранения</small>${gallery({screens:r.screens.slice(1)})}</div>
 </section>`).join('')
}
function markMap(ctx,{x,y}){
 const {width:w,height:h}=ctx.canvas
 const r=Math.max(2,Math.min(w,h)*.011)
 ctx.save()
 ctx.translate(w*x,h*y)
 ctx.scale(x>.94?-r:r,y<.08?-r:r)
 ctx.lineJoin='round'
 ctx.lineCap='round'
 ctx.shadowColor='#080a0dcc';ctx.shadowBlur=r*.45
 ctx.strokeStyle='#161719';ctx.lineWidth=.62
 ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-5);ctx.stroke()
 ctx.shadowBlur=0
 ctx.strokeStyle='#fff5dd';ctx.lineWidth=.26;ctx.stroke()
 ctx.beginPath();ctx.moveTo(0,-4.95);ctx.lineTo(3.9,-4.95)
 ctx.lineTo(3,-3.65);ctx.lineTo(3.9,-2.36);ctx.lineTo(0,-2.36);ctx.closePath()
 ctx.strokeStyle='#46120e';ctx.lineWidth=.44;ctx.stroke()
 ctx.strokeStyle='#fff';ctx.lineWidth=.18;ctx.stroke()
 ctx.fillStyle='#ed292c';ctx.fill()
 ctx.beginPath();ctx.arc(0,0,.62,0,Math.PI*2);ctx.fill()
 ctx.lineWidth=.26;ctx.stroke();ctx.restore()
}
function flagOverlay(box,pin){
 let canvas=box.querySelector('canvas')
 if(!canvas){
  canvas=document.createElement('canvas')
  canvas.className='flagOverlay'
  box.append(canvas)
 }
 const rect=box.querySelector('img').getBoundingClientRect()
 if(!rect.width||!rect.height)return
 const ratio=Math.min(2,3000/Math.max(rect.width,rect.height))
 canvas.width=Math.round(rect.width*ratio);canvas.height=Math.round(rect.height*ratio)
 markMap(canvas.getContext('2d'),pin)
}
function flagCoords(rect,e){
 const clamp=v=>Math.min(1,Math.max(0,v))
 return {x:clamp((e.clientX-rect.left)/rect.width),y:clamp((e.clientY-rect.top)/rect.height)}
}
let mapEditor=null
function openMapEditor(src,initial,confirmPin){
 if(mapEditor||busy)return
 const dlg=document.createElement('dialog')
 mapEditor=dlg
 dlg.className='flagEditor'
 dlg.setAttribute('aria-labelledby','flagTitle')
 dlg.innerHTML=`<div class="flagBar"><strong id="flagTitle">${tr('Поставьте красный флажок на скриншоте')}</strong>
 <button type="button" class="flagZoom" aria-pressed="false">2×</button></div>
 <div class="mapScroll"><div class="mapStage"><img draggable="false" alt="${tr('Карта')}"></div></div>
 <div class="flagBar"><span>${tr('Нажмите на скриншот, чтобы поставить или переместить флажок.')}</span>
 <button type="button" class="flagCancel">${tr('Отмена')}</button>
 <button type="button" class="flagConfirm">${tr('Подтвердить точку')}</button></div>`
 const img=dlg.querySelector('img'),stage=img.parentElement,viewport=stage.parentElement
 const accept=dlg.querySelector('.flagConfirm'),zoom=dlg.querySelector('.flagZoom')
 let point=initial,enlarged=false
 function fit(){
  if(!img.naturalWidth)return
  const factor=Math.min(viewport.clientWidth/img.naturalWidth,viewport.clientHeight/img.naturalHeight)*(enlarged?2:1)
  stage.style.width=Math.floor(img.naturalWidth*factor)+'px'
  if(point)flagOverlay(stage,point)
 }
 img.onload=fit
 img.onclick=e=>{
  point=flagCoords(img.getBoundingClientRect(),e)
  flagOverlay(stage,point);accept.disabled=false
 }
 zoom.onclick=()=>{
  enlarged=!enlarged
  zoom.setAttribute('aria-pressed',String(enlarged))
  zoom.textContent=enlarged?'1×':'2×'
  fit()
  viewport.scrollLeft=stage.offsetWidth*(point?.x??.5)-viewport.clientWidth/2
  viewport.scrollTop=stage.offsetHeight*(point?.y??.5)-viewport.clientHeight/2
 }
 accept.disabled=!point
 accept.onclick=()=>{if(point){confirmPin(point);dlg.close()}}
 dlg.querySelector('.flagCancel').onclick=()=>dlg.close()
 const observer=new ResizeObserver(fit)
 dlg.onclose=()=>{observer.disconnect();dlg.remove();mapEditor=null}
 document.body.append(dlg)
 dlg.showModal()
 observer.observe(viewport)
 img.src=src
}
function editStatus(i,deliver=false){
 const o=state.orders[i],shots=[]
 let pin=null,first,processing=false
 const requiresProof=()=>+status.value===4&&!(o.status===4&&o.reports?.length)
 popup('Заказ №'+o.id,`<p translate="no">→ ${esc(o.to)}</p>
 <label>Ответственный<input name="owner" maxlength="40" value="${esc(o.owner||(!key?account.nick:''))}"></label>
 <label>Статус<select name="status">${statuses.map((x,j)=>`<option value="${j}" ${j===o.status?'selected':''}>${x}</option>`).join('')}</select></label>
 <section class="handover" hidden>
 <h3>Подтверждение доставки</h3>
 <p>Выберите, куда вставить скриншот. Нужны карта с флажком и от одного до семи снимков места хранения.</p>
 ${pasteChoices('Карта','Место хранения')}
 <label class="drop"><input id="file" type="file" multiple accept="image/png,image/jpeg,image/webp">
 <b>＋ Добавить скриншоты</b><span>Перетащите сюда или вставьте через Ctrl+V</span></label>
 <div class="shots"></div><div class="uploadInfo" role="status"></div>
 <label>Комментарий<textarea name="note" maxlength="300" placeholder="Например, второй ящик у входа"></textarea></label>
 </section>`,'Сохранить',async f=>{
  const data={id:o.id,owner:f.get('owner'),status:+f.get('status')}
  if(!requiresProof())return save('status',data)
  if(shots.length>1&&shots.slice(1).every(url=>url===shots[0]))throw Error('Нужны карта и отдельный снимок места разгрузки.')
  if(!pin||shots.length<2||processing)throw Error('Нужны карта и отдельный снимок места разгрузки.')
  status.disabled=true;submit.disabled=true;submit.textContent=tr('Отправка…')
  try{
   await save('status',{...data,pin,note:f.get('note'),screens:await markedScreens(shots,pin)})
   openOrders.add(o.id)
   if(queueTab===1||queueTab===3)queueTab=2
   toast('Подтверждение доставки сохранено')
  }finally{status.disabled=false;update()}
 })
 const form=$('dialog form'),status=form.elements.status,submit=form.querySelector('.primary')
 if(deliver)status.value='4'
 const panel=form.querySelector('.handover'),info=form.querySelector('.uploadInfo')
 function update(){
  const needed=requiresProof()
  panel.hidden=!needed
  form.elements.owner.required=+status.value>0&&+status.value<5
  submit.textContent=tr(needed?'Сдать заказ':'Сохранить')
  submit.disabled=processing||!!(needed&&(!pin||shots.length<2))
  if(needed&&!processing&&!info.dataset.error)info.textContent=tr(!shots[0]?'Добавьте карту':!pin?'Отметьте точку разгрузки на карте.':shots.length<2?'Добавьте снимок места хранения':'')
 }
 function syncMap(waiting,openNow){
  processing=waiting
  if(openNow||first!==shots[0]){first=shots[0];pin=null}
  bindPin(panel,pin,waiting,value=>{pin=value;update()},openNow)
  update()
 }
 status.onchange=update
 attachScreens(form,shots,syncMap)
 update()
}
let account,adminTab='access',players=[],factoryQuery='',itemQuery='',authMode='login'
const alphabet=(a,b)=>tr(a).localeCompare(tr(b),locale,{numeric:true,sensitivity:'base'})
async function signOut(){
 try{await request('logout',{});location.reload()}catch(err){toast(err.message)}
}
function exitButton(){
 if(isGuest())return '<button class="exit" onclick="gate()">Войти</button>'
 return `<button class="exit" onclick="signOut()" title="${esc(account.nick)}">Выйти</button>`
}
function pasteProof(e,inputs){
 if(busy||!inputs.length)return
 const images=Array.from(e.clipboardData?.files||[]).filter(f=>/^image\/(png|jpeg|webp)$/.test(f.type))
 if(!images.length)return
 e.preventDefault()
 const selected=inputs[0].form.pasteIndex
 if(images.length>2){toast(tr('Выберите не более двух снимков.'));return}
 const targets=[inputs[selected],inputs[1-selected]].slice(0,images.length)
 if(targets.some(input=>input.files.length)&&!confirm(tr('Заменить выбранный скриншот?')))return
 for(const input of targets){
  const file=images.shift()
  const transfer=new DataTransfer()
  transfer.items.add(file)
  input.files=transfer.files
  input.dispatchEvent(new Event('change',{bubbles:true}))
  input.blur()
 }
}
document.onpaste=e=>{
 if(mapEditor)return
 if(modal.open)return modal.querySelector('form')?.pasteShots?.(e)
 const inputs=Array.from(document.querySelectorAll('.gate .proof input[type=file]'))
 pasteProof(e,inputs)
}
function cleanManagerKey(value){
 const raw=String(value||'').trim()
 const key=raw.replace(/^\d+[.)]\s*/,'').replace(/[\s\u200B-\u200D\uFEFF]/g,'')
 return /^(?:[a-f0-9]{32}|[a-f0-9]{64})$/i.test(key)?key.toLowerCase():raw
}
function gate(){
 mapEditor?.close()
 page=0;book=undefined
 state=undefined
 key=false
 players=[]
 if(modal.open)modal.close()
 const guest=account.status==='guest'
 $('nav').innerHTML=guest?'<button onclick="previewCatalog()">Каталог</button>':(isTrial()?'<button onclick="location.reload()">Каталог</button>':'')+exitButton()
 main.innerHTML='<div class="gate panel"></div>'
 const box=$('.gate')
 if(guest){
  const manager=authMode==='manager',signup=authMode==='register'
  box.innerHTML=`<small>91st Bohemian Infantry Regiment · Foxhole</small><h1>${manager?'Вход управляющего':signup?'Заявка на доступ':'Вход на сайт клана'}</h1>
  <p>${manager?'Используйте ключ управляющего.':signup?'После регистрации доступен один заказ без проверки.':'Войдите с игровым ником или подайте заявку на доступ.'}</p>
  <form>${manager?'<label>Ключ управляющего<input type="password" name="key" autocomplete="current-password" required></label>':`<label>Игровой ник<input name="nick" autocomplete="username" maxlength="40" required></label>
  <label>Пароль<input type="password" name="password" required minlength="8" maxlength="128" placeholder="Минимум 8 символов" autocomplete="${signup?'new-password':'current-password'}"></label>`}
  <button class="primary">${signup?'Продолжить':'Войти'}</button></form>
  <div class="switches">${[['login','Вход игрока'],['register','Подать заявку'],['manager','Управляющий']].filter(([m])=>m!==authMode).map(([m,label])=>`<button onclick="authMode='${m}';gate()">${label}</button>`).join('')}</div>`
  return accountForm($('.gate form'),async f=>{
   if(manager)f.set('key',cleanManagerKey(f.get('key')))
   return request('auth',{mode:authMode,...Object.fromEntries(f)})
  })
 }
 const waiting=account.status==='pending',blocked=account.status==='revoked'
 box.innerHTML=`<small translate="no">${esc(account.nick)}</small><h1>${waiting?'Заявка на проверке':blocked?'Доступ отозван':account.status==='rejected'?'Заявка отклонена':account.status==='expired'?'Срок заявки истёк':'Подтверждение игрока'}</h1>`
 if(waiting||blocked){
  box.innerHTML+=`<p>${waiting?'Управляющий проверит оба снимка. Страница обновится автоматически.':'Свяжитесь с управляющим клана.'}</p>`
  return
 }
 box.innerHTML+=`<p>Прикрепите два разных скриншота из текущей игры. Их увидят только управляющие. Снимки удаляются после решения или через 7 дней.</p>
 <form>${pasteChoices('Игрок · F1','Карта · N')}${['Экран игрока · F1','Защищённая карта · N'].map((name,i)=>`<label class="proof"><b>${i+1}. ${name}</b><input type="file" accept="image/png,image/jpeg,image/webp" required><img hidden alt="${name}"></label>`).join('')}
 <p>PNG, JPEG или WebP до 15 МБ каждый. Автосжатие до 8 МБ. Скрывайте личные данные, не относящиеся к проверке.</p>
 <button class="primary">Отправить на проверку</button></form>`
 const form=$('.gate form')
 const select=pasteTarget(form)
 const proofs=[...form.querySelectorAll('input')]
 for(const input of proofs)input.onchange=()=>{
  const img=input.nextElementSibling
  if(img.src)URL.revokeObjectURL(img.src)
  img.hidden=!input.files.length
  if(!img.hidden)img.src=URL.createObjectURL(input.files[0])
  const empty=proofs.findIndex(field=>!field.files.length)
  select(empty===-1?proofs.indexOf(input):empty)
 }
 accountForm(form,async()=>{
  const screens=[]
  for(const input of proofs)screens.push((await prepareShot(input.files[0])).split(',')[1])
  await request('apply',{screens})
  for(const input of proofs)URL.revokeObjectURL(input.nextElementSibling.src)
 })
}
function accountForm(form,submit){
 form.onsubmit=async e=>{
  e.preventDefault()
  if(busy)return
  busy=true
  const button=form.querySelector('button.primary')
  button.disabled=true
  form.querySelector('[role=alert]')?.remove()
  try{
   const result=await submit(new FormData(form))
   if(onPages&&result?.actor){account=undefined;busy=false;await refresh(result)}
   else location.reload()
  }
  catch(err){
   const msg=document.createElement('p')
   msg.setAttribute('role','alert')
   msg.textContent=err.message
   form.append(msg)
  }finally{busy=false;button.disabled=false}
 }
}
function factoryGroup(name){
 if(/сборщик|скважина|насос|морская платформа/i.test(name))return 'Добыча'
 if(/электростанция|генератор/i.test(name))return 'Энергетика'
 if(/сборочная станция|док|гараж|верфь|ангар|самолёт/i.test(name))return 'Техника и транспорт'
 if(/переработ|металлург|угольный|материалов|бетономешалка/i.test(name))return 'Материалы и переработка'
 if(/фабрика|боеприпасов|пехотных/i.test(name))return 'Снабжение и вооружение'
 return 'Строительство и инфраструктура'
}
function grouped(rows,draw){
 const map=new Map()
 for(const row of rows){
  if(!map.has(row.group))map.set(row.group,[])
  map.get(row.group).push(row)
 }
 return [...map.keys()].sort(alphabet).map(name=>{
  const list=map.get(name).sort((a,b)=>alphabet(a.name,b.name))
  return `<section class="adminGroup"><h3>${esc(name)} <em>${list.length}</em></h3><div class="plants">${list.map(draw).join('')}</div></section>`
 }).join('')||'<p>Ничего не найдено</p>'
}
function factoryRows(q,selected){
 const rows=state.factories.map((name,i)=>({name,i,group:factoryGroup(name)}))
 return grouped(rows.filter(r=>norm([r.name,r.group,tr(r.name),tr(r.group)].join(' ')).includes(norm(q.trim()))),({name,i})=>
  `<label><input type="checkbox" ${selected?'name="site" value="'+i+'"':'onchange="toggleSite('+i+')"'} ${(selected||state.active).includes(i)?'checked':''}>${plant(i)} ${esc(name)}</label>`)
}
function adminRows(){
 const factory=adminTab==='factories'
 $('#adminRows').innerHTML=factory?factoryRows(factoryQuery):grouped(state.items.map((x,i)=>({...x,i,group:x.category})).filter(x=>!x.hidden&&matches(x,itemQuery)),
 ({name,i})=>`<button onclick="edit(${i})">${picture(i)}<span>${esc(name)}${itemFlags(state.items[i])}</span></button>`)
}
function manage(){
 const pending=players.filter(x=>x.status==='pending')
 $('#body').innerHTML=`<div class="adminTabs">${[['factories','Предприятия'],['items','Предметы'],['pricing','Наценка'],['access','Доступ · '+pending.length]].map(([id,name])=>`<button aria-pressed="${adminTab===id}" onclick="adminTab='${id}';manage()">${name}</button>`).join('')}</div><div class="panel" id="admin"></div>`
 if(adminTab==='pricing')return pricingForm()
 if(adminTab==='access'){
  const approved=players.filter(x=>x.status==='approved').sort((a,b)=>alphabet(a.nick,b.nick))
  $('#admin').innerHTML=`<h2>Заявки на проверку</h2>${pending.map(x=>`<div class="review">
   <h3><span translate="no">${esc(x.nick)}</span> · ${new Date(x.submitted).toLocaleString('ru')}</h3>
   <div class="proofs">${['f1','map'].map((kind,i)=>privateShot('/proof/'+x.id+'/'+kind,i?'Карта · N':'Игрок · F1','Открыть скриншот')).join('')}</div>
   <button onclick="decide(${x.id},'approved')">Одобрить</button><button onclick="decide(${x.id},'rejected')">Отклонить</button></div>`).join('')||'<p>Новых заявок нет.</p>'}
   <h3>Участники · ${approved.length}</h3><p>Заказчик видит свои заказы. Исполнитель видит всю очередь и карты доставки, меняет статус и ответственного.</p>${approved.map(x=>`<div class="member"><span translate="no">${esc(x.nick)}</span><label>Роль <select aria-label="Роль" onchange="assignRole(${x.id},this.value)"><option value="player">Заказчик</option><option value="operator" ${x.role==='operator'?'selected':''}>Исполнитель</option></select></label><button onclick="decide(${x.id},'revoked')">Отозвать доступ</button></div>`).join('')}`
  return
 }
 const factory=adminTab==='factories'
 $('#admin').innerHTML=`${factory?"":stagePicker()}<div class="adminTools"><input type="search" value="${esc(factory?factoryQuery:itemQuery)}" placeholder="${factory?'Найти предприятие':'Найти предмет'} или категорию…" oninput="${factory?'factoryQuery':'itemQuery'}=this.value;adminRows()"><button onclick="${factory?'newFactory()':'edit(-1)'}">＋ ${factory?'Предприятие':'Предмет'}</button></div><div id="adminRows"></div>`
 adminRows()
}
async function assignRole(id,role){
 const member=players.find(p=>p.id===id)
 if(!member||busy)return manage()
 if(role==='operator'&&!confirm(member.nick+' — '+tr('открыть всю очередь и карты доставки?')))return manage()
 busy=true
 try{
  await request('role',{id,role})
  member.role=role
  toast('Роль сохранена')
 }catch(e){toast(e.message)}
 finally{busy=false;if(page===2)manage()}
}
async function decide(id,decision){
 const nick=players.find(x=>x.id===id)?.nick
 const label={approved:'Одобрить заявку',rejected:'Отклонить заявку',revoked:'Отозвать доступ'}[decision]
 if(!confirm(tr(label)+' — '+nick+'?'))return
 try{await request('decision',{id,decision});players=await request('players');manage()}
 catch(e){toast(e.message)}
}

async function toggleSite(id){try{await save('toggle',{id})}catch(e){toast(e.message)}render()}
function newFactory(){popup('Новое предприятие','<input required name="name" maxlength="60" placeholder="Название">','Добавить',f=>save('factory',{name:f.get('name')}))}
function edit(id){
 const x=state.items[id]||{name:'',category:'',sites:[]}
 popup('Предмет',`<label>Название<input required maxlength="60" name="name" value="${esc(x.name)}"></label><label>Категория<input required name="category" maxlength="30" list="cats" value="${esc(x.category)}"></label><datalist id="cats">${categories().slice(2).map(c=>'<option>'+esc(c)+'</option>').join('')}</datalist>${warFields(x)}Места производства<div class="sitePicker">${factoryRows('',x.sites)}</div>`,'Сохранить',f=>save('item',{id,name:f.get('name'),category:f.get('category'),sites:f.getAll('site').map(Number),generation:+f.get('generation'),research:f.get('research'),stock:f.has('stock'),trade:f.has('trade'),buy:f.has('buy')}))
}
let syncing=false
async function refresh(bootstrap){
 if(!bootstrap&&(busy||syncing||document.hidden))return
 if(onPages&&!sessionStorage.factorySession){
  if(!isGuest())await previewCatalog()
  return
 }
 syncing=true
 try{
  const prev=state
  const {actor,state:s,book:recipes,players:list=[]}=bootstrap||await request('sync',{revision:prev?.revision,count:prev?.orders.length,role:account?.role,version:prev?.version,book:!book})
  if(busy||prev!==state)return
  if(account&&(account.id!==actor.id||account.manager!==actor.manager)){location.reload();return}
  if(account?.role!==actor.role&&prev){location.reload();return}
  const changed=account?.status!==actor.status
  account=actor
  if(isTrial()&&!bootstrap&&$('.gate')?.isConnected){
   if(changed)gate()
   return
  }
  if(actor.status!=='approved'&&!isTrial()){
   if(actor.status==='guest'){delete sessionStorage.factorySession;if(changed)await previewCatalog();return}
   if(changed)gate()
   return
  }
  key=!!actor.manager
  if(recipes)book=recipes
  if(prev&&(draft||modal.open||document.activeElement.matches('input,textarea,select')))return
  const updated=JSON.stringify(list)!==JSON.stringify(players)
  players=list
  if(s){state=s;render()}
  else if(changed&&state)render()
  else if(updated&&page===2)manage()
 }catch(e){
  toast('Нет связи с сервером')
  if(!account)main.innerHTML='<p>Нет связи с сервером</p>'
 }finally{syncing=false}
}
delete sessionStorage.key
refresh();setInterval(refresh,onPages?30000:10000)
function bill(p){
 if(!p)return '<p class="hint">Цена не сохранена</p>'
 return `<div class="bill">Редкий металл · ${p.base} + ${p.extra} (наценка ${p.mode==='flat'?'за заказ':p.value+'%'})<strong>Итого · ${p.total} ед.</strong>${p.incomplete?'Есть позиции без рецепта, их стоимость не учтена.':''}</div>`
}
function pricingForm(){
 const p=state.pricing||{mode:'percent',value:0}
 $('#admin').innerHTML=`<form class="pricing"><h2>Наценка на заказ</h2>
 <p>Процент берётся от суммарных затрат редкого металла на полные партии и округляется вверх. Фиксированная сумма добавляется один раз, даже если рецепт не требует редкого металла.</p>
 <label>Способ расчёта<select name="mode" onchange="this.form.elements.value.step=this.value==='flat'?1:0.01"><option value="percent">Процент (%)</option><option value="flat" ${p.mode==='flat'?'selected':''}>Редкий металл (ед.)</option></select></label>
 <label>Наценка<input name="value" type="number" min="0" max="1000000" required step="${p.mode==='flat'?1:0.01}" value="${p.value}"></label>
 <p>Укажите 0, чтобы отключить наценку. Ставка действует только для новых заказов.</p>
 <button class="primary">Сохранить ставку</button></form>`
 bind($('#admin form'),async f=>{await save('pricing',{mode:f.get('mode'),value:Number(f.get('value'))});toast('Ставка сохранена')})
}

function ownedLabel(i){
 if(!cart[i])return ''
 const r=chosenRecipe(i)
 return r?.crate?cart[i]/crateSize(r)+' ящ.':'× '+cart[i]
}
function arsenalRow(i){
 const x=state.items[i]
 return `<button type="button" class="stockRow ${available(i)?'':'off'}" id="stock${i}"
  onmouseenter="inspectItem(${i})" onfocus="inspectItem(${i})" onclick="takeItem(${i})"
  draggable="true" ondragstart="startDrag(event,${i})" ondragend="endDrag()" title="Добавить${chosenRecipe(i)?.crate?' · 1 ящ.':''}">
  ${picture(i)}<span>${esc(x.name)}</span><b id="owned${i}">${ownedLabel(i)}</b><i aria-hidden="true">→</i></button>`
}
function inspectItem(i){
 if(inspected!==null)$('#stock'+inspected)?.setAttribute('aria-current','false')
 inspected=i
 const panel=$('#inspection')
 if(i===null){panel.innerHTML='';return}
 $('#stock'+i)?.setAttribute('aria-current','true')
 const x=state.items[i],r=methodsFor(i)[methodIndex(i)]
 const rare=r?calculate(x.code,cart[i]||1,r).rare:0
 panel.innerHTML=`<div class="art">${picture(i)}<button class="star" aria-label="Избранное" aria-pressed="${favorites.includes(i)}" onclick="favorite(${i})">${favorites.includes(i)?'★':'☆'}</button></div>
 <small>${esc(x.category)}</small><h2>${esc(x.name)}</h2>${itemFlags(x)}
 ${recipeButton(i)}${rare?'<strong>Редкий металл · '+amount(rare)+'</strong>':''}
 ${locations(x)}
 <button class="primary" onclick="takeItem(${i})">Добавить${r?.crate?' · 1 ящ.':''} →</button>`
}
function takeItem(i){
 inspected===i||inspectItem(i)
 change(i,1)
}
function startDrag(e,i){
 draggedItem=i
 e.dataTransfer.effectAllowed='copy'
 e.dataTransfer.setData('text/plain',tr(state.items[i].name))
 $('aside').className='dropTarget'
}
function endDrag(){
 draggedItem=null
 $('aside').className=''
}
