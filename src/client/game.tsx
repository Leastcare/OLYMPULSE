import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SprintRaceView } from './components/SprintRaceView';

export const App = () => {
  return <SprintRaceView />;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
