import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const hash = window.location.hash;

async function mount() {
  let App;
  if (hash === '#/webcam') {
    App = (await import('./WebcamTab')).default;
  } else {
    // Default to recipe tab (handles #/recipe and bare /)
    App = (await import('./RecipeTab')).default;
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode><App /></StrictMode>,
  );
}
mount();
