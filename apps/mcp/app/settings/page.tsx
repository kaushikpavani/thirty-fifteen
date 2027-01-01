import { redirect } from 'next/navigation';

/**
 * /settings is retired: email timing, pause, export, and delete live as chat tools/cards,
 * and ride imports run through the rider's own hosted chat app with zero passwords or API keys.
 */
export default function SettingsRedirectPage() {
  redirect('/');
}
