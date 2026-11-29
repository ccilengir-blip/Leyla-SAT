import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startUpdates } from './pwa';
import './styles.css';

startUpdates();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
