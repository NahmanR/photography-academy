// Falls back to memory when the browser blocks storage. Shared by both editions.
const localStorage=(()=>{
  try{
    const s=window.localStorage,k='sharedPhotoAcademy:v2:storage-check';
    s.setItem(k,'ok');s.removeItem(k);return s;
  }catch{
    window.__ACADEMY_VOLATILE_STORAGE__=true;
    const memory=Object.create(null);
    Object.defineProperties(memory,{
      getItem:{value:key=>Object.prototype.hasOwnProperty.call(memory,key)?memory[key]:null},
      setItem:{value:(key,value)=>{memory[key]=String(value);}},
      removeItem:{value:key=>{delete memory[key];}}
    });
    return memory;
  }
})();
const crypto={randomUUID:()=>{
  if(window.crypto?.randomUUID)return window.crypto.randomUUID();
  const bytes=new Uint8Array(16);
  if(window.crypto?.getRandomValues)window.crypto.getRandomValues(bytes);
  else for(let i=0;i<16;i++)bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}};
