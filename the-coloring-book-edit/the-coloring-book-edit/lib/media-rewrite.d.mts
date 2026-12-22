export interface MediaIndex {
  files?: string[];
  printables?: string[];
  mediaById?: Record<string, string>;
  articleImage?: Record<string, string>;
  bookImage?: Record<string, string>;
  reviewImage?: Record<string, string>;
  settingImage?: Record<string, string>;
}
export declare function rewriteMediaUrl(url: string, index: MediaIndex): string;
export declare function rewriteMediaText(text: string, index: MediaIndex): string;
export declare function resolveProxyPath(parts: string[], index: MediaIndex): string | null;
