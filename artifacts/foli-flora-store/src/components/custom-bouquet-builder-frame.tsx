import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetStoreSettingsQueryKey, getListCustomBouquetStemsQueryKey, getListStoreProductsQueryKey,
  useListCustomBouquetStems, usePlaceOrder,
} from '@workspace/api-client-react';
import type { CustomBouquetInput, OrderInput } from '@workspace/api-client-react';
import bouquetBuilderSource from '../../../../attached_assets/نسّق_باقتك_(1)_1797861365180.html?raw';

const frameBridge = `<script>
(() => {
  const button = document.querySelector('#submit');
  const submitLabel = button.textContent;
  const toast = (message) => {
    const node = document.querySelector('#toast');
    node.textContent = message;
    node.classList.add('show');
    window.setTimeout(() => node.classList.remove('show'), 3200);
  };
  button.onclick = () => {
    const name = document.querySelector('#nm').value.trim();
    const phone = document.querySelector('#ph').value.trim();
    const delivery = document.querySelector('#dl').value === 'توصيل';
    const address = document.querySelector('#ad').value.trim();
    if (!name || !phone || (delivery && !address)) {
      toast('أكمل الاسم والهاتف والعنوان للتوصيل.');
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
    button.textContent = 'جارٍ إرسال الطلب…';
    window.parent.postMessage({ source: 'foli-flora-bouquet', type: 'submit-order', order }, '*');
    toast('جارٍ تسجيل الطلب…');
  };
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.source !== 'foli-flora-store' || event.data?.type !== 'order-result') return;
    button.disabled = false;
    button.textContent = submitLabel;
    if (!event.data.ok) {
      toast(event.data.message || 'تعذر تسجيل الطلب. حاول مجددًا.');
      return;
    }
    document.querySelector('#sheet').hidden = true;
    toast('تم إرسال طلبك للمشغل، رقم الطلب ' + event.data.orderNumber + '.');
  });
})();
</script>`;

const catalogBridge = `
const legacyStemIds={cw:'chrysanthemum-white',cm:'chrysanthemum-magenta',ov:'carnation-white-violet',ow:'carnation-white',of:'carnation-fuchsia',li:'lisianthus-pink',eu:'eucalyptus',bp:'spray-rose-pale',bd:'spray-rose-dusty',br:'spray-rose-red',rw:'rose-white',rr:'rose-pink',rp:'rose-pale',rd:'rose-red'};
const legacyPhotoCodes={'chrysanthemum-white':'cw','chrysanthemum-magenta':'cm','carnation-white-violet':'ov','carnation-white':'ow','carnation-fuchsia':'of','lisianthus-pink':'li',eucalyptus:'eu','spray-rose-pale':'bp','spray-rose-dusty':'bd','spray-rose-red':'br','rose-white':'rw','rose-pink':'rr','rose-pale':'rp','rose-red':'rd'};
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
window.addEventListener('message',event=>{
 if(event.source!==window.parent||event.data?.source!=='foli-flora-store'||event.data?.type!=='flower-catalog'||!Array.isArray(event.data.stems))return;
 const category={rose:'ros',carnation:'oei',chrysanthemum:'chr',other:'oth'};
 const prior=S.order.map(id=>legacyStemIds[id]||id);
 F=event.data.stems.filter(stem=>stem&&typeof stem.id==='string'&&typeof stem.name==='string'&&typeof stem.variety==='string'&&/^#[0-9a-f]{6}$/i.test(stem.color)&&Number.isInteger(stem.unitPriceDzd)&&Number.isInteger(stem.availableStock)).map(stem=>[stem.id,stem.name,stem.variety,stem.unitPriceDzd,stem.color,category[stem.category]||'oth',Math.max(0,stem.availableStock),legacyPhotoCodes[stem.id]||'']);
 const remaining={};S.order=[];
 prior.forEach(id=>{const stem=F.find(item=>item[0]===id);if(stem&&(remaining[id]||0)<stem[6]&&S.order.length<sz().max){S.order.push(id);remaining[id]=(remaining[id]||0)+1}});
 const preferred=['rose-red','rose-white','chrysanthemum-white','lisianthus-pink','rose-pale','carnation-fuchsia','eucalyptus'];
 MIX=preferred.filter(id=>F.some(stem=>stem[0]===id));
 if(!MIX.length)MIX=F.map(stem=>stem[0]);
 renderFlowerList();paint();save();
});
`;

