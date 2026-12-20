import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { ThemeProvider } from './context/ThemeProvider';
import { ToastProvider } from './context/ToastProvider';
import { mountLocalTracker } from '@webpulse/utilities';

mountLocalTracker({
  isDev: import.meta.env.DEV,
  trackingId: import.meta.env.VITE_LOCAL_TRACKING_ID,
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>
);
