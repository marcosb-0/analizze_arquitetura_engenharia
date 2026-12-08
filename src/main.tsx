import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { FeedbackProvider } from './components/FeedbackContext';
import { AuthProvider } from './contexts/AuthContext';
import { ligarCapturaGlobal } from './lib/telemetria';
import './index.css';

// Antes de montar: um throw durante a montagem dos provedores também conta.
ligarCapturaGlobal();

// Link público de aceite da proposta (§7.2): sem login e sem os provedores de
// dados do app. O token tem 64 caracteres hexadecimais (2 × uuid).
const PaginaAceite = lazy(() => import('./components/aceite/PaginaAceite'));
const tokenAceite = window.location.pathname.match(/^\/aceite\/([0-9a-f]{64})\/?$/)?.[1];
const PaginaAditivo = lazy(() => import('./components/aceite/PaginaAditivo'));
const tokenAditivo = window.location.pathname.match(/^\/aditivo\/([0-9a-f]{64})\/?$/)?.[1];

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FeedbackProvider>
      {tokenAceite || tokenAditivo ? (
        <Suspense fallback={null}>
          {tokenAceite ? <PaginaAceite token={tokenAceite} /> : <PaginaAditivo token={tokenAditivo!} />}
        </Suspense>
      ) : (
        <AuthProvider>
          <App />
        </AuthProvider>
      )}
    </FeedbackProvider>
  </StrictMode>,
);
