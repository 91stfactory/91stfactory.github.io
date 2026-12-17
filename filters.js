const stages=['Начальное','Раннее','Среднее','Позднее','Финальное']
const groupsUI={
 faction:['Фракция',{Colonials:'Колонисты',Wardens:'Вардены',Shared:'Общее'}],
 generation:['Поколение',Object.fromEntries(stages.map((s,i)=>[i+1,s]))],
 availability:['Доступность',{ready:'Можем произвести',missing:'Нет завода',locked:'Не изучено',learned:'Изучено',stock:'Есть на складе',buy:'Нужна закупка'}],
 production:['Производство',{normal:'Обычное',mass:'Массовое',facility:'На комплексе',upgrade:'Модификация',refine:'Переработка',chain:'Несколько этапов'}],
 economy:['Экономика',{rare:'Нужен редкий металл',alloy:'Редкие сплавы',common:'Без редких ресурсов',basic:'Только базовые материалы'}],
 transport:['Логистика',{crate:'В ящиках',pallet:'На поддонах',flatbed:'На платформе',crane:'Погрузка краном',self:'Своим ходом',tow:'На буксире',rail:'По рельсам',liquid:'Жидкости'}],
 picks:['Подборки',{favorite:'Избранное',essential:'Первая необходимость',recent:'За последние 7 дней',popular:'Часто заказывают',trade:'Для торговли',current:'До текущего этапа'}]
}
let filters={},draft=null,historyStats=[],favorites=[],presets=[]
function storageKey(name){return 'fox.'+(account?.id||(account?.status==='guest'?'guest':'manager'))+'.'+name}
function loadLists(){
 favorites=JSON.parse(localStorage[storageKey('stars')]||'[]')
 presets=JSON.parse(localStorage[storageKey('sets')]||'[]')
 historyStats=state.items.map(()=>({count:0,last:0}))
 for(const order of state.orders)if(order.status!==5)for(const id of Object.keys(order.cart)){
  const entry=historyStats[id]
  if(entry){entry.count++;entry.last=Math.max(entry.last,order.time)}
 }
}
function favorite(i){
 favorites=favorites.includes(i)?favorites.filter(n=>n!==i):[...favorites,i]
 localStorage[storageKey('stars')]=JSON.stringify(favorites)
 grid()
}
function trait(x){return book?.traits?.[x.code]||{faction:'Shared',generation:1,logistics:[]}}
function generation(x){return x.generation||trait(x).generation}
function researched(x){
 if(x.research==='yes')return true
 if(x.research==='no')return false
 return state.stage?generation(x)<=state.stage:null
}
function matchRecipe(x,r,f){
 const idx=state.factories.indexOf(book.plants[r.site])
 if(f.plants?.length&&!f.plants.includes(idx))return false
 if(f.active&&!state.active.includes(idx))return false
 const inputs=Object.keys(r.inputs)
 const cost=r.rare*Math.ceil((book.liquids[x.code]||1)/r.batch)
 if(f.max!=null&&cost>f.max)return false
 if(f.inputs?.length&&!f.inputs.some(c=>inputs.includes(c)))return false
 const types={
  normal:!r.site.startsWith('BPFacility')&&!['BPMassProduction','BPRefinery','BPConcreteMixer'].includes(r.site),
  mass:r.site==='BPMassProduction',facility:r.site.startsWith('BPFacility'),
  upgrade:inputs.some(c=>resources.get(c)?.category==='Транспорт'),
  refine:/Refinery|ConcreteMixer/.test(r.site),
  chain:inputs.some(c=>book.recipes[c]?.some(row=>Object.keys(row.inputs).length&&!row.site.includes('Mine')))
 }
 const money={rare:cost>0,alloy:inputs.includes('FacilityMaterials9'),common:cost===0,basic:inputs.length===1&&inputs[0]==='Cloth'}
 return (!f.production?.length||f.production.some(k=>types[k]))&&(!f.economy?.length||f.economy.some(k=>money[k]))
}
function recipeFilter(f){return !!(f.production?.length||f.economy?.length||f.max!=null||f.inputs?.length)}
function matching(i,f){
 const x=state.items[i]
 if(x.hidden||category&&(category===essentials?!x.essential:x.category!==category)||subgroup&&groupOf(x,category)!==subgroup||!matches(x,query))return false
 const t=trait(x),tech=researched(x),built=x.sites.some(n=>state.active.includes(n))
 if(f.faction?.length&&!f.faction.includes(t.faction)||f.generation?.length&&!f.generation.includes(String(generation(x))))return false
 if(f.transport?.length&&!f.transport.some(k=>t.logistics.includes(k)))return false
 const status={ready:built&&tech===true,missing:!built,locked:tech===false,learned:tech===true,stock:x.stock,buy:x.buy}
 if(f.availability?.length&&!f.availability.some(k=>status[k]))return false
 const sets={favorite:favorites.includes(i),essential:x.essential,trade:x.trade,current:state.stage&&generation(x)<=state.stage,recent:historyStats[i]?.last>Date.now()-604800000,popular:historyStats[i]?.count>=3}
 if(f.picks?.length&&!f.picks.some(k=>sets[k]))return false
 if((f.plants?.length||f.active)&&!x.sites.some(n=>(!f.plants?.length||f.plants.includes(n))&&(!f.active||state.active.includes(n))))return false
 return !recipeFilter(f)||methodsFor(i).some(r=>matchRecipe(x,r,f))
}
function selectedFilters(){return {...filters,plants:[...sites],active:activeOnly}}
function filterIds(f){return state.items.map((_,i)=>i).filter(i=>matching(i,f))}
function factoryPanel(){return '<div id="factoryPanel" hidden></div>'}
function togglePanel(){
 if(draft){closeFilters();return}
 draft=selectedFilters()
 drawFilters()
 $('#factoryPanel').scrollIntoView({block:'start'})
}
function closeFilters(){
 draft=null
 $('#factoryPanel').hidden=true
 $('#factoryButton').setAttribute('aria-expanded','false')
}
function applyFilters(f){
 const {plants=[],active=false,...rest}=f
 sites.clear()
 for(const n of plants)sites.add(n)
 activeOnly=active
 filters=rest
 limit=48
 draft=null
 grid()
}
function applyDraft(){
 const next=draft
 closeFilters()
 applyFilters(next)
 $('.layout').scrollIntoView({block:'start'})
}
function previewFilters(){
 $('#previewCount').textContent=filterIds(draft).length
}
function tick(group,id,on){
 const values=new Set(draft[group]||[])
 on?values.add(id):values.delete(id)
 draft[group]=[...values]
 previewFilters()
}
function checkRow(group,id,label,icon='',disabled=false){
 const value=typeof id==='number'?id:"'"+id+"'"
 return `<label class="${disabled?'inactive':''}"><input type="checkbox" ${draft[group]?.includes(id)?'checked':''} onchange="tick('${group}',${value},this.checked)">${icon}<span>${esc(label)}</span></label>`
}
function factoryOptions(search){
 const q=norm(search.trim()),groups=new Map()
 state.factories.forEach((name,id)=>{
  const group=factoryGroup(name)
  if(!norm([name,group,tr(name),tr(group)].join(' ')).includes(q))return
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(id)
 })
 $('#factoryOptions').innerHTML=[...groups.keys()].sort(alphabet).map(g=>`<section><h3>${esc(g)}</h3>${groups.get(g).sort((a,b)=>alphabet(state.factories[a],state.factories[b])).map(id=>checkRow('plants',id,state.factories[id],plant(id),!state.active.includes(id))).join('')}</section>`).join('')||'<p>Заводы не найдены</p>'
}
function materialOptions(search){
 const codes=new Set(Object.values(book.recipes).flatMap(rows=>rows.flatMap(r=>Object.keys(r.inputs))))
 $('#materialOptions').innerHTML=[...codes].map(c=>resources.get(c)).filter(x=>x&&matches(x,search)).sort((a,b)=>alphabet(a.name,b.name)).map(x=>checkRow('inputs',x.code,x.name,mini(x.icon))).join('')||'<p>Нет совпадений</p>'
}
function drawFilters(){
 const panel=$('#factoryPanel')
 panel.hidden=false
 $('#factoryButton').setAttribute('aria-expanded','true')
 panel.innerHTML=`<div class="filterHead"><h2>Фильтры</h2><button aria-label="Закрыть без применения" onclick="closeFilters()">×</button></div>
 <div class="presets"><button onclick="draft={picks:['essential']};drawFilters()">Снабжение фронта</button><button onclick="draft={economy:['rare']};drawFilters()">Редкие ресурсы</button><button onclick="draft={availability:['ready']};drawFilters()">Можем произвести</button>
 ${presets.map((p,i)=>`<span><button onclick="draft={...presets[${i}].data};drawFilters()" translate="no">${esc(p.name)}</button><button aria-label="Удалить набор" onclick="removePreset(${i})">×</button></span>`).join('')}
 <button onclick="savePreset()">＋ Сохранить набор</button></div>
 <div class="filterGrid">${Object.entries(groupsUI).map(([group,[name,options]])=>`<section><h3>${name}</h3>${Object.entries(options).map(([id,label])=>checkRow(group,id,label)).join('')}
 ${group==='generation'?'<p>Этап войны · '+(stages[state.stage-1]||'не задан')+'</p>':''}
 ${group==='economy'?`<input type="number" step="1" min="0" placeholder="Макс. редкого металла" aria-label="Лимит редкого металла" value="${draft.max??''}" oninput="draft.max=this.value===''?null:Math.max(0,+this.value);previewFilters()"><p>На минимальную партию для одной единицы</p>`:''}</section>`).join('')}
 <section><h3>Состав рецепта</h3><input type="search" placeholder="Найти ресурс…" oninput="materialOptions(this.value)"><div id="materialOptions"></div></section></div>
 <div class="factoryTools"><h3>Предприятия</h3><input type="search" id="factorySearch" placeholder="Завод или улучшение…" oninput="factoryOptions(this.value)"><label><input type="checkbox" ${draft.active?'checked':''} onchange="draft.active=this.checked;previewFilters()">Только действующие</label></div>
 <div id="factoryOptions"></div>
 <p class="filterHint">Внутри раздела достаточно одного совпадения. Разные разделы действуют вместе. Поколения ориентировочные, склад и технологии отмечает управляющий.</p>
 <div class="factoryFoot"><span>Найдено <b id="previewCount"></b></span><button onclick="draft={};drawFilters()">Сбросить</button><button onclick="applyDraft()">Применить</button></div>`
 factoryOptions('');materialOptions('');previewFilters()
}
function savePreset(){
 const name=prompt(tr('Название набора фильтров'))?.trim().slice(0,40)
 if(!name)return
 presets=[...presets.filter(p=>p.name!==name),{name,data:{...draft}}]
 localStorage[storageKey('sets')]=JSON.stringify(presets)
 drawFilters()
}
function removePreset(i){
 presets.splice(i,1)
 localStorage[storageKey('sets')]=JSON.stringify(presets)
 drawFilters()
}
function tags(f){
 const result=[]
 for(const [group,values] of Object.entries(f)){
  if(group==='max'||group==='active'){
   if(group==='max'?values!=null:values)result.push([group,0,group==='max'?'Металл ≤ '+values:'Только действующие'])
  }else for(const id of values){
   const label=group==='plants'?state.factories[id]:group==='inputs'?resources.get(id)?.name:groupsUI[group]?.[1][id]
   result.push([group,id,label||id])
  }
 }
 return result
}
function removeTag(index){
 const f=selectedFilters(),[group,id]=tags(f)[index]
 if(Array.isArray(f[group]))f[group]=f[group].filter(k=>k!==id)
 else delete f[group]
 closeFilters();applyFilters(f)
}
function showSites(){
 const list=tags(selectedFilters())
 $('#factoryButton').textContent='Фильтры'+(list.length?' · '+list.length:'')+' ▾'
 $('#selectedSites').innerHTML=list.map(([,id,label],i)=>`<button onclick="removeTag(${i})">${esc(label)} ×</button>`).join('')
 $('#reset').hidden=!(category||query||list.length)
 if(draft)previewFilters()
}

