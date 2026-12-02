import { createRoot } from 'react-dom/client';
import { Solitaire } from '../_shared/solitaire';

createRoot(document.getElementById('root')!).render(<Solitaire game="freecell"/>);
