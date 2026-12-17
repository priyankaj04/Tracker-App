// Reads for Phase 3 part 2 (Café, modes, goals, progress, internship), plus the
// two things that can't wait in the outbox: photo uploads and the phone calendar.
// Writes go through the outbox (src/data/queue.ts) from src/state/Extras.tsx.
import * as Calendar from 'expo-calendar/legacy'; // the classic API: also works in Expo Go
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import { parseDay } from '../lib/time';
import type { Application, DsaProblem, Goal, Mode, ProgressPhoto, Project, Purchase, Reward } from '../lib/types';
import type { Span } from '../logic/planner';
import { toApplication, toDsa, toLifeGoal, toMode, toPhoto, toProject, toPurchase, toReward } from './mappers';

const PHOTOS = 'progress';

async function rows(q: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as Record<string, unknown>[];
}

export const fetchRewards = async (): Promise<Reward[]> =>
  (await rows(supabase.from('rewards').select('*').eq('archived', false).order('cost'))).map(toReward);
export const fetchPurchases = async (): Promise<Purchase[]> =>
  (await rows(supabase.from('purchases').select('*').order('created_at', { ascending: false }))).map(toPurchase);
export const fetchFreezes = async (): Promise<string[]> =>
  (await rows(supabase.from('streak_freezes').select('day'))).map((r) => r.day as string);
/** All-time cups from logs (the app only keeps 120 days of logs in memory). */
export async function fetchCupTotal(): Promise<number | null> {
  const r = await rows(supabase.from('cup_totals').select('cups'));
  return r.length ? Number(r[0].cups) : 0;
}
export async function fetchHabitDayCounts(): Promise<Record<string, number>> {
  const r = await rows(supabase.from('habit_day_counts').select('habit_id, days'));
  return Object.fromEntries(r.map((x) => [x.habit_id as string, Number(x.days)]));
}
export const fetchModes = async (): Promise<Mode[]> =>
  (await rows(supabase.from('modes').select('*').order('from_day'))).map(toMode);
export const fetchLifeGoals = async (): Promise<Goal[]> =>
  (await rows(supabase.from('goals').select('*').eq('archived', false).order('created_at'))).map(toLifeGoal);
export const fetchPhotos = async (): Promise<ProgressPhoto[]> =>
  (await rows(supabase.from('progress_photos').select('*').order('taken_on'))).map(toPhoto);
export const fetchDsa = async (): Promise<DsaProblem[]> =>
  (await rows(supabase.from('dsa_problems').select('*').order('solved_on'))).map(toDsa);
export const fetchProjects = async (): Promise<Project[]> =>
  (await rows(supabase.from('projects').select('*').order('created_at'))).map(toProject);
export const fetchApplications = async (): Promise<Application[]> =>
  (await rows(supabase.from('applications').select('*').order('stage_date', { ascending: false }))).map(toApplication);

// ---------------------------------------------------------------- photos

/** Pick a photo of your work, shrink it, upload it to your private folder and add its row. Needs internet. */
export async function addProgressPhoto(habitId: string | null, caption: string | null, takenOn: string): Promise<ProgressPhoto | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not signed in');
  const id = Crypto.randomUUID();
  const rendered = await ImageManipulator.manipulate(picked.assets[0].uri, { maxWidth: 1080 }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  const file = new File(saved.uri);
  try {
    const path = `${auth.user.id}/${id}.jpg`; // the folder name is what the Storage rules check
    const up = await supabase.storage.from(PHOTOS).upload(path, await file.arrayBuffer(), { contentType: 'image/jpeg', upsert: false });
    if (up.error) throw new Error(up.error.message);
    const row = { id, habit_id: habitId, path, caption, taken_on: takenOn };
    const { data, error } = await supabase.from('progress_photos').insert(row).select().single();
    if (error) {
      await supabase.storage.from(PHOTOS).remove([path]); // don't leave a file with no row
      throw new Error(error.message);
    }
    return toPhoto(data);
  } finally {
    if (file.exists) file.delete();
  }
}

export async function deleteProgressPhoto(p: ProgressPhoto) {
  const { error } = await supabase.from('progress_photos').delete().eq('id', p.id);
  if (error) throw new Error(error.message);
  await supabase.storage.from(PHOTOS).remove([p.path]);
}

export async function photoLinks(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(PHOTOS).createSignedUrls(paths, 60 * 60 * 24);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
}

// ---------------------------------------------------------------- calendar

export interface CalEvent { title: string; day: string; start: number; end: number; allDay: boolean }

/** Ask once for calendar access. true = allowed. */
export async function askCalendar(): Promise<boolean> {
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  return status === 'granted';
}

const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Events from every calendar on the phone (Google Calendar syncs into these) for
 * `days` days from `from`. Read only: the app never changes your calendar.
 */
export async function calendarEvents(from: string, days: number): Promise<CalEvent[]> {
  const { status } = await Calendar.getCalendarPermissionsAsync();
  if (status !== 'granted') return [];
  const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  if (!cals.length) return [];
  const start = parseDay(from);
  const end = new Date(start.getTime() + days * 86400000);
  const events = await Calendar.getEventsAsync(cals.map((c) => c.id), start, end);
  const out: CalEvent[] = [];
  for (const e of events) {
    const s = new Date(e.startDate);
    const f = new Date(e.endDate);
    if (e.availability === Calendar.Availability.FREE) continue; // "free" events don't block time
    out.push({
      title: e.title || 'Busy', day: localKey(s), allDay: !!e.allDay,
      start: e.allDay ? 0 : s.getHours() * 60 + s.getMinutes(),
      end: e.allDay ? 1440 : localKey(f) !== localKey(s) ? 1440 : f.getHours() * 60 + f.getMinutes(),
    });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
}

/** Timed events on one day as busy spans for the planner (all-day events don't block hours). */
export const eventSpans = (events: CalEvent[], day: string): Span[] =>
  events.filter((e) => e.day === day && !e.allDay && e.end > e.start).map((e) => ({ start: e.start, end: e.end, label: e.title }));

/** Profile settings added by 3_more.sql, saved apart from the rest so older profile saves never touch them. */
export async function updateProfileFields(profileId: string, fields: { use_calendar?: boolean; dsa_weekly_target?: number; sounds?: boolean; auto?: unknown }) {
  const { error } = await supabase.from('profiles').update(fields).eq('id', profileId);
  if (error) throw new Error(error.message);
}
