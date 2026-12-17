// Stickers: search free images online, save the ones you like, show them.
//
// Flow when you tap "Save" on a search result:
//   1. download the full-size image to the phone's cache        (expo-file-system)
//   2. shrink it to at most 1080 px wide, keep it sharp          (expo-image-manipulator)
//   3. upload it to your private folder in the 'stickers' bucket (Supabase Storage)
//   4. add a row to the `stickers` table with the credit info
// The copy in Storage is yours, so a sticker keeps working even if the
// original website removes the image.
//
// Unlike logs, saving a sticker needs internet: it is a whole image file,
// too big to keep waiting in the offline outbox.
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import type { Sticker } from '../lib/types';
import { isBlockedQuery, stickerSearchUrl } from '../logic/stickers';
import { fromSticker, toSticker } from './mappers';

const BUCKET = 'stickers';
const MAX_WIDTH = 1080; // sharp on any phone screen, still a small file
const LINK_SECONDS = 60 * 60 * 24; // signed links last a day; the app makes new ones on refresh

/** One search result, trimmed to what the app needs. */
export interface FoundImage {
  id: string;
  title: string;
  url: string;        // the full-size image
  thumbnail: string;  // a small preview for the results grid
  creator: string | null;
  license: string;    // 'cc0', 'pdm', 'by'
  licenseVersion: string | null;
  landingUrl: string; // the page the image comes from
  width: number | null;
}

export class BlockedSearchError extends Error {}

/** Search Openverse for openly licensed images. Throws if offline or the search is blocked. */
export async function searchStickers(query: string, transparent: boolean, page = 1): Promise<{ results: FoundImage[]; more: boolean }> {
  if (isBlockedQuery(query)) {
    throw new BlockedSearchError('Stickers can’t be pictures of the show or its cast. Try things instead: coffee, couch, umbrella, guitar…');
  }
  const res = await fetch(stickerSearchUrl(query, { transparent, page }));
  if (res.status === 429) throw new Error('Too many searches for now. Try again in a minute.');
  if (!res.ok) throw new Error('The sticker search is not answering. Try again soon.');
  const body = await res.json();
  const results: FoundImage[] = (body.results ?? [])
    .filter((r: any) => r.url && !r.mature)
    .map((r: any) => ({
      id: r.id,
      title: r.title || 'Untitled',
      url: r.url,
      thumbnail: r.thumbnail || r.url,
      creator: r.creator || null,
      license: r.license,
      licenseVersion: r.license_version || null,
      landingUrl: r.foreign_landing_url || r.url,
      width: typeof r.width === 'number' ? r.width : null,
    }));
  return { results, more: (body.page_count ?? 1) > page };
}

/** Download, shrink, upload and record one sticker from the search. Returns the saved sticker. */
export async function saveSticker(found: FoundImage, season: number | null): Promise<Sticker> {
  const original = new File(Paths.cache, `sticker-${Crypto.randomUUID()}-original`);
  try {
    await File.downloadFileAsync(found.url, original);
    const png = found.url.toLowerCase().split('?')[0].endsWith('.png');
    return await storeImage(original.uri, png, {
      season, title: found.title, creator: found.creator, license: found.license, sourceUrl: found.landingUrl,
    });
  } finally {
    try { if (original.exists) original.delete(); } catch { /* the system clears the cache anyway */ }
  }
}

/**
 * Pick images from your phone's gallery (several at once) and save each as a sticker.
 * Returns the saved stickers; an empty list if you cancelled.
 * The gallery needs no permission on Android: the system picker hands over only what you pick.
 */
export async function addFromPhone(season: number | null): Promise<Sticker[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10, quality: 1 });
  if (result.canceled) return [];
  const saved: Sticker[] = [];
  for (const asset of result.assets) {
    const png = asset.mimeType === 'image/png' || /\.png$/i.test(asset.fileName ?? '');
    const title = asset.fileName ? asset.fileName.replace(/\.[a-z0-9]+$/i, '') : 'From my phone';
    saved.push(await storeImage(asset.uri, png, { season, title, creator: null, license: 'personal', sourceUrl: null }));
  }
  return saved;
}

/** Shrink a local image, upload it to your folder in the bucket and add its row. */
async function storeImage(
  localUri: string,
  png: boolean,
  meta: { season: number | null; title: string | null; creator: string | null; license: string | null; sourceUrl: string | null },
): Promise<Sticker> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');

  const id = Crypto.randomUUID();
  let shrunk: File | null = null;
  try {
    // Shrink while decoding (maxWidth), so even a 4000 px photo never fills the memory.
    // PNGs stay PNG so transparent backgrounds stay transparent.
    const rendered = await ImageManipulator.manipulate(localUri, { maxWidth: MAX_WIDTH }).renderAsync();
    const saved = await rendered.saveAsync({ format: png ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.88 });
    shrunk = new File(saved.uri);

    // Upload to <your user id>/<sticker id>.jpg (the folder name is what the Storage rules check).
    const path = `${auth.user.id}/${id}.${png ? 'png' : 'jpg'}`;
    const upload = await supabase.storage.from(BUCKET).upload(path, await shrunk.arrayBuffer(), {
      contentType: png ? 'image/png' : 'image/jpeg',
      upsert: false, // every save makes a new id, so there is never a file to replace
    });
    if (upload.error) throw new Error(upload.error.message);

    // Remember it, with the credit the licence needs (if any).
    const row = { id, path, ...meta };
    const { data, error } = await supabase.from('stickers').insert(fromSticker(row)).select().single();
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]); // don't leave an orphan file behind
      throw new Error(error.message);
    }
    return toSticker(data);
  } finally {
    try { if (shrunk?.exists) shrunk.delete(); } catch { /* the system clears the cache anyway */ }
  }
}

/** Change a sticker's season tag (null = no tag). */
export async function setStickerSeason(id: string, season: number | null): Promise<void> {
  const { error } = await supabase.from('stickers').update({ season }).eq('id', id);
  if (error) throw new Error(error.message);
}

/** Remove the row and the file. */
export async function deleteSticker(sticker: Sticker): Promise<void> {
  const { error } = await supabase.from('stickers').delete().eq('id', sticker.id);
  if (error) throw new Error(error.message);
  await supabase.storage.from(BUCKET).remove([sticker.path]);
}

/**
 * The bucket is private, so images are shown through "signed links": web
 * addresses that work for a limited time. Returns { [path]: link }.
 */
export async function signedLinks(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS);
  if (error) throw new Error(error.message);
  const links: Record<string, string> = {};
  for (const item of data ?? []) if (item.path && item.signedUrl) links[item.path] = item.signedUrl;
  return links;
}

/** "CC BY 2.0", "CC0", "Public domain" */
export function licenseLabel(license: string | null, version?: string | null): string {
  if (license === 'cc0') return 'CC0';
  if (license === 'pdm') return 'Public domain';
  if (license === 'personal') return 'From your photos';
  if (!license) return 'Open licence';
  return `CC ${license.toUpperCase()}${version ? ` ${version}` : ''}`;
}
