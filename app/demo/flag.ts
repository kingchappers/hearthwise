// True only in the demo build, which sets VITE_DEMO to the string "true". Vite replaces this with a constant at build time.
export const isDemo = (): boolean => import.meta.env.VITE_DEMO === 'true';
