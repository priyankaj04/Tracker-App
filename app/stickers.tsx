// Find free stickers: search Openverse (openly licensed images), tap one,
// optionally tag a season, save. No mockup exists for this screen, so it
// reuses the look of the others: cream page, tilted white-bordered stickers.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Body, Button, Card, Display, Kicker, StickerSlot } from '../src/components/ui';
import { BlockedSearchError, licenseLabel, saveSticker, searchStickers, type FoundImage } from '../src/data/stickers';
import { OFFLINE_STICKERS, friendlyError, isOfflineError } from '../src/lib/net';
import { MAX_SEASON } from '../src/logic/rewards';
import { useApp } from '../src/state/AppData';
import { colors, fonts, onPastel } from '../src/theme';

const IDEAS = ['coffee cup', 'orange couch', 'umbrella', 'guitar', 'sunflower', 'dumbbell', 'laptop', 'stack of books', 'cat', 'rainbow'];

export default function Stickers() {
  const { addSticker, stickers } = useApp();
  const [query, setQuery] = useState('');
  const [cutouts, setCutouts] = useState(false);
  const [results, setResults] = useState<FoundImage[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [picked, setPicked] = useState<FoundImage | null>(null);
  const [season, setSeason] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  async function search(q: string, nextPage = 1) {
    if (!q.trim()) return;
    setQuery(q);
    setBusy(true);
    setMessage(null);
    if (nextPage === 1) { setResults([]); setPicked(null); }
    try {
      const found = await searchStickers(q, cutouts, nextPage);
      setResults((prev) => (nextPage === 1 ? found.results : [...prev, ...found.results]));
      setPage(nextPage);
      setMore(found.more);
      if (nextPage === 1 && found.results.length === 0) setMessage('Nothing found. Try a simpler word.');
    } catch (e) {
      setMessage(isOfflineError(e) ? OFFLINE_STICKERS : e instanceof BlockedSearchError || e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!picked) return;
    setSaving(true);
    setMessage(null);
    try {
      const st = await saveSticker(picked, season);
      await addSticker(st);
      setSavedIds((ids) => [...ids, picked.id]);
      setMessage('Saved! It’s in your collection now.');
      setPicked(null);
    } catch (e) {
      setMessage(isOfflineError(e) ? OFFLINE_STICKERS : friendlyError(e, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.head}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5l-7 7 7 7" /></Svg>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Kicker>FREE STICKERS · {stickers.length} SAVED</Kicker>
          <Display size={28}>Find stickers</Display>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder="Search: coffee, couch, guitar…" placeholderTextColor={colors.mute}
            returnKeyType="search" onSubmitEditing={() => search(query)} accessibilityLabel="Search stickers" autoCapitalize="none" />
          <Button title="Search" kind="primary" onPress={() => search(query)} disabled={busy || !query.trim()} />
        </View>

        <Pressable onPress={() => setCutouts(!cutouts)} accessibilityRole="switch" accessibilityState={{ checked: cutouts }} style={s.toggle}>
          <View style={{ flex: 1 }}>
            <Body size={14} weight="heavy">Cut-outs only</Body>
            <Body size={12} color={colors.mute}>Transparent PNGs: they look most like real stickers.</Body>
          </View>
          <View style={[s.switch, { backgroundColor: cutouts ? colors.ink : colors.border }]}><View style={[s.knob, cutouts ? { right: 3 } : { left: 3 }]} /></View>
        </Pressable>

        {results.length === 0 && !busy ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {IDEAS.map((idea) => (
              <Pressable key={idea} onPress={() => search(idea)} accessibilityRole="button" style={s.chip}>
                <Body size={13} weight="heavy">{idea}</Body>
              </Pressable>
            ))}
          </View>
        ) : null}

        {message ? <Body size={13} color={colors.primary}>{message}</Body> : null}

        {picked ? (
          <Card bg={colors.lilac} style={{ alignItems: 'center' }}>
            <StickerSlot label={picked.title} size={160} tint={colors.bg} uri={picked.thumbnail} tilt={4} />
            <Body weight="heavy" numberOfLines={2} style={{ textAlign: 'center', marginTop: 8 }}>{picked.title}</Body>
            <Body size={12} color={onPastel.lilac} style={{ textAlign: 'center' }}>
              {picked.creator ? `by ${picked.creator} · ` : ''}{licenseLabel(picked.license, picked.licenseVersion)}
            </Body>
            <Body size={13} weight="heavy" style={{ alignSelf: 'flex-start' }}>Season tag (optional)</Body>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {[null, ...Array.from({ length: MAX_SEASON }, (_, i) => i + 1)].map((n) => (
                <Pressable key={n ?? 'none'} onPress={() => setSeason(n)} accessibilityRole="radio" accessibilityState={{ checked: season === n }}
                  style={[s.chip, { minWidth: 44, alignItems: 'center' }, season === n && { backgroundColor: colors.ink }]}>
                  <Body size={13} weight="heavy" color={season === n ? '#fff' : colors.ink}>{n === null ? 'None' : n}</Body>
                </Pressable>
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
              <Button title="Cancel" kind="outline" style={{ flex: 1 }} onPress={() => setPicked(null)} />
              <Button title={saving ? 'Saving…' : 'Save sticker'} kind="accent" style={{ flex: 1 }} onPress={save} disabled={saving} />
            </View>
          </Card>
        ) : null}

        <View style={s.grid}>
          {results.map((r) => {
            const saved = savedIds.includes(r.id);
            return (
              <Pressable key={r.id} onPress={() => { setPicked(r); setSeason(null); setMessage(null); }} disabled={saved}
                accessibilityRole="button" accessibilityLabel={`${r.title}${saved ? ', saved' : ''}`} style={[s.result, picked?.id === r.id && s.resultOn]}>
                <Image source={{ uri: r.thumbnail }} style={s.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
                <Body size={11} weight="heavy" numberOfLines={1}>{saved ? 'Saved ✓' : r.title}</Body>
                <Body size={10} color={colors.mute} numberOfLines={1}>{licenseLabel(r.license, r.licenseVersion)}</Body>
              </Pressable>
            );
          })}
        </View>

        {busy ? <ActivityIndicator color={colors.primary} /> : null}
        {more && !busy ? <Button title="Show more" kind="soft" onPress={() => search(query, page + 1)} /> : null}

        <Body size={11} color={colors.mute} style={{ textAlign: 'center' }}>
          Images come from Openverse and are openly licensed (CC0, public domain or CC BY). CC BY creators are credited on each sticker.
        </Body>
        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 8 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  pad: { padding: 20, gap: 12 },
  input: { flex: 1, minHeight: 48, borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: '#fff' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  switch: { width: 46, height: 28, borderRadius: 14 },
  knob: { position: 'absolute', top: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.soft },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  result: { width: '48%', gap: 4, padding: 6, borderRadius: 18, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.card },
  resultOn: { borderColor: colors.ink },
  thumb: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: colors.soft },
});
