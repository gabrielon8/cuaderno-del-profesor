import { createRoot } from 'react-dom/client';
import { loadFromDisk } from './model/store';
import { App } from './ui/App';
import { resumeDrive } from './sync/DrivePanel';
import { startMail } from './ui/Correo';
import './styles.css';

loadFromDisk()
  .catch((e) => console.error('No se pudieron cargar los datos guardados', e))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(<App />);
    resumeDrive();
    startMail();
  });

// Pedir almacenamiento persistente para que el navegador no borre los datos.
navigator.storage?.persist?.().catch(() => {});

// Funcionar sin conexión: registra el service worker si el navegador lo permite.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Buscar versión nueva al volver a la app y cada hora.
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    setInterval(check, 60 * 60 * 1000);
  }).catch(() => { /* p. ej. dentro de una vista incrustada */ });
  // Cuando la versión nueva toma el control, avisar para recargar (los datos ya están guardados).
  // Si la app no está a la vista (cambiaste de app o apagaste la pantalla), se recarga sola: así nunca se queda vieja.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.getElementById('update-banner')) return;
    if (document.visibilityState === 'hidden') { location.reload(); return; }
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && location.reload());
    const b = document.createElement('div');
    b.id = 'update-banner';
    b.innerHTML = 'Hay una versión nueva del cuaderno (se pondrá sola al salir de la app). <button>Actualizar ahora</button>';
    b.querySelector('button')!.addEventListener('click', () => location.reload());
    document.body.appendChild(b);
  });
}
