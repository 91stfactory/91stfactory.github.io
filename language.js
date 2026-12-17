const languages=['ru','en','zh','es','fr','de','pt-PT']
function initialLanguage(saved,browser){
 if(languages.includes(saved))return saved
 const primary=browser?.languages?.[0]||browser?.language||'en'
 const base=primary.toLowerCase().split(/[-_]/)[0]
 return languages.find(code=>code.split('-')[0]===base)||'en'
}
let locale=initialLanguage(localStorage.language,globalThis.navigator)
const phrases=Object.keys(translations).sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
const phrasePattern=new RegExp('(?<![а-яёА-ЯЁa-zA-Z])(?:'+phrases.join('|')+')(?![а-яёА-ЯЁa-zA-Z])','gu')
function tr(value){
 if(locale==='ru')return value
 const index=languages.indexOf(locale)-1
 return String(value).replace(phrasePattern,key=>translations[key][index]??translations[key][0]??key)
}
function setupLanguages(){
 const menu=document.querySelector('#language')
 const names=['Русский','English','简体中文','Español','Français','Deutsch','Português (PT)']
 const flags=[
 '<path fill="white" d="M0 0h30v10H0z"/><path fill="#15469c" d="M0 7h30v7H0z"/><path fill="#d52b1e" d="M0 13h30v7H0z"/>',
 '<rect width="30" height="20" fill="#163970"/><path stroke="white" stroke-width="4" d="M0 0l30 20M0 20L30 0"/><path stroke="#ce1738" stroke-width="1.6" d="M0 0l30 20M0 20L30 0"/><path stroke="white" stroke-width="7" d="M15 0v20M0 10h30"/><path stroke="#ce1738" stroke-width="4" d="M15 0v20M0 10h30"/>',
 '<rect width="30" height="20" fill="#de2910"/><g fill="#ffde00"><path d="M5 2l1.8 5.5L2 4h6L3.2 7.5Z"/>'+[[10,2],[12,4],[12,7],[10,9]].map(([x,y])=>`<path transform="translate(${x} ${y}) scale(.32) translate(-5 -5)" d="M5 2l1.8 5.5L2 4h6L3.2 7.5Z"/>`).join('')+'</g>',
 '<rect width="30" height="20" fill="#aa151b"/><path fill="#f1bf00" d="M0 5h30v10H0z"/>',
 '<rect width="30" height="20" fill="#fff"/><path fill="#002395" d="M0 0h10v20H0z"/><path fill="#ed2939" d="M20 0h10v20H20z"/>',
 '<rect width="30" height="20" fill="#ffce00"/><path fill="#dd0000" d="M0 0h30v13.33H0z"/><path d="M0 0h30v6.67H0z"/>',
 '<rect width="30" height="20" fill="#f00"/><path fill="#060" d="M0 0h12v20H0z"/><circle cx="12" cy="10" r="4.6" fill="none" stroke="#ffda00" stroke-width="1.4"/><path fill="white" stroke="#cf142b" d="M9 7h6v4q-3 5-6 0z"/><path stroke="#003399" d="M12 8v4M10.5 10h3"/>'
 ]
 const label=i=>`<svg aria-hidden="true" viewBox="0 0 30 20">${flags[i]}</svg>${names[i]}`
 const originals=new WeakMap()
 function update(node,attr){
  const value=attr?node.getAttribute(attr):node.data
  if(!value)return
  let cache=originals.get(node)
  if(!cache)originals.set(node,cache={})
  const src=cache[attr]?.last===value?cache[attr].src:value
  const last=tr(src)
  cache[attr]={src,last}
  if(last!==value){
   if(attr)node.setAttribute(attr,last)
   else node.data=last
  }
 }
 const attrs=['title','alt','placeholder','aria-label']
 function localize(node){
  if(node.nodeType===3){update(node);return}
  if(node.nodeType!==1||node.matches('script,style,#language,[translate=no]'))return
  for(const attr of attrs)if(node.hasAttribute(attr)&&!(attr==="title"&&node.matches(".exit")))update(node,attr)
  node.childNodes.forEach(localize)
 }
 const observer=new MutationObserver(records=>{
  for(const m of records){
   if(m.target.closest('#language,[translate=no],script,style'))continue
   if(m.type==='attributes')update(m.target,m.attributeName)
   else m.addedNodes.forEach(localize)
  }
 })
 function select(lang){
  observer.disconnect()
  locale=lang
  document.documentElement.lang=lang==='zh'?'zh-Hans':lang
  menu.open=false
  menu.innerHTML='<summary>'+label(languages.indexOf(lang))+' ▾</summary><div>'+languages.map((code,i)=>`<button lang="${code}" aria-pressed="${lang===code}">${label(i)}</button>`).join('')+'</div>'
  menu.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>{
   localStorage.language=languages[i]
   select(languages[i])
   menu.querySelector('summary').focus()
  })
  localize(document.documentElement)
  if(locale!=='ru')observer.observe(document.documentElement,{subtree:true,childList:true,attributeFilter:attrs})
 }
 document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false})
 select(locale)
}
if(typeof MutationObserver!=='undefined')setupLanguages()
