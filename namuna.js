/* Uchta namuna uchun umumiy qism: haqiqiy mahsulotlarni o'qiydi (faqat o'qish) */
const Q=new URLSearchParams(location.search),RU=Q.get("lang")==="ru",ITEM=Q.get("p")==="item",T=(u,r)=>RU?r:u;
const KEY="sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg",get=x=>fetch("/api/sb/rest/v1/"+x,{headers:{apikey:KEY,Authorization:"Bearer "+KEY}}).then(r=>r.json());
const th=(u,s)=>/alicdn\.com/.test(u)&&!/_\d+x\d+[^/]*$/.test(u)&&/\.(jpe?g|png)$/i.test(u)?`${u}_${s}x${s}q90.jpg_.webp`:u;
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmt=n=>String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g," ");
const SUM=T("so'm","сум");
const ic=(d,w)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w||1.7}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I={
 cam:w=>ic('<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1l1.2-1.8c.3-.4.7-.7 1.2-.7h4.2c.5 0 .9.3 1.2.7L16.5 6h1A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.4" r="3.6"/>',w),
 cart:w=>ic('<path d="M6 8h12l1 11.2a1.6 1.6 0 0 1-1.6 1.8H6.6A1.6 1.6 0 0 1 5 19.200z"/><path d="M9 10.500V7a3 3 0 0 1 6 0v3.500"/>',w),
 find:w=>ic('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',w),
 home:w=>ic('<path d="m4 11 8-7 8 7v8a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19z"/><path d="M10 20.500v-5.500h4v5.500"/>',w),
 grid:w=>ic('<rect x="4" y="4" width="6.500" height="6.500" rx="1.800"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.800"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.800"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.800"/>',w),
 box:w=>ic('<path d="m12 3.500 8 4.200v8.600l-8 4.200-8-4.200V7.700z"/><path d="m4.300 7.900 7.700 4 7.700-4M12 12v8.300"/>',w),
 help:w=>ic('<path d="M20 11.500a8 8 0 0 1-11.700 7.100L4 20l1.300-4.100A8 8 0 1 1 20 11.500z"/>',w),
 plus:w=>ic('<path d="M12 5v14M5 12h14"/>',w),back:w=>ic('<path d="m14.500 5-7 7 7 7"/>',w),down:w=>ic('<path d="m5 9.500 7 7 7-7"/>',w),right:w=>ic('<path d="M5 12h14m-6-6 6 6-6 6"/>',w),check:w=>ic('<path d="m5 12.500 4.500 4.500L19 7.500"/>',w),user:w=>ic('<circle cx="12" cy="8.200" r="3.700"/><path d="M4.800 20c.8-3.600 3.600-5.600 7.200-5.600s6.400 2 7.200 5.600"/>',w),truck:w=>ic('<path d="M3 6.500h11v10H3zM14 10h4l3 3.300v3.200h-7z"/><circle cx="7.500" cy="17.500" r="1.800"/><circle cx="17" cy="17.500" r="1.800"/>',w)};
const LOGO=c=>`<svg viewBox="0 0 24 24" fill="none"><path d="M5.500 8.500h13l1 10.300a1.700 1.700 0 0 1-1.700 1.900H6.200a1.700 1.700 0 0 1-1.700-1.900z" fill="#fff"/><path d="M8.700 10.200V7.300a3.300 3.300 0 0 1 6.600 0v2.900" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/><text x="12" y="18.300" text-anchor="middle" font-size="8.500" font-weight="800" font-family="Arial" fill="${c||"#7B4FFF"}">S</text></svg>`;
const CATS=[["all",T("Hammasi","Всё")],["tech",T("Texnika","Техника")],["fashion",T("Kiyim","Одежда")],["shoes",T("Oyoq kiyim","Обувь")],["home",T("Uy-ro'zg'or","Для дома")]];
async function start(draw,itemId){document.documentElement.lang=RU?"ru":"uz";
 const [P,S,V]=await Promise.all([get("products?select=*&order=id&or=(hidden.is.null,hidden.is.false)"),get("settings?id=eq.1&select=*"),ITEM?get("product_variants?product_id=eq."+itemId+"&order=id"):[]]);
 const cargo=(S[0]&&S[0].cargo_avto)||83000,M={};
 for(const p of P)M[p.id]={id:p.id,cat:p.cat,name:esc((RU&&p.name_ru)||p.name_uz),price:p.china+Math.round(p.weight*cargo/1000)*1000,sold:p.china_sold||0,days:p.days,w:p.weight,img:p.image_url,imgs:(p.image_urls&&p.image_urls.length?p.image_urls:[p.image_url])};
 const at=(a,i)=>M[a]?th(M[a].imgs[i||0]||M[a].img,800):"";
 document.body.innerHTML=draw(M,at,Array.isArray(V)?V:[],(a,i)=>M[a].imgs[i||0]);
 if(!RU){const w=document.createTreeWalker(document.body,4);while(w.nextNode())w.currentNode.data=w.currentNode.data.replace(/([oOgG])'/g,"$1\u2018").replace(/'/g,"\u2019")}
 await Promise.all([...document.images].map(m=>m.complete?0:new Promise(r=>{m.onload=m.onerror=r})));if(Q.get("y"))scrollTo(0,+Q.get("y"));document.body.dataset.ready=1}
