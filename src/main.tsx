import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { StoreProvider } from './data/store';
import { remoto } from './data/supabase/client';
import { RemoteProvider } from './data/supabase/RemoteProvider';

const Provider = remoto ? RemoteProvider : StoreProvider;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider>
      <App />
    </Provider>
  </StrictMode>,
);
