declare module "*.js" {
  export const SUPPORTED_SYMBOLS: string[];
  export function mountMarketTerminal(root: HTMLElement, options?: {
    lang?: "fa" | "en";
    initialSymbol?: string;
    canSync?: boolean;
    loadPersisted?: (symbol: string, interval: string) => Promise<Array<{open_time: string;open: string;high: string;low: string;close: string;volume: string;quote_volume: string}>>;
    onSync?: (symbol: string, interval: string) => Promise<Record<string, unknown>>;
  }): void;
  export function unmountMarketTerminal(): void;
  export function parseCsvText(input: string, options?: { maxRows?: number }): Record<string, unknown>[];
}
