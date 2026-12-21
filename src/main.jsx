import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AuthProvider } from './contexts/AuthContext.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

if (typeof window !== 'undefined') {
  const baselineHeight = window.innerHeight;

  const syncViewport = () => {
    const vv = window.visualViewport;
    const currentHeight = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-height', `${currentHeight}px`);
    const kbOpen = baselineHeight - currentHeight > 140;
    document.body.classList.toggle('keyboard-open', kbOpen);
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
  }
  window.addEventListener('resize', syncViewport);
  syncViewport();

  document.addEventListener('focusin', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      setTimeout(() => {
        try {
          e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          // Ignore scroll error
        }
      }, 280);
    }
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
