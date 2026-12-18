import { readPublishedContent } from '../lib/content';
import { authClient } from '../lib/auth';
import Home from './home';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const content = await readPublishedContent();
  let authenticated = false;
  try {
    const client = await authClient();
    const { data: { user } } = await client.auth.getUser();
    if (user?.email_confirmed_at) {
      const session = await client.rpc('dx_session_active');
      authenticated = !session.error && session.data === true;
    }
  } catch {
    // Public landing page gracefully serves guest mode when auth is unconfigured.
  }
  return <Home content={content} authenticated={authenticated} />;
}
