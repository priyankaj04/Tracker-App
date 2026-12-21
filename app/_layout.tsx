// The root of the app: loads fonts, checks sign-in, and wraps every screen
// in AppDataProvider so they can all call useApp().
import { LilitaOne_400Regular } from '@expo-google-fonts/lilita-one';
import { Nunito_600SemiBold, Nunito_700Bold, Nunito_900Black, useFonts } from '@expo-google-fonts/nunito';
import type { Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Intro } from '../src/components/intro';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { FeedbackProvider } from '../src/components/feedback';
import { Body, Display } from '../src/components/ui';
import { isConfigured, supabase } from '../src/lib/supabase';
import { handleReminderResponse, isRecapResponse, scheduleTodayReminders, scheduleWeeklyRecap, setupNotifications } from '../src/notifications';
import { AppDataProvider, useApp } from '../src/state/AppData';
import { AutoProvider } from '../src/state/Auto';
import { ExtrasProvider } from '../src/state/Extras';
import { MoneyProvider } from '../src/state/Money';
import { colors } from '../src/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ LilitaOne_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_900Black });
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined = still checking
  const [intro, setIntro] = useState(true); // the short animated intro, once per app start
  const endIntro = useCallback(() => setIntro(false), []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (fontsLoaded && session !== undefined) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, session]);

  if (!fontsLoaded || session === undefined) return null;
  if (!isConfigured) return <NotConfigured />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <FeedbackProvider>
        {session ? (
          <AppDataProvider>
            <MoneyProvider>
              <ExtrasProvider>
                <AutoProvider>
                  <SignedInStack />
                </AutoProvider>
              </ExtrasProvider>
            </MoneyProvider>
          </AppDataProvider>
        ) : (
          <SignedOutStack />
        )}
      </FeedbackProvider>
      {intro ? <Intro onDone={endIntro} /> : null}
    </SafeAreaProvider>
  );
}

// Signed-out screens. The app screens need AppDataProvider, which only exists
// once signed in, so the guard keeps them from rendering at all and swaps in
// sign-in during the same render (a redirect in useEffect would run too late).
function SignedOutStack() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="sign-in" />
      <Stack.Protected guard={false} redirectTo={{ name: 'sign-in' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="log/[habitId]" />
        <Stack.Screen name="habit/[habitId]" />
        <Stack.Screen name="setup/index" />
        <Stack.Screen name="checkin" />
        <Stack.Screen name="stickers" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="budgets" />
        <Stack.Screen name="credit" />
        <Stack.Screen name="cafe" />
        <Stack.Screen name="recap" />
        <Stack.Screen name="week" />
        <Stack.Screen name="inbox" />
        <Stack.Screen name="life" />
        <Stack.Screen name="goals" />
        <Stack.Screen name="progress" />
        <Stack.Screen name="internship" />
        <Stack.Screen name="auto" />
        <Stack.Screen name="log/index" />
      </Stack.Protected>
    </Stack>
  );
}

function SignedInStack() {
  const { habitsById, logHabit, todayPlan, ready, profile } = useApp();
  const segments = useSegments();

  useEffect(() => {
    if (segments[0] === 'sign-in') router.replace('/');
  }, [segments]);

  // Until the setup quiz is finished, open it (once the profile has loaded).
  const needsSetup = ready && profile !== null && !profile.onboarded;
  useEffect(() => {
    if (needsSetup && segments[0] !== 'setup') router.replace('/setup');
  }, [needsSetup, segments]);

  // Ask for notification permission once, then keep reminders in step with today's plan.
  useEffect(() => { void setupNotifications().then((ok) => (ok ? scheduleWeeklyRecap() : undefined)).catch(() => {}); }, []);
  useEffect(() => {
    if (ready) void scheduleTodayReminders(todayPlan, habitsById).catch(() => {});
  }, [ready, todayPlan, habitsById]);

  // Buttons pressed on a reminder (also when the reminder opened the app from closed).
  useEffect(() => {
    if (!ready) return;
    const deps = {
      habitsById,
      logDone: async (habit: (typeof habitsById)[string]) => {
        await logHabit({ habitId: habit.id, amount: habit.unit === 'min' ? habit.durationMin : null, source: 'reminder' });
      },
      openLog: (habitId: string, mode: 'timer' | 'default') =>
        router.push({ pathname: '/log/[habitId]', params: { habitId, mode } }),
    };
    const onResponse = (r: Notifications.NotificationResponse) => {
      if (isRecapResponse(r)) router.push('/recap');
      else void handleReminderResponse(r, deps);
    };
    Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) { onResponse(r); void Notifications.clearLastNotificationResponseAsync(); }
    });
    const sub = Notifications.addNotificationResponseReceivedListener(onResponse);
    return () => sub.remove();
  }, [ready, habitsById, logHabit]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="log/[habitId]" options={{ presentation: 'modal' }} />
      <Stack.Screen name="setup/index" options={{ gestureEnabled: false }} />
      <Stack.Screen name="checkin" options={{ presentation: 'modal' }} />
      <Stack.Screen name="stickers" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="budgets" />
      <Stack.Screen name="credit" />
      <Stack.Screen name="cafe" />
      <Stack.Screen name="recap" />
      <Stack.Screen name="week" />
      <Stack.Screen name="inbox" />
      <Stack.Screen name="life" />
      <Stack.Screen name="goals" />
      <Stack.Screen name="progress" />
      <Stack.Screen name="internship" />
      <Stack.Screen name="auto" />
      <Stack.Screen name="log/index" options={{ presentation: 'transparentModal', animation: 'fade' }} />
    </Stack>
  );
}

/** Shown if the .env file is missing, with the steps to fix it. */
function NotConfigured() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }}>
        <Display size={30}>Almost there!</Display>
        <Body>The app can&apos;t find your Supabase details.</Body>
        <View style={{ gap: 6 }}>
          <Body weight="heavy">1. Copy .env.example to a new file called .env</Body>
          <Body weight="heavy">2. Paste your project URL and anon key into it</Body>
          <Body weight="heavy">3. Stop the app and run npx expo start again</Body>
        </View>
        <Body color={colors.mute}>The README has screenshots-free, step-by-step instructions.</Body>
      </ScrollView>
    </SafeAreaView>
  );
}
