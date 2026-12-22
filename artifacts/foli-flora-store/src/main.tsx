import { createRoot } from 'react-dom/client';
import { setBaseUrl } from '@workspace/api-client-react';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';
import { apiBaseUrl } from '@/lib/api-url';
import { storefrontImageUrl } from '@/lib/storefront-asset';

import './index.css';

setBaseUrl(apiBaseUrl || null);

const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (favicon) favicon.href = storefrontImageUrl('favicon.svg');

document.documentElement.style.setProperty(
  '--wordmark-image',
  `url("${storefrontImageUrl('foli-flora-wordmark.png')}")`,
);

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
