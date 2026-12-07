import type { OpenWrtApi } from './shared/types';

declare global {
  interface Window {
    openwrtApi: OpenWrtApi;
  }
}

export {};
