import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import App from './App.tsx';
import { captureAuthRedirect } from './lib/authRedirect';
import { applyLegacyRedirect } from './lib/router';
import './index.css';

// Auth tokens arrive as /#access_token=... and must be stored before routing.
captureAuthRedirect();
applyLegacyRedirect();

createRoot(document.getElementById('root')!).render(<App />);
