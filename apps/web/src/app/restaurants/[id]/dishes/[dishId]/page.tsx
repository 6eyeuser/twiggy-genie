import { Suspense } from 'react';
import { DishClient } from './DishClient';
import { Skeleton } from '../../../../../components/Skeleton';

export default async function DishPage({ params }: { params: Promise<{ id: string; dishId: string }> }) {
  const { id, dishId } = await params;
  return (
    <Suspense
      fallback={
        <div className="container page">
          <Skeleton height={480} />
        </div>
      }
    >
      <DishClient restaurantId={id} dishSlugParam={dishId} />
    </Suspense>
  );
}
