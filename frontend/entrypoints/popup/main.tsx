import React from 'react';
import { createRoot } from 'react-dom/client';
import { ExtensionFlowApp } from '../../features/flow/ExtensionFlowApp';
import './style.css';

// WXT turns this folder's index.html into the browser-action popup. It renders the same
// flow as the side panel, from the same shared state.
const root = document.getElementById('root');

if (root) {
  createRoot(root).render(
    <React.StrictMode>
      <ExtensionFlowApp surface="popup" />
    </React.StrictMode>,
  );
}
