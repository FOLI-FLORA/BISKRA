import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetStoreSettingsQueryKey, getListCustomBouquetStemsQueryKey, getListStoreProductsQueryKey,
  useGetStoreSettings, useListCustomBouquetStems, usePlaceOrder,
} from '@workspace/api-client-react';
import type { CustomBouquetInput, OrderInput } from '@workspace/api-client-react';
import bouquetBuilderSource from '../../../../attached_assets/نسّق_باقتك_(1)_1797861365180.html?raw';

const frameBridge = `<script>
(() => {
  const button = document.querySelector('#submit');
  const copy = () => bouquetBuilderConfig?.copy;
  const submitLabel = () => copy()?.sendOrderLabel || 'إرسال الطلب';
  const toast = (message) => {
    const node = document.querySelector('#toast');
    node.textContent = message;
    node.classList.add('show');
    window.setTimeout(() => node.classList.remove('show'), 3200);
  };
  button.onclick = () => {
    const name = document.querySelector('#nm').value.trim();
    const phone = document.querySelector('#ph').value.trim();
    const delivery = document.querySelector('#dl').value === 'delivery';
    const address = document.querySelector('#ad').value.trim();
    if (!name || !phone || (delivery && !address)) {
      toast(copy()?.invalidFormMessage || 'أكمل الاسم والهاتف والعنوان للتوصيل.');
      return;
    }
    const selected = {};
    if (S.mode === 'pick') {
      for (const id of S.order) selected[id] = (selected[id] || 0) + 1;
    }
    const date = document.querySelector('#dt').value;
    const size = S.size === 's' ? 'small' : S.size === 'l' ? 'large' : 'medium';
    const order = {
      customerName: name,
      customerPhone: phone,
      fulfillment: delivery ? 'delivery' : 'pickup',
      deliveryAddress: delivery ? address : 'Pickup at atelier',
      ...(date ? { scheduledDate: date } : {}),
      bouquet: {
        mode: S.mode === 'mix' ? 'florist' : 'pick',
        size,
        wrappingColor: S.w,
        stemCount: S.mode === 'mix' ? Number(S.cnt) : S.order.length,
        stems: Object.entries(selected).map(([code, quantity]) => ({ code, quantity })),
        floristNote: document.querySelector('#note').value.trim()
      }
    };
    button.disabled = true;
    button.textContent = copy()?.submittingMessage || 'جارٍ تسجيل الطلب…';
    window.parent.postMessage({ source: 'foli-flora-bouquet', type: 'submit-order', order }, '*');
    toast(copy()?.submittingMessage || 'جارٍ تسجيل الطلب…');
  };
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.source !== 'foli-flora-store' || event.data?.type !== 'order-result') return;
    button.disabled = false;
    button.textContent = submitLabel();
    if (!event.data.ok) {
      toast(event.data.message || copy()?.genericErrorMessage || 'تعذر تسجيل الطلب. حاول مجددًا.');
      return;
    }
    document.querySelector('#sheet').hidden = true;
    toast((copy()?.orderSuccessMessage || 'تم إرسال طلبك للمشغل، رقم الطلب {orderNumber}.').replace('{orderNumber}', event.data.orderNumber));
  });
})();
</script>`;

