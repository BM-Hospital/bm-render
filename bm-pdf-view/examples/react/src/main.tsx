import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LayerLab } from './LayerLab';
import { SelectionDemo } from './SelectionDemo';
import { Minimal } from './Minimal';

// `?demo=layers` → the layer-document demo; `?demo=selection` → text selection
// without the Stage (standalone PageView); `?demo=minimal` → the README's headless
// viewer; otherwise the full viewer.
const demo = new URLSearchParams(window.location.search).get('demo');

const root =
  demo === 'layers' ? (
    <LayerLab />
  ) : demo === 'selection' ? (
    <SelectionDemo />
  ) : demo === 'minimal' ? (
    <Minimal />
  ) : (
    <App />
  );

createRoot(document.getElementById('root')!).render(root);
