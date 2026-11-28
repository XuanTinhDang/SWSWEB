import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ToastProvider } from './components/ui';
import { startTranslation } from './i18n';
import './styles/ui.css';
import './styles/app.css';

// English: every text shown is translated (i18n), Vietnamese: nothing to do.
startTranslation();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>
);