const catalogBridge = `
const legacyStemIds={cw:'chrysanthemum-white',cm:'chrysanthemum-magenta',ov:'carnation-white-violet',ow:'carnation-white',of:'carnation-fuchsia',li:'lisianthus-pink',eu:'eucalyptus',bp:'spray-rose-pale',bd:'spray-rose-dusty',br:'spray-rose-red',rw:'rose-white',rr:'rose-pink',rp:'rose-pale',rd:'rose-red'};
const legacyPhotoCodes={'chrysanthemum-white':'cw','chrysanthemum-magenta':'cm','carnation-white-violet':'ov','carnation-white':'ow','carnation-fuchsia':'of','lisianthus-pink':'li',eucalyptus:'eu','spray-rose-pale':'bp','spray-rose-dusty':'bd','spray-rose-red':'br','rose-white':'rw','rose-pink':'rr','rose-pale':'rp','rose-red':'rd'};
let bouquetBuilderConfig=null;
let B=null;
function renderFlowerList(){
 const list=$('#list');list.textContent='';
 F.forEach(f=>{
  const row=document.createElement('div');row.className='row';row.dataset.id=f[0];row.dataset.g=f[5];
  const dot=document.createElement('span');dot.className='dot';dot.style.backgroundColor=f[4];
  const details=document.createElement('div');details.className='nm';
  const title=document.createElement('b');title.textContent=f[1]+' · '+f[2];
  const stock=document.createElement('span');stock.textContent=fmt(f[3])+' / ساق · '+f[6]+' متاح';
  details.append(title,stock);
  const step=document.createElement('div');step.className='step';
  const add=document.createElement('button');add.dataset.d='1';add.setAttribute('aria-label','زيادة');add.textContent='+';
  const count=document.createElement('output');count.textContent='0';
  const remove=document.createElement('button');remove.dataset.d='-1';remove.setAttribute('aria-label','إنقاص');remove.textContent='−';
  step.append(add,count,remove);row.append(dot,details,step);list.append(row);
 });
}
function applyBuilderCopy(copy){
 if(!copy)return;
 const headings=$('#sc').querySelectorAll('h2');
 $('#stage-title').textContent=copy.title;
 headings[0].textContent=copy.wrappingHeading;
 headings[1].textContent=copy.sizeHeading;
 headings[2].textContent=copy.modeHeading;
 const stemCount=$('#cnt'),stemHeading=stemCount.parentElement;
 stemHeading.firstChild.textContent=copy.stemsHeading+' ';
 const optional=headings[4].querySelector('small');
 headings[4].textContent=copy.notesHeading;
 if(optional){optional.textContent=copy.optionalLabel;headings[4].append(optional)}
 $('#mode [data-m="pick"]').textContent=copy.pickModeLabel;
 $('#mode [data-m="mix"]').textContent=copy.floristModeLabel;
 $('#sur').textContent=copy.suggestButton;
 $('#rst').textContent=copy.resetButton;
 $('#mix p').textContent=copy.floristInstructions;
 $('#note').placeholder=copy.notePlaceholder;
 $('#note').nextElementSibling.textContent=copy.deliveryHint;
 $('#add').textContent=copy.checkoutButton;
 $('#sheet h2').textContent=copy.checkoutTitle;
 $('#sheet').setAttribute('aria-label',copy.checkoutTitle);
 $('#nm').placeholder=copy.namePlaceholder;
 $('#nm').setAttribute('aria-label',copy.namePlaceholder);
 $('#ph').placeholder=copy.phonePlaceholder;
 $('#ph').setAttribute('aria-label',copy.phonePlaceholder);
 $('#dl').setAttribute('aria-label',copy.pickupLabel+' / '+copy.deliveryLabel);
 $('#dl option[value="pickup"]').textContent=copy.pickupLabel;
 $('#dl option[value="delivery"]').textContent=copy.deliveryLabel;
 $('#ad').placeholder=copy.addressPlaceholder;
 $('#ad').setAttribute('aria-label',copy.addressPlaceholder);
 $('#dt').setAttribute('aria-label',copy.dateLabel);
 $('#submit').textContent=copy.sendOrderLabel;
 $('#cl').textContent=copy.backLabel;
 const categoryLabels=[copy.flowersAllLabel,copy.rosesLabel,copy.carnationsLabel,copy.chrysanthemumsLabel,copy.otherFlowersLabel];
 CH.forEach((category,index)=>{if(categoryLabels[index])category[1]=categoryLabels[index]});
 const chips=$('#chips');chips.textContent='';
 CH.forEach(category=>{const button=document.createElement('button');button.className='ch';button.dataset.f=category[0];button.setAttribute('aria-pressed',String(category[0]===S.f));button.textContent=category[1];chips.append(button)});
}
function applyBuilderSettings(settings){
 bouquetBuilderConfig=settings;
 B=settings;
 SPRIG=settings.foliageImageUrl||'';
 const sizeMap={s:settings.sizes.small,m:settings.sizes.medium,l:settings.sizes.large};
 Object.entries(sizeMap).forEach(([key,value])=>Object.assign(SZ[key],{n:value.label,min:value.min,max:value.max,w:value.wrappingFeeDzd}));
 if(!saved){S.size=({small:'s',medium:'m',large:'l'})[settings.defaultSize]||'m';S.mode=settings.defaultMode==='florist'?'mix':'pick'}
 WC.length=0;
 document.querySelectorAll('.bq .w').forEach(image=>image.remove());
 settings.wrappingOptions.filter(option=>option.isActive).forEach(option=>{
  WC.push([option.id,option.label,option.color]);
  if(option.imageUrl){const image=new Image();image.className='w';image.dataset.w=option.id;image.alt='';image.src=option.imageUrl;$('#bq').insertBefore(image,$('#fl'))}
 });
 Object.keys(PH).forEach(key=>delete PH[key]);
 Object.entries(settings.flowerImages).forEach(([stemId,images])=>{
  const code=legacyPhotoCodes[stemId]||stemId;
  if(images.length)PH[code]=images;
 });
 MIX=settings.floristMixStemIds.slice();
 if(!WC.some(option=>option[0]===S.w))S.w=WC[0]?.[0]||'black';
 const cols=$('#cols');cols.textContent='';
 WC.forEach(option=>{const button=document.createElement('button');button.className='col';button.dataset.w=option[0];button.setAttribute('aria-pressed',String(option[0]===S.w));const swatch=document.createElement('i');swatch.style.backgroundColor=option[2];button.append(swatch,document.createTextNode(option[1]));cols.append(button)});
 const sizes=$('#sizes');sizes.textContent='';
 Object.entries(SZ).forEach(([key,size])=>{const button=document.createElement('button');button.className='size';button.dataset.s=key;button.setAttribute('aria-pressed',String(key===S.size));const label=document.createElement('b');label.textContent=size.n;const range=document.createElement('span');range.textContent=size.min+'–'+size.max+' ساقًا';const fee=document.createElement('span');fee.textContent='تغليف '+fmt(size.w);button.append(label,range,fee);sizes.append(button)});
 setRng();
 applyBuilderCopy(settings.copy);
}
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.data?.source!=='foli-flora-store'||event.data?.type!=='flower-catalog'||!Array.isArray(event.data.stems)||!event.data.bouquetBuilder)return;
 const settings=event.data.bouquetBuilder;
 const category={rose:'ros',carnation:'oei',chrysanthemum:'chr',other:'oth'};
 const prior=S.order.map(id=>legacyStemIds[id]||id);
 applyBuilderSettings(settings);
  event.data.stems.forEach(stem=>{
   const images=Array.isArray(stem.imageUrls)?stem.imageUrls:(stem.imageUrl?[stem.imageUrl]:[]);
   const code=legacyPhotoCodes[stem.id]||stem.id;
   if(images.length)PH[code]=[...new Set([...(PH[code]||[]),...images])];
  });
 const enabled=new Set(settings.enabledStemIds);
 F=event.data.stems.filter(stem=>stem&&enabled.has(stem.id)&&typeof stem.id==='string'&&typeof stem.name==='string'&&typeof stem.variety==='string'&&/^#[0-9a-f]{6}$/i.test(stem.color)&&Number.isInteger(stem.unitPriceDzd)&&Number.isInteger(stem.availableStock)).map(stem=>[stem.id,stem.name,stem.variety,stem.unitPriceDzd,stem.color,category[stem.category]||'oth',Math.max(0,stem.availableStock),legacyPhotoCodes[stem.id]||'']);
 const remaining={};S.order=[];
 prior.forEach(id=>{const stem=F.find(item=>item[0]===id);if(stem&&(remaining[id]||0)<stem[6]&&S.order.length<sz().max){S.order.push(id);remaining[id]=(remaining[id]||0)+1}});
 MIX=settings.floristMixStemIds.filter(id=>F.some(stem=>stem[0]===id));
 if(!MIX.length)MIX=F.map(stem=>stem[0]);
 if(S.mode==='mix'&&MIX.length===0)S.mode='pick';
 document.querySelectorAll('#mode button').forEach(button=>button.setAttribute('aria-pressed',String((button.dataset.m==='mix')===(S.mode==='mix'))));
 $('#mode').classList.toggle('mx',S.mode==='mix');$('#pick').hidden=S.mode!=='pick';$('#mix').hidden=S.mode!=='mix';
 renderFlowerList();paint();save();
});
`;

