import { createRoot } from 'react-dom/client';
import { loadFromDisk } from './model/store';
import { App } from './ui/App';
import './styles.css';

loadFromDisk()
  .catch((e) => console.error('No se pudieron cargar los datos guardados', e))
  .finally(() => createRoot(document.getElementById('root')!).render(<App />));

// Pedir almacenamiento persistente para que el navegador no borre los datos.
navigator.storage?.persist?.().catch(() => {});
