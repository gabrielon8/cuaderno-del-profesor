import { createRoot } from 'react-dom/client';
import { loadFromDisk } from './model/store';
import { App } from './ui/App';
import { resumeDrive } from './sync/DrivePanel';
import './styles.css';

loadFromDisk()
  .catch((e) => console.error('No se pudieron cargar los datos guardados', e))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(<App />);
    resumeDrive();
  });

// Pedir almacenamiento persistente para que el navegador no borre los datos.
navigator.storage?.persist?.().catch(() => {});

// Funcionar sin conexión: registra el service worker si el navegador lo permite.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* p. ej. dentro de una vista incrustada */ });
}