function prepareCatalogBuilder(source: string): string {
  const prepared = source
    .replace('const F=[', 'let F=[')
    .replace("const MIX=['rd','rw','cw','li','rp','of','eu'];", "let MIX=['rose-red','rose-white','chrysanthemum-white','lisianthus-pink','rose-pale','carnation-fuchsia','eucalyptus'];")
    .replace(/const PH=\{[\s\S]*?\};/, 'const PH={};')
    .replace(/const SPRIG='data:image\/webp;base64,[^']+';/, "let SPRIG='';")
    .replace(/<img class="w(?: on)?" data-w="[^"]+" alt="" src="data:image\/webp;base64,[^"]+">/g, '')
    .replace('<h1>نسّق باقتك</h1>', '<h1 id="stage-title">نسّق باقتك</h1>')
    .replace('<option>استلام من المحل</option><option>توصيل</option>', '<option value="pickup">استلام من المحل</option><option value="delivery">توصيل</option>')
    .replace("$('#ad').hidden=$('#dl').value!='توصيل'", "$('#ad').hidden=$('#dl').value!='delivery'")
    .replace("if(f[0]=='eu')", "if(f[0]=='eucalyptus'||f[7]=='eu')")
    .replace("if(f[0]=='li')", "if(f[0]=='lisianthus-pink'||f[7]=='li')")
    .replace('S.cnt*450', 'S.cnt*(B?.floristMixUnitPriceDzd||450)')
    .replace('PH[id]?', 'PH[f[7]||id]?')
    .replace('PH[id][i%PH[id].length]', 'PH[f[7]||id][i%PH[f[7]||id].length]')
    .replace("document.querySelectorAll('.col').forEach(b=>b.setAttribute('aria-pressed',b.dataset.w==S.w));", "document.querySelectorAll('.col').forEach(b=>b.setAttribute('aria-pressed',b.dataset.w==S.w));$('#bq').style.backgroundColor=WC.find(option=>option[0]===S.w)?.[2]||'transparent';")
    .replace("r.querySelector('[data-d=\"1\"]').disabled=n>=m.max;", "r.querySelector('[data-d=\"1\"]').disabled=n>=m.max||q>=f[6];")
    .replace("SP.slice(0,ids.length?Math.min(SP.length,ids.length+1):0).forEach(([x,y,m])=>{const e=new Image();e.src=SPRIG;", "SP.slice(0,ids.length?Math.min(SP.length,ids.length+1):0).forEach(([x,y,m])=>{if(!SPRIG)return;const e=new Image();e.src=SPRIG;")
    .replace('S.order=saved.order.filter(id=>F.some(f=>f[0]==id)).slice(0,sz().max);', 'S.order=saved.order.map(id=>legacyStemIds[id]||id).filter(id=>F.some(f=>f[0]==id)).slice(0,sz().max);')
    .replace("$('#hint').textContent=need>0?`اختر ${need} ${need>2?'سيقان':'ساقًا'} إضافية على الأقل.`:n>=m.max?'وصلت إلى الحد الأقصى لهذا الحجم.':'باقتك جاهزة، ويمكنك إضافة المزيد.';", "$('#hint').textContent=need>0?(B?.copy.hintAddMore||'اختر {count} سيقان إضافية.').replace('{count}',need):n>=m.max?(B?.copy.hintMaxReached||'وصلت إلى الحد الأقصى لهذا الحجم.'):(B?.copy.hintReady||'باقتك جاهزة.');")
    .replace(
      'setRng();paint();\n</script>',
      `${catalogBridge}\nsetRng();paint();\n</script>`,
    );
  if (!prepared.includes('flower-catalog') || !prepared.includes('let F=[') || !prepared.includes('q>=f[6]')) {
    throw new Error('The bouquet builder catalog bridge could not be prepared.');
  }
  return prepared;
}

