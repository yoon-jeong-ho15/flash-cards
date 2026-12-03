import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DialogHost } from './components/common/DialogHost';
import { BrowserRouter } from 'react-router';
import './index.css';
import './lib/theme';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <DialogHost />
    </BrowserRouter>
  </React.StrictMode>
);
