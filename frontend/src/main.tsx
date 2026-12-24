import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth';
import { loadBrand } from './brand';
import { applyTheme, initialTheme } from './theme';
import '@fontsource-variable/onest';
import './styles.css';

applyTheme(initialTheme());
const render = () => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
// Carrega a marca antes de desenhar, para não piscar as cores padrão
loadBrand().finally(render);
