import { ProfileClient } from './ProfileClient';

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <ProfileClient welcome={sp.welcome === '1'} />;
}
