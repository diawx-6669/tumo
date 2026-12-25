import '@fontsource-variable/geologica';
import '@fontsource-variable/unbounded';
import './ui/tokens.css';
import './ui/ui.css';
import './app.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
