declare module "*.js" {
  export function mountMarketTerminal(root: HTMLElement, options?: {
    lang?: "fa" | "en";
    canSync?: boolean;
    onSync?: (symbol: string, interval: string) => Promise<Record<string, unknown>>;
  }): void;
  export function unmountMarketTerminal(): void;
  export function parseCsvText(input: string, options?: { maxRows?: number }): Record<string, unknown>[];
}
