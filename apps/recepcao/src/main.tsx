import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/onest';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/telas.css';
import './estilos/landing.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
