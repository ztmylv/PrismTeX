import type { PrismTexApi } from '../../shared/types';

declare global {
  interface Window {
    prismtex: PrismTexApi;
  }
}

export {};
