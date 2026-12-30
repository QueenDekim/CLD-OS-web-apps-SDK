export type Author = { name: string; url: string };
export type AppManifest = {
  id: string;
  name: string;
  description: string;
  version: string;
  runtime: 2;
  author: Author;
  coauthors?: Author[];
  permissions?: 'documents'[];
  mediaHandler?: true;
  icon: string;
  webUrl?: string;
};
export type ShellSettings = {
  kind: 'cld:settings';
  launchDocument?: boolean;
  keyboardLayout?: 'EN' | 'RU' | null;
  language: 'ru' | 'en';
  theme: 'light' | 'dark';
  text: number;
  icons: number;
  audio: { volume: number; muted: boolean };
  documentFormats?: 'media'[];
  player?: { id: string; name: string } | null;
};
export type MediaFile = { kind: 'cld:file'; handle?: string; name: string; url: string; autoplay: boolean };
