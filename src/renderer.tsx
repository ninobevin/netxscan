import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { Toaster } from '@/components/ui/sonner';
import { startStores } from './ui/store/app-store';
import './index.css';

startStores();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <>
      <App />
      <Toaster />
    </>
  </StrictMode>,
);