type BouquetFrameOrder = {
  customerName: string;
  customerPhone: string;
  fulfillment: 'delivery' | 'pickup';
  deliveryAddress: string;
  scheduledDate?: string;
  bouquet: {
    mode: 'pick' | 'florist';
    size: 'small' | 'medium' | 'large';
    wrappingColor: string;
    stemCount: number;
    stems: Array<{ code: string; quantity: number }>;
    floristNote: string;
  };
};

export function CustomBouquetBuilderFrame() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const pendingRef = useRef(false);
  const client = useQueryClient();
  const placeOrder = usePlaceOrder();
  const stemsQuery = useListCustomBouquetStems();
  const settingsQuery = useGetStoreSettings();
  const srcDoc = useMemo(() => prepareCatalogBuilder(bouquetBuilderSource
    .replace('--ac:#7b1e3a', '--ac:#3a271b')
    .replace('<button id="sur">✨ اقترح لي باقة</button>', '<button id="sur">اقترح لي باقة</button>')
    .replace('<span class="chip" id="chip">0 ساق</span>', '<span class="chip" id="chip" hidden>0 ساق</span>')
    .replace('</body>', `${frameBridge}</body>`)), []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !stemsQuery.data || !settingsQuery.data?.bouquetBuilder) return;
    const sendCatalog = () => frame.contentWindow?.postMessage({
      source: 'foli-flora-store',
      type: 'flower-catalog',
      stems: stemsQuery.data,
      bouquetBuilder: settingsQuery.data.bouquetBuilder,
    }, '*');
    frame.addEventListener('load', sendCatalog);
    sendCatalog();
    return () => frame.removeEventListener('load', sendCatalog);
  }, [stemsQuery.data, settingsQuery.data?.bouquetBuilder]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.source !== 'foli-flora-bouquet' || event.data?.type !== 'submit-order') return;
      if (pendingRef.current) return;

      const data = event.data.order as BouquetFrameOrder;
      const mode: CustomBouquetInput['mode'] = data.bouquet.mode;
      const customBouquet: CustomBouquetInput = {
        mode,
        size: data.bouquet.size,
        wrappingColor: data.bouquet.wrappingColor,
        stemCount: data.bouquet.stemCount,
        stems: data.bouquet.stems.map(({ code, quantity }) => ({
          stemId: code,
          quantity,
        })),
        ...(data.bouquet.floristNote ? { floristNote: data.bouquet.floristNote } : {}),
      };
      const order: OrderInput = {
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        fulfillment: data.fulfillment,
        deliveryAddress: data.deliveryAddress,
        ...(data.scheduledDate ? { scheduledDate: data.scheduledDate } : {}),
        items: [],
        customBouquets: [customBouquet],
      };
      pendingRef.current = true;

      placeOrder.mutate({ data: order }, {
        onSuccess: (result) => {
          pendingRef.current = false;
          void Promise.all([
            client.invalidateQueries({ queryKey: getListStoreProductsQueryKey() }),
            client.invalidateQueries({ queryKey: getListCustomBouquetStemsQueryKey() }),
            client.invalidateQueries({ queryKey: getGetStoreSettingsQueryKey() }),
          ]);
          frameRef.current?.contentWindow?.postMessage({
            source: 'foli-flora-store',
            type: 'order-result',
            ok: true,
            orderNumber: result.orderNumber,
          }, '*');
        },
        onError: (error) => {
          pendingRef.current = false;
          const unavailable = /stem|stock|available/i.test(error.message);
          const copy = settingsQuery.data?.bouquetBuilder.copy;
          frameRef.current?.contentWindow?.postMessage({
            source: 'foli-flora-store',
            type: 'order-result',
            ok: false,
            message: unavailable
              ? copy?.unavailableMessage || 'بعض السيقان المطلوبة غير متوفرة الآن. عدّل الباقة وحاول مجددًا.'
              : copy?.genericErrorMessage || 'تعذر تسجيل الطلب. تحقق من الاتصال وحاول مجددًا.',
          }, '*');
        },
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [client, placeOrder, settingsQuery.data?.bouquetBuilder.copy]);

  return <section id="custom-bouquet" aria-label="نسّق باقتك" className="w-full scroll-mt-4">
    <iframe
      ref={frameRef}
      title="نسّق باقتك"
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      className="block h-[100dvh] min-h-[680px] w-full border-0 md:min-h-0"
      loading="lazy"
    />
  </section>;
}
