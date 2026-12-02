import { Button } from '@react95/core/Button';
import { useAppState, useShell } from '@cld-os/web-apps-sdk';
import { createRoot } from 'react-dom/client';

function App() {
  const { t } = useShell();
  const [count, setCount, ready] = useAppState('count', 0);
  return <Button disabled={!ready} onClick={() => setCount(value => value + 1)}>
    {t('Нажатий', 'Clicks')} {count}
  </Button>;
}

createRoot(document.getElementById('root')!).render(<App/>);
