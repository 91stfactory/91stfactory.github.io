function quote(state,book,cart,methods){
 const {mode,value}=state.pricing||{mode:'percent',value:0}
 let base=0,incomplete=false
 for(const [id,n] of Object.entries(cart)){
  const code=state.items[id].code,r=book.recipes[code]?.[methods[id]??0]
  if(!r){incomplete=true;continue}
  base+=Math.ceil(n*(book.liquids[code]||1)/r.batch)*r.rare
 }
 const extra=mode==='flat'?value:Math.ceil(base*Math.round(value*100)/10000)
 return {mode,value,base,extra,total:base+extra,incomplete}
}
if(typeof module!=='undefined')module.exports=quote
