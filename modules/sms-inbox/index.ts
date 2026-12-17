// JavaScript side of the local SMS module (modules/sms-inbox).
// In Expo Go the native part doesn't exist, so this is null there: the app then
// says "needs the installed app" instead of crashing.
import { requireOptionalNativeModule } from 'expo';

export interface Sms { id: string; address: string; body: string; date: number }

interface SmsInboxModule {
  read(sinceMs: number, limit: number): Promise<Sms[]>;
}

export const SmsInbox = requireOptionalNativeModule<SmsInboxModule>('SmsInbox');
