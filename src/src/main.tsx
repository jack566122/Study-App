import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PreviewShell } from './components/PreviewShell';
import './styles.css';
import './keyboard.css';
import './workspace.css';
import './themes.css';
import './preview.css';
import '@fontsource/stix-two-math/400.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import './typography.css';
import './jelly.css';
import './liquid-glass.css';
import './cyber-refinement.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode>{new URLSearchParams(location.search).get('preview')==='1'?<App/>:<PreviewShell/>}</React.StrictMode>);

import './modules.css';

import './calculator.css';
import './equations.css';
import './analysis.css';
import './graph-toggle.css';
import './input-corner.css';
import './integral-notation.css';

import './functions-runtime.css';
import './module-home.css';