function stageOptions(value,label){
 return [label,...stages].map((s,i)=>`<option value="${i}" ${i===value?'selected':''}>${s}</option>`).join('')
}
function stagePicker(){
 return `<div class="war"><label>Этап войны<select onchange="changeStage(+this.value)">${stageOptions(state.stage||0,'Не задан')}</select></label><p>Автоматический статус сравнивает поколение с этапом войны. Откройте предмет, чтобы уточнить поколение, изучение, склад и торговлю. Без этапа автоматический статус неизвестен.</p></div>`
}
async function changeStage(stage){
 try{await save('stage',{stage})}catch(err){toast(err.message)}
 render()
}
function warFields(x){
 const t=trait(x)
 return `<label>Поколение<select name="generation">${stageOptions(x.generation||0,'Оценка · '+stages[t.generation-1])}</select></label>
 <label>Технология<select name="research">${[['auto','По этапу войны'],['yes','Изучено'],['no','Не изучено']].map(([id,name])=>`<option value="${id}" ${x.research===id?'selected':''}>${name}</option>`).join('')}</select></label>
 <div class="checks">${[['stock','На складе'],['trade','Для торговли'],['buy','Нужна закупка']].map(([id,name])=>`<label><input type="checkbox" name="${id}" ${x[id]?'checked':''}>${name}</label>`).join('')}</div>`
}
function itemFlags(x){
 const flags=[]
 if(researched(x)===false)flags.push('Не изучено')
 if(x.research==='yes')flags.push('Изучено')
 if(x.stock)flags.push('На складе')
 if(x.trade)flags.push('Торговля')
 if(x.buy)flags.push('Закупка')
 return flags.length?'<div class="flags">'+flags.join(' · ')+'</div>':''
}