const bouquetFlowerPhotoFiles: Record<string, string[]> = {
  rd: ['rose-red-01.webp', 'rose-red-02.webp', 'rose-red-03.webp', 'rose-red-04.webp', 'rose-red-05.webp'],
  rw: ['rose-white-01.webp', 'rose-white-02.webp', 'rose-white-03.webp', 'rose-white-04.webp', 'rose-white-05.webp'],
  br: ['spray-rose-red-01.webp', 'spray-rose-red-02.webp', 'spray-rose-red-03.webp'],
  rr: ['rose-pink-01.webp', 'rose-pink-02.webp', 'rose-pink-03.webp'],
  rp: ['rose-pale-01.webp', 'rose-pale-02.webp'],
  bp: ['spray-rose-pale-01.webp', 'spray-rose-pale-02.webp'],
  bd: ['spray-rose-dusty-01.webp', 'spray-rose-dusty-02.webp'],
  cw: ['chrysanthemum-white-01.webp', 'chrysanthemum-white-02.webp'],
  cm: ['chrysanthemum-magenta-01.webp', 'chrysanthemum-magenta-02.webp'],
  ov: ['carnation-white-violet-01.webp', 'carnation-white-violet-02.webp'],
  ow: ['carnation-white-01.webp', 'carnation-white-02.webp'],
  of: ['carnation-fuchsia-01.webp', 'carnation-fuchsia-02.webp'],
  li: ['lisianthus-pink-01.webp', 'lisianthus-pink-02.webp'],
  eu: ['eucalyptus-01.webp'],
};
const bouquetFlowerPhotoBase = 'https://res.cloudinary.com/xwkdk7kd/image/upload/w_300,c_scale,q_auto,f_webp/foli-flora/bouquet-builder/flowers';

function prepareCatalogBuilder(source: string): string {
  const bouquetPhotoSources = Object.fromEntries(
    Object.entries(bouquetFlowerPhotoFiles).map(([code, files]) => [
      code,
      files.map((file) => `${bouquetFlowerPhotoBase}/${file}`),
    ]),
  );
  const prepared = source
    .replace('const F=[', 'let F=[')
    .replace("const MIX=['rd','rw','cw','li','rp','of','eu'];", "let MIX=['rose-red','rose-white','chrysanthemum-white','lisianthus-pink','rose-pale','carnation-fuchsia','eucalyptus'];")
    .replace("if(f[0]=='eu')", "if(f[0]=='eucalyptus'||f[7]=='eu')")
    .replace("if(f[0]=='li')", "if(f[0]=='lisianthus-pink'||f[7]=='li')")
    .replace('PH[id]?', 'PH[f[7]||id]?')
    .replace('PH[id][i%PH[id].length]', 'PH[f[7]||id][i%PH[f[7]||id].length]')
    .replace("r.querySelector('[data-d=\"1\"]').disabled=n>=m.max;", "r.querySelector('[data-d=\"1\"]').disabled=n>=m.max||q>=f[6];")
    .replace('S.order=saved.order.filter(id=>F.some(f=>f[0]==id)).slice(0,sz().max);', 'S.order=saved.order.map(id=>legacyStemIds[id]||id).filter(id=>F.some(f=>f[0]==id)).slice(0,sz().max);')
    .replace(
      'setRng();paint();\n</script>',
      `${catalogBridge}\nObject.assign(PH,${JSON.stringify(bouquetPhotoSources)});\nsetRng();paint();\n</script>`,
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
    wrappingColor: 'black' | 'white' | 'red' | 'pink';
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
  const srcDoc = useMemo(() => prepareCatalogBuilder(bouquetBuilderSource
    .replace('--ac:#7b1e3a', '--ac:#3a271b')
    .replace('<button id="sur">✨ اقترح لي باقة</button>', '<button id="sur">اقترح لي باقة</button>')
    .replace('<span class="chip" id="chip">0 ساق</span>', '<span class="chip" id="chip" hidden>0 ساق</span>')
    .replace('</body>', `${frameBridge}</body>`)), []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !stemsQuery.data) return;
    const sendCatalog = () => frame.contentWindow?.postMessage({
      source: 'foli-flora-store',
      type: 'flower-catalog',
      stems: stemsQuery.data,
    }, '*');
    frame.addEventListener('load', sendCatalog);
    sendCatalog();
    return () => frame.removeEventListener('load', sendCatalog);
  }, [stemsQuery.data]);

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
          frameRef.current?.contentWindow?.postMessage({
            source: 'foli-flora-store',
            type: 'order-result',
            ok: false,
            message: unavailable
              ? 'بعض السيقان المطلوبة غير متوفرة الآن. عدّل الباقة وحاول مجددًا.'
              : 'تعذر تسجيل الطلب. تحقق من الاتصال وحاول مجددًا.',
          }, '*');
        },
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [client, placeOrder]);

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
