export interface StandInPlugin {
  name: string;
  enforce: 'pre';
  resolveId(id: string, importer?: string): string | null | undefined;
}
export function demoStandIns(options: { demo: boolean; root: string }): StandInPlugin;
