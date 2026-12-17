import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Logo } from '../src/components/intro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Display, Kicker } from '../src/components/ui';
import { supabase } from '../src/lib/supabase';
import { colors, fonts } from '../src/theme';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function go(mode: 'in' | 'up') {
    setBusy(true);
    setMessage(null);
    const creds = { email: email.trim(), password };
    const { error } = mode === 'in'
      ? await supabase.auth.signInWithPassword(creds)
      : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) setMessage(error.message);
    else if (mode === 'up') setMessage('Account created. If Supabase asks you to confirm your email, do that, then sign in.');
    // On success the root layout notices the new session and opens the app by itself.
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.lilac }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.wrap}>
        <View style={{ gap: 4 }}>
          <Logo size={88} />
          <Kicker>SEASON 1 · PILOT</Kicker>
          <Display size={40}>The One Where I Show Up</Display>
        </View>
        <Card>
          <Body weight="heavy" size={13}>Email</Body>
          <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" accessibilityLabel="Email" />
          <Body weight="heavy" size={13}>Password</Body>
          <View>
            <TextInput style={[s.input, { paddingRight: 70 }]} value={password} onChangeText={setPassword} secureTextEntry={!show} autoComplete="password" accessibilityLabel="Password" />
            <Pressable onPress={() => setShow(!show)} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} style={s.show}>
              <Body size={13} weight="heavy" color={colors.primary}>{show ? 'Hide' : 'Show'}</Body>
            </Pressable>
          </View>
          {password.length > 0 && password.length < 6 ? <Body size={12} color={colors.mute}>At least 6 characters.</Body> : null}
          {message ? <Body size={13} color={colors.primary}>{message}</Body> : null}
          <Button title={busy ? 'One sec…' : 'Sign in'} kind="accent" disabled={busy || !email || password.length < 6} onPress={() => go('in')} />
          <Button title="Create account" kind="outline" disabled={busy || !email || password.length < 6} onPress={() => go('up')} />
        </Card>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  show: { position: 'absolute', right: 4, top: 2, bottom: 2, minWidth: 60, alignItems: 'center', justifyContent: 'center' },
  wrap: { flex: 1, padding: 20, gap: 20, justifyContent: 'center' },
  input: {
    minHeight: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14,
    fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: colors.bg,
  },
});
