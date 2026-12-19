import { useEffect, useState } from 'react';
import { MainWindow } from './components/MainWindow';
import { SettingsView } from './components/SettingsView';
import { ManualInputView } from './components/ManualInputView';
import { BriefingView } from './components/BriefingView';

type Route = 'main' | 'settings' | 'manual-input' | 'briefing';

function getRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === '/settings') return 'settings';
  if (hash === '/manual-input') return 'manual-input';
  if (hash === '/briefing') return 'briefing';
  return 'main';
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => getRoute());

  useEffect(() => {
    const onHash = () => setRoute(getRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route === 'settings') return <SettingsView />;
  if (route === 'manual-input') return <ManualInputView />;
  if (route === 'briefing') return <BriefingView />;
  return <MainWindow />;
}
