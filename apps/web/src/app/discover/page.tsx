import { DiscoverClient } from './DiscoverClient';

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return typeof v === 'string' ? v : undefined;
  };
  return (
    <DiscoverClient
      initial={{
        q: one('query') ?? one('q') ?? '',
        city: one('city'),
        diet: one('diet') ?? '',
        cuisine: one('cuisine') ?? '',
        veg: one('veg') === 'true' ? '1' : '',
        max_price: one('max_price') ?? '',
        min_rating: one('min_rating') ?? '',
        max_eta: one('max_eta_minutes') ?? '',
        open_now: one('open_now') === 'true' ? '1' : '',
      }}
    />
  );
}
