import { createRoot } from 'react-dom/client';
import { Frame } from '@react95/core/Frame';
import { useShell } from '@cld-os/web-apps-sdk';

function ShortcutNotice() {
  const { t } = useShell();
  return <Frame style={{ padding: 12 }}>
    {t('Для открытия веб-ярлыка нужен CLD/OS 1.15.5 или новее.', 'Opening this web shortcut requires CLD/OS 1.15.5 or later.')}
  </Frame>;
}

createRoot(document.getElementById('root')!).render(<ShortcutNotice/>);
