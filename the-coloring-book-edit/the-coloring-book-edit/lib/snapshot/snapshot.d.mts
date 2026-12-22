export type SnapshotRow = Record<string, any>;
export interface PublicSnapshot {
  generatedAt?: string;
  tables: Record<string, SnapshotRow[]>;
}
export declare function snapshotCategories(snap: PublicSnapshot): SnapshotRow[];
export declare function snapshotBooks(snap: PublicSnapshot): SnapshotRow[];
export declare function snapshotArticles(snap: PublicSnapshot): SnapshotRow[];
export declare function snapshotReviews(snap: PublicSnapshot): SnapshotRow[];
export declare function snapshotSettingsBase(snap: PublicSnapshot, productKeys: string[]): SnapshotRow[];
export declare function snapshotSettingsRow(snap: PublicSnapshot, key: string): SnapshotRow | null;
export declare function snapshotImageSlugs(snap: PublicSnapshot, table: string, column: string): { slug: string }[];
export declare function snapshotExternalImages(snap: PublicSnapshot, table: string, column: string): SnapshotRow[];
export declare function snapshotArticleBySlug(snap: PublicSnapshot, slug: string): SnapshotRow | null;
export declare function snapshotGame(snap: PublicSnapshot): {
  pages: SnapshotRow[];
  categories: SnapshotRow[];
  parentLinks: SnapshotRow[];
  settingsValue: unknown;
};
