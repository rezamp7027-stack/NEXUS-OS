declare module "../market.js" {
  export function mountMarketTerminal(root: HTMLElement, options?: {
    lang?: "fa" | "en";
    canSync?: boolean;
    onSync?: () => Promise<Record<string, unknown>>;
  }): void;
  export function unmountMarketTerminal(): void;
}
declare module "../core.js" {
  export function parseCsvText(input: string, options?: { maxRows?: number }): Record<string, unknown>[];
}
