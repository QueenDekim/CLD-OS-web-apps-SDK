export type Author = { name: string; url: string };
export type AppManifest = {
  id: string;
  name: string;
  description: string;
  version: string;
  runtime: 2;
  author: Author;
  permissions?: 'documents'[];
};
export type ShellSettings = {
  kind: 'cld:settings';
  language: 'ru' | 'en';
  theme: 'light' | 'dark';
  text: number;
  icons: number;
  audio: { volume: number; muted: boolean };
  player?: { id: string; name: string } | null;
};
export type MediaFile = { kind: 'cld:file'; name: string; url: string; autoplay: boolean };
