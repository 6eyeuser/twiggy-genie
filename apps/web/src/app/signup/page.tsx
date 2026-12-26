import { redirect } from 'next/navigation';
import { getSessionToken } from '../../lib/session';

export default async function SignupPage() {
  if (await getSessionToken()) redirect('/discover');
  const { AuthForm } = await import('../../components/AuthForm');
  return <AuthForm mode="signup" />;
}
