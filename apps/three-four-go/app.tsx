import { createRoot } from 'react-dom/client';
import { useShell } from '@cld-os/web-apps-sdk';
import { ThreeFourGo } from './game/three-four-go';
import './style.css';

function App() {
  useShell();
  return <ThreeFourGo />;
}

createRoot(document.getElementById('root')!).render(<App />);
