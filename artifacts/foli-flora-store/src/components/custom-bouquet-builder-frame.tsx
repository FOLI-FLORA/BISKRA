import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetStoreSettingsQueryKey, getListStoreProductsQueryKey, usePlaceOrder } from '@workspace/api-client-react';
import type { CustomBouquetInput, OrderInput } from '@workspace/api-client-react';
import bouquetBuilderSource from '../../../../attached_assets/نسّق_باقتك_(1)_1797861365180.html?raw';

const stemIdByHtmlCode: Record<string, string> = {
  cw: 'chrysanthemum-white',
  cm: 'chrysanthemum-magenta',
  ov: 'carnation-white-violet',
  ow: 'carnation-white',
  of: 'carnation-fuchsia',
  li: 'lisianthus-pink',
  eu: 'eucalyptus',
  bp: 'spray-rose-pale',
  bd: 'spray-rose-dusty',
  br: 'spray-rose-red',
  rw: 'rose-white',
  rr: 'rose-pink',
  rp: 'rose-pale',
  rd: 'rose-red',
};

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
  const srcDoc = useMemo(() => bouquetBuilderSource
    .replace('--ac:#7b1e3a', '--ac:#3a271b')
    .replace('<button id="sur">✨ اقترح لي باقة</button>', '<button id="sur">اقترح لي باقة</button>')
    .replace('<span class="chip" id="chip">0 ساق</span>', '<span class="chip" id="chip" hidden>0 ساق</span>')
    .replace('</body>', `${frameBridge}</body>`), []);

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
          stemId: stemIdByHtmlCode[code],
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
