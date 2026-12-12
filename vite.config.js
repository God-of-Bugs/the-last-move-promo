import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Step 8: no manualChunks — React.lazy(() => import('./Journey.jsx')) in
// App.jsx is what splits three/R3F/GSAP/Lenis out of the first-paint
// bundle. Vite names the lazy chunk after the module automatically.
export default defineConfig({
  plugins: [react()],
});
